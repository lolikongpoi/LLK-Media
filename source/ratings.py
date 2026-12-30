import threading,time,json,math
from providers import ani,public_score,bgm_bins,HTTPError

def grade(v):
    if v is None:return None
    if type(v) not in (float,int) or not 1<=v<=10 or not (2*v)%1==0:raise ValueError('评分范围 1–10，步长 0.5')
    return v

class Ratings:
    def __init__(self,lib,closed):
        self.lib,self.closed=lib,closed
        self.active=''
        self.jobs={}
        self.wake=threading.Event()
        self.pause=0
        lib.db.executescript("""
        CREATE TABLE IF NOT EXISTS reviews(series INTEGER,season INTEGER,body TEXT,PRIMARY KEY(series,season));
        CREATE TABLE IF NOT EXISTS community(bid INTEGER PRIMARY KEY,body TEXT,due INTEGER);
        """)
    def attach(self,v):
        with self.lib.lock:
            reviews={(s,n):json.loads(b) for s,n,b in self.lib.db.execute('select * from reviews')}
            sources={i:json.loads(b) for i,b in self.lib.db.execute('select bid,body from community')}
            for s in v['shows']:
                for n,m in s['seasons'].items():
                    m['personal']=reviews.get((s['id'],n))
                    m['extra']=sources.get(m.get('id'),{})
            v['ratingSync']=dict(active=self.active,waiting=len(self.jobs),hide=self.lib.pref('hide_scores','0')=='1')
        return v
    def action(self,op,s,v):
        lib=self.lib
        with lib.lock,lib.db:
            if op=='hide_scores':
                lib.put(op,int(bool(v)))
                return
            if not isinstance(v,dict):raise ValueError('参数错误')
            n=int(v['season'])
            if not lib.db.execute('select 1 from episodes where present=1 and series=? and season=?',(s,n)).fetchone():raise ValueError('未找到本季')
            if op=='review':
                parts=[grade(x) for x in v['parts']]
                if len(parts)!=5:raise ValueError('维度不完整')
                manual=grade(v.get('manual'))
                rated=[x for x in parts if x is not None]
                if not rated and manual is None:raise ValueError('请至少评一项')
                total=manual or math.floor(sum(rated)*10/len(rated)+.5)/10
                body=dict(parts=parts,manual=manual,total=total,note=str(v.get('note','')).strip()[:240],updated=int(time.time()))
                lib.db.execute('insert or replace into reviews values(?,?,?)',(s,n,json.dumps(body)))
            elif op=='unrate':
                lib.db.execute('delete from reviews where series=? and season=?',(s,n))
            elif op=='scores':
                row=lib.db.execute('select data from metadata where series=? and season=?',(s,n)).fetchone()
                m=json.loads(row[0]) if row else {}
                if not m.get('id') or m['id']!=v['bid']:raise ValueError('请重新打开详情')
                cfg={k:int(v.get(k) or 0) for k in ('fixed','did')}
                if any(not 0<=x<=999999999 for x in cfg.values()):raise ValueError('条目编号无效')
                manual=v.get('doubanManual')
                if manual is not None and (type(manual) not in (float,int) or not 1<=manual<=10 or round(manual,1)!=manual):
                    raise ValueError('豆瓣分数范围 1–10')
                cfg.update(doubanManual=manual,force=True)
                self.jobs.pop(m['id'],None)
                self.jobs={m['id']:(m,cfg),**self.jobs}
                self.wake.set()
    def fill(self):
        if self.lib.pref('online','1')!='1':return
        now=time.time()
        due=dict(self.lib.db.execute('select bid,due from community'))
        for row in self.lib.db.execute('select data from metadata m where exists(select 1 from episodes e where e.series=m.series and e.season=m.season and e.present=1)'):
            m=json.loads(row[0])
            if m.get('id') and due.get(m['id'],0)<now:self.jobs.setdefault(m['id'],(m,None))
    def refresh(self,m,cfg=None):
        bid=m['id']
        lib=self.lib
        with lib.lock:
            row=lib.db.execute('select body from community where bid=?',(bid,)).fetchone()
            x=json.loads(row[0]) if row else {}
        if cfg is None:cfg=dict(fixed=x.get('fixed',0),did=x.get('did',0),doubanManual=x.get('doubanManual'))
        errors=[]
        def request(fn,label):
            try:return fn()
            except Exception as e:
                if isinstance(e,HTTPError) and e.code==429:self.pause=time.time()+120
                errors.append(label+' 暂不可用')
        if not x.get('bgBins') or cfg.get('force') or time.time()-x.get('updated',0)>86400*6:
            bins=request(lambda:bgm_bins(bid),'Bangumi 分布')
            if bins:x['bgBins']=bins
        a=request(lambda:ani(m,cfg['fixed']),'AniList')
        if a:
            if x.get('mid')!=a['mid']:
                for k in ('mal','malVotes','malName'):x.pop(k,None)
            x.update(a,fixed=cfg['fixed'])
            if a['mid']:
                mal=request(lambda:public_score('mal',a['mid']),'MAL')
                if mal:x.update(mal)
        elif a=={}:errors.append('AniList 未找到唯一匹配')
        if cfg.get('doubanManual'):
            x.update(did=cfg['did'],douban=cfg['doubanManual'],doubanManual=cfg['doubanManual'],doubanName='',doubanVotes=0)
        elif cfg['did']:
            d=request(lambda:public_score('douban',cfg['did']),'豆瓣')
            if d:x.update(d,did=cfg['did'],doubanManual=None)
            elif not x.get('douban'):x['did']=cfg['did']
        else:
            for k in ('did','douban','doubanName','doubanVotes','doubanManual'):x.pop(k,None)
        x.update(error=' · '.join(errors),updated=int(time.time()))
        with lib.lock,lib.db:
            lib.db.execute('insert or replace into community values(?,?,?)',(bid,json.dumps(x),int(time.time())+(21600 if errors else 604800)))
        return x
    def run(self):
        check=0
        while not self.closed.is_set():
            with self.lib.lock:
                if time.time()>=check:
                    self.fill()
                    check=time.time()+60
                self.active=''
                if self.jobs and self.pause<time.time():
                    m,cfg=self.jobs.pop(next(iter(self.jobs)))
                    if cfg is None and self.lib.pref('online','1')!='1':continue
                    self.active=m.get('name','')
                else:self.wake.clear()
            if not self.active:
                self.wake.wait(5)
                continue
            try:self.refresh(m,cfg)
            except Exception:self.pause=time.time()+60
            self.closed.wait(3)

