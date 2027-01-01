import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PORTS,artifactPayload,artifactName,convertedArtifact,toDownloadBlob} from '../core/port-host.mjs';
test('All six native utility mount routes are explicit and independently addressable',()=>{
 assert.deepEqual(Object.keys(PORTS),['names','xml-builder','pipeline','uxml-compare','uxml-transfer','uxml-workflows','converters']);
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
 for(const key of Object.keys(PORTS))assert.match(html,new RegExp('data-tab="'+key+'"'));
 assert.doesNotMatch(html,/<iframe\b/i);
 const app=fs.readFileSync(new URL('../ui/app.mjs',import.meta.url),'utf8');
 assert.match(app,/portInstances=new Map/);
 assert.match(app,/module\.mount\(panel/);
 assert.match(app,/session\.side\(s\)\.load/);
 assert.match(app,/Prepare A\/B unchanged/);
});
test('Binary UXML ZIP downloads preserve exact bytes; no JSON coercion',async()=>{
 const bytes=new Uint8Array([0x50,0x4b,0x03,0x04,0xff,0,0x80]);
 const a=convertedArtifact({bytes,filename:'model.uxml',mime:'application/octet-stream'},'fallback.uxml');
 assert.deepEqual(new Uint8Array(await toDownloadBlob(a.data,a.mime).arrayBuffer()),bytes);
 const sub=bytes.subarray(2,6);assert.deepEqual(new Uint8Array(await toDownloadBlob(sub).arrayBuffer()),sub);
 const b=new Blob([bytes]);assert.equal(toDownloadBlob(b),b);
 assert.equal(await toDownloadBlob('abc','text/plain').text(),'abc');
 assert.equal(await toDownloadBlob({hello:'world'},'application/json').text(),'{\n  "hello": "world"\n}');
});
test('Failed and unsupported exports do not produce false artifacts or unsafe names',()=>{
 assert.throws(()=>convertedArtifact({status:'HOLD',reason:'missing source'},'bad.uxml'),/missing source/);
 assert.throws(()=>convertedArtifact({error:'input invalid',bytes:[1]},'x'),/input invalid/);
 assert.throws(()=>convertedArtifact({filename:'x'},'bad'),/valid downloadable/);
 assert.equal(artifactName({filename:'../a:c.uxml'}),'.._a_c.uxml');
 assert.equal(convertedArtifact({text:'<x/>',filename:'x.xml',reviewOnly:true},'fallback').reviewOnly,true);
 assert.throws(()=>artifactPayload({arbitrary:'stuff'}));
});

test('All six actual native entry modules load, with shared converter helper signatures',async()=>{
 for(const [key,p] of Object.entries(PORTS)){const m=await p.load();assert.equal(typeof m.mount,'function',key);}
 const c=await PORTS.converters.load();
 for(const k of ['setInput','convertXmlToUxml','convertCiiToUxml'])assert.equal(typeof c[k],'function');
});
