import json,re,threading
from functools import lru_cache
from providers import fetch,norm

def translated(q):
    if not re.search('[a-zA-Z]',q):return []
    query='query($s:String){Page(perPage:4){media(type:ANIME,search:$s){title{native romaji english} synonyms}}}'
    try:
        rows=json.loads(fetch('https://graphql.anilist.co',dict(query=query,variables={'s':q})))['data']['Page']['media']
        return [r['title']['native'] for r in rows if r['title']['native'] and norm(q) in {norm(t) for t in [*r['title'].values(),*r['synonyms']]}][:2]
    except Exception:return []

images={}
@lru_cache(maxsize=128)
def preview(i):
    from metadata import download
    if i not in images:return None
    data=download(images[i])
    if data.startswith((b'\xff\xd8',b'\x89PNG',b'RIFF')) and len(data)<1200000:return data

def search(q):
    from metadata import download
    q=q.strip()
    if not 1<=len(q)<=150:raise ValueError('请输入番名或条目编号')
    direct=re.fullmatch(r'(?:https?://(?:bgm\.tv|bangumi\.tv|chii\.in)/subject/|#)([1-9]\d{0,8})/?',q)
    result={}
    def add(r):
        if r.get('type')!=2:return
        k=r['id']
        thumb=(r.get('images') or {}).get('common')
        if thumb:images[k]=thumb
        result[k]=dict(id=k,name=r.get('name_cn') or r['name'],original=r['name'],date=r.get('date') or '',eps=r.get('eps') or r.get('total_episodes'),platform=r.get('platform'),summary=(r.get('summary') or '').strip()[:350],poster='/preview/'+str(k) if thumb else '')
    if direct:
        add(json.loads(download('https://api.bgm.tv/v0/subjects/'+direct[1])))
    else:
        for key in dict.fromkeys([*translated(q),q]):
            try:
                rows=json.loads(download('https://api.bgm.tv/v0/search/subjects?limit=10',dict(keyword=key,filter=dict(type=[2]))))['data']
                for r in rows:add(r)
            except Exception:
                if not result:raise
    return list(result.values())[:16]

def batch(meta,items):
    if not isinstance(items,list) or not 1<=len(items)<=100:raise ValueError('每次可确认 1 到 100 季')
    with meta.lib.lock:
        available={(r['series'],r['season']) for r in meta.lib.query()}
        jobs={}
        for row in items:
            key=int(row['series']),int(row['season'])
            b=int(row['bid'])
            if key not in available or key in jobs or not 0<b<=999999999:raise ValueError('条目无效，请刷新')
            old=meta.read(*key)[0]
            if old.get('id',0)!=row.get('old',0):raise ValueError('原匹配已变化，请重新选择')
            jobs[key]=b
        for (s,n),b in reversed(list(jobs.items())):meta.request(s,n,b,True)
    return len(jobs)

