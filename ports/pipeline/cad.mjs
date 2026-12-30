/** Native Workbench profile CAD review controls. Actual source precision,
 * batch, object snap and markup algorithms; no source mutation without a
 * reviewed draft. */
import {PipelineProfileModel} from './source/tabs/pipeline-3d-model/pipeline-3d-model-cad-model.js';
import {SnapshotCommand,editTable2NodeCommand,editTable3DepthCommand,editTable3MarkerCommand,
  addTable2NodeCommand,addTable3DepthCommand,addTable3MarkerCommand} from './source/tabs/pipeline-3d-model/pipeline-3d-model-cad-commands.js';
import {moveTable2RowsCommand,moveTable3MarkerRowsCommand,deleteProfileRowsCommand} from './source/tabs/pipeline-3d-model/pipeline-3d-model-cad-batch-commands.js';
import {parsePipelineCadPrecisionScalar} from './source/tabs/pipeline-3d-model/pipeline-3d-model-cad-precision-parser.js';
import {acquirePipelineCadObjectSnap} from './source/tabs/pipeline-3d-model/pipeline-3d-model-cad-object-snap-engine.js';
import {createPipelineCadMarkupDocument,serializePipelineCadMarkupDocument} from './source/tabs/pipeline-3d-model/pipeline-3d-model-cad-markup-contracts.js';
import {PipelineCadMarkupModel} from './source/tabs/pipeline-3d-model/pipeline-3d-model-cad-markup-model.js';
import {resolvePipelineApprovedCatalogRegistry} from './source/tabs/pipeline-3d-model/pipeline-3d-model-approved-catalog-registry.js';
import {PIPELINE_APPROVED_CATALOG_PRODUCTION_INPUT_FIELDS} from './source/tabs/pipeline-3d-model/pipeline-3d-model-approved-catalog-production-input.js';

const cloned=x=>JSON.parse(JSON.stringify(x));
const groups=model=>[...model.table2Rows,...model.table3LengthRows,...model.table3DepthRows,...model.table3MarkerRows];
export const profileCadRows=raw=>groups(PipelineProfileModel.fromRaw(raw)).map(r=>cloned(r));
function value(raw,prior,depth=false){if(String(raw??'').trim()===''){if(!Number.isFinite(prior))throw new Error('Explicit precision value required');return prior;}
  const p=parsePipelineCadPrecisionScalar(raw,{depth});if(p.mode==='relative'&&!Number.isFinite(prior))throw new Error('Relative precision requires existing source value');
  return p.mode==='relative'?prior+p.value:p.value;
}
export function proposeProfileCadEdit(raw,{action,ids=[],x='',y='',label=''}={}){
 const model=PipelineProfileModel.fromRaw(raw),before=cloned(raw);
 if(!Array.isArray(ids)||new Set(ids).size!==ids.length)throw new Error('Unique source rows required');
 const selected=ids.map(id=>{const row=model.findRow(id);if(!row)throw new Error('Unknown source row '+id);return row;});
 let cmd;
 const single=()=>{if(selected.length!==1)throw new Error('Select exactly one source row');return selected[0];};
 if(action==='precision'){
  const r=single();
  if(r.sourceTable==='table2a')cmd=editTable2NodeCommand(model,r.id,{station:value(x,r.stationValue),elevation:value(y,r.elevationValue)});
  else if(r.sourceTable==='table3b')cmd=editTable3DepthCommand(model,r.id,{absoluteH:value(x,r.absoluteH),z:value(y,r.z,true)});
  else if(r.sourceTable==='table3c')cmd=editTable3MarkerCommand(model,r.id,{absoluteH:value(x,r.absoluteH),label:label.trim()||r.markerText});
  else throw new Error('Table 3A length anchors are edited explicitly in the raw table; no automatic relocation');
 }else if(action==='batch-elevation'){
  if(!selected.length||selected.some(r=>r.sourceTable!=='table2a'))throw new Error('Select only Table 2A rows for grade batch');
  cmd=moveTable2RowsCommand(model,selected.map(r=>({id:r.id,elevation:value(y,r.elevationValue)})));
 }else if(action==='batch-marker'){
  if(!selected.length||selected.some(r=>r.sourceTable!=='table3c'))throw new Error('Select only Table 3C rows for marker batch');
  cmd=moveTable3MarkerRowsCommand(model,selected.map(r=>({id:r.id,absoluteH:value(x,r.absoluteH)})));
 }else if(action==='delete'){
  if(!selected.length)throw new Error('Select source rows to delete');
  cmd=deleteProfileRowsCommand(model,ids);
 }else if(action==='add-marker'){
  if(!label.trim())throw new Error('Explicit marker name required');
  cmd=addTable3MarkerCommand(model,{absoluteH:value(x,NaN),markerText:label});
 }else if(action==='add-depth'){
  cmd=addTable3DepthCommand(model,{absoluteH:value(x,NaN),z:value(y,NaN,true)});
 }else if(action==='add-grade'){
  // source requires station and elevation; coordinate basis derived from
  // selected source anchors rather than inventing a drawing coordinate.
  const row=single();if(row.sourceTable!=='table2a')throw new Error('Select a Table 2A source anchor');
  cmd=addTable2NodeCommand(model,{stationValue:value(x,row.stationValue),elevationValue:value(y,row.elevationValue),afterId:row.id});
 }else throw new Error('Unsupported CAD source action');
 cmd.execute();
 const after=model.serializeRaw();
 if(groups(model).filter(r=>r.sourceTable==='table2a'&&Number.isFinite(r.stationValue)&&Number.isFinite(r.elevationValue)).length<2)throw new Error('Table 2 authority minimum');
 // Source model reparse proves output contract; exact input retained in before
 // for undo, no original source text overwritten.
 PipelineProfileModel.fromRaw(after);
 return {schema:'CiiWorkbench.PipelineCadPreview.v1',authority:'REVIEW_DRAFT',action,ids,before,after,description:cmd.description,
  selectedBefore:cloned(selected),selectedAfter:groups(model).filter(r=>ids.includes(r.id)).map(cloned)};
}
export function measureReviewNodes(output,first,second){
 const rows=output?.coordinateRows||[],a=rows.find(r=>String(r.nodeNumber)===String(first)),b=rows.find(r=>String(r.nodeNumber)===String(second));
 if(!a||!b||a===b)throw new Error('Select two distinct exact review nodes');
 const delta=[b.x-a.x,b.y-a.y,b.z-a.z];
 return {authority:'REVIEW_COORDINATES_ONLY',unit:'mm',from:cloned(a),to:cloned(b),delta,length:Math.hypot(...delta),horizontalLength:Math.hypot(delta[0],delta[1])};
}
/** Source object snap ranking in actual Table 2 grade graph coordinates.
 * Input aperture in metres; no write authority transferred by snap. */
