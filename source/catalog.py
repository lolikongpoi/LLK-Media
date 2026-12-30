"""LLK Media: local catalog and playback. Media directories are read-only."""
import os, re, sqlite3, subprocess, threading, time
from pathlib import Path
from grouping import grouped


TYPES={'.mp4','.mkv','.avi','.webm','.m4v','.mov','.ts','.wmv','.flv','.m2ts'}
SEASON=re.compile(r'^(?:Season[ ._-]*|S)(\d+)$|^第\s*(\d+)\s*季$',re.I)
def parse(rel):
    season=1
    parts=list(rel.parts[:-1])
    if parts and (m:=SEASON.match(parts[-1])):
        season=int(m[1] or m[2])
        parts.pop()
    name=rel.stem
    m=re.search(r'(?i)S(\d+)[ ._-]*E(\d+)',name)
    if m:
        season,ep=int(m[1]),int(m[2])
    else:
        m=re.search(r'(?i)(?:^| - |第|\[|EP?)(\d{1,3})(?=v\d+|集|话|話|]|[ ._-]|$)',name)
        ep=int(m[1]) if m else 0
    folder=parts[-1] if parts else (name[:m.start()].strip(' -_.') if m else '') or '未分组'
    year=re.search(r'\s*\((\d{4})\)$',folder)
    title=folder[:year.start()] if year else folder
    return title,year[1] if year else '',season,ep,Path(*parts)

def inside(root,file):
    try:
        resolved=file.resolve()
        return resolved.is_relative_to(root) and resolved==file and not file.is_symlink()
    except (RuntimeError,OSError):return False

