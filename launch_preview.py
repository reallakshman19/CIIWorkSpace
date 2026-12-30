"""Loopback-only standalone Workbench. Optional explicit native dialect conversion.
No source file transferred outside this local computer. Native PSI conversion may use private temporary files."""
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
import os,sys,json,argparse,webbrowser,hashlib
ROOT=Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT/'vendor/dialect'))
from cii_v11_v14 import convert_bytes
class Handler(SimpleHTTPRequestHandler):
 def __init__(self,*a,**k):super().__init__(*a,directory=str(ROOT),**k)
 def end_headers(self):
  self.send_header('Cache-Control','no-store');super().end_headers()
 def do_POST(self):
  if self.path not in ('/api/convert','/api/converters/psi','/api/pipeline/ocr'):self.send_error(404);return
  try:
   if self.headers.get('Origin') not in (None,f'http://127.0.0.1:{self.server.server_port}',f'http://localhost:{self.server.server_port}'):raise ValueError('Unapproved origin')
   size=int(self.headers.get('Content-Length',0))
   if not 0<size<=128*1024*1024:raise ValueError('Request size')
   if self.path=='/api/pipeline/ocr' and size>12*1024*1024:raise ValueError('OCR request size limit')
   q=json.loads(self.rfile.read(size))
   if not isinstance(q,dict):raise ValueError('Request must be an object')
   if self.path=='/api/pipeline/ocr':
    from vendor.pipeline_ocr import ocr_request
    result=ocr_request(q)
   elif self.path=='/api/converters/psi':
    sys.path.insert(0,str(ROOT/'vendor/converters')) if str(ROOT/'vendor/converters') not in sys.path else None
    from psi_endpoint import convert_psi_request
    result=convert_psi_request(q)
    if not isinstance(result,dict):raise ValueError('Invalid converter result')
   else:
    data=q['text'].encode('utf-8')
    if hashlib.sha256(data).hexdigest()!=q['sourceSha']:raise ValueError('Stale source SHA')
    target=int(q['target'])
    if target not in (11,14):raise ValueError('Unsupported dialect')
    out=convert_bytes(data,target,allow_lossy=False)
    a=out.audit
    result={'source_sha256':a.source_sha256,'post_sha256':a.target_sha256,'output_text':out.data.decode('utf-8'),'kind':'explicit_lossless_dialect_conversion','audit':a.__dict__}
  except Exception as exc:
   self.send_response(400);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(json.dumps({'error':str(exc)}).encode());return
  self.send_response(200);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(json.dumps(result).encode())
def main():
 p=argparse.ArgumentParser();p.add_argument('--port',type=int,default=8099);p.add_argument('--no-open',action='store_true');a=p.parse_args()
 for port in range(a.port,a.port+30):
  try:s=ThreadingHTTPServer(('127.0.0.1',port),Handler);break
  except OSError:continue
 else:raise RuntimeError('No free loopback port')
 url=f'http://127.0.0.1:{s.server_port}/';print('CII Workbench',url,flush=True)
 if not a.no_open:webbrowser.open(url)
 s.serve_forever()
if __name__=='__main__':main()
