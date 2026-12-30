"""Choose a landscape still locally. No video or audio leaves the computer."""
from pathlib import Path
import subprocess, statistics, os, shutil, sys

def extract(video, output, seconds=None):
    exe = Path(sys.executable if getattr(sys,'frozen',False) else __file__).parent/'tools'/'ffmpeg.exe'
    ff = str(exe) if exe.is_file() else shutil.which('ffmpeg')
    if not ff or not video: return False
    def run(at, args):
        cmd=[ff,'-nostdin','-v','error','-threads','2','-protocol_whitelist','file','-ss',str(at),
             '-i',str(video),'-map','0:v:0','-an','-sn','-dn','-frames:v','1',*args,'pipe:1']
        return subprocess.run(cmd,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=14,
            creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0)).stdout
    def score(p):
        if len(p)!=80*45*3:return -1000
        vals=[(r+g*2+b)/4 for r,g,b in zip(p[0::3],p[1::3],p[2::3])]
        center=[vals[y*80+x] for x in range(36,77) for y in range(9,35)]
        return (statistics.pstdev(center)+statistics.mean(abs(a-b) for a,b in zip(center,center[1:]))*.75
            -abs(statistics.mean(center)-135)*.38-70*sum(x<12 or x>244 for x in vals)/len(vals))
    if seconds is None:
        shots=[]
        for t in (201,365,509,721,884,110,18,2):
            quality=score(run(t,['-vf','scale=80:45','-pix_fmt','rgb24','-f','rawvideo']))
            if quality>-50:shots.append((quality,t))
            if len(shots)>=5:break
        if not shots:return False
        seconds=max(shots)[1]
    raw=run(seconds,['-vf','scale=1600:900:force_original_aspect_ratio=increase,crop=1600:900',
                    '-c:v','mjpeg','-q:v','3','-f','image2pipe'])
    if not raw.startswith(b'\xff\xd8'):return False
    tmp=output.with_suffix('.part')
    tmp.write_bytes(raw)
    os.replace(tmp,output)
    return True

