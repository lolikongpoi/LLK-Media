"""Season-specific Bangumi metadata. Local paths and playback data never enter requests."""
import json,re,threading,time,unicodedata,os
from urllib.request import Request,urlopen
from urllib.parse import urlsplit
from difflib import SequenceMatcher
from backdrops import extract
from matching import translated
from season_names import split_season,suffixes

UA='LLK-INDUSTRY/LLK-Media/1.5 (Windows local library; personal use)'
GENRES=set('科幻 战斗 爱情 日常 校园 青春 治愈 奇幻 悬疑 恐怖 运动 热血 搞笑 喜剧 剧情 冒险 萌系 穿越 异世界 魔法 机战 推理 轻小说改 漫画改 游戏改 音乐 原创 恋爱 生活 美食 历史 百合 魔幻 竞技 动作 友情 旅行 职场'.split())

def download(url,body=None):
    if urlsplit(url).scheme!='https' or urlsplit(url).hostname not in {'api.bgm.tv','lain.bgm.tv','bgm.tv'}:
        raise ValueError('非 Bangumi 地址')
    request=Request(url,headers={'User-Agent':UA,'Content-Type':'application/json'},
        data=json.dumps(body).encode() if body else None)
    with urlopen(request,timeout=12) as response:
        raw=response.read(12000001)
        if len(raw)>12000000:raise ValueError('响应过大')
        return raw

def norm(name):
    return re.sub(r'[\W_]+','',unicodedata.normalize('NFKC',name).casefold())

def clean_title(title):
    text=title.replace('【','[').replace('】',']').strip()
    parts=[v.strip() for v in re.split(r'[\[\]]',text) if v.strip()]
    if len(parts)>1 and text.startswith('[') and re.search(r'(?i)raws|studio|sub|VCB|DMG|DBD|ACG|rip|字幕|组|番小队|4k|^SC-OL$|KTXP|SumiSora|LinRip|LoliHouse|Nekomoe|悠哈|^JY',parts[0]):
        parts.pop(0)
    if len(parts)>1 and parts[0]=="路基艾尔":parts.pop(0)
    if len(parts)>1 and any('\u4e00'<=c<='\u9fff' for c in parts[1]) and not re.search(r'[\u4e00-\u9fff]',parts[0]) and re.search(r'^\w*(?:组|全集|简繁|内封|特典|字幕)',parts[1]) is None and text.startswith('[') and not re.search(r'\d{3,4}|[0-9]-[0-9]',parts[1]):
        if ' ' not in parts[0] and len(parts[0])<18:parts.pop(0)
    t=(parts or [text])[0].replace('_',' ')
    t=re.split(r'(?i)\s+(?:10-bit|1080p|720p|BDRip|WEBRip|HEVC|2160p)\b',t)[0]
    t=re.sub(r'（\d{4}年\d+月）$','',t)
    if split_season(t)[1]:return t.strip()
    t=re.sub(r'(?<=[\u4e00-\u9fff])\s*[A-Z][a-z]{2,}.*$','',t)
    return t.strip() or title

