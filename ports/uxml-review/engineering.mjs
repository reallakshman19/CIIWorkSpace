// Bounded normalized support-law review policy, not a source/native writer.
// No generic property copy, no inferred host, no implicit defaults.
import {readAxes} from '../../vendor/converters/vendor/uxml-axes/uxml-axes.mjs';
import {uniqueCanonicalObject,authoredObject,exactStationReview,pointWitness,coordinateClaims,exactWitnessCell,exactWitnessCoincident,typedSupportInventory,decimalNumberWitness} from './identity.mjs';
const pos=o=>o?.xyz;
const d=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
const key=(s)=>String(s??'');
const certain=new Set(['EXPLICIT_ENGINEERING','EXACT_SOURCE']);
const allowedLaw=new Set(['kind','frame','direction','unilateral','gap','stiffness','frictionCoefficient']);
const fieldSet=new Set(['/restraint/frictionCoefficient','/restraint/gap','/restraint/stiffness']);
function hasCoupling(value){
 const todo=[value];while(todo.length){const v=todo.pop();if(!v||typeof v!=='object')continue;for(const [k,x] of Object.entries(v)){if(/(?:cnode|connect(?:ed)?node|coupling|additionalrestraints)/i.test(k.replace(/[-_\s]/g,''))&&x!==null&&x!==0&&x!==''&&!(Array.isArray(x)&&!x.length))return true;if(x&&typeof x==='object')todo.push(x)}}return false;
}
const indexCache=new WeakMap();
function index(doc){
 if(indexCache.has(doc))return indexCache.get(doc);
 const byId=new Map(),dupes=new Set(),supports=[],cells=new Map(),unresolved=[];
 const {header:head,units}=doc.authorityMetadata??{};let coupled=false;
 for(const o of doc.objects.values()){const k=JSON.stringify([o.collection,o.id]);if(byId.has(k))dupes.add(k);else byId.set(k,o);if(o.collection==='Supports')supports.push(o);if(['Components','Supports','Ports','Anchors','Segments','Pipelines','Header','Adapter'].includes(o.collection)&&hasCoupling(o.value))coupled=true;}
 const by=(collection,id)=>{if(typeof id!=='string'||!id.trim())return null;const k=JSON.stringify([collection,id]),o=byId.get(k);return !dupes.has(k)&&uniqueCanonicalObject(doc,o)?o:null};
 // Retain every complete coordinate claim as a conservative possible
 // competing support location. Conflicting complete claims cannot qualify
 // their own support, but must not blanket-block a separate clear station.
 // Incomplete claims still have an unknown competing location.
 for(const o of supports){
  const p=by('Anchors',o.value.supportAnchorId),claims=coordinateClaims(p);
  if(!claims.complete){unresolved.push(o.key);continue;}
  for(const point of claims.consistent?[claims.points[0]]:claims.points){
   const k=exactWitnessCell(point).join(',');if(!cells.has(k))cells.set(k,[]);cells.get(k).push({o,point});
  }
 }
 const result={by,head,units,coupled,unresolved,hasOther(p,o){const point=pointWitness(p),b=exactWitnessCell(point);if(!b)return true;for(let i=-1n;i<=1n;i++)for(let j=-1n;j<=1n;j++)for(let k=-1n;k<=1n;k++)for(const n of cells.get([b[0]+i,b[1]+j,b[2]+k].join(','))??[])if(n.o.key!==o.key&&exactWitnessCoincident(n.point,point))return true;return false}};
 indexCache.set(doc,result);return result;
}
function validateStation(doc,o){
 if(!doc.pristine||!doc.canonicalModel||o.collection!=='Supports'||!o.canonical)return {ok:false,reason:'Require source-independent canonical UXML support'};
 const idx=index(doc),head=idx.head;
 try{if(!readAxes({header:head}).stated||!/^(?:authored|synthetic)/i.test(head?.axes?.source?.format??''))return {ok:false,reason:'Explicit axes required'}}catch(e){return {ok:false,reason:e.message}}
 const u=idx.units;
 if(u?.coordinates!=='MM'||u?.length!=='MM')return {ok:false,reason:'Explicit MM coordinate/length authority required'};
 const v=o.value,inventory=typedSupportInventory(v);if(!inventory.ok)return inventory;const r=inventory.law;
 if(v.supportKind!=='REST'||!r||r.kind!=='REST'||r.frame!=='GLOBAL'||r.direction!=='Z'||r.unilateral!==true||Object.keys(r).some(k=>!allowedLaw.has(k))||hasCoupling(v))return {ok:false,reason:'Require a single uncoupled global one-way +Z REST'};
 const by=idx.by;
 if(by('Supports',o.canonicalId)!==o)return {ok:false,reason:'Missing or duplicate canonical support identity'};
 const c=by('Components',v.componentId),p=by('Anchors',v.supportAnchorId);
 if(c?.semantic!=='SUPPORT'||c.value.supportId!==o.id||!c.value.anchorIds?.includes(p?.id)||!pos(p)||p.value.componentId!==c.id)return {ok:false,reason:'Missing reciprocal support component and anchor ownership'};
 const h=inventory.host,pipe=by('Components',h.componentId),seg=by('Segments',h.segmentId);
 if(!certain.has(h.confidence)||pipe?.semantic!=='PIPE'||seg?.value.componentId!==pipe.id||!pipe.value.segmentIds?.includes(seg.id)||seg.value.type!=='PIPE_AXIS'||h.distanceMm!==0||typeof h.stationMm!=='number'||!Number.isFinite(h.stationMm))return {ok:false,reason:'Require unique explicit straight pipe host and station'};
 const A=by('Anchors',seg.value.startAnchorId),B=by('Anchors',seg.value.endAnchorId);
 if(!pos(A)||!pos(B)||A.value.componentId!==pipe.id||B.value.componentId!==pipe.id||!pipe.value.anchorIds?.includes(A.id)||!pipe.value.anchorIds?.includes(B.id))return {ok:false,reason:'Host has unresolved endpoint references'};
 if(![p,A,B].every(pointWitness))return {ok:false,reason:'Conflicting or malformed point/position coordinate declaration'};
 if(![o,c,p,pipe,seg,A,B].every(x=>authoredObject(doc,x)))return {ok:false,reason:'Unresolved or native-source provenance in affected support/host graph'};
 const distance=decimalNumberWitness(o.fields.get('/hostCandidates/0/distanceMm'));if(!distance||distance.coefficient!==0n)return {ok:false,reason:'Require exact zero distance host witness'};
 const station=exactStationReview(A,B,p,o.fields.get('/hostCandidates/0/stationMm'));if(!station.ok)return station;
 if(idx.coupled||idx.unresolved.length)return {ok:false,reason:'Coupled or unresolved restraint inventory requires independent qualification'};
 if(idx.hasOther(p,o))return {ok:false,reason:'Another support occupies the station'};
 return {ok:true,law:r};
}
export function supportLawAdmission(a,b,x,y,fp,tp,s,t){
 if(fp!==tp||!fieldSet.has(fp))return {ok:false,reason:'No qualified support-law field rule'};
 const A=validateStation(a,x),B=validateStation(b,y);if(!A.ok||!B.ok)return {ok:false,reason:A.reason??B.reason};
 if(s?.type!=='number'||t?.type!=='number'||!Number.isFinite(s.value)||!Number.isFinite(t.value))return {ok:false,reason:'Both existing values must be explicit finite numbers'};
 // Coefficient dimensionless; gap and stiffness require explicit units.
 const unit=(doc,key)=>index(doc).units?.[key];
 if(fp.endsWith('/gap')&&(unit(a,'gap')!=='MM'||unit(b,'gap')!=='MM'))return {ok:false,reason:'Explicit gap unit MM required'};
 if(fp.endsWith('/stiffness')&&(unit(a,'stiffness')!=='N/MM'||unit(b,'stiffness')!=='N/MM'))return {ok:false,reason:'Explicit N/MM stiffness required'};
 if(s.value<0||t.value<0||fp.endsWith('/stiffness')&&(s.value<=0||t.value<=0))return {ok:false,reason:'Negative law or rigid/default stiffness transition is unqualified'};
 return {ok:true,reason:'Existing unique explicit same-axis REST law; UXML review copy only; no native regeneration'};
}
