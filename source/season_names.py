"""Read season hints without changing the local season or file identity."""
import re
import unicodedata

_DIGITS='零一二三四五六七八九'
_SUFFIX=re.compile(r'''(?ix)
 (?:第\s*([一二三四五六七八九十\d]{1,3})\s*[季期]
 |(?<![a-z0-9])(\d{1,2})(?:st|nd|rd|th)\s*season
 |(?<![a-z0-9])season[ ._-]*(\d{1,2})
 |(?<![a-z0-9])s(\d{1,2}))\s*$''')

def split_season(text):
    text=unicodedata.normalize('NFKC',text).strip()
    m=_SUFFIX.search(text)
    if not m:return text,0
    base=text[:m.start()].rstrip(' ._-·:：')
    s=next(x for x in m.groups() if x)
    if s.isdecimal():num=int(s)
    elif re.fullmatch('[一二三四五六七八九]?十[一二三四五六七八九]?',s):
        a,b=s.split('十')
        num=10*(_DIGITS.index(a) if a else 1)+(_DIGITS.index(b) if b else 0)
    elif len(s)==1:num=_DIGITS.index(s)
    else:num=0
    return (base,num) if base and 0<num<100 else (text,0)

def suffixes(n):
    cn='零一二三四五六七八九十'
    end='th' if 11<=n%100<=13 else {1:'st',2:'nd',3:'rd'}.get(n%10,'th')
    return ['第'+(cn[n] if 0<n<len(cn) else str(n))+'季',f'第{n}季',f'第{n}期',f'Season {n}',f'{n}{end} Season',f'S{n:02}']
