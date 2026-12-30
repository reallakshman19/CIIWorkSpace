// Bounded M14 component priority, no node removal, no protected member split.
// Allocate existing plain carrier rows to uncovered physical stations only
// when semantic endpoint ownership and exact unchanged non-OD fields permit.
const must=(v,m)=>{if(!v)throw Error(m)},eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const protectedFields=new Set([0,1,2,8,12,13,14]);
const isProtected=e=>e.pointers.some((v,i)=>v>0&&protectedFields.has(i));
const angle=(a,b)=>Math.acos(Math.max(-1,Math.min(1,a.reduce((s,v,i)=>s+v*b[i],0)/(Math.hypot(...a)*Math.hypot(...b)))))*180/Math.PI;
export function allocateComponentPriority(n,report,g){
 const elements=g.elements.map(i=>n.elements[i]),rows=elements.filter(e=>!isProtected(e)),parts=g.intervals,known=new Map(n.nodes.map(x=>[x.id,x.xyz]));
 must(g.kind==='COMPONENT_SUPERPOSITION_OVERLAP_REVIEW'&&parts?.length&&rows.length<=8&&rows.length>0,'Bounded superposition group required');
 must(!g.branch_nodes?.length&&parts.every(p=>p.selected_element!=null&&p.component_candidates.length<=1),'Unresolved branch/overlapping protected components: explicit allocation or split required');
 const protective=elements.filter(isProtected),directions=[];
 for(const e of protective){const slots=parts.filter(p=>p.selected_element===e.index);must(slots.length===1,'Interior protected station requires independent split/mass authority');const p=slots[0];if(e.from===String(p.from)&&e.to===String(p.to))directions.push(1);else if(e.from===String(p.to)&&e.to===String(p.from))directions.push(-1);else throw Error('Protected footprint cannot move')}
 must(directions.length&&directions.every(x=>x===directions[0]),'Protected component path direction ambiguous');
 const pipeParts=parts.filter(p=>!isProtected(n.elements[p.selected_element])).map(p=>{const x=directions[0]===1?String(p.from):String(p.to),y=directions[0]===1?String(p.to):String(p.from);return {...p,x,y,source:n.elements[p.selected_element],od:p.diameter_vote?.selected_od_mm??n.elements[p.selected_element].od}});
 must(pipeParts.length===rows.length&&parts.length===elements.length,'Row split/removal requires separate pointer/mass transaction');
 const lookup=rows.map(e=>{
  const owners=n.owners.filter(o=>o.element===e.index);must(owners.every(o=>['RESTRANT','NODENAME'].includes(o.family)),'Non-bounded auxiliary row ownership');
  const refs=owners.flatMap(o=>report.node_references.filter(r=>r.family===o.family&&r.pointer===o.pointer&&r.role!=='CNODE').map(r=>String(r.node)));
  return pipeParts.map((p,j)=>{
   if(!eq(e.rawFields.slice(6),p.source.rawFields.slice(6))||!eq(e.metadata,p.source.metadata)||e.resolvedProperties.materialId!==p.source.resolvedProperties.materialId)return null;
   if(!refs.every(r=>[p.x,p.y].includes(r))||e.fromName&&e.from!==p.x||e.toName&&e.to!==p.y)return null;
   if(!Number.isFinite(p.od)||p.od<=0||!known.has(p.x)||!known.has(p.y)||p.x===p.y)return null;
   const delta=known.get(p.y).map((v,k)=>v-known.get(p.x)[k]);if(Math.hypot(...delta)<1e-8)return null;
   const score=Number(e.index===p.source.index)*2+Number(e.from===p.x)*3+Number(e.to===p.y)*3;
   return {j,score,element:e.index,old_nodes:[Number(e.from),Number(e.to)],new_nodes:[Number(p.x),Number(p.y)],old_od_mm:e.od,new_od_mm:p.od,new_delta_mm:delta,old_length_mm:Math.hypot(...e.delta),new_length_mm:Math.hypot(...delta),direction_change_deg:angle(e.delta,delta),retained_refs:refs,source_winner:p.source.index};
  }).filter(Boolean)
 });
 let best=null,bestScore=-Infinity,ties=0;function visit(i,used,chosen,score){if(i===rows.length){if(score>bestScore){best=chosen.slice();bestScore=score;ties=1}else if(score===bestScore)ties++;return}for(const c of lookup[i])if(!used.has(c.j)){used.add(c.j);chosen.push(c);visit(i+1,used,chosen,score+c.score);chosen.pop();used.delete(c.j)}}visit(0,new Set(),[],0);
 must(best&&ties===1,'No unique pointer-preserving pipe allocation; explicit resolver review required');
 const actions=best.filter(c=>!eq(c.old_nodes,c.new_nodes)||c.old_od_mm!==c.new_od_mm);must(actions.length,'No changes');
 return actions;
}
