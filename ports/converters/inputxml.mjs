// Source-native CAESAR InputXML mapping with an independent physical ledger
// gate. The upstream generic mapper is retained exactly, then any inferred
// geometry/unknown supports are screened against explicit native records.
import {parsePsi116Structure} from '../../vendor/converters/vendor/UxmlPsi116SchemaMapper.js';
import {mapInputXmlToUxml} from '../../vendor/converters/uxml/UxmlInputXmlSchemaMapper.js';
import {createUxmlDocument} from '../../vendor/converters/uxml/UxmlTypes.js';
import {validateUxmlDocument} from '../../vendor/converters/vendor/UxmlValidationGate.js';
import {axesBlock,inputXmlUp,toStored,problems} from '../../vendor/converters/vendor/uxml-axes/uxml-axes.mjs';
import {hash} from '../../vendor/converters/tabs/model-converters/history/archive.js';

const enc=new TextEncoder(),local=n=>String(n?.name||'').split(':').at(-1).toUpperCase();
const children=(n,name)=>(n?.children||[]).filter(x=>local(x)===name);
const descendants=(n,name)=>[...(local(n)===name?[n]:[]),...(n?.children||[]).flatMap(c=>descendants(c,name))];
const rawNumber=v=>v==null||!String(v).trim()||!Number.isFinite(Number(v))?null:Number(v);
const finite=v=>{const n=rawNumber(v);return n==null||Math.abs(n+1.0101)<1e-5?null:n;};
const node=v=>{const n=rawNumber(v);return Number.isSafeInteger(n)&&n>0?String(n):null;};
const xyz=(x,y,z)=>({x,y,z});
const arr=p=>[p.x,p.y,p.z];
const gap=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z);
const plus=(a,b,dir=1)=>xyz(a.x+dir*b.x,a.y+dir*b.y,a.z+dir*b.z);
const TOL=.0011; // canonical Pipeline writer's 0.001 mm coordinates/deltas
const rawAttrs=n=>Object.fromEntries(Object.entries(n.attributes||{}).map(([k,v])=>[k.toUpperCase(),v]));
const knownUnit=(root,model,options)=>{
  const stated=rawAttrs(model).LENGTH_UNITS||rawAttrs(root).LENGTH_UNITS||rawAttrs(root).DISTANCE_UNITS;
  const user=options.inputXmlLengthUnit??(Array.isArray(options.coordinateRows)&&options.coordinateRows.length?'mm':null);
  if(stated&&!/^mm$/i.test(String(stated)))throw Error('InputXML length units are not verified mm.');
  if(user&&!/^mm$/i.test(String(user)))throw Error('InputXML review mapper accepts explicit mm only.');
  if(!stated&&!user)throw Error('InputXML length unit absent; explicitly select mm or supply coordinate ledger.');
  return stated?'source-mm':'operator-reviewed-mm';
};
export const looksLikeCaesarInputXml=t=>/^\s*(?:<\?xml[\s\S]*?\?>\s*)?<CAESARII\b/i.test(t);

