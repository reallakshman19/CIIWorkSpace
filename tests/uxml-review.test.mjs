import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {discover,typeRule,objectPair,fieldRule,preview,register,candidates,exportCopy,sha} from '../ports/uxml-review/core.mjs';
import {toUxmlXml} from '../vendor/converters/converters/uxml-cii/uxml-writer.js';
import {fromUxmlXml} from '../vendor/converters/vendor/from-uxml-xml.js';
const model=(side,offset=0,sources=[])=>toUxmlXml({header:{createdAt:'2026-01-01T00:00:00Z'},units:{coordinates:'MM'},sources,components:[{id:side+'-pipe',type:'PIPE',normalizedType:'PIPE',name:side+' name &quot; <test>',anchorIds:[side+'-1',side+'-2'],rawAttributes:{owner:'original',num:1.5},normalized:{nps:'4'},derived:{bore:100},unknown:{retain:'x'}}],anchors:[[0,0,0],[100,0,0],[0,100,0],[100,100,0]].map((p,i)=>({id:side+'-'+(i+1),point:{x:p[0]+offset,y:p[1]+offset,z:p[2]+offset}})),segments:[{id:side+'-seg',startAnchorId:side+'-1',endAnchorId:side+'-2'}]});
const type=(d,s)=>[...d.types.values()].find(t=>t.semantic===s);
const pipeRules=async(sources=[])=>{const a=await discover(model('A',0,sources)),b=await discover(model('B',20)),t=type(a,'PIPE'),u=type(b,'PIPE'),r=typeRule(a,b,t.key,u.key),p=objectPair(a,b,r,t.objects[0],u.objects[0]),f=fieldRule(a,b,r,'/name','/name');return {a,b,r,p,f}};
test('Separate schema paths discover differently named object collections',async()=>{
 const a=await discover('<UXML><Source><Node id="A"><Label>old</Label></Node></Source></UXML>'),b=await discover('<UXML><Nodes><NodeRecord id="B"><Description>new</Description></NodeRecord></Nodes></UXML>');
 const x=type(a,'Node'),y=type(b,'NodeRecord');assert.ok(x&&y);
 const r=typeRule(a,b,x.key,y.key),p=objectPair(a,b,r,x.objects[0],y.objects[0]),f=fieldRule(a,b,r,'/Label','/Description');
 const l=preview(a,b,[r],[p],[f]);assert.equal(l.rows[0].status,'REVIEW_ONLY');assert.equal(l.rows[0].proposed,'old');assert.equal(l.rows[0].before,'new');
});
test('Three-level native mapping retains raw, normalized, derived and unknown fields independently',async()=>{
 const {a,b,r,p,f}=await pipeRules();const fs=[f,...['/rawAttributes/owner','/normalized/nps','/derived/bore','/unknown/retain'].map(k=>fieldRule(a,b,r,k,k))];const l=preview(a,b,[r],[p],fs);
 assert.deepEqual(l.rows.map(x=>x.sourceLayer),['object','raw','normalized','derived','object']);assert.deepEqual(l.rows.map(x=>x.status),['METADATA_COPY_REVIEW','EQUAL','EQUAL','EQUAL','EQUAL']);
 const out=await exportCopy(a,b,[r],[p],fs,'A→B',[l.rows[0].id]);assert.equal(out.original,b.text);assert.equal(await sha(out.original),b.sha);assert.equal(out.receipt.modifiedObjects,1);
 const g=fromUxmlXml(out.text),orig=fromUxmlXml(b.text);assert.equal(g.components[0].name,'A name &quot; <test>');const expected=structuredClone(orig);expected.components[0].name='A name &quot; <test>';assert.deepEqual(g,expected);
 assert.equal(out.text.slice(0,out.text.indexOf('<Item data=',out.text.indexOf('<Components>'))),b.text.slice(0,b.text.indexOf('<Item data=',b.text.indexOf('<Components>'))));
 const reverse=preview(a,b,[r],[p],[f],'B→A');const back=await exportCopy(a,b,[r],[p],[f],'B→A',[reverse.rows[0].id]);assert.equal(fromUxmlXml(back.text).components[0].name,'B name &quot; <test>');assert.equal(back.original,a.text);
 const no=await exportCopy(a,b,[r],[p],[f],'A→B',[]);assert.equal(no.text,b.text);assert.equal(no.receipt.postSha,b.sha);
});
test('Source-backed name copy preserves history; engineering fields held',async()=>{
 const {a,b,r,p,f}=await pipeRules([{id:'native',kind:'cii-native-history-v1',payload:'unchanged'}]);const l=preview(a,b,[r],[p],[f],'B→A');assert.equal(l.rows[0].status,'METADATA_COPY_REVIEW');
 const out=await exportCopy(a,b,[r],[p],[f],'B→A',[l.rows[0].id]);const post=fromUxmlXml(out.text);assert.equal(post.sources[0].payload,'unchanged');assert.equal(post.header.uxmlTransferReview.authority,'ORIGINAL_RECOVERY_ONLY');assert.equal(out.original,a.text);
 const field=fieldRule(a,b,r,'/rawAttributes/num','/derived/bore');const row=preview(a,b,[r],[p],[field]).rows[0];assert.equal(row.status,'REVIEW_ONLY');await assert.rejects(exportCopy(a,b,[r],[p],[field],'A→B',[row.id]),/held or stale/);
 assert.equal(a.text,model('A',0,[{id:'native',kind:'cii-native-history-v1',payload:'unchanged'}]));
});
test('Null, zero, missing, lexical number and reordered array fields are review evidence',async()=>{
 const a=await discover(toUxmlXml({components:[{id:'a',type:'PIPE',name:'a',rawAttributes:{a:null,b:0,extra:1},normalized:{items:[{key:'Y',x:5},{key:'Z',x:2}]}}]}));
 const b=await discover(toUxmlXml({components:[{id:'b',type:'PIPE',name:'b',rawAttributes:{a:0,b:null},normalized:{items:[{key:'Z',x:2},{key:'Y',x:5}]}}]}));
 const x=type(a,'PIPE'),y=type(b,'PIPE'),r=typeRule(a,b,x.key,y.key),p=objectPair(a,b,r,x.objects[0],y.objects[0]);const fs=['/rawAttributes/a','/rawAttributes/b','/normalized/items/0/x'].map(k=>fieldRule(a,b,r,k,k));assert.deepEqual(preview(a,b,[r],[p],fs).rows.map(x=>x.status),['REVIEW_ONLY','REVIEW_ONLY','ORDINAL_ARRAY_REVIEW_ONLY']);
 const keyed=fieldRule(a,b,r,'/normalized/items/@key=Y/x','/normalized/items/@key=Y/x');assert.equal(preview(a,b,[r],[p],[keyed]).rows[0].status,'EQUAL');
 assert.throws(()=>objectPair(a,b,r,p.source,p.target,[p]),/conflict/);assert.throws(()=>preview(a,b,[r],[p,p],fs),/Duplicate object/);
});
test('Registration requires three noncollinear explicit anchors, spatial candidates stay review-only',async()=>{
 const {a,b}=await pipeRules(),x=type(a,'Anchors'),y=type(b,'Anchors'),r=typeRule(a,b,x.key,y.key),pairs=x.objects.slice(0,3).map((k,i)=>objectPair(a,b,r,k,y.objects[i]));
 assert.equal(register(a,b,pairs.slice(0,2)).accepted,false);const fit=register(a,b,pairs,0.0001);assert.equal(fit.accepted,true);assert.deepEqual(fit.translation,[20,20,20]);
 const c=candidates(a,b,r,fit,.1);assert.equal(c.length,4);assert.ok(c.every(x=>x.status==='CANDIDATE_REVIEW'&&x.hits.length===1));
});
test('Malformed XML, duplicate JSON keys and invalid numerics fail intake, stale receipt denied',async()=>{
 for(const s of ['<UXML><X data="{&quot;x&quot;:1,&quot;x&quot;:2}"/></UXML>','<UXML><X data="{&quot;x&quot;:1e999}"/></UXML>','<UXML><X data="{&quot;x&quot;:1e-999}"/></UXML>','<UXML></UXML>junk','<!DOCTYPE UXML><UXML/>','<UXML/><UXML/>'])await assert.rejects(discover(s));
 const {a,b,r,p,f}=await pipeRules(),row=preview(a,b,[r],[p],[f]).rows[0];await assert.rejects(exportCopy({...a,text:a.text.replace('A name','Changed')},b,[r],[p],[f],'A→B',[row.id]),/revision changed/);
});
test('50,000 spatial candidates: independent grid, sparse unique review, no inferred approval',async()=>{
 const n=50000,make=(prefix,dx)=>toUxmlXml({units:{coordinates:'MM'},anchors:Array.from({length:n},(_,i)=>({id:prefix+i,point:{x:i%250*100+dx,y:Math.floor(i/250)*100,z:0}}))});
 const a=await discover(make('a',0)),b=await discover(make('b',10)),x=type(a,'Anchors'),y=type(b,'Anchors'),r=typeRule(a,b,x.key,y.key);
 const pairs=[0,1,250].map(i=>objectPair(a,b,r,x.objects[i],y.objects[i])),fit=register(a,b,pairs,1e-4);
 const c=candidates(a,b,r,fit,.01);assert.equal(c.length,n);assert.ok(c.every(x=>x.status==='CANDIDATE_REVIEW'&&x.hits[0].distance<1e-6));
});
test('Actual BM V11/V14 native converter UXML: schema discovery and protected embedded history',async()=>{
 const {spawn}=await import('node:child_process'),{once}=await import('node:events'),{fileURLToPath}=await import('node:url');
 const {convertCiiToUxml}=await import('../ports/converters/index.mjs');const {convertRoute,outputBytes}=await import('../ports/converters/core.mjs');
 const server=spawn(process.env.PYTHON??'python',['launch_preview.py','--no-open','--port','8166'],{cwd:fileURLToPath(new URL('..',import.meta.url)),stdio:['ignore','pipe','pipe']});
 try{const [line]=await once(server.stdout,'data'),baseUrl=String(line).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];assert.ok(baseUrl);
  const paths=['benchmarks/compare-source/BM_CII_SOURCE.CII','benchmarks/private/BM_CII.CII'];
  const docs=[];for(const path of paths){const bytes=new Uint8Array(fs.readFileSync(new URL('../'+path,import.meta.url))),out=await convertCiiToUxml(bytes,path.split('/').at(-1),{baseUrl});assert.ok(out.text);const d=await discover(out.text,path+'.uxml');assert.equal(d.pristine,false);assert.ok(d.objects.size>40);assert.ok(type(d,'PIPE'));assert.ok([...d.objects.values()].some(o=>o.value.kind==='cii-native-history-v1'));docs.push(d)}
  const [a,b]=docs,x=type(a,'PIPE'),y=type(b,'PIPE'),r=typeRule(a,b,x.key,y.key),x0=x.objects[0],y0=y.objects.find(k=>b.objects.get(k).value.name!==a.objects.get(x0).value.name);assert.ok(y0);const p=objectPair(a,b,r,x0,y0),f=fieldRule(a,b,r,'/name','/name');
  const ledger=preview(a,b,[r],[p],[f]);assert.equal(ledger.rows[0].status,'METADATA_COPY_REVIEW');assert.equal((await exportCopy(a,b,[r],[p],[f],'A→B',[])).text,b.text);
  const copy=await exportCopy(a,b,[r],[p],[f],'A→B',[ledger.rows[0].id]);const before=fromUxmlXml(b.text,{now:'2026-01-01T00:00:00Z'}),after=fromUxmlXml(copy.text,{now:'2026-01-01T00:00:00Z'});assert.deepEqual(before.sources,after.sources);
  for(const action of ['apply','unchanged','projection','audit']){const denied=await convertRoute('uxml-to-cii',copy.text,'edited.uxml',{baseUrl,targetVersion:14,historyAction:action});assert.ok(denied.blocked);assert.ok(!denied.outputs.some(o=>o.name.endsWith('.cii')));}
  const original=await convertRoute('uxml-to-cii',copy.text,'edited.uxml',{baseUrl,targetVersion:14,historyAction:'original'});assert.ok(original.ok,original.reason);assert.deepEqual(outputBytes(original.outputs.find(o=>/\.cii$/i.test(o.name))),new Uint8Array(fs.readFileSync(new URL('../'+paths[1],import.meta.url))));
  const projection=await convertRoute('uxml-to-xml',copy.text,'edited.uxml',{baseUrl,xmlMode:'projection'});assert.ok(projection.blocked);

  console.log(JSON.stringify({benchmark:'BM V11/V14 UXML',counts:docs.map(d=>({objects:d.objects.size,types:d.types.size,sha:d.sha})),sourceBackedNativeRegenerationHeld:true}));
 }finally{server.kill()}
});
test('Conflicting raw/normalized component classes are visible and cannot admit name transfer',async()=>{
 const a=await discover(toUxmlXml({components:[{id:'bad',type:'ELBOW',normalizedType:'PIPE',normalized:{type:'PIPE'},name:'old'},{id:'good',type:'PIPE',name:'clean'}]})),b=await discover(toUxmlXml({components:[{id:'target',type:'PIPE',name:'target'},{id:'other',type:'PIPE',name:'other'}]}));
 const x=type(a,'CLASSIFICATION_CONFLICT'),y=type(b,'PIPE');assert.ok(x&&y);assert.ok(a.warnings.some(w=>w.includes('conflicting declared/normalized classification')));const r=typeRule(a,b,x.key,y.key),p=objectPair(a,b,r,x.objects[0],y.objects[0]),f=fieldRule(a,b,r,'/name','/name'),l=preview(a,b,[r],[p],[f]);assert.equal(l.rows[0].status,'CLASSIFICATION_CONFLICT_REVIEW');await assert.rejects(exportCopy(a,b,[r],[p],[f],'A→B',[l.rows[0].id]),/held or stale/);
 const clean=type(a,'PIPE'),rr=typeRule(a,b,clean.key,y.key),pp=objectPair(a,b,rr,clean.objects[0],y.objects[1]),ff=fieldRule(a,b,rr,'/name','/name');assert.equal(preview(a,b,[rr],[pp],[ff]).rows[0].status,'METADATA_COPY_REVIEW');
});
test('UX-IR-01 strict XML parser rejects malformed untouched and edited attributes, invalid markup and refs',async()=>{
 const xml=model('A');
 const bad=['<UXML><X a="raw & x"/></UXML>','<UXML><X a="raw < x"/></UXML>','<UXML><X a="&#0;"/></UXML>','<UXML><X a="&#xD800;"/></UXML>','<UXML><p:X/></UXML>','<UXML><!--x--y--></UXML>','<UXML><![CDATA[x]]>]]></UXML>','<UXML/><UXML/>','<?xml version="1.0" encoding="UTF-16"?><UXML/>','<UXML><X a="1"a2="2"/></UXML>','<UXML xmlns:a="urn:a" xmlns:b="urn:a"><X a:x="1" b:x="2"/></UXML>',xml.replace('A name','A &ampbroken name')];
 for(const x of bad)await assert.rejects(discover(x),/XML|UXML/);
 const raw='\ufeff<?xml version="1.0" encoding="UTF-8"?>\r\n<UXML><X data="{&quot;value&quot;:&quot;a&amp;b&lt;c&#x20;é&quot;}"/><Other><![CDATA[a<b&c]]></Other></UXML>';
 const d=await discover(raw);assert.equal(d.text,raw);assert.equal([...d.objects.values()].find(o=>o.collection==='X').value.value,'a&b<c é');
 assert.equal([...d.objects.values()].find(o=>o.collection==='Other').value['#text'],'a<b&c');
});
test('UX-IR-03 missing, blank, numeric or alias-only identity remains inspectable but not writable',async()=>{
 const src=await discover(model('A')),x=type(src,'PIPE');
 for(const id of [undefined,null,'','   ',17]) {
  const g=fromUxmlXml(model('B'));g.components[0].id=id;g.components[0].NodeNumber='B-pipe';const b=await discover(toUxmlXml(g)),y=type(b,'PIPE'),r=typeRule(src,b,x.key,y.key),pair=objectPair(src,b,r,x.objects[0],y.objects[0]),f=fieldRule(src,b,r,'/name','/name');
  for(const dir of ['A→B','B→A']){const ledger=preview(src,b,[r],[pair],[f],dir);assert.equal(ledger.rows[0].status,'REVIEW_ONLY');await assert.rejects(exportCopy(src,b,[r],[pair],[f],dir,[ledger.rows[0].id]),/held or stale/);}
 }
});
