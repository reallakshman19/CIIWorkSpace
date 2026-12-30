import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as C from '../ports/names/core.mjs';
import {parseCii} from '../ports/names/vendor/ui/physical.js';
const at=(name)=>new Uint8Array(fs.readFileSync(new URL('../'+name,import.meta.url)));
const src11='benchmarks/compare-source/BM_CII_SOURCE.CII';
const src14='benchmarks/private/BM_CII.CII';
const fixtures=[[src11,'PS-OLD1','PS-OLD3'],[src14,'PS-123',null]];
function diffs(a,b){return [...a.keys()].filter(i=>a[i]!==b[i]);}
function namesAt(p,node){
 const el=new Map(p.elements.map(x=>[x.witness,x]));
 return p.fields.filter(f=>f.owners.some(w=>{const e=el.get(w);return String(f.fieldIdentity.endsWith('FROM')?e.from:e.to)===String(node)})).map(f=>f.before.trim());
}
const normal=(find,replace,extras={})=>({...C.newRule(),find,replace,...extras});
const nodal=(findNode,replaceName,extras={})=>({...C.newNodalRow(),findNode,replaceName,...extras});
for(const [path,old,other] of fixtures){
 test('name-only byte-exact mode '+path,async()=>{
  const b=at(path),t=await C.loadNameSource(b,path),rules=[normal(old,'REVIEW_NAME')],p=await C.generateNormal(t,rules);
  assert.equal(p.claims.length,2);assert.equal(p.diagnostics.length,0);
  const approved=p.claims.map(c=>c.id);
  await assert.rejects(C.validateNormal(t,rules,p,[approved[0]]),/NORMAL_NODE_ALIAS_APPROVAL_INCOMPLETE/);
  const result=await C.validateNormal(t,rules,p,approved);
  assert.equal(await C.sha256(t.bytes),t.hash);assert.deepEqual(t.bytes,b);assert.equal(result.bytes.length,b.length);
  const after=parseCii(result.bytes);
  assert.deepEqual(namesAt(after,35),['REVIEW_NAME','REVIEW_NAME']);
  assert.ok(diffs(b,result.bytes).every(i=>p.claims.some(c=>i>=c.byteStart&&i<c.byteEnd)));
  assert.deepEqual(after.elements,t.parsed.elements);
  if(other)assert.deepEqual(namesAt(after,255),[other,other]);
  const stale={...p,claims:p.claims.map(c=>({...c,after:c.after.replace('REVIEW','FORGED')}))};
  await assert.rejects(C.validateNormal(t,rules,stale,approved),/STALE_OR_TAMPERED/);
 });
 test('native node transfer existing and zero pointer creation '+path,async()=>{
  const b=at(path),t=await C.loadNameSource(b,path);
  const rows=[nodal('35','APPROVED_NAME',{findInfo:'WRONG_AUDIT_ONLY'}),nodal('20','APPROVED_NEW')];
  const p=await C.generateNodal(t,rows);
  assert.equal(p.counts.ready,2);assert.equal(p.counts.newRecords,2);assert.equal(p.records[0].infoMismatch,true);
  await assert.rejects(C.validateNodal(t,rows,p,[]),/EXPLICIT_UNIQUE_APPROVAL/);
  const out=await C.validateNodal(t,rows,p,rows.map(r=>r.id));
  const after=parseCii(out.bytes);assert.equal(after.nonam,t.parsed.nonam+2);assert.equal(after.elements.length,t.parsed.elements.length);
  assert.deepEqual(namesAt(after,20),['APPROVED_NEW','APPROVED_NEW']);
  assert.deepEqual(namesAt(after,35),['APPROVED_NAME','APPROVED_NAME']);
  assert.equal(await C.sha256(b),t.hash);assert.deepEqual(t.bytes,b);
  const invalid=structuredClone(p);invalid.records[0].requestedName='FORGED';
  await assert.rejects(C.validateNodal(t,rows,invalid,rows.map(r=>r.id)),/STALE_OR_TAMPERED/);
 });
}
test('NORMAL replacement cannot introduce new duplicate names on different physical nodes',async()=>{
 const t=await C.loadNameSource(at(src11)),rules=[normal('PS-OLD1','PS-OLD3')],p=await C.generateNormal(t,rules);
 assert.equal(p.claims.length,2);
 await assert.rejects(C.validateNormal(t,rules,p,p.claims.map(c=>c.id)),/NEW_DUPLICATE_NAME/);
});
test('ambiguous transfer names, invalid node IDs, long names, foreign nodes held',async()=>{
 const t=await C.loadNameSource(at(src11));
 const rows=[nodal('20','SAME'),nodal('35','SAME'),nodal('0','ZERO'),nodal('999999','MISSING'),nodal('255','x'.repeat(26)),nodal('30','PS-OLD1')];
 const plan=await C.generateNodal(t,rows);assert.equal(plan.counts.ready,0);assert.equal(plan.counts.held,6);
 assert.ok(plan.records[0].reason.includes('DUPLICATE_NAME'));
 await assert.rejects(C.validateNodal(t,rows,plan,[rows[0].id]),/NOT_READY/);
});
test('competing rules and unsafe regexp held, hash stale and invalid pointer refuse',async()=>{
 const t=await C.loadNameSource(at(src11)),rules=[normal('PS-OLD1','A'),normal('PS-OLD1','B')];
 const plan=await C.generateNormal(t,rules);assert.ok(plan.claims.every(c=>c.status==='CONFLICT'));assert.equal(C.safeNonConflictIds(t.parsed,plan).length,0);
 const unsafe=await C.generateNormal(t,[normal('(a+)+','X',{mode:'REGEX'})]);assert.ok(unsafe.diagnostics.some(d=>d.code.includes('REGEX_UNSAFE')));
 const tampered={...t,bytes:t.bytes.slice()};tampered.bytes[20]^=1;
 await assert.rejects(C.generateNormal(tampered,rules),/HASH_STALE/);
});
test('CSV quoted comma, Excel paste, duplicate headers, width and optional info',()=>{
 const r=C.parseNormalCsv('\ufeffFind,Replace,Branch\r\n"PS,1","PS-2",/A/B\r\n');assert.equal(r[0].find,'PS,1');assert.equal(r[0].scope,'BRANCH');
 assert.throws(()=>C.parseNormalCsv('Find,Find,Replace\nA,B,C'),/DUPLICATE_HEADER/);
 assert.throws(()=>C.parseNormalCsv('Find,Replace\nA,B,C'),/COLUMN_COUNT/);
 assert.deepEqual(C.parseTsv('A\tB\nC\tD','normal'),[{find:'A',replace:'B'},{find:'C',replace:'D'}]);
 assert.deepEqual(C.parseTsv('old\t35\tnew','nodal'),[{findInfo:'old',findNode:'35',replaceName:'new'}]);
 assert.equal(C.parseNodalCsv('Find,Node,Replace\n,35,name')[0].findInfo,'');
});
test('source-provenance CSV cleanup preview is read-only and requests exact SOURCE identity',async()=>{
 const t=await C.loadNameSource(at(src11)),rules=[normal(' PS-OLD1 ',' RENAMED ')],q=await C.cleanupCsv(t,null,rules);
 assert.equal(q.summary.accepted,1);assert.equal(q.acceptedRules[0].find,'PS-OLD1');assert.equal(q.acceptedRules[0].replace,'RENAMED');assert.equal(rules[0].find,' PS-OLD1 ');
 const unsupported=await C.cleanupCsv(t,null,[normal('PS-OLD1.1','RENAMED')]);
 assert.equal(unsupported.summary.held,1);assert.equal(unsupported.summary.accepted,0);
});
test('name transfer on real larger Q V11 and V14 native files retains all original element endpoints',async()=>{
 for(const v of [11,14]){
  const t=await C.loadNameSource(at('benchmarks/private/Q_V'+v+'_CATALOGUE_TEE_WELDOLET_POLICY_REVIEW.CII'));
  const rows=[nodal('80','PORTED_NAME80')],plan=await C.generateNodal(t,rows);assert.equal(plan.records[0].status,'READY');
  const out=await C.validateNodal(t,rows,plan,[rows[0].id]),after=parseCii(out.bytes);
  assert.ok(namesAt(after,80).every(n=>n==='PORTED_NAME80'));assert.equal(t.parsed.elements.length,559);assert.equal(after.elements.length,559);
  assert.deepEqual(after.elements.map(e=>[e.from,e.to]),t.parsed.elements.map(e=>[e.from,e.to]));
 }
});
test('shared-pointer alias remains held in both NORMAL and NODAL',async()=>{
 // Reuse pointer 1 on the next BM element, keeping original cardinality and orphan #2: reject at structural admission or hold.
 const b=at(src11),p=parseCii(b),targetLine=p.lines.findIndex(x=>x.text==='#$ ELEMENTS');
 const row=p.lines[targetLine+1+3*15+13],start=row.start+67;
 b.set(new TextEncoder().encode('1'.padStart(13,' ')),start);
 let t;try{t=await C.loadNameSource(b);}catch(e){assert.match(e.message,/UNQUALIFIED/);return;}
 const nr=[nodal('35','HOLD_ME')],np=await C.generateNodal(t,nr);assert.equal(np.records[0].status,'HELD');
 const r=[normal('PS-OLD1','HOLD_ME')],q=await C.generateNormal(t,r);
 assert.ok(q.diagnostics.some(d=>d.code==='NODENAME_POINTER_ALIAS_OR_ORPHAN'));
});
test('pinned source files retain exact upstream Git blob hashes',()=>{
 const manifest=JSON.parse(fs.readFileSync(new URL('../ports/names/vendor/source-provenance.json',import.meta.url)));
 assert.equal(manifest.commit,'01a6ce57a36b97d1c7be60628d7eebf5b931c268');
 return import('node:crypto').then(({createHash})=>{
  for(const [name,{blob}] of Object.entries(manifest.files)){
   const bytes=fs.readFileSync(new URL('../ports/names/vendor/'+name,import.meta.url));
   assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),blob);
  }
 });
});
test('actual browser worker entry executes intake, proposal, approval, and immutable validation through clone boundary',async()=>{
 const {Worker}=await import('node:worker_threads'),url=new URL('../ports/names/worker.mjs',import.meta.url).href;
 // The worker module itself is unchanged; Node supplies browser self/postMessage shim.
 const body=`const {parentPort}=require('node:worker_threads');globalThis.self={postMessage:x=>parentPort.postMessage(x)};import(${JSON.stringify(url)}).then(()=>{parentPort.on('message',message=>self.onmessage({data:message}));parentPort.postMessage({ready:true})});`;
 const w=new Worker(body,{eval:true});const ready=await new Promise((resolve,reject)=>{w.once('message',resolve);w.once('error',reject)});assert.equal(ready.ready,true);
 const call=(operation,...args)=>new Promise((resolve,reject)=>{w.once('message',x=>x.error?reject(Error(x.error)):resolve(x.result));w.postMessage({operation,args});});
 try{
  const target=await call('loadNameSource',at(src11),'BM.CII'),rules=[normal('PS-OLD1','WORKER_NAME')];
  const plan=await call('generateNormal',target,rules);
  const ids=await call('normalApprovalSet',target,rules,plan,true);
  assert.equal(ids.length,2);
  const out=await call('validateNormal',target,rules,plan,ids);
  assert.deepEqual(namesAt(parseCii(out.bytes),35),['WORKER_NAME','WORKER_NAME']);assert.equal(await C.sha256(target.bytes),target.hash);
  await assert.rejects(call('NOT_AN_OP'),/UNSUPPORTED_OPERATION/);
 }finally{await w.terminate();}
});
test('native mount event adapter smoke: both subtabs, approval gates, UXML hook, safe HTML, cancellation',async()=>{
 const {mount}=await import('../ports/names/index.mjs');
 // Minimal event/DOM adapter: exercises the actual mount/event logic without claiming
 // native browser rendering. The separate worker test executes the real worker module.
 const controls=new Map(),listeners=new Map();
 function node(name,value){
  const obj={name,innerHTML:'',textContent:'',hidden:false,disabled:false,value:'',checked:false,dataset:{},classList:{add(){},toggle(){}},setAttribute(){},querySelectorAll(){return []},querySelector(){return null},closest(sel){return sel==='[data-names-act]'&&obj.dataset.namesAct?obj:null}};
  if(name==='act')obj.dataset.namesAct=value;
  if(name==='file')obj.dataset.namesFile=value;
  return obj;
 }
 function key(name,value){return name+':'+(value??'')}
 const scope={querySelector(sel){return this.querySelectorAll(sel)[0]??null},
  querySelectorAll(sel){
   const p=/^\[data-names-([\w-]+)(\^?=)?"?([^"\]]*)"?\]$/.exec(sel);if(!p)return [];
   const [,name,op,value]=p;if(op==='^=')return [...controls.values()].filter(c=>c.name===name&&c.dataset.namesAct?.startsWith(value));
   const k=key(name,value);if(!controls.has(k))controls.set(k,node(name,value));return [controls.get(k)];
  },
  addEventListener(type,cb){listeners.set(type,cb)}};
 let html='';
 const root={set innerHTML(s){html=s;for(const m of s.matchAll(/data-names-([\w-]+)(?:="([^"]*)")?/g)){const k=key(m[1],m[2]);if(!controls.has(k))controls.set(k,node(m[1],m[2]));}},get innerHTML(){return html;},querySelector(s){return s==='.names-port'?scope:null;}};
 let messages=[],exported=[],downloads=[],hang=false,terminated=0;
 const workerFactory=()=>({
  terminate(){terminated++;},postMessage({operation,args}){
   if(hang)return;
   Promise.resolve().then(()=>C[operation](...args)).then(result=>this.onmessage({data:{result}}),e=>this.onmessage({data:{error:e.message}}));
  }});
 const handle=mount(root,{workerFactory,onUseCii:(data,name,opts)=>exported.push({data,name,opts}),status:text=>messages.push(text),download:(name,data,type)=>downloads.push({name,data,type})});
 const button=a=>scope.querySelector('[data-names-act="'+a+'"]');
 const field=a=>scope.querySelector('[data-names-'+a+']');
 const act=async a=>listeners.get('click')({target:button(a)});
 const upload=async(key,file)=>{const el=scope.querySelector('[data-names-file="'+key+'"]');el.files=[file];await listeners.get('change')({target:el});};
 const bytes=at(src11);
 assert.match(html,/NodeName Find &amp; Replace/);assert.doesNotMatch(html,/<iframe/);
 await upload('target',{name:'<img onerror=bad>.CII',size:bytes.length,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)});
 assert.match(field('target').textContent,/<img onerror=bad>/); // textContent, not HTML
 await upload('normal',{name:'rules.csv',size:60,text:async()=> 'Find,Replace\nPS-OLD1,"<img onerror=bad>"'});
 assert.match(field('rules').innerHTML,/&lt;img onerror=bad&gt;/);assert.doesNotMatch(field('rules').innerHTML,/<img/);
 await upload('normal',{name:'rules.csv',size:40,text:async()=> 'Find,Replace\nPS-OLD1,UI_NAME'});
 await act('generate');assert.equal(button('validate').disabled,true);
 await act('approve-all');assert.equal(button('validate').disabled,false);
 await act('validate');assert.equal(button('apply').disabled,false);assert.equal(button('export').disabled,true);
 await act('apply');assert.equal(button('uxml').disabled,false);await act('export');assert.equal(downloads.length,1);assert.ok(downloads[0].data instanceof Uint8Array);await act('uxml');
 assert.equal(exported.length,1);assert.equal(exported[0].opts.exportUxml,true);
 assert.deepEqual(namesAt(parseCii(exported[0].data),35),['UI_NAME','UI_NAME']);assert.match(exported[0].name,/TARGET1\.CII$/);
 // Edit rules invalidates export, not just proposal visual.
 await listeners.get('input')({target:{dataset:{namesKey:'replace',namesIndex:'0'},value:'REVISED'}});
 assert.equal(button('uxml').disabled,true);
 // Cancel a hanging worker: no output and no approval/validation transition.
 hang=true;const pending=act('generate');await new Promise(r=>setImmediate(r));
 assert.equal(button('cancel').disabled,false);await act('cancel');await pending;assert.equal(button('validate').disabled,true);assert.ok(terminated>0);
 hang=false;
 await act('tab-nodal');assert.equal(field('normal').hidden,true);assert.equal(field('nodal').hidden,false);
 await upload('nodal',{name:'nodes.csv',size:40,text:async()=> 'Find,Node,Replace\nOld info,20,NEW_UI_NODE'});
 await act('generate');await act('approve-all');await act('validate');await act('apply');await act('uxml');
 assert.equal(exported.length,2);assert.deepEqual(namesAt(parseCii(exported[1].data),20),['NEW_UI_NODE','NEW_UI_NODE']);
 handle.dispose();
});
test('corrected native synthetic V14 demo has real admission and two independent name proposals',async()=>{
 const bytes=at('ports/names/demo-v14.CII'),t=await C.loadNameSource(bytes),rules=C.parseNormalCsv('Find,Replace\r\nOLD-A,NEW-A\r\nOLD-B,NEW-B');
 assert.equal(t.parsed.version,14);assert.equal(t.parsed.elements.length,2);
 const plan=await C.generateNormal(t,rules);assert.equal(plan.claims.length,2);assert.equal(plan.diagnostics.length,0);
 const out=await C.validateNormal(t,rules,plan,plan.claims.map(c=>c.id));
 assert.deepEqual(namesAt(parseCii(out.bytes),10),['NEW-A']);assert.deepEqual(namesAt(parseCii(out.bytes),20),['NEW-B']);
});
