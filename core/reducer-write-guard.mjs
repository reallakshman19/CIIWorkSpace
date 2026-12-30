// Independent native-profile postimage guard for a newly allocated reducer.
// Runs in the UI session as well as the fitting worker; no structural-only pass.
import {inspectNativeProfile} from './native-profile.mjs';
const need=(ok,msg)=>{if(!ok)throw Error('WARNING_REDUCER_AUTHORITY: '+msg)};
const near=(x,y)=>Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<=.01;
const exact=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>Number.isFinite(v)&&Math.abs(v-b[i])<=1e-8);
const eq=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>near(v,b[i]));
const dot=(x,y)=>x.reduce((t,v,i)=>t+v*y[i],0),norm=x=>Math.hypot(...x),scale=(x,k)=>x.map(v=>v*k),axis=(e,node)=>scale(e.delta,(e.from===node?1:-1)/norm(e.delta)),shape=(e,prior,node)=>{if(!prior||norm(e.delta)<1e-8||norm(prior.delta)<1e-8)return null;const d=scale(e.delta,e.from===node?1:-1),u=scale(axis(prior,node),-1),x=dot(d,u);return [x,norm(d.map((v,i)=>v-x*u[i]))]};
const nums=s=>(String(s).match(/[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[EeDd][+-]?\d+)?/g)||[]).map(x=>Number(x.replace(/[dD]/g,'E')));
function port(e,node){return e?.reducerOutlet&&e.to===node?[e.reducerOutlet.od,e.reducerOutlet.wall]:[e?.od,e?.wall]}
function terminalAnchor(n,node){return n.owners.filter(o=>o.family==='RESTRANT').some(o=>{for(let i=0;i<o.rawRows.length;i+=4){const q=o.rawRows.slice(i,i+4).flatMap(nums);if(String(q[0])===node&&q[1]===1)return true}return false})}
export function guardNewReducerPostimage(beforeText,afterText,preview){
 const a=inspectNativeProfile(beforeText),b=inspectNativeProfile(afterText);
 if(preview.status==='EXPLICIT_FITTING_POINTER_PREVIEW_ONLY')need(a.ok&&b.ok&&a.profile===b.profile,'fitting mutation requires native same-dialect pre/post admission');
 if(!a.ok||!b.ok||a.profile!==b.profile||b.counts[4]<=a.counts[4])return;
 need(a.geometryOk&&b.geometryOk&&a.elements.length===b.elements.length,'new reducer requires admitted unchanged member inventory');
 const actions=(preview.actions??[]).filter(x=>x.kind==='set_reducer'),newOwners=b.owners.filter(o=>o.family==='REDUCERS'&&o.pointer>a.counts[4]);
 need(preview.status==='EXPLICIT_FITTING_POINTER_PREVIEW_ONLY'&&actions.length===b.counts[4]-a.counts[4]&&newOwners.length===actions.length,'new reducer lacks source-bound fitting receipt or unique owner');
 const pointerCounts=new Map();for(const o of a.owners)if(o.family==='REDUCERS')pointerCounts.set(o.pointer,(pointerCounts.get(o.pointer)??0)+1);const templates=a.elements.filter(e=>e.reducerOutlet&&pointerCounts.get(e.pointers[12])===1);
 const selected=new Set(actions.map(q=>q.element)),nodes=new Map(a.nodes.map(n=>[n.id,n]));
 for(const o of newOwners){const q=actions.find(x=>x.pointer===o.pointer&&x.element===o.element),x=a.elements[o.element],y=b.elements[o.element];
  need(q&&typeof q.candidate_id==='string'&&q.candidate_id==='M15:TRANSITION:'+x.from&&q.adjacent_evidence&&x&&y&&x.from===y.from&&x.to===y.to&&!x.pointers[12]&&y.pointers[12]===o.pointer,'missing exact diagnosed transition, owner or endpoints');
  need(![0,1,2,8,12,13,14].some(i=>x.pointers[i]),'protected member cannot become a reducer');
  const adjacent=node=>(nodes.get(node)?.incident??[]).filter(i=>i!==x.index).map(i=>a.elements[i]);
  const prior=adjacent(x.from),far=adjacent(x.to);
  need(prior.length===1&&eq(port(prior[0],x.from),[y.od,y.wall])&&!near(x.od,y.od),'inlet must match unique source adjacent OD/WT at an original size transition');
  need(far.length===1?eq(port(far[0],x.to),[y.reducerOutlet?.od,y.reducerOutlet?.wall]):far.length===0&&terminalAnchor(a,x.to)&&eq([x.od,x.wall],[y.reducerOutlet?.od,y.reducerOutlet?.wall]),'outlet must match unique far port or original terminal-anchor witness');
  need(!near(y.od,y.reducerOutlet?.od)&&eq(q.inlet,[y.od,y.wall])&&eq(q.outlet,[y.reducerOutlet?.od,y.reducerOutlet?.wall]),'postimage reducer ports differ from reviewed evidence');
  const selectedShape=shape(x,prior[0],x.from),profile=y.reducerOutlet?.raw?.slice(2),matching=[];
  const neighbor=(e,node)=>(nodes.get(node)?.incident??[]).filter(i=>i!==e.index).map(i=>a.elements[i]);
  for(const t of templates){
   const l=neighbor(t,t.from),r=neighbor(t,t.to);if(l.length>1||r.length>1||!(l.length?near(port(l[0],t.from)[0],t.od):terminalAnchor(a,t.from))||!(r.length?near(port(r[0],t.to)[0],t.reducerOutlet.od):terminalAnchor(a,t.to)))continue;
   const direct=near(t.od,y.od)&&near(t.reducerOutlet.od,y.reducerOutlet.od),reverse=near(t.od,y.reducerOutlet.od)&&near(t.reducerOutlet.od,y.od);if(!direct&&!reverse)continue;
   const sh=direct?shape(t,l[0],t.from):shape(t,r[0],t.to);if(sh&&selectedShape&&selectedShape[0]>0&&sh.every((v,i)=>Math.abs(v-selectedShape[i])<=1))matching.push(t.reducerOutlet.raw.slice(2));
  }
  need(matching.length>0&&new Set(matching.map(x=>JSON.stringify(x))).size===1&&exact(profile,matching[0])&&exact(q.profile,profile),'native postimage profile lacks unique original shape/template authority');

 }
 for(const e of a.elements){const n=b.elements[e.index];need(n&&e.from===n.from&&e.to===n.to&&JSON.stringify(e.delta)===JSON.stringify(n.delta),'new reducer changed physical graph');if(!selected.has(e.index))need(eq([e.od,e.wall],[n.od,n.wall])||e.od===n.od&&e.wall===n.wall,'unselected member effective OD/WT changed (including carry-forward)');}
}
