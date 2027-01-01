import fs from 'node:fs';
import {parseSections} from '../core/native-profile.mjs';
const f=x=>String(x).padStart(13,' ');
const set=(row,i,v)=>row.slice(0,2+i*13)+f(v)+row.slice(15+i*13);
const edit=(text,mutate,offset=1)=>{const p=parseSections(text),at=p.headers.get('COORDS')+1+offset;p.lines[at]=mutate(p.lines[at]);return p.lines.join(p.eol)};
export function coordsCases(){
 const out=[];
 for(const [dialect,file] of [[11,'benchmarks/synthetic/D01_facing_40mm.CII'],[14,'ports/names/demo-v14.CII']]){
  const target=fs.readFileSync(new URL('../'+file,import.meta.url),'utf8'),p=parseSections(target),at=p.headers.get('ELEMENTS')+2;
  for(const i of [0,1])p.lines[at+i*15]=set(p.lines[at+i*15],0,8);
  const source=p.lines.join(p.eol);
  for(const [name,mutate,offset,hold,globalHold] of [
   ['trailing',r=>r+'XYZ',1,true,false],['embedded',r=>set(r,1,'0.000X'),1,true,false],['prefix',r=>'X '+r.slice(2),1,true,false],
   ['short',r=>r.slice(1),1,true,false],['bad-count',r=>r+'X',0,true,true],['underflow',r=>set(r,1,'1E-400'),1,true,false],
   ['clean',r=>r,1,false,false],['spaces',r=>r+'   ',1,false,false],['decimal-E-D',r=>set(set(r,1,'0E+2'),2,'0D-2'),1,false,false]
  ])for(const side of ['source','target'])for(const direction of ['A_TO_B','B_TO_A']){
   const s=side==='source'?edit(source,mutate,offset):source,t=side==='target'?edit(target,mutate,offset):target;
   out.push({id:'synthetic-'+dialect+'-'+name+'-'+side+'-'+direction,a:direction==='A_TO_B'?s:t,b:direction==='A_TO_B'?t:s,direction,hold,globalHold});
  }
 }
 return out;
}
export function expectedCoordsCase(c){
 return {offered:!c.hold,independent:!c.globalHold,reason:c.hold?true:false,...(c.hold?{isolated:true,mixed:true}:{}),...(!c.globalHold?{exact:true,undo:true}:{})};
}