export function snapReviewGrade(raw,{x,y,aperture=.5,modes=['endpoint','midpoint','projection','nearest','station']}={}){
 const points=profileCadRows(raw).filter(r=>r.sourceTable==='table2a').map(r=>({id:r.id,worldPoint:{x:r.stationValue,y:r.elevationValue}}));
 const identity={worldToScreen:p=>({...p}),screenToWorld:p=>({...p})};
 const primitives={points:points.flatMap(p=>[
  {mode:'endpoint',id:p.id+':endpoint',sourceIds:[p.id],worldPoint:p.worldPoint,lockedAxes:{x:true,y:true},label:'Grade endpoint'},
  {mode:'station',id:p.id+':station',sourceIds:[p.id],worldPoint:p.worldPoint,lockedAxes:{x:true,y:false},label:'Grade station'},
 ]),segments:points.slice(1).map((p,i)=>({id:points[i].id+':'+p.id,sourceIds:[points[i].id,p.id],from:points[i].worldPoint,to:p.worldPoint}))};
 // Source snap primitive segment uses start/end world point fields.
 primitives.segments=primitives.segments.map(s=>({...s,start:s.from,end:s.to,startWorld:s.from,endWorld:s.to,a:s.from,b:s.to}));
 if(![x,y,aperture].every(Number.isFinite)||aperture<=0)throw new Error('Explicit finite grade graph position and aperture required');
 return acquirePipelineCadObjectSnap({graphName:'table2x',rawScreenPoint:{x,y},rawWorldPoint:{x,y},graph:identity,primitives,
  settings:{enabledModes:modes,objectAperture:aperture},allowedAxes:{x:true,y:true}});
}
export function createReviewMarkup(sourceFingerprint){return new PipelineCadMarkupModel(createPipelineCadMarkupDocument({sourceFingerprint:String(sourceFingerprint)}));}
export function markupAddDimension(model,{first,second,type='LINEAR_ALIGNED'}={}){
 return model.createDimension({graph:'table2x',dimensionType:type,firstAnchor:{graph:'table2x',kind:'GRAPH_POINT',x:first.x,y:first.y},secondAnchor:{graph:'table2x',kind:'GRAPH_POINT',x:second.x,y:second.y},offset:0,labelMode:'MEASURED',customLabel:''});
}
export function markupAddNote(model,{x,y,text}={}){return model.createAnnotation({graph:'table2x',anchor:{graph:'table2x',kind:'GRAPH_POINT',x,y},text,alignment:'LEFT'});}
export const exportReviewMarkup=model=>serializePipelineCadMarkupDocument(model.getDocument());
export function inspectCatalogueBundle(input){
 if(!input||Array.isArray(input)||typeof input!=='object')throw new Error('Catalogue bundle object required');
 const keys=Object.keys(input);
 if(keys.some(k=>!PIPELINE_APPROVED_CATALOG_PRODUCTION_INPUT_FIELDS.includes(k)))throw new Error('Unrecognized catalogue bundle field');
 const registry=resolvePipelineApprovedCatalogRegistry(input.approvedCatalogRegistry??null);
 return {sourcePlan:registry,suppliedFields:keys,authority:'REVIEW_ONLY; declared digest is not external catalogue authentication',ready:registry.ready,active:keys.length>0};
}

export async function authenticateCatalogueSource(input,sourceFile,{cryptoRef=globalThis.crypto}={}){
 const inspection=inspectCatalogueBundle(input),expected=inspection.sourcePlan.source?.sha256;
 if(!inspection.ready||!inspection.active||!expected)throw new Error('Catalogue registry source and schema HOLD; inspect blockers');
 if(!sourceFile||!(sourceFile.size>0&&sourceFile.size<=20*1024*1024))throw new Error('Select exact authorized catalogue source bytes (max 20 MiB)');
 const data=await sourceFile.arrayBuffer();
 const hash=Array.from(new Uint8Array(await cryptoRef.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
 if(hash!==expected)throw new Error('Catalogue source SHA-256 mismatch');
 return {inspection,sourceWitness:{filename:sourceFile.name||'',sha256:hash,sizeBytes:data.byteLength,declaredReference:inspection.sourcePlan.registryReference,authority:'OWNER_REVIEWED_SOURCE_BYTE_MATCH_ONLY'}};
}
