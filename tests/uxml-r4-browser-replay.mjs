// Execute sealed reviewer witnesses through actual Chromium module worker.
import fs from 'node:fs/promises';import os from 'node:os';import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';import path from 'node:path';import assert from 'node:assert/strict';
export async function replayR4(page,pr){
 const root=fileURLToPath(new URL('..',import.meta.url));
 const dir=process.env.UXML_R4_EVIDENCE??await fs.mkdtemp(path.join(os.tmpdir(),'r4-browser-'));
 if(!process.env.UXML_R4_EVIDENCE){const run=spawnSync(process.execPath,[path.join(root,'tests/uxml-r4-frozen-replay.mjs'),String(pr)],{cwd:root,env:{...process.env,UXML_R4_EVIDENCE:dir},encoding:'utf8',maxBuffer:4*1024*1024});assert.equal(run.status,0,run.stderr);}
 const logs=async label=>(await fs.readFile(path.join(dir,label+'.jsonl'),'utf8')).trim().split('\n').map(JSON.parse);
 const fresh=await Promise.all((await logs('third-fresh')).map(async r=>{const base=path.join(dir,'third-fresh',pr+'-'+r.id+'-'+r.direction.replace('→','to'));return {...r,A:await fs.readFile(base+'-A.uxml','utf8'),B:await fs.readFile(base+'-B.uxml','utf8')}}));
 const sections=pr>=17?await Promise.all((await logs('third-section')).map(async r=>{const base=path.join(dir,'third-section',r.id);return {...r,A:await fs.readFile(base+'-A.uxml','utf8'),B:await fs.readFile(base+'-B.uxml','utf8')}})):[];
 const results=await page.evaluate(async ({fresh,sections,pr})=>{
  const core=await import('/ports/uxml-review/core.mjs'),worker=new Worker('/ports/uxml-review/worker.mjs',{type:'module'});let seq=0;
  const call=(kind,args)=>new Promise((resolve,reject)=>{const id=++seq;worker.onmessage=({data})=>{if(data.id===id)resolve(data)};worker.onerror=e=>reject(Error(e.message));worker.postMessage({id,kind,args})});
  const obj=(d,c,id)=>[...d.objects.values()].find(o=>o.collection===c&&o.id===id);
  const approved=s=>['METADATA_COPY_REVIEW','SUPPORT_LAW_COPY_REVIEW','AUTHORED_PROCESS_COPY_REVIEW'].includes(s),result=[];
  try{
   for(const r of fresh){
    const a=(await call('discover',[r.A])).result,b=(await call('discover',[r.B])).result;
    if(!a||!b){result.push({id:r.id,direction:r.direction,ok:r.expect==='HOLD',intake:true});continue;}
    const proc=r.id.startsWith('process-')||r.id.startsWith('catalogue-'),c=proc?'Components':'Supports',f=proc?'/derived/engineeringAttributes/TEMPERATURE-1':'/restraint/frictionCoefficient',x=obj(a,c,proc?'A-C1':'A-REST'),y=obj(b,c,proc?'B-C1':'B-REST');
    const rule=core.typeRule(a,b,x.typeKey,y.typeKey),pair=core.objectPair(a,b,rule,x.key,y.key),field=core.fieldRule(a,b,rule,f,f);
    const args=[a,b,[rule],[pair],[field],r.direction],p=await call('preview',args);if(p.error)throw Error(p.error);const row=p.result.rows[0],out=await call('exportCopy',[...args,[row.id]]);
    if(r.expect==='ALLOW'){result.push({id:r.id,direction:r.direction,ok:approved(row.status)&&!!out.result&&out.result.receipt.postSha===r.postSha&&out.result.original===(r.direction==='A→B'?r.B:r.A),positive:true});continue;}
    const x2=obj(a,'Components','A-C2'),y2=obj(b,'Components','B-C2'),rule2=core.typeRule(a,b,x2.typeKey,y2.typeKey),pair2=core.objectPair(a,b,rule2,x2.key,y2.key),field2=core.fieldRule(a,b,rule2,'/name','/name');
    const mixed=[a,b,[rule,rule2],[pair,pair2],[field,field2],r.direction],ledger=await call('preview',mixed);if(ledger.error)throw Error(ledger.error);
    const forced=await call('exportCopy',[...mixed,ledger.result.rows.map(v=>v.id)]);
    result.push({id:r.id,direction:r.direction,ok:!approved(row.status)&&!!out.error&&!out.result&&!!forced.error&&!forced.result,isolated:!!out.error&&!out.result,mixed:!!forced.error&&!forced.result,validOther:ledger.result.rows.some(v=>v.id!==row.id&&approved(v.status))});
   }
   for(const r of sections){
    const a=(await call('discover',[r.A])).result,b=(await call('discover',[r.B])).result,p=['Astart','Aend','Athird'].map(id=>({source:obj(a,'Anchors',id).key,target:obj(b,'Anchors',id).key}));
    const out=await call('intervalReview',[a,b,p,p,.001,r.direction]),row=out.result?.rows.find(x=>x.source==='AL:S');let ok=row?.status===r.intervalStatus,direct=null;
    if(pr===18){const x=obj(a,'Components','AL'),y=obj(b,'Components','AL'),rule=core.typeRule(a,b,x.typeKey,y.typeKey),pair=core.objectPair(a,b,rule,x.key,y.key),f=core.fieldRule(a,b,rule,'/derived/engineeringGeometry/odMm','/derived/engineeringGeometry/odMm'),v=await call('preview',[a,b,[rule],[pair],[f],r.direction]);direct=v.result?.rows[0]?.status;ok=ok&&direct===r.directStatus;}
    result.push({id:r.id,ok,interval:row?.status,direct});
   }
   return result;
  }finally{worker.terminate()}
 },{fresh,sections,pr});
 for(const r of results)assert.equal(r.ok,true,JSON.stringify(r));assert.equal(results.length,fresh.length+sections.length);
 await fs.writeFile(path.join(dir,'browser-r4.json'),JSON.stringify(results,null,2));
 console.log(JSON.stringify({r4WorkerPredicates:results.length+(pr===18?sections.length:0),isolatedDenials:results.filter(r=>r.isolated).length,mixedDenials:results.filter(r=>r.mixed).length,mixedWithValidOther:results.filter(r=>r.validOther).length,exactPositiveCopies:results.filter(r=>r.positive).length}));
}
