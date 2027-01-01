"""Maintain ordered shelves. Only the shelf and smart-series tables are writable here."""
from collections import defaultdict
from itertools import combinations
import json,re,threading,time
import shelves
from metadata import download,clean_title,norm
from season_names import split_season

DIRECT={'续集','前传','番外篇','主线故事','总集篇','全集','外传'}
LOOSE={'衍生','相同世界观','不同演绎','重制版'}
BRANCH={'衍生','番外篇','外传'}

def fetch(bid):
    rows=json.loads(download(f'https://api.bgm.tv/v0/subjects/{int(bid)}/subjects'))
    if not isinstance(rows,list):raise ValueError('关联条目不可用')
    return [dict(id=int(r['id']),relation=r['relation']) for r in rows if r.get('type')==2]

def kind(row):
    text=row['name']+' '+row['platform']
    for pattern,k in [('剧场版|劇場版|Movie|电影','剧场版'),(r'\bOV[AD]\b','OVA'),
                      ('特别篇|特別篇|总集篇|総集編|TV Special','特别篇'),('外传|外伝|番外','外传')]:
        if re.search(pattern,text,re.I):return k
    return '正篇'

def read_titles(db):
    titles={}
    for i,n,t,y,d in db.execute("""select e.series,e.season,s.title,s.year,m.data
        from (select distinct series,season from episodes where present=1 and season>0) e
        join shows s on s.id=e.series left join metadata m using(series,season)
        order by e.series,e.season"""):
        m=json.loads(d or '{}') or {}
        name=m.get('name') or clean_title(t)
        base,num=split_season(name)
        jp,jnum=split_season(m.get('original',''))
        _,local=split_season(clean_title(t))
        titles[i,n]=dict(name=name,base=base,num=num or jnum or local or n,
            roots={norm(x) for x in (base,jp) if len(norm(x))>=3},
            bid=m.get('id') or 0,date=m.get('date') or y or '',platform=m.get('platform',''))
    return titles

def analyse(rows,links):
    ids,roots,byshow=defaultdict(list),defaultdict(list),defaultdict(list)
    for key,r in rows.items():
        if r['bid']:ids[r['bid']].append(key)
        for root in r['roots']:roots[root].append(key)
        byshow[key[0]].append(key)
    edges=defaultdict(set)
    for bid,keys in ids.items():
        for link in links.get(bid,[]):
            rel=link['relation']
            if rel not in DIRECT|LOOSE:continue
            for a in keys:
                for b in ids.get(link['id'],()):
                    if a==b:continue
                    edges[tuple(sorted((a,b)))].add(rel)
                    if rel in BRANCH:rows[b]['branch']=True
                    if rel=='主线故事':rows[a]['branch']=True
    for bucket in (roots,byshow,ids):
        for keys in bucket.values():
            for pair in combinations(keys,2):edges[pair]
    for (a,b),rels in edges.items():
        x,y=rows[a],rows[b]
        match=x['roots']&y['roots']
        if x['bid'] and x['bid']==y['bid']:
            yield a,b,False,'相同的 Bangumi 条目，可能是不同版本'
        elif rels & DIRECT or ('衍生' in rels and match):
            yield a,b,True,'Bangumi · '+' / '.join(sorted(rels))
        elif rels:
            yield a,b,False,'Bangumi · '+' / '.join(sorted(rels))
        elif (match or (a[0]==b[0] and not (x['bid'] and y['bid']))) and x['num']!=y['num']:
            yield a,b,True,'同名系列 · 季数不同'
        elif match or a[0]==b[0]:
            yield a,b,False,'标题相同或来自同一目录，需确认季数'

def pair_id(a,b):
    return '%d.%d/%d.%d'%(*a,*b)

def order(rows,k):
    r=rows[k]
    return (r['date'] or '9999',r['num'],k)

