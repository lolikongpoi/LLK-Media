"""Explicit, one-way cover import. The local library never needs this service."""
import re,json
from urllib.request import build_opener,ProxyHandler,HTTPRedirectHandler

class LocalOnly(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None

def import_covers(lib):
    http=build_opener(ProxyHandler({}),LocalOnly())
    def read(path):
        with http.open('http://127.0.0.1:17892/'+path,timeout=12) as r:
            return r.read(16_000_000)
    try:items=json.loads(read('list'))
    except Exception:raise ValueError('旧播放页暂不可用，本地媒体库仍可正常使用')
    covers={}
    for x in items:
        src=x.get('poster') or ''
        if re.fullmatch(r'posters/[\w-]+\.jpg',src):
            covers[(x['title'],x['season'])]=src
    count=0
    for show in lib.view()['shows']:
        if show.get('poster'):continue
        src=next((covers.get((show['title'],ep['season'])) for ep in show['eps']
                  if (show['title'],ep['season']) in covers),None)
        if not src:continue
        blob=read(src)
        if not blob.startswith((b'\xff\xd8',b'\x89PNG',b'RIFF')):continue
        path=lib.home/'art'/('%s-poster.jpg'%show['id'])
        with lib.lock:
            if not path.exists():
                path.write_bytes(blob)
                count+=1
    return count
