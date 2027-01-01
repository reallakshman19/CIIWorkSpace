// Authored synthetic controls: preserve exact native fixed-width rows; do
// not include source-backed project data or original independent witnesses.
import fs from 'node:fs';
import {parseSections} from '../core/native-profile.mjs';
const f=x=>String(x).padStart(13,' ');
const set=(row,i,v)=>row.slice(0,2+i*13)+f(v)+row.slice(15+i*13);
function changed(t,fn){const p=parseSections(t),at=p.headers.get('ELEMENTS')+1;fn(p.lines,at,p);return p.lines.join(p.eol)}
export function deltaCases(){
 const out=[];
 for(const [dialect,file] of [[11,'benchmarks/synthetic/D01_facing_40mm.CII'],[14,'ports/names/demo-v14.CII']]){
  const original=fs.readFileSync(new URL('../'+file,import.meta.url),'utf8');
  const setWalls=t=>changed(t,(l,i)=>{l[i+1]=set(l[i+1],0,8);l[i+16]=set(l[i+16],0,8)});
  for(const [name,mutate,hold] of [
   ['hex-x',r=>set(r,2,'0x3e8'),true],
   ['underflow-y',r=>set(r,3,'1E-400'),true],
   ['binary-z',r=>set(r,4,'0b0'),true],
   ['compound',r=>set(set(r,2,'0x3e8'),3,'1E-400'),true],
   ['negative-underflow-z',r=>set(r,4,'-1D-400'),true],
   ['scientific',r=>set(set(set(r,2,'1D+3'),3,'+0E-5'),4,'-0'),false],
   ['decimal',r=>set(set(r,2,'1000.000000'),4,'0.000'),false],
   ['ascii-padding',r=>r+'  ',false]
  ])for(const side of ['source','target'])for(const direction of ['A_TO_B','B_TO_A']){
   const mutateText=t=>changed(t,(l,i)=>{l[i]=mutate(l[i])});
   const s=side==='source'?mutateText(setWalls(original)):setWalls(original),t=side==='target'?mutateText(original):original;
   out.push({id:'delta-'+dialect+'-'+name+'-'+side+'-'+direction,a:direction==='A_TO_B'?s:t,b:direction==='A_TO_B'?t:s,direction,hold,globalHold:false});
  }
  // Both reviewed models use the same valid but large original seed. A
  // representable 1000 mm edge is allowed; a 1 mm edge cannot prove an
  // exactly representable derived coordinate 10^16+1.
  for(const [name,delta,hold] of [['large-origin-clean',1000,false],['large-origin-lost',1,true]])for(const direction of ['A_TO_B','B_TO_A']){
   const t=changed(original,(l,i,p)=>{l[i]=set(l[i],2,delta);const j=p.headers.get('COORDS')+2;l[j]=set(l[j],1,'1E16')});
   const s=setWalls(t);
   out.push({id:'delta-'+dialect+'-'+name+'-'+direction,a:direction==='A_TO_B'?s:t,b:direction==='A_TO_B'?t:s,direction,hold,globalHold:false});
  }
 }
 return out;
}
