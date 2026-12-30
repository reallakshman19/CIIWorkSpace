// Independent actual owner files, both original V14 and separately adapted V11 baselines.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {convertRoute,outputBytes,fromUxmlXml} from '../ports/converters/core.mjs';
import {extractHistory} from '../vendor/converters/tabs/model-converters/history/embedded.js';
const sha=x=>createHash('sha256').update(x).digest('hex');
const root=fileURLToPath(new URL('..',import.meta.url));
const server=spawn(process.env.PYTHON??'python',['launch_preview.py','--no-open','--port','8133'],{cwd:root,stdio:['ignore','pipe','pipe']});
let rows=[];
try{
 const [line]=await once(server.stdout,'data'),baseUrl=String(line).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];assert.ok(baseUrl);
 for(const v of [11,14])for(const f of ['BM_CII.CII','BUD-16-SYS-009.CII','SYS-001A-14-10-26.CII']){
  const path=root+'/benchmarks/converter-owner/v'+v+'/'+f,b=new Uint8Array(fs.readFileSync(path)),sourceSha=sha(b);
  const u=await convertRoute('cii-to-uxml',b,f,{baseUrl});
  assert.ok(u.ok,u.reason??JSON.stringify(u.logs));const p=u.outputs.find(o=>/\.uxml$/i.test(o.name));assert.ok(p);assert.ok(await extractHistory(p.text));
  const d=fromUxmlXml(p.text);
  const c=await convertRoute('uxml-to-cii',outputBytes(p),p.name,{baseUrl,targetVersion:v,historyAction:'unchanged'});
  assert.ok(c.ok,c.reason??JSON.stringify(c.logs));const restored=c.outputs.find(o=>/\.cii$/i.test(o.name));assert.ok(restored);
  assert.deepEqual(outputBytes(restored),b);assert.equal(sha(fs.readFileSync(path)),sourceSha);
  const row={name:f,version:v,sourceSha256:sourceSha,uxmlSha256:sha(outputBytes(p)),restoredSha256:sha(outputBytes(restored)),geometrySegments:d.segments.length,geometrySupportSymbols:d.supports.length,embeddedNativeHistory:true,geometryAuthority:d.header.analysisRelease??'review',exactNativeRestore:'PASS'};rows.push(row);console.log(JSON.stringify(row));
 }
 console.log(JSON.stringify({total:rows.length,passed:rows.length,scope:'Workbench converter adapter + actual local dialect endpoint; native source custody only, not solver qualification'}));
}finally{server.kill();}