EXTRA=re.compile(r'(?i)^(?:SPs?|extras?|bonus|menus?|NCOP|NCED|PV|previews|specials|故事板|映像特典|特典映像|未分组)(?:\b|&|s?$)')
def find(title,season,year):
    title=clean_title(title)
    if EXTRA.match(title) or season==0:return 0,[]

    if title=='未分组':return 0,[]
    clean=re.sub(r'[\[【(（]?(?:规制解除版|无修版|无删减版|修正版|BD版|TV版)[\]】)）]?$','',title).strip()
    q,number=split_season(clean)
    if number:season=number
    keys=[clean]
    if q!=clean:keys.append(q)
    if len(q)>9:keys.append(q[:8])
    if ' ' in q:keys.append(q.split()[-1])
    target=[norm(clean)]
    if season>1 and q==clean:target=[]
    target.extend(norm(q+s) for s in suffixes(season))
    if season==1 and ' ' in q:target.extend(norm(p) for p in q.split() if len(p)>=5)
    aliases=translated(clean)
    if not aliases and q!=clean:
        aliases=translated(q)
        for name in aliases:
            target.extend(norm(name+s) for s in suffixes(season))
    if aliases:
        if number:target.extend(norm(t) for t in aliases if split_season(t)[1]==number)
        keys=aliases+keys
        if season==1:target.extend(norm(t) for t in aliases)
    ranks={}
    for key in dict.fromkeys(keys):
        if len(key)<2:continue
        data=json.loads(download('https://api.bgm.tv/v0/search/subjects?limit=15',
                {'keyword':key,'filter':{'type':[2]}}))
        for row in data.get('data',[]):
            names=[norm(row.get(k) or '') for k in ['name','name_cn']]
            score=max(SequenceMatcher(None,a,b).ratio() for a in names for b in target)
            if year and row.get('date') and row['date'][:4]!=year:score-=.19
            if season>1 and not any(a==b for a in names for b in target):score-=.15
            if row.get('platform')=='TV':score+=.025
            ranks[row['id']]=(score,row.get('name_cn') or row['name'],(row.get('date') or '')[:4])
        if any(v[0]>=1 for v in ranks.values()):break
        time.sleep(.45)
    choices=sorted(ranks,key=lambda k:ranks[k][0],reverse=True)
    if choices and ranks[choices[0]][0]>=.94 and (len(choices)==1 or ranks[choices[0]][0]-ranks[choices[1]][0]>.05):
        return choices[0],[]
    return 0,[dict(id=k,name=ranks[k][1],year=ranks[k][2]) for k in choices[:5]]

def details(x):
    if x.get('type')!=2:raise ValueError('请选择动画条目')
    info={item['key']:item.get('value') for item in x.get('infobox',[]) if isinstance(item.get('value'),str)}
    score=x.get('rating') or {}
    return dict(id=x['id'],name=x.get('name_cn') or x['name'],original=x['name'],
        date=x.get('date') or '',platform=x.get('platform') or '',total=x.get('eps') or 0,
        director=info.get('导演',''),studio=info.get('动画制作',''),
        genres=[t['name'] for t in x.get('tags',[]) if t['name'] in GENRES][:5],
        summary=re.sub(r'[\r\n]+','\n',(x.get('summary') or '').strip())[:5000],
        score=score.get('score') or 0,votes=score.get('total') or 0,rank=score.get('rank') or 0,
        updated=int(time.time()))

