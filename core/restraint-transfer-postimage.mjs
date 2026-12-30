// Bounded reviewed transfer candidate. Never allocate a pointer, change topology,
// copy a restraint block, infer a deletion, change a type or transform an axis.
// The worker supplies a freshly rebuilt preview from its current mapping authority.
import {inspectNativeProfile,parseSections,shaText} from './native-profile.mjs';
import {restraintIndex} from './restraint-transfer-review.mjs';
const need=(condition,message)=>{if(!condition)throw Error(message)};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const pairKey=(a,b)=>JSON.stringify([a,b]);
export function frictionCandidates(preview){
 return (preview?.rows??[]).filter(r=>r.property==='nodeRestraints'&&r.proposed?.sameNative===true).flatMap(r=>
  (r.proposed.actions??[]).filter(a=>a.status==='CONDITIONAL_EXISTING_SLOT_CHANGE'&&same(a.changedFields,['friction'])).map(a=>({
   sourceNode:r.source.node,targetNode:r.target.node,from:a.target.friction,to:a.source.friction,pointer:a.target.pointer,slot:a.target.slot
  })));
}
export async function buildFrictionPostimage(a,b,preview,{previewSha,selectedPairs,commonGlobalAxesReviewed,acknowledged}={}){
 need(preview?.receiptSha256===previewSha&&preview?.write_authority==='NONE','Exact current reviewed preview required');
 need(commonGlobalAxesReviewed===true&&acknowledged===true,'Explicit physical mapping and common global +Y direction review required');
 need(Array.isArray(selectedPairs)&&selectedPairs.length>0&&selectedPairs.length<=60000,'Select at least one explicitly reviewed friction pair');
 const forward=preview.direction==='A_TO_B',source=forward?a:b,target=forward?b:a;
 need(await shaText(source)===preview.fromSha&&await shaText(target)===preview.toSha,'Stale source/target revision');
 const S=inspectNativeProfile(source),T=inspectNativeProfile(target);
 need(S.ok&&S.geometryOk&&T.ok&&T.geometryOk&&S.profile==='V14'&&T.profile==='V14'&&S.izup===T.izup&&same(S.units,T.units)&&S.izup===0,'Only matching admitted native V14 Y-up metric files are qualified');
 // Text writer must preserve original byte representation; mixed endings and
 // non-ASCII input are not qualified by the browser text intake contract.
 need(/^[\x09\x0A\x0D\x20-\x7E]*$/.test(target)&&/^[\x09\x0A\x0D\x20-\x7E]*$/.test(source),'Non-ASCII CII not qualified');
 const section=parseSections(target);need(section.lines.join(section.eol)===target,'Mixed line endings not qualified'); 
 const si=restraintIndex(S),ti=restraintIndex(T),candidates=new Map(frictionCandidates(preview).map(x=>[pairKey(x.sourceNode,x.targetNode),x]));
 const usedSource=new Set(),usedTarget=new Set(),changes=[],offsets=new Map();let cursor=0;
 const header=section.headers.get('RESTRANT');need(Number.isInteger(header),'Missing restraint section');
 for(let line=0;line<section.lines.length;line++){offsets.set(line,cursor);cursor+=section.lines[line].length+section.eol.length;}
 for(const p of selectedPairs){
  need(typeof p?.sourceNode==='string'&&typeof p?.targetNode==='string'&&p.confirmed===true&&!usedSource.has(p.sourceNode)&&!usedTarget.has(p.targetNode),'Duplicate or unreviewed selection');
  const c=candidates.get(pairKey(p.sourceNode,p.targetNode));need(c,'Selection outside qualified friction-only scope');
  const s=(si.get(c.sourceNode)??[]).filter(x=>x.type===14),t=(ti.get(c.targetNode)??[]).filter(x=>x.type===14);
  need(s.length===1&&t.length===1,'Ambiguous restraint slot');const x=s[0],y=t[0];
  need(x.cnode===null&&y.cnode===null&&same(x.cos,[0,1,0])&&same(y.cos,[0,1,0])&&x.incidentOwner&&y.incidentOwner&&x.ownerElements.length===1&&y.ownerElements.length===1&&x.physical&&y.physical&&x.stiffness===y.stiffness&&x.gap===y.gap&&x.friction===c.to&&y.friction===c.from&&x.friction>=0&&y.friction>=0&&x.friction!==y.friction&&y.pointer===c.pointer&&y.slot===c.slot,'Native slot no longer matches exact reviewed friction evidence');
  const line=header+1+(y.pointer-1)*24+(y.slot-1)*4,start=2+13*4,before=section.lines[line];
  need(before===y.rawRows[0]&&before.slice(start,start+13)===y.rawFields[4]&&x.rawFields[4].length===13,'Native fixed-field witness mismatch');
  const offset=offsets.get(line)+start;
  changes.push({sourceNode:c.sourceNode,targetNode:c.targetNode,pointer:y.pointer,slot:y.slot,line:line+1,byteOffset:offset,oldToken:y.rawFields[4],newToken:x.rawFields[4],from:y.friction,to:x.friction});
  usedSource.add(c.sourceNode);usedTarget.add(c.targetNode);
 }
 changes.sort((x,y)=>x.byteOffset-y.byteOffset);
 let output='',pos=0;for(const x of changes){need(x.byteOffset>=pos&&target.slice(x.byteOffset,x.byteOffset+13)===x.oldToken,'Overlapping/stale edit');output+=target.slice(pos,x.byteOffset)+x.newToken;pos=x.byteOffset+13;}output+=target.slice(pos);
 const Q=inspectNativeProfile(output);need(Q.ok&&Q.geometryOk&&same(Q.counts,T.counts)&&same(Q.elements,T.elements)&&same(Q.nodes,T.nodes)&&same(Q.frames,T.frames)&&same(Q.seeds,T.seeds)&&same(Q.units,T.units),'Postimage structural invariant failed');
 const qi=restraintIndex(Q),bySlot=new Map(changes.map(x=>[pairKey(x.pointer,x.slot),x]));let matched=0;
 need(qi.size===ti.size,'Restraint inventory changed');
 for(const [node,records] of ti){const after=qi.get(node);need(after?.length===records.length,'Restraint count/identity changed');
  for(let i=0;i<records.length;i++){const r=records[i],q=after[i],c=bySlot.get(pairKey(r.pointer,r.slot));if(!c){need(same(r,q),'Unrelated restraint changed');continue;}
   const intended=structuredClone(r);intended.friction=c.to;intended.rawFields[4]=c.newToken;const j=2+13*4;intended.rawRows[0]=r.rawRows[0].slice(0,j)+c.newToken+r.rawRows[0].slice(j+13);
   need(same(intended,q),'Restored restraint slot differs from exact intended postimage');matched++;
  }
 }
 need(matched===changes.length,'Missing native postimage witness');
 let restored='',prev=0;for(const x of changes){restored+=output.slice(prev,x.byteOffset)+x.oldToken;prev=x.byteOffset+13;}restored+=output.slice(prev);need(restored===target,'Undo not byte-exact');
 const receipt={schema:'cii-friction-transfer-review-copy-v1',status:'REVIEW_COPY_ONLY',write_authority:'NEW_COPY_ONLY_NOT_ENGINEERING_RELEASE',sourceSha:preview.fromSha,targetSha:preview.toSha,previewSha,mappingReceiptSha:preview.mappingReceiptSha,direction:preview.direction,changes,suppressed:frictionCandidates(preview).length-changes.length,postSha256:await shaText(output),undoSha256:await shaText(restored),originalUnchanged:true,output_text:output};
 return {...receipt,receiptSha256:await shaText(JSON.stringify(receipt))};
}
