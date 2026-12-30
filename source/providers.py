"""Read public aggregate scores only. No account, cookie or local file data."""
import json,re,unicodedata,html,time
from urllib.request import Request,urlopen
from urllib.error import HTTPError

def fetch(url,payload=None):
    req=Request(url,data=json.dumps(payload).encode() if payload else None,
        headers={'User-Agent':'LLKMedia/1.2 (local anime library)','Content-Type':'application/json','Accept':'application/json' if payload else 'text/html, application/json'})
    with urlopen(req,timeout=10) as r:
        return r.read(3000000).decode('utf8','replace')

def norm(s):
    return re.sub(r'[\W_]+','',unicodedata.normalize('NFKC',s or '').casefold())

def ani(m,aid=None):
    arg='id:$id' if aid else 'search:$title'
    query='query('+('$id:Int' if aid else '$title:String')+'){Page(perPage:8){media(type:ANIME,'+arg+'){id idMal title{native} synonyms averageScore startDate{year month} stats{scoreDistribution{score amount}}}}}'
    rows=json.loads(fetch('https://graphql.anilist.co',dict(query=query,variables={'id':aid} if aid else {'title':m['original']})))['data']['Page']['media']
    if not aid:
        year=m['date'][:4]
        rows=[r for r in rows if year and str(r['startDate']['year'])==year and norm(m['original']) in [norm(x) for x in [r['title']['native'],*(r.get('synonyms') or [])]]]
    if len(rows)!=1:return {}
    r=rows[0]
    bins={x['score']:x['amount'] for x in r['stats']['scoreDistribution']}
    return dict(aid=r['id'],mid=r['idMal'],native=r['title']['native'],ani=r['averageScore'],bins=[bins.get(i*10,0) for i in range(1,11)])

def public_score(site,i):
    url={'mal':'https://myanimelist.net/anime/','douban':'https://movie.douban.com/subject/'}[site]+str(int(i))+'/'
    page=fetch(url)
    for raw in re.findall(r'<script[^>]+application/ld\+json[^>]*>(.*?)</script>',page,re.I|re.S):
        try:
            obj=json.loads(raw.strip(),strict=False)
            rating=obj['aggregateRating']
            score=float(rating['ratingValue'])
            votes=int(str(rating.get('ratingCount') or 0).replace(',',''))
            if 0<score<=10:return {site:score,site+'Votes':votes,site+'Name':html.unescape(obj.get('name',''))}
        except (KeyError,ValueError,TypeError):pass
    if site=='mal':
        fields=re.findall(r'itemprop="(ratingValue|ratingCount)"[^>]*>([\d.,]+)<',page)
        values=dict(fields)
        if values.get('ratingValue') and 0<float(values['ratingValue'])<=10:
            return dict(mal=float(values['ratingValue']),malVotes=int(values.get('ratingCount','0').replace(',','')))
    raise ValueError('暂无公开评分')

def bgm_bins(i):
    scores=json.loads(fetch('https://api.bgm.tv/v0/subjects/'+str(int(i))))['rating']['count']
    return [scores.get(str(j),0) for j in range(1,11)]