class Metadata:
    def __init__(self,lib):
        self.lib=lib
        self.active=''
        self.closed=threading.Event()
        self.queue=[]
        self.running=False
        self.last=''
        with lib.lock,lib.db:
            lib.db.execute("""create table if not exists metadata(
                series integer, season integer, data text, retry integer, error text,
                choices text, primary key(series,season))""")

    def read(self,s,n):
        r=self.lib.db.execute('select * from metadata where series=? and season=?',(s,n)).fetchone()
        return (json.loads(r['data']),r['retry'],r['error'],json.loads(r['choices'])) if r else ({},0,'',[])

    def save(self,s,n,data,error='',choices=None):
        with self.lib.lock,self.lib.db:
            retry=3600 if error and not choices else 86400*7
            self.lib.db.execute('insert or replace into metadata values(?,?,?,?,?,?)',
                (s,n,json.dumps(data),int(time.time())+retry,error,json.dumps(choices or [])))

        if data and data.get('id') and hasattr(self,'on_change'):self.on_change()

    def store(self,s,n,x,raw=None,locked=False):
        meta=details(x)
        meta["locked"]=locked
        key=f"{s}-bgm-{meta['id']}.jpg"
        dest=self.lib.home/'art'/key
        if raw is None:
            try:raw=download(x['images']['large'])
            except Exception:pass
        if raw and raw.startswith((b'\xff\xd8',b'\x89PNG',b'RIFF')):
            temp=dest.with_suffix('.part')
            temp.write_bytes(raw)
            os.replace(temp,dest)
        if dest.is_file():meta['poster']='/art/'+key+'?v='+str(meta['updated'])
        self.save(s,n,meta,'' if dest.is_file() else '海报暂不可用，已保留本地封面')

    def view(self):
        lib=self.lib
        with lib.lock:
            v=lib.view()
            for show in v['shows']:
                show['seasons']={}
                for n in sorted({e['season'] for e in show['eps']}):
                    data,_,err,hints=self.read(show['id'],n)
                    if n:show['seasons'][n]=dict(data,error=err,choices=hints)
                if not show['seasons']:show['seasons'][0]={}
                if len(show['seasons'])==1 and 1 in show['seasons']:
                    m=show['seasons'][1]
                    m['seasonHint']=(split_season(m.get('name',''))[1] or split_season(m.get('original',''))[1]
                                     or (0 if m.get('id') else split_season(clean_title(show['title']))[1]))
                show['meta']=show['seasons'].get(1) or next(iter(show['seasons'].values()))
                show['localTitle']=show['title']
                if show['meta'].get('id') or '[' in show['title'] or '【' in show['title']:
                    show['title']=show['meta'].get('name') or clean_title(show['title'])
                show['poster']=show['meta'].get('poster') or show.get('poster')
            v['sync']=dict(enabled=lib.pref('online','1')=='1',active=self.active,waiting=len(self.queue),last=self.last)
            return v

    def request(self,s=0,n=0,subject=0,force=False):
        lib=self.lib
        with lib.lock:
            if not force and lib.pref('online','1')!='1':return
            groups={}
            for i in lib.query():
                if s and (s,n)!=(i['series'],i['season']):continue
                k=i['series'],i['season']
                if not s and (i['season']==0 or EXTRA.match(i['title'])):continue
                if k not in groups or (not groups[k]['ep'] and i['ep']):groups[k]=i
            for k,i in sorted(groups.items(), key=lambda x: not bool(re.search('[一-龥]',clean_title(x[1]['title'])))):
                data,retry,err,_=self.read(*k)
                if not force and retry>time.time() and (not data.get('poster') or (lib.home/data['poster'].split('?')[0].lstrip('/')).is_file()):continue
                if s and subject:self.queue[:]=[t for t in self.queue if t[:2]!=k]
                elif any(t[:2]==k for t in self.queue):continue
                current=data.get('id',0)
                if s and not subject and any(t[:2]==k and t[3].get('_pin') for t in self.queue):continue
                job=(*k,subject or current,dict(i,_pin=bool(subject)),force)
                if s and force:self.queue.insert(0,job)
                else:self.queue.append(job)
            if not self.running and self.queue:
                self.running=True
                threading.Thread(target=self.work,daemon=True).start()

    def work(self):
        lib=self.lib
        while not self.closed.is_set():
            with lib.lock:
                if not self.queue:
                    self.running=False
                    self.active=''
                    return
                s,n,bid,item,force=self.queue.pop(0)
                self.active=clean_title(item['title'])
                old,_,_,_=self.read(s,n)
                if not item.get('_pin') and old.get('locked'):bid=old['id']
                if not force and lib.pref('online','1')!='1':continue
            try:
                art=lib.home/'art'/f'{s}-fanart.jpg'
                if not art.is_file():
                    try:extract(lib.file(item),art)
                    except Exception:pass
                if not bid:
                    bid,hints=find(item['title'],n,item['year'])
                    if not bid:
                        self.save(s,n,old,'未找到可靠匹配，请手动关联 Bangumi 条目',hints)
                        self.last='有待确认的番剧'
                        continue
                self.closed.wait(.45)
                x=json.loads(download('https://api.bgm.tv/v0/subjects/'+str(bid)))
                if x.get('id')!=bid or x.get('type')!=2:raise ValueError('条目不匹配')
                self.store(s,n,x,locked=item.get('_pin') or old.get('locked',False))
                self.last='已更新 · '+self.active
            except Exception:
                self.save(s,n,old,'更新失败，已保留原资料。请检查网络或条目 ID。')
                self.last='更新失败 · '+self.active
            finally:self.closed.wait(.55)



