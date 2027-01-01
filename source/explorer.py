"""Show a validated, indexed media file via the Windows shell."""
import os,ctypes
from pathlib import Path
from catalog import inside,TYPES

def locate(lib,index,directory=False):
    with lib.lock:
        row=lib.db.execute("""select r.path,e.rel from episodes e join roots r
            on e.root=r.id where e.id=? and e.present=1""",(index,)).fetchone()
    if not row:raise ValueError('剧集不在库中，请重新扫描')
    root=Path(row[0])
    path=root/row[1]
    if not root.is_absolute() or path.suffix.lower() not in TYPES or not inside(root,path) or not path.is_file():
        raise ValueError('文件已移动或所在目录不可用，请重新扫描')
    try:
        if directory:os.startfile(str(path.parent),'open')
        else:select_file(path)
    except OSError as e:raise ValueError('无法打开资源管理器，请检查文件或系统权限') from e

def select_file(path):
    # An absolute PIDL with cidl=0 opens the parent and selects this item.
    ole=ctypes.OleDLL('ole32')
    shell=ctypes.OleDLL('shell32')
    pidl=ctypes.c_void_p()
    ole.CoInitializeEx(None,2)
    try:
        shell.SHParseDisplayName(ctypes.c_wchar_p(str(path)),None,ctypes.byref(pidl),0,None)
        shell.SHOpenFolderAndSelectItems(pidl,0,None,0)
    finally:
        if pidl:ctypes.windll.ole32.CoTaskMemFree(pidl)
        ctypes.windll.ole32.CoUninitialize()
