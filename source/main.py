import sys,os,time,json,secrets,re,threading,webbrowser,subprocess,queue,ctypes
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.request import build_opener,ProxyHandler
from catalog import Catalog
from metadata import Metadata
import matching,shelves,thumbs,explorer
from series import Smart
from ratings import Ratings
from bridge import import_covers

ASSETS=Path(__file__).resolve().parent/'web'
BASE=Path(sys.executable if getattr(sys,'frozen',False) else __file__).resolve().parent
HOME=BASE/'local'
PORT=17894
TEST='--test' in sys.argv and not getattr(sys,'frozen',False)
if TEST:
    HOME=Path(sys.argv[sys.argv.index('--test')+1]).resolve()
    PORT=17895
HOST=f'127.0.0.1:{PORT}'
URL='http://'+HOST
TOKEN=secrets.token_urlsafe(24)
stopping=threading.Event()
dialogs=queue.Queue()

def launch():
    if '--silent' in sys.argv:return
    for var,rel in [('ProgramFiles(x86)','Microsoft/Edge/Application/msedge.exe'),('ProgramFiles','Google/Chrome/Application/chrome.exe')]:
        browser=Path(os.getenv(var,'C:/Program Files'))/rel
        if browser.is_file():
            try:
                subprocess.Popen([str(browser),'--app='+URL+'/', '--window-size=1440,920'])
                return
            except OSError:pass
    webbrowser.open(URL)

def pick(kind):
    import tkinter as tk
    from tkinter import filedialog
    win=tk.Tk()
    win.withdraw()
    win.attributes('-topmost',True)
    try:
        if kind=='folder':
            selected=filedialog.askdirectory(parent=win,mustexist=True,title='选择媒体库目录')
            if selected:
                lib.add(Path(selected))
                lib.scan()
                smart.event.set();meta.request()
        else:
            selected=filedialog.askopenfilename(parent=win,title='选择本机播放器',filetypes=[('播放器程序','*.exe')])
            if selected:
                exe=Path(selected).resolve(strict=True)
                if exe.suffix.lower()!='.exe':raise ValueError('请选择播放器程序')
                with lib.lock,lib.db:
                    lib.put('player',exe)
                    lib.player=str(exe)
        return bool(selected)
    finally:win.destroy()

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def send(self,body,kind='application/json',code=200):
        if isinstance(body,dict):body=json.dumps(body).encode()
        self.send_response(code)
        self.send_header('Content-Type',kind)
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','private, max-age=600' if kind.startswith('image/') else 'no-store')
        self.send_header('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Cross-Origin-Resource-Policy','same-origin')
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.headers.get('Host')!=HOST:return self.send_error(403)
        if self.path=='/health':return self.send({'app':'LLK Media','version':'1.5.0'})
        if self.path=='/library':
            with lib.lock:
                revision=str((lib.db.total_changes,lib.scanning,len(meta.queue),meta.active,len(ratings.jobs),ratings.active,lib.errors,smart.busy,smart.status))
                if self.headers.get('X-LLK')==TOKEN and self.headers.get('X-Version')==str(hash(revision)):
                    return self.send({},code=200)
                data=dict(ratings.attach(meta.view()),token=TOKEN,rev=str(hash(revision)),shelves=shelves.read(lib.db),smart=dict(smart.status,busy=smart.busy))
            return self.send(data)
        if re.fullmatch(r'/preview/[0-9]{1,9}',self.path):
            try:raw=matching.preview(int(self.path.split('/')[-1]))
            except Exception:raw=None
            if not raw:return self.send_error(404)
            return self.send(raw,'image/png' if raw.startswith(b'\x89PNG') else 'image/webp' if raw.startswith(b'RIFF') else 'image/jpeg')
        static={'/':('index.html','text/html; charset=utf-8'),'/ui.css':('ui.css','text/css'),
                '/ui.js':('ui.js','text/javascript; charset=utf-8'),'/logo.svg':('logo.svg','image/svg+xml')}
        if self.path in static:
            name,kind=static[self.path]
            return self.send((ASSETS/name).read_bytes(),kind)
        path=self.path.partition('?')[0]
        if re.fullmatch(r'/thumb/\d+(-(poster|fanart|bgm-\d+))?\.jpg',path):
            f=HOME/'art'/path.split('/')[-1]
            if f.is_file() and f.resolve()==f:
                try:return self.send(thumbs.thumbnail(f,f.stat().st_mtime_ns),'image/jpeg')
                except OSError:return self.send_error(404)
            return self.send_error(404)
        if re.fullmatch(r'/art/\d+(-(poster|fanart|bgm-\d+))?\.jpg',path):
            file=HOME/path[1:]
            if file.is_file() and file.resolve()==file:
                raw=file.read_bytes()
                mime='image/png' if raw.startswith(b'\x89PNG') else ('image/webp' if raw.startswith(b'RIFF') else 'image/jpeg')
                return self.send(raw,mime)
        return self.send_error(404)

    def do_POST(self):
        if (self.headers.get('Host')!=HOST or self.headers.get('Origin')!=URL or
            self.headers.get('X-LLK')!=TOKEN or self.path!='/action'):
            return self.send_error(403)
        try:
            length=int(self.headers.get('Content-Length','0'))
            if not 0<length<65536:return self.send_error(400)
            req=json.loads(self.rfile.read(length))
            op=req['op']
            index=int(req.get('id',0))
            if op in ('reveal','openDir'):
                if TEST:return self.send_error(403)
                explorer.locate(lib,index,op=='openDir')
                return self.send(dict(ok=True))
            if op in ('autoSeries','analyse','joinSeries','skipSeries','resetSeries'):
                made=smart.action(op,req.get('value'))
                return self.send(dict(ok=True,count=len(made or [])))
            if op in ('shelf','unshelf'):
                if op=='shelf' and not isinstance(req.get('value'),dict):raise ValueError('无效合集')
                with lib.lock,lib.db:
                    index=smart.manual(index,None if op=='unshelf' else req.get('value'))
                return self.send(dict(ok=True,id=index))
            if op=='lookup':
                try:return self.send({'rows':matching.search(str(req['value']))})
                except Exception:raise ValueError('没有找到可用资料，请核对关键词或网络')
            if op=='batch':return self.send({'count':matching.batch(meta,req['value'])})
            if op in ('scores','review','unrate','hide_scores'):
                ratings.action(op,index,req.get('value'))
            elif op=='scan':
                lib.scan()
                smart.event.set();meta.request()
            elif op=='online':
                with lib.lock,lib.db:lib.put('online',int(bool(req.get('value'))))
                smart.event.set();meta.request()
            elif op=='sync':
                value=req.get('value') or {}
                n=int(value.get('season',0))
                subject=int(value.get('subject',0))
                if not (0<=subject<=999999999 and 0<=n<=9999) or (subject and not index):
                    raise ValueError('无效条目')
                meta.request(index,n,subject,True)
            elif op=='covers':return self.send({'count':import_covers(lib)})
            elif op=='remove':lib.remove(index);smart.event.set()
            elif op in ['folder','player']:
                if TEST:return self.send_error(403)
                result=queue.Queue()
                dialogs.put((op,result))
                value=result.get(timeout=600)
                if isinstance(value,Exception):raise value
                if not value:return self.send({'cancel':True})
            elif op=='stop':
                self.send({'ok':True})
                stopping.set()
                return
            elif TEST and op=='play':return self.send_error(403)
            else:lib.action(op,index,req.get('value',False))
            self.send({'ok':True})
        except ValueError as exc:self.send({'error':str(exc)},code=400)
        except Exception:self.send({'error':'操作未完成，请检查文件、路径和程序权限'},code=500)

