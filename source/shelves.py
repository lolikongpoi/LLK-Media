"""Ordered collections reference local seasons, never move or merge episodes."""
import json

def init(db):
    db.execute('CREATE TABLE IF NOT EXISTS shelves(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL UNIQUE,items TEXT NOT NULL)')

def read(db):
    return [dict(id=i,name=name,items=json.loads(items)) for i,name,items in db.execute('select * from shelves order by id')]

def save(db,i,v):
    if not isinstance(v,dict):raise ValueError('合集参数无效')
    name=str(v.get('name','')).strip()
    if not name or len(name)>64:raise ValueError('合集名称需为 1–64 个字符')
    if db.execute('select 1 from shelves where name=? and id<>?',(name,i)).fetchone():raise ValueError('已有同名合集')
    if i and not db.execute('select 1 from shelves where id=?',(i,)).fetchone():raise ValueError('合集不存在')
    items=v.get('items')
    if not isinstance(items,list) or not 1<=len(items)<=500:raise ValueError('每个合集可包含 1–500 项')
    valid=set(tuple(r) for r in db.execute('select distinct series,season from episodes'))
    keys=set()
    for item in items:
        if not isinstance(item,list) or len(item)!=3:raise ValueError('条目格式无效')
        s,n,kind=item
        if type(s)!=int or type(n)!=int or (s,n) not in valid or (s,n) in keys:raise ValueError('条目重复或不在库中')
        if kind not in ('正篇','剧场版','外传','OVA','特别篇','其他版本','其他'):raise ValueError('未知类型')
        keys.add((s,n))
    payload=json.dumps(items,ensure_ascii=False)
    if i:
        db.execute('update shelves set name=?,items=? where id=?',(name,payload,i))
        return i
    return db.execute('insert into shelves(name,items) values(?,?)',(name,payload)).lastrowid