class Smart:
    def __init__(self,lib,closed):
        self.lib,self.db,self.closed=lib,lib.db,closed
        self.event=threading.Event()
        self.status={}
        self.busy=False
        self.db.executescript("""
          create table if not exists series_links(bid integer primary key, data text, retry integer);
          create table if not exists series_skip(pair text primary key);
          create table if not exists series_hold(s integer,n integer,primary key(s,n));
          create table if not exists series_auto(g integer,s integer,n integer,bid integer,reason text,primary key(g,s,n));
        """)
    def enabled(self):return self.lib.pref('smart','1')=='1'
    def online(self):return self.lib.pref('online','1')=='1'

    def remember(self,bid,data):
        self.db.execute('insert or replace into series_links values(?,?,?)',
                        (bid,json.dumps(data),int(time.time())+30*86400))

    def manual(self,i,value):
        old=next((g for g in shelves.read(self.db) if g['id']==i),None)
        if value is None:
            if not old:raise ValueError('合集不存在')
            self.db.execute('delete from shelves where id=?',(i,))
            new=set()
        else:
            i=shelves.save(self.db,i,value)
            new={tuple(x[:2]) for x in value['items']}
        previous={tuple(x[:2]) for x in old['items']} if old else set()
        self.db.executemany('insert or ignore into series_hold values(?,?)',previous-new)
        self.db.executemany('delete from series_hold where s=? and n=?',new-previous)
        self.db.execute('delete from series_auto where g=?',(i,))
        self.refresh()
        return i

    def combine(self,rows,part,group,why,groups):
        items=group['items'][:] if group else []
        known={tuple(x[:2]) for x in items}
        additions=sorted(part-known,key=lambda k:order(rows,k))
        if not additions:return
        if group:name=group['name']
        else:
            first=next((k for k in additions if not rows[k].get('branch') and kind(rows[k])=='正篇'),additions[0])
            name=rows[first]['base'][:64].strip()
        bids={rows[k]['bid'] for k in known if k in rows}
        for k in additions:
            r=rows[k]
            label=kind(r)
            if label=='正篇' and r.get('branch'):label='外传'
            if r['bid'] and r['bid'] in bids:label='其他版本'
            items.append([*k,label])
            bids.add(r['bid'])
        if group and known<=rows.keys():
            auto=self.db.execute('select count(*) from series_auto where g=?',(group['id'],)).fetchone()[0]
            if auto==len(known):items.sort(key=lambda x:order(rows,tuple(x[:2])))
        i=shelves.save(self.db,group['id'] if group else 0,dict(name=name,items=items))
        for k in additions:
            self.db.execute('insert or replace into series_auto values(?,?,?,?,?)',(i,*k,rows[k]['bid'],why))
        if group:group['items']=items
        else:groups[i]=dict(id=i,name=name,items=items)
        return i

    def refresh(self,force=False,accept=''):
        # Caller holds the catalog lock and transaction. No network I/O inside.
        rows=read_titles(self.db)
        groups={g['id']:g for g in shelves.read(self.db)}
        ids={r['bid'] for r in rows.values() if r['bid']}
        cache={i:json.loads(d) for i,d in self.db.execute('select bid,data from series_links where data is not null') if i in ids}
        ignored={r[0] for r in self.db.execute('select pair from series_skip')}
        held={tuple(r) for r in self.db.execute('select s,n from series_hold')}
        owners=defaultdict(set)
        for i,g in groups.items():
            for s,n,_ in g['items']:owners[s,n].add(i)
        changed=set()
        for i,s,n,bid in list(self.db.execute('select g,s,n,bid from series_auto')):
            if (s,n) in rows and not bid and rows[s,n]['bid']:
                self.db.execute('update series_auto set bid=? where g=? and s=? and n=?',(rows[s,n]['bid'],i,s,n))
            if (s,n) in rows and bid and rows[s,n]['bid']!=bid:changed.add((s,n))
        edges=list(analyse(rows,cache))
        graph=defaultdict(set)
        excluded=held|changed
        duplicates={a for a,b,strong,why in edges if rows[a]['bid'] and rows[a]['bid']==rows[b]['bid']}
        duplicates.update(b for a,b,strong,why in edges if rows[a]['bid'] and rows[a]['bid']==rows[b]['bid'])
        excluded.update(k for k in duplicates if not owners[k])
        for a,b,strong,why in edges:
            if not strong or {a,b}&excluded or pair_id(a,b) in ignored:continue
            graph[a].add(b)
            graph[b].add(a)
        visited=set()
        made=[]
        if (self.enabled() or force) and not accept:
            for start in graph:
                if start in visited:continue
                pending=[start]
                part=set()
                while pending:
                    key=pending.pop()
                    if key in part:continue
                    part.add(key)
                    pending.extend(graph[key]-part)
                visited.update(part)
                dest=set().union(*(owners[k] for k in part))
                if len(dest)>1 or all(owners[k] for k in part):continue
                if any(a in part and b in part and pair_id(a,b) in ignored for a,b,_,_ in edges):continue
                g=groups[next(iter(dest))] if dest else None
                reasons={w for a,b,strong,w in edges if strong and a in part and b in part}
                try:i=self.combine(rows,part,g,'；'.join(sorted(reasons)),groups)
                except ValueError:continue
                made.append(i)
                for key in part:owners[key].add(i)
        choices=[]
        for a,b,strong,why in sorted(edges):
            pair=pair_id(a,b)
            if owners[a]&owners[b] or {a,b}&held or pair in ignored:continue
            dest=owners[a]|owners[b]
            conflict=len(dest)>1 or bool({a,b}&changed)
            if {a,b}&duplicates and strong:why+=' · 存在多个本地版本'
            if conflict:why+=' · 请手动核对归属'
            if accept==pair:
                if conflict:raise ValueError('请在编辑合集中核对归属')
                g=groups[next(iter(dest))] if dest else None
                self.combine(rows,{a,b},g,why,groups)
                return self.refresh()
            choices.append(dict(pair=pair,titles=[rows[k]['name'] for k in (a,b)],reason=why,
                                keys=[a,b],targets=sorted(dest),conflict=conflict))
        if accept:raise ValueError('建议已变更，请刷新后重试')
        auto=defaultdict(set)
        for g,why in self.db.execute('select g,reason from series_auto'):auto[g].add(why)
        self.status=dict(total=len(rows),cached=len(cache),subjects=len(ids),enabled=self.enabled(),
            online=self.online(),choices=choices,held=len(held),ignored=len(ignored),
            auto={i:'；'.join(sorted(w)) for i,w in auto.items()},
            changed=sorted(set().union(*(owners[k] for k in changed))) if changed else [])
        return made

    def action(self,op,value):
        with self.lib.lock,self.db:
            if op=='autoSeries':self.lib.put('smart',int(bool(value)))
            elif op in ('joinSeries','skipSeries'):
                if not any(c['pair']==value for c in self.status['choices']):raise ValueError('建议已变更，请刷新')
                if op=='joinSeries':return self.refresh(accept=value)
                self.db.execute('insert or ignore into series_skip values(?)',(value,))
            elif op=='resetSeries':
                self.db.execute('delete from series_hold')
                self.db.execute('delete from series_skip')
            if op=='analyse' and self.enabled() and self.online():
                self.db.execute('delete from series_links where data is null')
            made=self.refresh(force=op=='analyse')
        self.event.set()
        return made

    def run(self):
        while not self.closed.is_set():
            self.event.wait(180)
            if self.closed.is_set():break
            self.event.clear()
            try:
                with self.lib.lock,self.db:
                    self.refresh()
                    if not (self.online() and self.enabled()):continue
                    ids={r['bid'] for r in read_titles(self.db).values() if r['bid']}
                    due=ids-{i for i,t in self.db.execute('select bid,retry from series_links') if t>time.time()}
                    self.busy=bool(due)
                for idx,bid in enumerate(sorted(due)):
                    if self.event.is_set() or self.closed.is_set():break
                    try:data=fetch(bid)
                    except Exception as exc:
                        if self.closed.is_set():return
                        with self.lib.lock,self.db:
                            self.db.execute("""insert into series_links values(?,null,?)
                                on conflict(bid) do update set retry=excluded.retry""",(bid,int(time.time())+3600))
                        if getattr(exc,'code',0)==429:
                            self.event.wait(90)
                            break
                        continue
                    with self.lib.lock,self.db:
                        self.remember(bid,data)
                        if idx%10==0 or any(x['id'] in ids for x in data):self.refresh()
                    if self.closed.wait(.7):return
                with self.lib.lock,self.db:self.refresh()
            except Exception:
                with self.lib.lock:self.status['error']='分析未完成，请重新分析或检查本地数据库。'
            finally:self.busy=False
