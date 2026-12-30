"""Actual loopback-only launcher and explicit converter endpoint; no browser-render claim."""
import base64,hashlib,json,subprocess,sys,urllib.request,urllib.error,shutil
from pathlib import Path
root=Path(__file__).resolve().parent.parent
server=subprocess.Popen([sys.executable,str(root/'launch_preview.py'),'--no-open','--port','8109'],stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
result={}
try:
 url=server.stdout.readline().strip().split()[-1]
 for name,typ in [('','text/html'),('ui/app.mjs','javascript'),('ui/model-canvas.mjs','javascript'),('ui/inspector-tables.mjs','javascript'),('core/cii-graphic-bridge.mjs','javascript'),('core/graphic-mapping/index.js','javascript'),('core/graphic-mapping/components.js','javascript'),('core/graphic-mapping/supports.js','javascript'),('ui/style.css','text/css'),('core/port-host.mjs','javascript'),('ports/names/index.mjs','javascript'),('ports/xml-builder/index.mjs','javascript'),('ports/pipeline/index.mjs','javascript'),('ports/converters/index.mjs','javascript'),('ports/converters/worker.mjs','javascript'),('workers/workbench-worker.js','javascript'),('vendor/topofix/pkg/cii_topology_fixer_bg.wasm','application/wasm')]:
  with urllib.request.urlopen(url+name,timeout=10) as r:
   data=r.read();assert r.status==200 and typ in r.headers['Content-Type'];assert data;result[name or '/']={'status':r.status,'contentType':r.headers['Content-Type'],'bytes':len(data)}
 path=root/'benchmarks/private/Q_V14_CATALOGUE_TEE_WELDOLET_POLICY_REVIEW.CII';raw=path.read_bytes();sha=hashlib.sha256(raw).hexdigest()
 def post(payload,origin=None,path="api/convert"):
  headers={'Content-Type':'application/json'}
  if origin:headers['Origin']=origin
  req=urllib.request.Request(url+path,json.dumps(payload).encode(),headers,method='POST')
  try:
   with urllib.request.urlopen(req,timeout=60) as r:return r.status,json.loads(r.read())
  except urllib.error.HTTPError as e:return e.code,json.loads(e.read())
 q={'text':raw.decode(),'sourceSha':sha,'target':11}
 s,r=post(q);assert s==200 and r['source_sha256']==sha and r['post_sha256']==hashlib.sha256(r['output_text'].encode()).hexdigest();assert path.read_bytes()==raw;result['conversion']={'status':s,'originalSha':sha,'postSha':r['post_sha256'],'type':r['kind']}
 s,r=post({**q,'sourceSha':'0'*64});assert s==400 and 'Stale' in r['error'];result['stale']=s
 s,r=post(q,'https://example.invalid');assert s==400 and 'origin' in r['error'];result['foreignOrigin']=s
 image=root/'evidence/pipeline-ocr-synthetic.png'
 if image.exists():
  raw_image=image.read_bytes();image_sha=hashlib.sha256(raw_image).hexdigest()
  oq={'imageBase64':base64.b64encode(raw_image).decode(),'mime':'image/png','sourceSha':image_sha}
  s,o=post(oq,path='api/pipeline/ocr')
  if shutil.which('tesseract'):
   assert s==200 and o['source_sha256']==image_sha and o['authority']=='OCR_REVIEW_ONLY';assert '101.50' in o['text'] and '103.00' in o['text']
   result['localOcr']={'status':s,'sourceSha':image_sha,'text':o['text'],'authority':o['authority']}
  else:
   assert s==400 and 'unavailable' in o['error'];result['localOcr']={'status':'NOT_RUN','reason':o['error']}
  s,o=post({**oq,'sourceSha':'0'*64},path='api/pipeline/ocr');assert s==400 and 'Stale' in o['error'];result['ocrStale']=s
  s,o=post(oq,'https://example.invalid',path='api/pipeline/ocr');assert s==400 and 'origin' in o['error'];result['ocrForeignOrigin']=s
  s,o=post({**oq,'file':'/tmp/anything'},path='api/pipeline/ocr');assert s==400;result['ocrUnexpectedField']=s
 print(json.dumps(result,indent=2))
finally:
 server.terminate();server.wait(timeout=10)