def background():
    while not stopping.is_set():
        try:
            lib.scan()
            smart.event.set();meta.request()
        except Exception:lib.errors=['自动扫描失败，请检查媒体目录']
        stopping.wait(180)

def main():
    global lib,meta,ratings,smart
    try:server=ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
    except OSError:
        with build_opener(ProxyHandler({})).open(URL+'/health',timeout=3) as r:
            if json.load(r).get('app')!='LLK Media':raise RuntimeError('端口被其他应用占用')
        launch()
        return
    lib=Catalog(HOME)
    shelves.init(lib.db)
    meta=Metadata(lib)
    ratings=Ratings(lib,meta.closed)
    smart=Smart(lib,meta.closed)
    meta.on_change=smart.event.set
    with lib.lock,lib.db:smart.refresh()
    threading.Thread(target=smart.run,daemon=True).start()
    smart.event.set()
    if not TEST:threading.Thread(target=ratings.run,daemon=True).start()
    threading.Thread(target=server.serve_forever,daemon=True).start()
    threading.Thread(target=background,daemon=True).start()
    launch()
    while not stopping.is_set():
        try:kind,result=dialogs.get(timeout=.35)
        except queue.Empty:continue
        try:result.put(pick(kind))
        except Exception as exc:result.put(exc)
    meta.closed.set()
    smart.event.set()
    server.shutdown()
    server.server_close()
    with lib.lock:
        if not meta.running and not lib.scanning and not ratings.active and not smart.busy:lib.db.close()

if __name__=='__main__':
    try:main()
    except Exception as exc:
        if '--silent' in sys.argv:raise
        ctypes.windll.user32.MessageBoxW(None,'启动失败，请检查本地目录权限和端口。\n'+str(exc),'LLK Media',16)