export async function mapCaesarInputXmlReview(text,name,sourceSha,options={}){
  if(/<!\s*(DOCTYPE|ENTITY)\b/i.test(text))throw Error('DTD/entity declarations forbidden.');
  const root=parsePsi116Structure(text);
  if(local(root)!=='CAESARII')throw Error('Expected CAESARII InputXML.');
  const models=children(root,'PIPINGMODEL');
  if(models.length!==1)throw Error('One direct PIPINGMODEL is required.');
  const model=models[0],modelAttrs=rawAttrs(model),records=children(model,'PIPINGELEMENT');
  if(!records.length||records.length!==descendants(root,'PIPINGELEMENT').length)throw Error('Every PIPINGELEMENT must belong to the direct PIPINGMODEL.');
  if(records.length>60000)throw Error('InputXML review model exceeds 60,000 element budget.');
  if(modelAttrs.NUMELT!=null&&rawNumber(modelAttrs.NUMELT)!==records.length)throw Error('InputXML NUMELT count mismatch.');
  const lengthAuthority=knownUnit(root,model,options),rawRestraints=descendants(root,'RESTRAINT').map(rawAttrs).filter(r=>node(r.NODE)&&finite(r.TYPE)!=null);
  const inferredUp=inputXmlUp(xyz(finite(modelAttrs.NORTH_X),finite(modelAttrs.NORTH_Y),finite(modelAttrs.NORTH_Z)),rawRestraints.map(r=>finite(r.TYPE)));
  const up=options.verticalAxis||options.inputXmlUp||inferredUp;
  if(!['+Y','+Z'].includes(up))throw Error('InputXML vertical axis not determined; explicitly choose +Y or +Z.');
  if(inferredUp&&up!==inferredUp)throw Error('Explicit vertical axis conflicts with source north/restraint evidence.');
  const points=new Map(),names=new Map(),providedRows=options.coordinateRows??[],rawEdges=[],adj=new Map();
  if(!Array.isArray(providedRows))throw Error('Coordinate ledger must be an array.');
  const bind=(id,p,authority)=>{
    if(!id||!arr(p).every(Number.isFinite))throw Error('Invalid absolute coordinate witness.');
    if(points.has(id)&&gap(points.get(id),p)>TOL)throw Error('Conflicting absolute coordinate witnesses at node '+id);
    if(!points.has(id))points.set(id,p);
  };
  for(const r of providedRows){
    const id=node(r.nodeNumber??r.node??r.id),p=xyz(rawNumber(r.x??r.X),rawNumber(r.y??r.Y),rawNumber(r.z??r.Z));
    bind(id,p,'coordinateRows');
    const label=String(r.nodeName??r.name??'').trim();
    if(label&&names.has(id)&&names.get(id)!==label)throw Error('Conflicting node names for coordinate witness '+id);
    if(label)names.set(id,label);
  }
  let od=null,wall=null;
  const add=(n,e)=>{const a=adj.get(n)||[];a.push(e);adj.set(n,a);};
  for(const [i,record] of records.entries()){
    const a=rawAttrs(record),from=node(a.FROM_NODE),to=node(a.TO_NODE),delta=xyz(finite(a.DELTA_X),finite(a.DELTA_Y),finite(a.DELTA_Z));
    if(!from||!to||from===to||!arr(delta).every(Number.isFinite)||Math.hypot(...arr(delta))<=0)throw Error('Invalid or unknown native vector/physical node at element '+(i+1));
    if(finite(a.DIAMETER)!=null)od=finite(a.DIAMETER);
    if(finite(a.WALL_THICK)!=null)wall=finite(a.WALL_THICK);
    if(!(od>0))throw Error('No verified explicit or inherited diameter at element '+(i+1));
    if(wall!=null&&(wall<0||2*wall>=od))throw Error('Invalid explicit/inherited wall at element '+(i+1));
    for(const [side,id]of [['FROM',from],['TO',to]]){
      const keys=['X','Y','Z'].map(k=>side+'_'+k);
      if(keys.some(k=>Object.hasOwn(a,k))){
        if(!keys.every(k=>finite(a[k])!=null))throw Error('Incomplete absolute InputXML endpoint at element '+(i+1));
        bind(id,xyz(...keys.map(k=>finite(a[k]))),'xml');
      }
      const label=String(a[side+'_NAME']||'').trim();
      if(label&&names.has(id)&&names.get(id)!==label)throw Error('Conflicting source/ledger node names at '+id);
      if(label)names.set(id,label);
    }
    const e={record:i+1,from,to,delta,od,wall,attrs:a,childRecords:record.children.map(c=>({tag:c.name,attributes:c.attributes,rawXml:text.slice(c.start,c.end)})),rawXml:text.slice(record.start,record.end)};
    rawEdges.push(e);add(from,{other:to,delta,dir:1});add(to,{other:from,delta,dir:-1});
  }
  if(providedRows.length&&[...adj.keys()].some(id=>!points.has(id)))throw Error('Supplied coordinate ledger does not cover every native endpoint.');
  let connectedComponents=0,relativeComponents=0;
  const seen=new Set();
  for(const id of adj.keys()){
    if(seen.has(id))continue;
    const members=[],stack=[id];seen.add(id);
    while(stack.length){const n=stack.pop();members.push(n);for(const e of adj.get(n)||[])if(!seen.has(e.other)){seen.add(e.other);stack.push(e.other);}}
    connectedComponents++;
    const seed=members.find(n=>points.has(n))||members[0];
    if(!points.has(seed)){points.set(seed,xyz(0,0,0));relativeComponents++;}
    const visited=new Set([seed]),queue=[seed];
    for(let i=0;i<queue.length;i++){
      const n=queue[i];
      for(const e of adj.get(n)||[]){
        const candidate=plus(points.get(n),e.delta,e.dir),p=points.get(e.other);
        if(p&&gap(candidate,p)>TOL)throw Error('Source DELTA mismatch at '+n+'→'+e.other);
        if(!p)points.set(e.other,candidate);
        if(!visited.has(e.other)){visited.add(e.other);queue.push(e.other);}
      }
    }
  }
  if(relativeComponents&&connectedComponents>1)throw Error('Disconnected InputXML spans have unresolved relative origins; no invented placement.');
  const basis=relativeComponents?'RELATIVE_SOURCE_VECTORS':'ABSOLUTE_SOURCE_COORDINATES';
  const ledger={
    coordinateRows:providedRows,
    reviewCoordinateRows:options.reviewCoordinateRows??[],
    identityLedgerText:options.identityLedgerText??'',
    coordinateLedgerText:options.coordinateLedgerText??'',
    verticalAxis:up,inputXmlLengthUnit:'mm',
    // Preserve rather than interpret upstream qualification details.
    sourceAudit:options.sourceAudit??options.audit??options.sourceDiagnostics??null,
    sourceRevision:options.sourceRevision??null,sourceReviewDiagnostics:options.sourceReviewDiagnostics??null,
    sourceReviewWarnings:options.sourceReviewWarnings??null,sourceReviewInput:options.sourceReviewInput??null
  };
  const ledgerText=JSON.stringify(ledger),ledgerSha=await hash(enc.encode(ledgerText));
  const sourceId='INPUTXML-ORIGINAL',ledgerId='INPUTXML-COORDINATE-IDENTITY-LEDGER';
  const doc=createUxmlDocument({
    header:{modelId:name,createdAt:new Date(0).toISOString(),createdBy:'cii-workbench-inputxml',axes:axesBlock('CAESARII_INPUTXML',up),purpose:'geometry-review-only',analysisRelease:'BLOCKED',reviewKind:'INPUTXML_NATIVE_DELTA_REVIEW',notes:'Geometry review only. Verified source deltas and recorded node identity; native engineering fields remain in exact original InputXML.',coordinateBasis:basis},
    sources:[{id:sourceId,format:'CAESARII_INPUTXML',name,hash:sourceSha,sourceText:text,role:'PRIMARY'},
      {id:ledgerId,kind:'coordinate-identity-ledger-v1',format:'PIPELINE_COORDINATE_IDENTITY_LEDGER',name:'coordinate-identity-ledger.json',hash:ledgerSha,sourceText:ledgerText,sourceSha256:sourceSha,role:'SUPPLEMENTARY'}],
    adapter:{name:'3D_Converters InputXML mapper + Workbench source vector gate',version:'01',scope:'REVIEW_ONLY'},
  });
  // Use the actual source mapper for type, records and anchor/segment roles.
  // No source mapper fallback position is accepted without independent vector
  // or absolute-coordinate verification.
  const mapped=mapInputXmlToUxml(text,doc,sourceId,{fileName:name});
  const pipe=doc.components.filter(c=>c.rawAttributes?.sourceTagName==='PIPINGELEMENT');
  if(!mapped.ok||pipe.length!==rawEdges.length)throw Error('Source-native mapper record coverage mismatch.');
  const physicalIds=new Set(pipe.map(c=>c.id));
  const removedSupportIds=new Set(doc.components.filter(c=>!physicalIds.has(c.id)).map(c=>c.id));
  const lost=[];
  // The mapper's nested support grouping can collapse native multiple slots.
  // Retain every source slot as raw record and withhold inferred support glyphs.
  doc.components=pipe;doc.supports=[];
  doc.anchors=doc.anchors.filter(a=>!removedSupportIds.has(a.componentId));
  doc.ports=doc.ports.filter(p=>!removedSupportIds.has(p.componentId));
  doc.segments=doc.segments.filter(s=>!removedSupportIds.has(s.componentId));
  const byId=new Map(doc.anchors.map(a=>[a.id,a])),portsByAnchor=new Map(doc.ports.map(p=>[p.anchorId,p]));
  const portGroups=new Map(),segmentsByComponent=new Map();
  for(const seg of doc.segments){const list=segmentsByComponent.get(seg.componentId)||[];list.push(seg);segmentsByComponent.set(seg.componentId,list);}
  for(const c of pipe){
    const e=rawEdges[Number(c.rawAttributes.sourceIndex)-1];
    if(!e||node(c.rawAttributes.FROM_NODE)!==e.from||node(c.rawAttributes.TO_NODE)!==e.to)throw Error('Source-native mapper changed record identity.');
    if(c.bore!==e.od)throw Error('Source-native mapper diameter differs from explicit/carry authority.');
    const w=e.wall??0;
    c.sourceRefs=[sourceId,ledgerId];
    c.rawSourceReferences=[{sourceId,record:e.record,from:e.from,to:e.to},{sourceId:ledgerId,from:e.from,to:e.to}];
    c.rawAttributes={...c.rawAttributes,'INPUTXML-RECORD-INDEX':e.record,'INPUTXML-RAW-RECORD':e.rawXml,'INPUTXML-AUXILIARY-RECORDS':e.childRecords,'INPUTXML-OD-MM':e.od,'INPUTXML-WALL-MM':e.wall,'INPUTXML-COORDINATE-AUTHORITY':basis};
    c.normalized={...c.normalized,type:c.normalizedType||c.type};
    c.derived={...c.derived,engineeringGeometry:{odMm:e.od,wallThicknessMm:w},sourceAnchorRolesExplicit:true};
    if(e.wall==null||w===0)c.rawAttributes['WALL-SPEC-UNAVAILABLE']=true;
    if(e.childRecords.length)lost.push({record:e.record,from:e.from,to:e.to,tags:e.childRecords.map(r=>r.tag)});
    const anchors=c.anchorIds.map(id=>byId.get(id));
    if(anchors.length!==2||!anchors.every(a=>a&&[e.from,e.to].includes(node(a.nodeNumber)))||new Set(anchors.map(a=>node(a.nodeNumber))).size!==2)
      throw Error('Unresolved source endpoint roles at element '+e.record);
    for(const a of anchors){
      const id=node(a.nodeNumber),p=toStored(points.get(id),up);
      a.point=p;a.nodeNumber=id;a.nodeLabel=names.get(id)||id;a.sourceRefs=[sourceId,ledgerId];a.sourceRef={sourceId,record:e.record,node:id,ledgerId};a.confidence='EXACT_SOURCE';
      const port=portsByAnchor.get(a.id);if(!port)throw Error('Missing native endpoint port.');
      port.point=p;
      const list=portGroups.get(id)||[];list.push(port);portGroups.set(id,list);
    }
    const segs=segmentsByComponent.get(c.id)||[];
    if(segs.length!==1)throw Error('Unresolved element centerline at element '+e.record+'; physical fitting role not guessed.');
    const seg=segs[0];seg.length=Math.hypot(...arr(e.delta));seg.lengthUnit='MM';
    if(c.type==='PIPE')seg.type='PIPE_AXIS';
    if(c.type!=='PIPE'){
      c.rawAttributes['INPUTXML-GEOMETRY-SCOPE']='SOURCE_CENTERLINE_ONLY; Fitting tangent and engineering law not qualified';
      // Existing mapper class/segment is retained, never replace a fitting by a pipe.
      lost.push({record:e.record,reason:'Complex fitting source centerline only; no tangent or branch geometry inferred.'});
    }
  }
  for(const ports of portGroups.values())if(ports.length===2){ports[0].connectsTo=ports[1].id;ports[1].connectsTo=ports[0].id;}
  for(const [id,ports]of portGroups)if(ports.length>2)lost.push({node:id,reason:'Multiple native endpoint ports; explicit tee/SIF review required, no automatic junction.'});
  doc.lossContract.push(...lost.map((r,i)=>({id:'IX-REVIEW-LOSS-'+(i+1),severity:'warning',code:'INPUTXML_NATIVE_AUX_UNASSESSED',status:'UNRESOLVED',scope:'Geometry only; exact raw source retained',details:r})));
  doc.diagnostics.push({id:'IX-REVIEW-BOUNDARY',severity:'warning',code:'INPUTXML_REVIEW_ONLY',message:'Original native XML and full identity/coordinate ledger are embedded. No CII writer or solver release from this review projection.',details:{coordinateBasis:basis,originalNativeRecordCount:records.length,retainedSlots:rawRestraints.length}});
  const validation=validateUxmlDocument(doc),axisProblems=problems(doc);
  if(validation.blockers.length||axisProblems.length)throw Error('InputXML review failed UXML schema/axes gate: '+[...validation.blockers.map(d=>d.code+': '+d.message),...axisProblems].slice(0,12).join('; '));
  return {doc,report:{validation:{blockerCount:validation.blockers.length,warnings:validation.warnings,axesProblems:axisProblems},sourceSha256:sourceSha,coordinateLedgerSha256:ledgerSha,sourceFormat:'CAESARII_INPUTXML',lengthAuthority,verticalAxis:up,coordinateBasis:basis,
    sourceRecords:records.length,sourceNodes:adj.size,projectedComponents:doc.components.length,projectedSegments:doc.segments.length,rawRestraintRows:rawRestraints.length,unassessed:lost,reviewOnly:true,analysisRelease:'HOLD'}};
}