class Catalog:
    def __init__(self,home):
        self.home=home
        (home/'art').mkdir(parents=True,exist_ok=True)
        self.lock=threading.RLock()
        self.db=sqlite3.connect(home/'media.db',check_same_thread=False)
        self.db.row_factory=sqlite3.Row
        self.db.executescript("""
        CREATE TABLE IF NOT EXISTS allocations(root integer,rel text collate nocase,series integer,season integer,ep integer,primary key(root,rel));
        CREATE TABLE IF NOT EXISTS roots(id INTEGER PRIMARY KEY,path TEXT UNIQUE COLLATE NOCASE);
        CREATE TABLE IF NOT EXISTS shows(id INTEGER PRIMARY KEY,title TEXT,year TEXT,liked INTEGER DEFAULT 0,UNIQUE(title,year));
        CREATE TABLE IF NOT EXISTS episodes(
          id INTEGER PRIMARY KEY AUTOINCREMENT,root INTEGER,rel TEXT COLLATE NOCASE,series INTEGER,
          season INTEGER,ep INTEGER,size INTEGER,mtime REAL,added REAL,watched INTEGER DEFAULT 0,
          played REAL DEFAULT 0,present INTEGER DEFAULT 1, UNIQUE(root,rel));
        CREATE TABLE IF NOT EXISTS prefs(k TEXT PRIMARY KEY,v TEXT);
        """)
        self.errors=[]
        self.player=self.pref('player',r'C:\Program Files\DAUM\PotPlayer\PotPlayerMini64.exe')
        self.scanning=False

    def pref(self,k,d=''):
        row=self.db.execute('select v from prefs where k=?',(k,)).fetchone()
        return row[0] if row else d

    def put(self,k,v):
        self.db.execute('insert or replace into prefs values (?,?)',(k,str(v)))

    def roots(self):
        return [dict(r) for r in self.db.execute('select * from roots order by id')]

    def add(self,path):
        path=path.resolve(strict=True)
        if not path.is_dir() or path==Path(path.anchor) or path.is_relative_to(self.home) or self.home.is_relative_to(path):
            raise ValueError('请选择单独的媒体文件夹')
        with self.lock,self.db:
            for item in self.roots():
                old=Path(item['path'])
                if path.is_relative_to(old) or old.is_relative_to(path):
                    raise ValueError('此目录与已添加的目录重叠')
            self.db.execute('insert into roots(path) values (?)',(str(path),))

    def remove(self,root_id):
        with self.lock,self.db:
            if self.scanning:raise ValueError('扫描中，请稍后移除')
            self.db.execute('delete from episodes where root=?',(root_id,))
            self.db.execute('delete from roots where id=?',(root_id,))

    def scan(self):
        with self.lock:
            if self.scanning:return
            self.scanning=True
            roots=self.roots()
        errors=[]
        try:
            for root in roots:
                folder=Path(root['path'])
                if not folder.is_dir():
                    errors.append('目录离线，保留上次索引 · '+str(folder))
                    continue
                records=[]
                artwork=set()
                def onerror(e):
                    errors.append('部分目录无法访问 · '+str(folder))
                for base,dirs,files in os.walk(folder,onerror=onerror):
                    dirs[:]=[d for d in dirs if not d.startswith(('.','$')) and inside(folder,Path(base,d))]
                    for name in files:
                        f=Path(base,name)
                        if name.startswith('.') or f.suffix.lower() not in TYPES or not inside(folder,f):continue
                        try:st=f.stat()
                        except OSError:continue
                        if not st.st_size:continue
                        rel=f.relative_to(folder)
                        records.append((rel,st,grouped(rel,parse)))
                with self.lock,self.db:
                    self.db.execute('update episodes set present=0 where root=?',(root['id'],))
                    overrides={r[0].casefold():tuple(r)[1:] for r in self.db.execute('select rel,series,season,ep from allocations where root=?',(root['id'],))}
                    for rel,st,(title,year,s,e,sub) in records:
                        self.db.execute('insert or ignore into shows(title,year) values(?,?)',(title,year))
                        sid=self.db.execute('select id from shows where title=? and year=?',(title,year)).fetchone()[0]
                        sid,s,e=overrides.get(str(rel).casefold(),(sid,s,e))
                        self.db.execute("""insert into episodes(root,rel,series,season,ep,size,mtime,added)
                        values(?,?,?,?,?,?,?,?) on conflict(root,rel) do update set
                        size=excluded.size,mtime=excluded.mtime,present=1,ep=excluded.ep,season=excluded.season,series=excluded.series""",
                        (root['id'],str(rel),sid,s,e,st.st_size,st.st_mtime,min(time.time(),st.st_ctime)))
                        if sid in artwork:continue
                        artwork.add(sid)
                        for tag in ('poster','fanart'):
                            dest=self.home/'art'/f'{sid}-{tag}.jpg'
                            if dest.exists():continue
                            for ext in ('.jpg','.jpeg','.png','.webp'):
                                src=folder/sub/(tag+ext)
                                if inside(folder,src) and src.is_file() and src.stat().st_size<16_000_000:
                                    try:dest.write_bytes(src.read_bytes())
                                    except OSError:pass
                                    break
                    self.put('scanned',int(time.time()))
            self.errors=list(dict.fromkeys(errors))
        finally:
            with self.lock:self.scanning=False

    def file(self,item):
        folder=Path(item['path'])
        f=folder/item['rel']
        try:
            if (inside(folder,f) and f.suffix.lower() in TYPES and f.is_file()
                and f.stat().st_size==item['size'] and time.time()-f.stat().st_mtime>30):return f
        except OSError:pass
        return None

    def query(self):
        return self.db.execute("""select e.*,r.path,s.title,s.year,s.liked from episodes e
          join roots r on r.id=e.root join shows s on s.id=e.series where present=1
          order by e.series,season,ep,rel""").fetchall()

    def view(self):
        with self.lock:
            shows={}
            files=set(os.listdir(self.home/'art'))
            for i in self.query():
                sid=i['series']
                if sid not in shows:
                    shows[sid]=dict(id=sid,title=i['title'],year=i['year'],liked=i['liked'],eps=[])
                    for kind in ('poster','fanart'):
                        a=f'{sid}-{kind}.jpg'
                        if a in files:shows[sid][kind]='/art/'+a
                e={k:i[k] for k in ('id','ep','season','watched','added','played','size')}
                e.update(name=Path(i['rel']).name,ready=time.time()-i['mtime']>30)
                thumb=str(i['id'])+'.jpg'
                if thumb in files:e['thumb']='/art/'+thumb
                shows[sid]['eps'].append(e)
            return dict(shows=list(shows.values()),roots=self.roots(),scanned=int(self.pref('scanned',0)),
                player=self.player,scanning=self.scanning,errors=self.errors)

    def action(self,op,index,value):
        with self.lock,self.db:
            if op=='like':
                self.db.execute('update shows set liked=? where id=?',(int(value),index))
                return
            if op=='seen':
                self.db.execute('update episodes set watched=? where id=?',(int(value),index))
                return
            if op=='season':
                self.db.execute('update episodes set watched=? where series=? and season=? and present=1',
                    (int(value['seen']),index,int(value['season'])))
                return
            if op!='play':raise ValueError('操作不支持')
            row=next((i for i in self.query() if i['id']==index),None)
            path=self.file(row) if row else None
            if not path:raise ValueError('文件已移动或正在写入，请重新扫描')
            exe=Path(self.player)
            if not exe.is_file() or exe.suffix.lower()!='.exe':raise ValueError('请在设置中选择本地播放器')
            subprocess.Popen([str(exe),str(path)],cwd=exe.parent)
            self.db.execute('update episodes set played=? where id=?',(time.time(),index))


