"""Resolve Blu-ray extras by their parent directory; never move any files."""
import re
from pathlib import Path
EXTRAS=re.compile(r'(?i)^(?:SPs?|extras?|bonus|menus?|NCOP(?:&?N?C?ED)?|NCED|PV|CM|previews?|specials|故事板|映像特典|特典映像|MiniOVA|小动画|预告|特典|花絮|特別映像)(?:$|[ &(._-])')
BONUS=re.compile(r'(?i)(?:^|[\[\s(_.-])(?:NCOP|NCED|OP|ED|OPCM|Yokoku|MENU|PV|CM|SP|OPPV|EDPV|creditless|preview|次回預告|次回予告|特典映像|映像特典|特別篇|KAGE-JITSU!|Flying_Witch_Petit)(?=$|[\s\]&!()_\d.-])')
def grouped(rel,parse):
    parts=list(rel.parts[:-1])
    extra=bool(BONUS.search(rel.stem))
    while len(parts)>1 and EXTRAS.match(parts[-1]):
        parts.pop()
        extra=True
    title,year,s,e,sub=parse(Path(*parts,rel.name))
    if not e and not extra:
        m=re.search(r'(?i)(?:\s|\(|\[)(?:ep[_ -]?)?(\d{1,2})(?:\)|\]|\s*\((?:BD|WEB)|$)',rel.stem)
        if m:e=int(m[1])
    if not e and not extra:
        m=re.search(r'(?:\s|__|(?<=[\u4e00-\u9fff]))(\d{2})(?=\s*\[|_|全片|$)',rel.stem)
        if m:e=int(m[1])
    return title,year,0 if extra else s,e,sub

