// Replay the sealed R5 synthetic authority matrix through a real module worker.
// No externally sourced inputs or generated output are uploaded.
import fs from 'node:fs/promises';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
export async function replayR5(page,pr){
 const root=fileURLToPath(new URL('..',import.meta.url)),dir=await fs.mkdtemp(path.join(os.tmpdir(),'r5-browser-'));
 try{
  const run=spawnSync(process.execPath,[path.join(root,'tests/uxml-r5-frozen-replay.mjs'),String(pr),dir],{cwd:root,encoding:'utf8',maxBuffer:4*1024*1024});assert.equal(run.status,0,run.stderr);
  const logs=JSON.parse(run.stdout.trim());
  const witnesses=await Promise.all(logs.map(async r=>{const base=path.join(dir,pr+'-'+r.id+'-'+r.direction.replace('→','to'));return {...r,A:await fs.readFile(base+'-A.uxml','utf8'),B:await fs.readFile(base+'-B.uxml','utf8')}}));
  const results=await page.evaluate(async ({witnesses,pr})=>{
   const core=await import('/ports/uxml-review/core.mjs'),worker=new Worker('/ports/uxml-review/worker.mjs',{type:'module'});let seq=0;
   const call=(kind,args)=>new Promise((resolve,reject)=>{const id=++seq;worker.onmessage=({data})=>{if(data.id===id)resolve(data)};worker.onerror=e=>reject(Error(e.message));worker.postMessage({id,kind,args})});
   const obj=(d,c,id)=>[...d.objects.values()].find(o=>o.collection===c&&o.id===id);
   const approved=s=>['METADATA_COPY_REVIEW','SUPPORT_LAW_COPY_REVIEW','AUTHORED_PROCESS_COPY_REVIEW'].includes(s),result=[];
   try{
    for(const r of witnesses){
     const a=(await call('discover',[r.A])).result,b=(await call('discover',[r.B])).result;
     if(!a||!b){result.push({id:r.id,direction:r.direction,ok:r.expect==='HOLD',intake:true});continue;}
     const proc=r.id.startsWith('catalogue-')||r.id.startsWith('header-axes'),c=proc?'Components':'Supports',path=proc?'/derived/engineeringAttributes/TEMPERATURE-1':'/restraint/frictionCoefficient';
     const x=obj(a,c,proc?'A-C1':'A-REST'),y=obj(b,c,proc?'B-C1':'B-REST');
     const rule=core.typeRule(a,b,x.typeKey,y.typeKey),pair=core.objectPair(a,b,rule,x.key,y.key),f=core.fieldRule(a,b,rule,path,path);
     const args=[a,b,[rule],[pair],[f],r.direction],p=await call('preview',args);if(p.error)throw Error(p.error);const row=p.result.rows[0],out=await call('exportCopy',[...args,[row.id]]);
     if(r.expect==='ALLOW'){
      result.push({id:r.id,direction:r.direction,ok:approved(row.status)&&!!out.result&&out.result.receipt.postSha===r.postSha&&out.result.original===(r.direction==='A→B'?r.B:r.A),positive:true});continue;
     }
     const x2=obj(a,'Components','A-C2'),y2=obj(b,'Components','B-C2'),rule2=core.typeRule(a,b,x2.typeKey,y2.typeKey),pair2=core.objectPair(a,b,rule2,x2.key,y2.key),field2=core.fieldRule(a,b,rule2,'/name','/name');
     const args2=[a,b,[rule,rule2],[pair,pair2],[f,field2],r.direction],p2=await call('preview',args2);if(p2.error)throw Error(p2.error);
     const forced=await call('exportCopy',[...args2,p2.result.rows.map(v=>v.id)]),eligible=p2.result.rows.find(v=>v.id!==row.id&&approved(v.status));
     const other=eligible?await call('exportCopy',[...args2,[eligible.id]]):null;
     const validOther=!!eligible,otherExact=!eligible||(!!other.result&&other.result.original===(r.direction==='A→B'?r.B:r.A));
     result.push({id:r.id,direction:r.direction,ok:!approved(row.status)&&!!out.error&&!out.result&&!!forced.error&&!forced.result&&otherExact,isolated:!!out.error&&!out.result,mixed:!!forced.error&&!forced.result,validOther,otherExact});
    }
    return result;
   }finally{worker.terminate()}
  },{witnesses,pr});
  for(const r of results)assert.equal(r.ok,true,JSON.stringify(r));assert.equal(results.length,witnesses.length);
  const latest=results.filter(r=>/^(dual-coordinate-|additional-restraints-map|host-array-impostor)/.test(r.id));assert.equal(latest.length,16);for(const r of latest)assert.ok(r.isolated&&r.mixed&&r.validOther&&r.otherExact,JSON.stringify(r));
  console.log(JSON.stringify({r5WorkerPredicates:results.length,isolatedDenials:results.filter(r=>r.isolated).length,mixedDenials:results.filter(r=>r.mixed).length,mixedWithValidOther:results.filter(r=>r.validOther).length,latestR13R14Denials:latest.length,positiveExactCopies:results.filter(r=>r.positive).length}));
 }finally{await fs.rm(dir,{recursive:true,force:true})}
}
