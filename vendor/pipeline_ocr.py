"""Optional local OCR for the Pipeline table. Only PNG/JPEG bytes, never cloud OCR."""
import base64, hashlib, re, shutil, struct, subprocess, tempfile
from pathlib import Path
MAX_BYTES=8*1024*1024
MAX_PIXELS=20_000_000
MAX_EDGE=6000

def dimensions(data,mime):
    if mime=='image/png':
        if len(data)<33 or data[:8]!=b'\x89PNG\r\n\x1a\n' or data[12:16]!=b'IHDR':
            raise ValueError('Invalid PNG image')
        return struct.unpack('>II',data[16:24])
    if mime!='image/jpeg' or data[:2]!=b'\xff\xd8':raise ValueError('Only PNG or JPEG accepted')
    pos=2
    while pos<len(data):
        if data[pos]!=0xff:break
        while pos<len(data) and data[pos]==0xff:pos+=1
        if pos>=len(data):break
        marker=data[pos];pos+=1
        if marker in (0xd8,0xd9,0xda):break
        if marker==1 or 0xd0<=marker<=0xd7:continue
        if pos+2>len(data):break
        size=int.from_bytes(data[pos:pos+2],'big')
        if size<2 or pos+size>len(data):break
        if marker in {0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf}:
            if size<8:break
            return int.from_bytes(data[pos+5:pos+7],'big'),int.from_bytes(data[pos+3:pos+5],'big')
        pos+=size
    raise ValueError('JPEG dimensions unavailable')

def ocr_request(q):
    if not isinstance(q,dict) or set(q)!={'imageBase64','mime','sourceSha'}:raise ValueError('Unexpected OCR fields')
    encoded=q.get('imageBase64')
    if not isinstance(encoded,str) or not 0<len(encoded)<=4*((MAX_BYTES+2)//3):raise ValueError('Image size limit is 8 MiB')
    try: data=base64.b64decode(encoded,validate=True)
    except Exception as exc:raise ValueError('Invalid encoded image') from exc
    if not 0<len(data)<=MAX_BYTES:raise ValueError('Image size limit is 8 MiB')
    digest=hashlib.sha256(data).hexdigest()
    if not re.fullmatch(r'[0-9a-f]{64}',str(q.get('sourceSha',''))) or q['sourceSha']!=digest:raise ValueError('Stale image SHA')
    mime=q['mime'];w,h=dimensions(data,mime)
    if not (0<w<=MAX_EDGE and 0<h<=MAX_EDGE and w*h<=MAX_PIXELS):raise ValueError('Image dimensions exceed OCR budget')
    exe=shutil.which('tesseract')
    if not exe:raise ValueError('Local OCR unavailable. Install Tesseract with English language data; use manual table entry meanwhile.')
    with tempfile.TemporaryDirectory(prefix='cii-pipeline-ocr-') as tmp:
        image=Path(tmp)/('table.png' if mime=='image/png' else 'table.jpg')
        image.write_bytes(data)
        result=subprocess.run([exe,str(image),'stdout','-l','eng','--psm','6'],cwd=tmp,capture_output=True,timeout=60)
        if result.returncode:raise ValueError('Local OCR failed: '+result.stderr.decode('utf-8','replace')[-1000:])
        if len(result.stdout)>512*1024:raise ValueError('OCR text exceeded budget')
        return {'text':result.stdout.decode('utf-8','strict'),'source_sha256':digest,'width':w,'height':h,'authority':'OCR_REVIEW_ONLY','engine':'local Tesseract'}
