// Geometry-first Method A bounded correspondence. Native originals preserved.
// Exact mutual positions first, explicit ambiguity; interval equivalence for
// straight ordinary pipe (never collapse component into pipe).
const sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),norm=v=>Math.hypot(...v),scale=(a,k)=>a.map(v=>v*k),plus=(a,b)=>a.map((v,i)=>v+b[i]),distance=(a,b)=>norm(sub(a,b)),close=(a,b,t)=>a!=null&&b!=null&&Math.abs(a-b)<=t;
const EPS=1e-8;const fitKinds=new Set([0,1,2,8,12,13,14]);const kind=e=>[...fitKinds].filter(k=>e.pointers[k]).map(k=>['BEND','RIGID','EXPJT','','','','','','OFFSETS','','SIF&TEES','','REDUCERS','FLANGES','EQUIPMNT'][k]).join('+')||'PIPE';
const geomProps=e=>[kind(e),e.od,e.wall];
const equality=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function key(p,t){return p.map(x=>Math.floor(x/t)).join(',')}
function neighbors(p,t){const q=p.map(x=>Math.floor(x/t)),a=[];for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++)a.push([q[0]+x,q[1]+y,q[2]+z].join(','));return a}
export function compareGeometry(a,b,{tolerance=1,angle=2,budget=500000,offset=[0,0,0],rotation=null,sourceComponent=null,targetComponent=null}={}){
 if(!a.geometryOk||!b.geometryOk||a.izup!==b.izup||!Number.isFinite(tolerance)||tolerance<=0||!Number.isFinite(budget)||budget<1||!Number.isFinite(angle)||angle<=0||angle>10||!Array.isArray(offset)||offset.length!==3||!offset.every(Number.isFinite))return {complete:false,reason:'Invalid frame/admission or compare settings',pairs:[],intervals:[],unresolved:[]};
 const an=a.nodes.filter(n=>(sourceComponent===null?n.coordinateFrame==='ORIGINAL_CII_COORDS_SEED':n.component===sourceComponent)),bn=b.nodes.filter(n=>(targetComponent===null?n.coordinateFrame==='ORIGINAL_CII_COORDS_SEED':n.component===targetComponent)),ag=new Map(),bg=new Map(),reverse=new Map(),checks={n:0};const rot=v=>rotation?rotation.map(row=>dot(row,v)):v,xyzA=n=>plus(rot(n.xyz),offset);
 const portIndex=(nodes,elements,source)=>{const lookup=new Map(nodes.map(n=>[n.id,n])),map=new Map(nodes.map(n=>[n.id,[]]));for(const e of elements){const d=e.delta??null;for(const [id,other,sign]of [[e.from,e.to,1],[e.to,e.from,-1]]){if(!map.has(id))continue;let v=d?scale(d,sign):null;if(!v){const p=lookup.get(id),q=lookup.get(other);if(p&&q)v=sub(q.xyz,p.xyz)}if(v&&norm(v)>EPS)map.get(id).push({axis:scale(source?rot(v):v,1/norm(v)),kind:kind(e),od:id===e.to&&e.reducerOutlet?e.reducerOutlet.od:e.od,wall:id===e.to&&e.reducerOutlet?e.reducerOutlet.wall:e.wall,index:e.index,lineName:e.lineName??null});}}return map};
 const portsA=portIndex(a.nodes,a.elements,true),portsB=portIndex(b.nodes,b.elements,false),cosPort=Math.cos(angle*Math.PI/180);
 function portsMatch(x,y){const p=portsA.get(x)??[],q=portsB.get(y)??[];if(p.length!==q.length||!p.length||p.length>12)return {status:'PORT_REVIEW',degreeA:p.length,degreeB:q.length};const options=p.map(v=>q.map((w,i)=>({w,i})).filter(({w})=>dot(v.axis,w.axis)>=cosPort&&v.kind===w.kind&&close(v.od,w.od,.01)&&close(v.wall,w.wall,.01)).map(z=>z.i));if(options.every(z=>z.length===1)&&new Set(options.flat()).size===q.length)return {status:'DIRECTED_PORTS_CORROBORATE',degreeA:p.length,degreeB:q.length};return {status:'PORT_CHANGE_OR_AMBIGUITY',degreeA:p.length,degreeB:q.length}};
 function add(grid,k,n){if(!grid.has(k))grid.set(k,[]);grid.get(k).push(n)}
 for(const n of bn)add(bg,key(n.xyz,tolerance),n);for(const n of an)add(ag,key(xyzA(n),tolerance),n);
 const candidates=[],byA=new Map(),byB=new Map();
 for(const n of an){const p=xyzA(n),near=[];
  for(const k of neighbors(p,tolerance))for(const m of bg.get(k)||[]){if(++checks.n>budget)return {complete:false,reason:'Spatial pair budget',pairs:[],intervals:[],unresolved:[]};const d=distance(p,m.xyz);if(d<=tolerance)near.push({id:m.id,distanceMm:d,degree:m.degree,od:m.od,wall:m.wall,portEvidence:portsMatch(n.id,m.id),nameCorroboration:!!n.nodeName&&n.nodeName===m.nodeName})}
  near.sort((x,y)=>x.distanceMm-y.distanceMm||String(x.id).localeCompare(String(y.id)));byA.set(n.id,near);for(const q of near){if(!byB.has(q.id))byB.set(q.id,[]);byB.get(q.id).push(n.id)}
 }
 const bById=new Map(bn.map(n=>[n.id,n])),pairs=[],unresolved=[];for(const n of an){const c=byA.get(n.id);if(c.length===1&&(byB.get(c[0].id)||[]).length===1){const m=bById.get(c[0].id);pairs.push({nodeA:n.id,nodeB:m.id,aXYZ:n.xyz,bXYZ:m.xyz,residual:sub(m.xyz,xyzA(n)),distanceMm:c[0].distanceMm,portEvidence:c[0].portEvidence,nameCorroboration:c[0].nameCorroboration,status:n.id===m.id?'MATCHED':'RENUMBERED',authority:'UNIQUE_SPATIAL_REVIEW',propertyChanged:!close(n.od,m.od,.01)||!close(n.wall,m.wall,.01),degreeChanged:n.degree!==m.degree});reverse.set(m.id,n.id)}
  else unresolved.push({side:'A',node:n.id,status:c.length?'AMBIGUOUS':'UNMATCHED',alternatives:c});}
 for(const n of bn)if(!reverse.has(n.id))unresolved.push({side:'B',node:n.id,status:byB.has(n.id)?'AMBIGUOUS':'UNMATCHED',alternatives:byB.get(n.id)||[]});
 const forward=new Map(pairs.map(p=>[p.nodeA,p.nodeB]));const anIds=new Set(an.map(n=>n.id)),bnIds=new Set(bn.map(n=>n.id));for(const n of a.nodes.filter(n=>!anIds.has(n.id)))unresolved.push({side:'A',node:n.id,status:'UNREGISTERED_COMPONENT'});
 for(const n of b.nodes.filter(n=>!bnIds.has(n.id)))unresolved.push({side:'B',node:n.id,status:'UNREGISTERED_COMPONENT'});
 // Bounded interval comparison on actual centerline. Indexed x/y/z bbox sweep
 // with no unsupported fitting-as-pipe inference. Builds one-to-many coverage
 // in each source row, and explicitly records ambiguity.
 const ma=new Map(an.map(n=>[n.id,xyzA(n)])),mb=new Map(bn.map(n=>[n.id,n.xyz]));
 const ae=a.elements.filter(e=>ma.has(e.from)&&ma.has(e.to)).map(e=>({...e,a:ma.get(e.from),b:ma.get(e.to)})),be=b.elements.filter(e=>mb.has(e.from)&&mb.has(e.to)).map(e=>({...e,a:mb.get(e.from),b:mb.get(e.to)}));
 const bounds=e=>({lo:e.a.map((x,i)=>Math.min(x,e.b[i])),hi:e.a.map((x,i)=>Math.max(x,e.b[i]))});const all=[...ae,...be],lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(const e of all)for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],e.a[i],e.b[i]);hi[i]=Math.max(hi[i],e.a[i],e.b[i])}
 const ax=[0,1,2].reduce((x,y)=>hi[y]-lo[y]>hi[x]-lo[x]?y:x),bb=be.map(e=>({...e,...bounds(e)})).sort((x,y)=>x.lo[ax]-y.lo[ax]),aa=ae.map(e=>({...e,...bounds(e)})).sort((x,y)=>x.lo[ax]-y.lo[ax]);
 let at=0,active=[];const intervals=[],coveredB=new Map(),cos=Math.cos(angle*Math.PI/180);
 for(const e of aa){const v=sub(e.b,e.a),L=norm(v);if(L<EPS){intervals.push({elementA:e.index,status:'ZERO_LENGTH_REVIEW'});continue}const u=scale(v,1/L);
  while(at<bb.length&&bb[at].lo[ax]<=e.hi[ax]+tolerance)active.push(bb[at++]);active=active.filter(q=>q.hi[ax]>=e.lo[ax]-tolerance);
  const covers=[];for(const q of active){if(++checks.n>budget)return {complete:false,reason:'Carrier overlap budget',pairs,intervals:[],unresolved};
   if([0,1,2].some(i=>q.lo[i]>e.hi[i]+tolerance||q.hi[i]<e.lo[i]-tolerance))continue;const w=sub(q.b,q.a),ll=norm(w);if(ll<EPS)continue;const uv=dot(u,scale(w,1/ll));if(Math.abs(uv)<cos)continue;
   const x=dot(sub(q.a,e.a),u),y=dot(sub(q.b,e.a),u),a0=Math.max(0,Math.min(x,y)),a1=Math.min(L,Math.max(x,y));if(a1-a0<EPS)continue;
   const off=p=>norm(sub(sub(p,e.a),scale(u,dot(sub(p,e.a),u))));if(Math.max(off(q.a),off(q.b))>tolerance)continue;
   const klass=kind(e),other=kind(q);if(klass!=='PIPE'||other!=='PIPE'){
    // Only complete matching typed footprint; no fitting splits.
    if(Math.abs(L-ll)>tolerance||!(distance(e.a,q.a)<=tolerance&&distance(e.b,q.b)<=tolerance||distance(e.a,q.b)<=tolerance&&distance(e.b,q.a)<=tolerance))continue;
   }
   const targetAxis=scale(w,1/ll),t0=dot(sub(plus(e.a,scale(u,a0)),q.a),targetAxis),t1=dot(sub(plus(e.a,scale(u,a1)),q.a),targetAxis);
   covers.push({elementB:q.index,fromMm:a0,toMm:a1,targetFromMm:Math.max(0,Math.min(ll,t0,t1)),targetToMm:Math.min(ll,Math.max(0,t0,t1)),targetLengthMm:ll,kindA:klass,kindB:other,odA:e.od,odB:q.od,wtA:e.wall,wtB:q.wall,propertyChanged:!equality(geomProps(e),geomProps(q)),orientation:uv<0?'REVERSED':'FORWARD',targetFrom:q.from,targetTo:q.to});
  }
  // When independently mapped endpoints identify one whole target member,
  // adjacent tiny projected end slivers from native coordinate quantization
  // are not a split/merge or a change of engineering record. Keep witnesses.
  const mf=forward.get(e.from),mt=forward.get(e.to),fullEndpoint=covers.filter(c=>mf&&mt&&((c.targetFrom===mf&&c.targetTo===mt)||(c.targetFrom===mt&&c.targetTo===mf))&&c.fromMm<=tolerance&&c.toMm>=L-tolerance),ignoredEndSlivers=[];
  if(fullEndpoint.length===1){const whole=fullEndpoint[0],others=covers.filter(c=>c!==whole);if(others.every(c=>c.toMm-c.fromMm<=tolerance&&(c.fromMm<=tolerance||c.toMm>=L-tolerance)&&[c.targetFrom,c.targetTo].some(id=>id===mf||id===mt))){ignoredEndSlivers.push(...others);covers.length=0;covers.push(whole)}}
  covers.sort((x,y)=>x.fromMm-y.fromMm||x.toMm-y.toMm);let end=0,amb=false,covered=0;for(const c of covers){if(c.fromMm<end-tolerance)amb=true;covered+=Math.max(0,c.toMm-Math.max(end,c.fromMm));end=Math.max(end,c.toMm)}
  const full=covered>=L-tolerance&&end>=L-tolerance;let status=amb?'AMBIGUOUS_OVERLAP':!covers.length?'UNMATCHED_A':!full?'PARTIAL_COVERAGE':covers.some(c=>c.propertyChanged)?'PROPERTY_OR_COMPONENT_CHANGED':covers.length>1?'SEGMENTATION_ONLY':'GEOMETRY_MATCH';
  if(!amb)for(const c of covers){if(!coveredB.has(c.elementB))coveredB.set(c.elementB,[]);coveredB.get(c.elementB).push(e.index)}
  intervals.push({elementA:e.index,fromA:e.from,toA:e.to,lengthMm:L,coveredMm:covered,status,covers,ignoredEndSlivers});
 }
 for(const e of be)if(!coveredB.has(e.index))intervals.push({elementB:e.index,fromB:e.from,toB:e.to,status:'UNMATCHED_B'});
 for(const e of intervals)if(e.status==='GEOMETRY_MATCH'&&e.covers?.some(c=>(coveredB.get(c.elementB)||[]).length>1))e.status='SEGMENTATION_ONLY';
 // Reverse coverage is measured as a union on the TARGET axis. A tiny
 // intersection does not establish a fully compared target member.
 const targetSpans=new Map();for(const row of intervals)if(row.status!=='AMBIGUOUS_OVERLAP')for(const c of row.covers??[]){if(!targetSpans.has(c.elementB))targetSpans.set(c.elementB,[]);targetSpans.get(c.elementB).push({fromMm:c.targetFromMm,toMm:c.targetToMm,elementA:row.elementA})}
 const targetCoverage=be.map(e=>{const len=distance(e.a,e.b),spans=(targetSpans.get(e.index)??[]).sort((x,y)=>x.fromMm-y.fromMm||x.toMm-y.toMm);let end=0,covered=0,ambiguous=false;for(const q of spans){if(q.fromMm<end-tolerance)ambiguous=true;covered+=Math.max(0,q.toMm-Math.max(end,q.fromMm));end=Math.max(end,q.toMm)}return {elementB:e.index,lengthMm:len,coveredMm:covered,spans,status:ambiguous?'AMBIGUOUS_TARGET_OVERLAP':!spans.length?'UNMATCHED_B':len-covered>tolerance?'PARTIAL_TARGET_COVERAGE':'FULL_TARGET_COVERAGE'}})
 const compPairs=new Map();const axNodes=new Map(a.nodes.map(n=>[n.id,n])),byNodes=new Map(b.nodes.map(n=>[n.id,n]));for(const p of pairs){const ca=axNodes.get(p.nodeA)?.component,cb=byNodes.get(p.nodeB)?.component,k=String(ca)+'|'+String(cb);if(!compPairs.has(k))compPairs.set(k,{componentA:ca,componentB:cb,matchedNodes:0,portCorroborated:0,lineNamesA:new Set(),lineNamesB:new Set()});const g=compPairs.get(k);g.matchedNodes++;if(p.portEvidence?.status==='DIRECTED_PORTS_CORROBORATE')g.portCorroborated++;for(const q of portsA.get(p.nodeA)??[])if(q.lineName)g.lineNamesA.add(q.lineName);for(const q of portsB.get(p.nodeB)??[])if(q.lineName)g.lineNamesB.add(q.lineName)}
 const correspondence=[...compPairs.values()].map(g=>({...g,lineNamesA:[...g.lineNamesA].sort(),lineNamesB:[...g.lineNamesB].sort(),authority:'CORROBORATION_ONLY'}));
 // An unmatched degree-two station between two mutually mapped physical
 // neighbors can be offered as a relocation candidate. It is NOT promoted
 // to a unique spatial pair; no numbering hint or walk through a branch.
 const relocatedStationCandidates=[];if(pairs.length<an.length&&pairs.length<bn.length){const nearByNode=(nodes,els)=>{const m=new Map(nodes.map(n=>[n.id,[]]));for(const e of els){m.get(e.from)?.push({neighbor:e.to,kind:kind(e),index:e.index});m.get(e.to)?.push({neighbor:e.from,kind:kind(e),index:e.index})}return m},na=nearByNode(an,a.elements),nb=nearByNode(bn,b.elements),targetUsed=new Set(forward.values()),targetStation=new Map(),stationKey=q=>q.map(n=>n.neighbor+'|'+n.kind).sort().join('~');
 for(const n of bn){if(targetUsed.has(n.id))continue;const q=nb.get(n.id);if(q?.length!==2||q[0].neighbor===q[1].neighbor||!q.every(x=>targetUsed.has(x.neighbor)))continue;const k=stationKey(q);if(!targetStation.has(k))targetStation.set(k,[]);targetStation.get(k).push(n)}
 for(const n of an){if(forward.has(n.id))continue;const q=na.get(n.id);if(q?.length!==2||q.some(x=>!forward.has(x.neighbor))||q[0].neighbor===q[1].neighbor)continue;const k=stationKey(q.map(z=>({...z,neighbor:forward.get(z.neighbor)}))),c=targetStation.get(k)??[];if(c.length!==1)continue;const m=c[0];relocatedStationCandidates.push({nodeA:n.id,nodeB:m.id,neighborsA:q.map(x=>x.neighbor),neighborsB:nb.get(m.id).map(x=>x.neighbor),sourceEdges:q.map(x=>x.index),targetEdges:nb.get(m.id).map(x=>x.index),aXYZ:n.xyz,bXYZ:m.xyz,delta:sub(m.xyz,xyzA(n)),distanceMm:distance(m.xyz,xyzA(n)),status:'RELOCATED_STATION_REVIEW',authority:'UNCONFIRMED_TOPOLOGY_CANDIDATE'})}
 const targetClaims=new Map();for(const q of relocatedStationCandidates){targetClaims.set(q.nodeB,(targetClaims.get(q.nodeB)??0)+1)}for(const q of relocatedStationCandidates)if(targetClaims.get(q.nodeB)>1){q.status='RELOCATED_STATION_AMBIGUOUS';q.authority='HOLD'}}

 return {complete:true,pairs,intervals,unresolved,componentCorrespondence:correspondence,relocatedStationCandidates,targetCoverage,checks:checks.n,sourceNodeCount:a.nodes.length,targetNodeCount:b.nodes.length,coverage:{matched:pairs.length,unresolved:unresolved.length},authority:'GEOMETRIC_REVIEW_ONLY',limitations:'Straight collinear intervals and typed whole footprints only; actual bend/special geometry and semantic source data require additional review.'};
}
