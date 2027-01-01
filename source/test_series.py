"""Offline regression tests. No library, remote API, or player required."""
import unittest,tempfile,threading,ctypes,json,os
from pathlib import Path
from unittest.mock import patch
from catalog import Catalog
from metadata import Metadata,clean_title,find
from season_names import split_season
from series import Smart
import explorer,shelves

class Tests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.home=Path(self.tmp.name).resolve()
        self.lib=Catalog(self.home)
        self.db=self.lib.db
        self.addCleanup(self.db.close)
        self.meta=Metadata(self.lib)
        shelves.init(self.db)
        self.smart=Smart(self.lib,self.meta.closed)
        self.meta.on_change=self.smart.event.set
        self.db.execute('insert into roots values(1,?)',(str(self.home),))
        self.lib.put('online',0)
    def add(self,i,name,bid=0,n=1):
        self.db.execute('insert or ignore into shows(id,title,year) values(?,?,?)',(i,name,''))
        self.db.execute('insert into episodes(root,rel,series,season) values(1,?,?,?)',(f'{i}.{n}.mkv',i,n))
        if bid:self.meta.save(i,n,dict(id=bid,name=name,locked=True))
    def groups(self):return shelves.read(self.db)
    def test_formats(self):
        for marker in ['2nd Season','Season 2','S02','第二季','第2期','第２期']:
            self.assertEqual(split_season(clean_title('[LoliHouse] XYZ '+marker+' [01-12]')),('XYZ',2))
        self.assertEqual(split_season('剧情 第十二季'),('剧情',12))
        self.assertEqual(split_season('86'),('86',0))
        with patch('metadata.translated',return_value=[]),patch('metadata.download',return_value=json.dumps(
          dict(data=[dict(id=8,name='ABC',platform='TV'),dict(id=9,name='ABC 第2期',platform='TV')])).encode()):
            self.assertEqual(find('ABC 2nd Season',1,'')[0],9)
    def test_manual_match_callback(self):
        self.add(1,'原片',101);self.add(2,'unrelated')
        self.smart.remember(101,[dict(id=102,relation='续集')])
        self.smart.event.clear()
        self.meta.save(2,1,dict(name='片名变化',id=102,locked=True))
        self.assertTrue(self.smart.event.is_set())
        self.assertEqual(self.smart.refresh(),[1])
        self.assertTrue(self.meta.read(2,1)[0]['locked'])
        self.assertFalse(self.smart.refresh())
        self.meta.save(2,1,dict(name='不同作品',id=109,locked=True))
        self.smart.refresh()
        self.assertEqual(self.smart.status['changed'],[1])
    def test_order(self):
        self.add(2,'Good Show S02');self.add(3,'Good Show 3rd Season')
        self.smart.refresh()
        self.add(1,'Good Show')
        self.smart.refresh()
        self.assertEqual([x[0] for x in self.groups()[0]['items']],[1,2,3])
        self.smart.manual(1,dict(name='自定',items=[[2,1,'外传'],[1,1,'正篇']]))
        self.add(4,'Good Show Season 4')
        self.smart.refresh()
        self.assertEqual(self.groups()[0],dict(id=1,name='自定',items=[[2,1,'外传'],[1,1,'正篇'],[4,1,'正篇']]))
        self.smart.manual(1,None)
        Smart(self.lib,self.meta.closed).refresh(True)
        self.assertFalse(self.groups())
    def test_choice(self):
        self.add(1,'原片',101);self.add(2,'不同名',102)
        self.smart.remember(101,[dict(id=102,relation='相同世界观')])
        self.smart.refresh()
        self.assertFalse(self.groups())
        self.smart.action('skipSeries','1.1/2.1')
        self.assertFalse(self.smart.status['choices'])
        self.smart.action('resetSeries',True)
        self.smart.action('joinSeries','1.1/2.1')
        self.assertEqual(len(self.groups()),1)
    def test_conflict(self):
        for k in range(1,4):self.add(k,'ABC S0'+str(k))
        for k in [1,3]:shelves.save(self.db,0,dict(name=str(k),items=[[k,1,'正篇']]))
        self.assertFalse(self.smart.refresh())
        self.assertEqual([len(g['items']) for g in self.groups()],[1,1])
    def test_duplicate_and_extra(self):
        self.add(1,'ABC',101);self.add(2,'ABC S02',101);self.add(3,'ABC S03',103);self.add(4,'ABC S04',104,0)
        self.smart.refresh()
        self.assertEqual(self.smart.status['total'],3)
        self.assertFalse(self.groups())
    def test_pause(self):
        self.smart.action('autoSeries',False)
        self.add(1,'示例动画');self.add(2,'示例动画 第二季')
        self.assertFalse(self.smart.refresh())
        self.assertEqual(self.smart.action('analyse',None),[1])
        self.assertFalse(self.smart.enabled())
    def test_explorer(self):
        self.add(1,'test')
        path=self.home/'1.1.mkv'
        path.touch()
        with patch('explorer.os.startfile') as folder,patch('explorer.select_file') as select:
            explorer.locate(self.lib,1,True)
            folder.assert_called_once_with(str(self.home),'open')
            explorer.locate(self.lib,1)
            select.assert_called_once_with(path)
            self.assertRaises(ValueError,explorer.locate,self.lib,-1)
            self.db.execute("update episodes set rel='../test.mkv'")
            self.assertRaises(ValueError,explorer.locate,self.lib,1)
            self.db.execute("update episodes set rel='bad.exe'")
            (self.home/'bad.exe').touch()
            self.assertRaises(ValueError,explorer.locate,self.lib,1)
            self.db.execute("update episodes set present=0,rel='1.1.mkv'")
            self.assertRaises(ValueError,explorer.locate,self.lib,1)
            select.assert_called_once()
    @unittest.skipUnless(os.name=='nt','Windows shell')
    def test_windows_pidl(self):
        path=self.home/'测试 [01] (x), .mkv'
        path.touch()
        native=ctypes.OleDLL
        shell=native('shell32')
        with patch.object(shell,'SHOpenFolderAndSelectItems') as show,patch('ctypes.OleDLL',side_effect=lambda k:shell if k=='shell32' else native(k)):
            explorer.select_file(path)
            show.assert_called_once()
            self.assertTrue(show.call_args.args[0].value)
            self.assertEqual(show.call_args.args[1:],(0,None,0))

if __name__=='__main__':unittest.main()
