from PIL import Image,ImageOps
import io,threading,os
from functools import lru_cache
lock=threading.BoundedSemaphore(3)

@lru_cache(maxsize=160)
def thumbnail(file,mtime):
    with lock:
        cache=file.parent.parent/'thumbs'
        cache.mkdir(exist_ok=True)
        out=cache/file.name
        if out.is_file() and out.stat().st_mtime_ns>=mtime:
            return out.read_bytes()
        with Image.open(file) as im:
            size=(416,234) if im.width>im.height else (300,450)
            im.draft('RGB',size)
            im.thumbnail(size,Image.Resampling.LANCZOS)
            buf=io.BytesIO()
            im.convert('RGB').save(buf,'JPEG',quality=84)
            data=buf.getvalue()
        try:
            tmp=out.with_suffix(f".{threading.get_ident()}.tmp")
            tmp.write_bytes(data)
            os.replace(tmp,out)
        except OSError:pass
        return data
