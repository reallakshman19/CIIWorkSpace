import {parseEngineeringJson} from './source-json.mjs';
export {parseEngineeringJson};
import {nativeDecimal} from './numeric-admission.mjs';
import {pipelineRadiusSettings,profileKey} from '../../core/scoped-review-profile.mjs';
import {adaptReview} from '../../core/review-adapters.mjs';
import {requireLoopbackRuntime} from '../../core/runtime-mode.mjs';
/* Native Pipeline 3D Workbench adapter; exact upstream engineering algorithms
 * are vendored beneath source/ from pinned XML_Compare_Utilities. */
import {
  buildPipelineProjectOutputs, pipelineProjectArtifacts,
} from './source/tabs/pipeline-3d-model/pipeline-3d-model-project-adapter.js';
import {
  parseTable1, parseTable2, parseTable3, buildSegments,
  groupPointsIntoSheets,
} from './source/tabs/pipeline-3d-model/pipeline-3d-model-geometry.js';
import {
  framesFromTable1, parseTable2Paste, parseTable3Paste,
} from './source/tabs/pipeline-3d-model/pipeline-3d-model-table-paste-parser.js';
import {
  createEmptyPipelineEngineeringConfigurationDraft, setPipelineEngineeringConfigurationField,
  updatePipelineEngineeringConfigurationDraftCollections, PIPELINE_ENGINEERING_FIELD_DEFINITIONS,
} from './source/tabs/pipeline-3d-model/pipeline-3d-model-engineering-configuration-fields.js';
import { withPipelineApprovedCatalogProductionInputs } from './source/tabs/pipeline-3d-model/pipeline-3d-model-approved-catalog-production-input.js';
import { resolvePipelineInputXmlBlockerProvenance } from './source/tabs/pipeline-3d-model/pipeline-3d-model-inputxml-readiness.js';
import { parseTable2ARows } from './source/tabs/pipeline-3d-model/pipeline-3d-model-cad-model.js';

export { PIPELINE_ENGINEERING_FIELD_DEFINITIONS, parseTable1, groupPointsIntoSheets };
export { SAMPLE_TABLE_1, SAMPLE_TABLE_2, SAMPLE_TABLE_3, SAMPLE_TABLE_1_MULTISHEET } from './source/tabs/pipeline-3d-model/pipeline-3d-model-samples.js';
export { SAMPLE_TABLE_2_PASTE_MULTISHEET, SAMPLE_TABLE_3_PASTE_MULTISHEET } from './source/tabs/pipeline-3d-model/pipeline-3d-model-table-paste-samples.js';
export const SOURCE_REVISION = '01a6ce57a36b97d1c7be60628d7eebf5b931c268';
export const MAX_CHARS=5_000_000;
const text = (v) => String(v ?? '');
function checkedText(v,label) {
  const s=text(v);
  if(s.length>MAX_CHARS) throw new Error(label+' exceeds the review-input size cap');
  return s;
}
export function parseListPastes({table1Text, table2Paste='',table3Paste='',coordinateBasis='auto',frameIndex2=0,frameIndex3=0}={}) {
  const points=parseTable1(checkedText(table1Text,'Table 1'));
  if(points.length<2) throw new Error('Table 1 needs at least two route points');
  if(!['auto','local','global'].includes(coordinateBasis)) throw new Error('Invalid input coordinate basis');
  const frames=framesFromTable1(points);
  const frame2=frames[Number(frameIndex2)],frame3=frames[Number(frameIndex3)];
  if(coordinateBasis==='global'&&(!frame2||!frame3))throw new Error('Global paste requires explicit valid Table 2/3 frame indices');
  const table2=parseTable2Paste(checkedText(table2Paste,'Table 2 LIST'),{frames,coordinateBasis,explicitFrame:frame2});
  const table3=parseTable3Paste(checkedText(table3Paste,'Table 3 LIST'),{frames,coordinateBasis,explicitFrame:frame3});
  return {table2a:table2.rawText,table3a:table3.table3ARaw,table3b:table3.table3BRaw,table3c:table3.table3CRaw,
    table2Rows:table2.rows,table3Rows:table3,coordinateBasis,table2Warnings:table2.warnings||[],frameIndex2,frameIndex3,frames};
}

export function createConfiguration(values={}, sourceReference='', extra={}) {
  let draft=createEmptyPipelineEngineeringConfigurationDraft();
  const ref=text(sourceReference).trim();
  for(const [key,value] of Object.entries(values)) {
    if(!Object.hasOwn(PIPELINE_ENGINEERING_FIELD_DEFINITIONS,key)) throw new Error('Unknown engineering field '+key);
    if(value===''||value===null||value===undefined) continue;
    draft=setPipelineEngineeringConfigurationField(draft,key,value,{sourceReference:ref});
  }
  const allowed=['sections','normalPolicies','b314Policies','greVendorSeries','sectionPropertyAssignments'];
  for(const key of allowed) {
    if(extra[key]!==undefined){
      if(!Array.isArray(extra[key]))throw new Error(key+' must be an array');
      draft=updatePipelineEngineeringConfigurationDraftCollections(draft,{[key]:extra[key]});
    }
  }
  // The form may explicitly select one section covering all source geometry.
  if(!extra.sections && values.profileId && ref && Number(values.outsideDiameterMm)>0){
    draft=updatePipelineEngineeringConfigurationDraftCollections(draft,{sections:[{
      analysisSectionId:'AS1',startElementIndex:0,profileId:values.profileId,
      outsideDiameterMm:Number(values.outsideDiameterMm),boundaryAuthority:'USER_SETTINGS_UI',
      boundarySourceReference:ref,sourceAuthority:'USER_SETTINGS_UI',sourceReference:ref,
    }]});
  }
  return draft;
}
function validateLegacy(t1,t2,t3){
  const vertices=parseTable1(t1), grades=parseTable2(t2), markers=parseTable3(t3);
  if(vertices.length<2 || vertices.some(p=>!Number.isFinite(p.globalX)||!Number.isFinite(p.globalY))) throw new Error('Table 1 must contain at least two finite global coordinates');
  const length=buildSegments(vertices).at(-1)?.end;
  if(!(length>0)) throw new Error('Table 1 has no positive horizontal route length');
  if(!grades.length || grades.some(r=>!Number.isFinite(r.horizontal)||!Number.isFinite(r.elevation))) throw new Error('Table 2 grade elevations required; no assumed zero elevation');
  const map=new Map();
  for(const g of grades){if(map.has(g.horizontal)&&map.get(g.horizontal)!==g.elevation)throw new Error('Conflicting Table 2 elevations at '+g.horizontal+' m');map.set(g.horizontal,g.elevation);}
  if(grades.some(g=>g.horizontal<0)) throw new Error('Negative Table 2 route station');
  if(markers.some(r=>!Number.isFinite(r.cumulative)||r.cumulative<0||!Number.isFinite(r.length)||r.length<0)) throw new Error('Invalid Table 3 station or length');
  const warnings=[];
  if(markers.some((r,i)=>(r.cumulative<(markers[i-1]?.cumulative??0)||Math.abs(r.cumulative-(markers[i-1]?.cumulative??0)-r.length)>.11)))warnings.push({code:'PORT_MARKER_STATION_CONFLICT_HOLD',message:'Table 3 segment length disagrees with cumulative horizontal station; review before export.'});
  if(grades[0].horizontal>0 || grades.at(-1).horizontal<length)warnings.push({code:'PORT_GRADE_COVERAGE_HOLD',message:'Table 2 does not span Table 1 route. Source preview holds end elevations; export is not qualified.'});
  if(grades.some(g=>g.horizontal>length+0.001)||markers.some(r=>r.cumulative>length+0.001))warnings.push({code:'PORT_STATION_OUTSIDE_ROUTE_HOLD',message:'Table 2/3 station beyond route end. Source preview only; no export.'});
  return warnings;
}

export function buildPipelineReview(input={}) {
  if(input.engineeringExtraJson!==undefined){if(input.engineeringExtra!==undefined)throw Error('Ambiguous engineering JSON authority');input={...input,engineeringExtra:parseEngineeringJson(input.engineeringExtraJson)};}
  const table1Text=checkedText(input.table1Text,'Table 1');
  const table2Text=checkedText(input.table2Text,'Table 2');
  const table3Text=checkedText(input.table3Text,'Table 3');
  if(table1Text.split(/\r?\n/).filter(line=>line.trim()).length<2)throw new Error('Table 1 requires at least two resolved route points');
  const t1=parseTable1(table1Text);
  if(t1.length<2)throw new Error('Table 1 requires at least two resolved route points');
  let extraWarnings=[];
  let profileRaw=null;
  if(input.mode==='profile'){
    profileRaw=Object.fromEntries(['table2a','table3a','table3b','table3c'].map(k=>[k,checkedText(input.profileRaw?.[k],k)]));
    const grade=parseTable2ARows(profileRaw.table2a);
    if(grade.length<2||grade.some(row=>!Number.isFinite(row.stationValue)||!Number.isFinite(row.elevationValue))) throw new Error('Table 2A requires at least two explicit finite grade station/elevation rows');
  }else extraWarnings=validateLegacy(table1Text,table2Text,table3Text);
  // CAD sheet metadata is retained per source sheet, in both legacy and
  // profile routes. Never authorize native export from a contradicted or
  // automatically joined route just because engineering properties are set.
  const routeSheets=new Map();
  for(const p of t1)if(p.sheetMeta)routeSheets.set(p.sheetIndex,p.sheetMeta);
  for(const [sheet,meta] of routeSheets)for(const issue of meta.issues||[])extraWarnings.push({...issue,message:`Sheet ${sheet+1}: ${issue.message}`});
  if(t1.some(p=>[p.x,p.y,p.z,p.globalX,p.globalY,p.globalZ].some(v=>!Number.isFinite(v)))) throw Error('Nonfinite Table 1 coordinates');
  if(t1.some(p=>p.originalAngleDeg!==undefined && Math.abs(((p.angleDeg-p.originalAngleDeg+540)%360)-180)>0.1 && !p.sheetMeta)) extraWarnings.push({code:'PORT_SHEET_TRANSFORM_REVIEW_HOLD',message:'Declared sheet angle differs from continuity-derived transform by more than 0.1°; review source match-line geometry before export.'});
  if(t1.some(p=>!p.sheetMeta&&[p.originX,p.originY,p.originZ].some((v,i)=>Math.abs(v-[t1[0].originX,t1[0].originY,t1[0].originZ][i])>0.001)))extraWarnings.push({code:'PORT_SHEET_ORIGIN_REVIEW_HOLD',message:'Explicit Table 1 origins disagree with the single origin authority. Review the match-line transforms before export.'});
  const configured=pipelineRadiusSettings(input.configurationDraft?{}:input.engineeringValues,input.scopedProfile,input.engineeringExtra);
  const config=input.configurationDraft || createConfiguration(configured.values,input.sourceReference,input.engineeringExtra);
  const sections=input.analysisSections || config.sections;
  const catalogue=input.catalogueBundle;
  if(catalogue&&Object.keys(catalogue).length){
    const expected=catalogue.approvedCatalogRegistry?.source?.sha256?.toLowerCase();
    if(!expected||expected!==input.catalogueWitness?.sha256||input.catalogueWitness?.authority!=='OWNER_REVIEWED_SOURCE_BYTE_MATCH_ONLY')throw new Error('Catalogue source authority HOLD; explicit selected source bytes must match declared SHA');
  }
  const sourceInput=withPipelineApprovedCatalogProductionInputs({table1Text,table2Text,table3Text,profileRaw,configurationDraft:config,analysisSections:sections,propertySections:input.propertySections||input.engineeringExtra?.propertySections||[]},catalogue||{});
  const output=buildPipelineProjectOutputs(sourceInput);
  const blockers=resolvePipelineInputXmlBlockerProvenance(output);
  const list=input.listSourceEvidence;
  const listBound=input.mode==='profile'&&list?.table1Text===table1Text&&['table2a','table3a','table3b','table3c'].every(k=>list?.profileRaw?.[k]===profileRaw?.[k]);
  const ocr=input.ocrSourceEvidence;
  const ocrBound=input.mode!=='profile'&&ocr?.table2Text===table2Text;
  const numericalWarnings=[];
  for(const [key,field] of Object.entries(config.fields||{}))if(field?.state==='INVALID')numericalWarnings.push({code:'PORT_NUMERIC_AUTHORITY_HOLD',message:`Invalid source configuration field ${key}; correct the explicit declaration before export.`});
  // Value vs unset is distinct at the final writer plan. Check actual generated
  // deltas and effective/emitted properties after all geometry/section transforms.
  for(const e of output.inputXmlDocumentPlan?.elements||[]){
    for(const key of ['deltaX','deltaY','deltaZ'])if(!nativeDecimal(e[key]))numericalWarnings.push({code:'PORT_NUMERIC_AUTHORITY_HOLD',message:`Element ${e.id} ${key} is not representable in the native writer.`});
    for(const props of [e.properties,e.emittedProperties,e.mechanicalProperties,e.emittedMechanicalProperties])for(const [key,raw] of Object.entries(props||{})){
      for(const v of Array.isArray(raw)?raw:[raw])if(typeof v==='number'&&!nativeDecimal(v))numericalWarnings.push({code:'PORT_NUMERIC_AUTHORITY_HOLD',message:`Element ${e.id} ${key} collides with native unset or loses numeric authority.`});
    }
  }
  const allWarnings=[...(output.warnings||[]),...extraWarnings,...numericalWarnings,...configured.issues,...(listBound?(list.warnings||[]):[]).map(message=>({code:'PORT_LIST_PARSE_REVIEW',message}))];
  if(!output.coordinateRows.length || output.coordinateRows.some(r=>[r.x,r.y,r.z].some(v=>!Number.isFinite(v)))) throw new Error('Generated coordinate rows are missing or nonfinite');
  const sourceApproved=output.exportQualification?.inputXmlAllowed===true &&
    output.orchestration?.ready===true && output.inputXmlDocumentPlan?.ready===true &&
    typeof output.xmlText==='string' && /<PIPINGELEMENT\b/.test(output.xmlText);
  if(!input.sourceReference && !input.configurationDraft) allWarnings.push({code:'PORT_ENGINEERING_AUTHORITY_HOLD',message:'Engineering source reference required before export.'});
  const localBlockers=allWarnings.filter(w=>/OUTSIDE_ROUTE_HOLD|GRADE_COVERAGE_HOLD|ENGINEERING_AUTHORITY_HOLD|MARKER_STATION_CONFLICT_HOLD|SHEET_TRANSFORM_REVIEW_HOLD|SHEET_ORIGIN_REVIEW_HOLD|ROUTE_LENGTH_REVIEW_HOLD|ROUTE_SHEET_REVIEW_HOLD|ROUTE_PLANE_REVIEW_HOLD|NUMERIC_AUTHORITY_HOLD|grade_profile_extrapolated|table3_h_clamped/.test(w.code||''));
  const exportAllowed=sourceApproved && blockers.length===0 && localBlockers.length===0;
  const result={output, warnings:allWarnings, blockers, localBlockers, exportAllowed, profileIssues:configured.issues, scopedProfile:configured.profile, sourceInput:{...sourceInput,engineeringExtraJson:input.engineeringExtraJson??null, listSourceEvidence:listBound?list:null,ocrSourceEvidence:ocrBound?ocr:null,catalogueWitness:input.catalogueWitness||null,scopedProfile:configured.profile,scopedProfileKey:profileKey(configured.profile)}};
  return result;
}

export function getReviewedXml(review){
  if(!review?.exportAllowed || !review.output?.xmlText) throw new Error('HOLD: source InputXML engineering / geometry readiness not qualified');
  return review.output.xmlText;
}
export function buildReviewCanvasModel(output, {outsideDiameterMm=null, wallThicknessMm=null}={}) {
  const nodes=output.coordinateRows.map(row=>({id:String(row.nodeNumber),xyz:[row.x,row.y,row.z],component:0,name:row.nodeName,label:row.nodeName} ));
  if(new Set(nodes.map(x=>x.id)).size!==nodes.length)throw new Error('Duplicate review row node numbers');
  const elements=[];
  for(let i=1;i<nodes.length;i++){
    const from=nodes[i-1],to=nodes[i];
    if(Math.hypot(...from.xyz.map((x,a)=>x-to.xyz[a]))===0)continue; // coincident review marker still represented as node
    elements.push({index:elements.length,from:from.id,to:to.id,pointers:[],lineName:output.coordinateRows[i].lineNo,
      od:Number(outsideDiameterMm)>0?Number(outsideDiameterMm):null,wall:Number(wallThicknessMm)>0?Number(wallThicknessMm):null});
  }
  return {izup:1,nodes,elements,owners:[]};
}

export function reviewArtifacts(review){
  if(!review)throw new Error('Run review first');
  return pipelineProjectArtifacts(review.output).filter(a=>typeof a.text==='string'&&/\.(?:json|tsv)$/.test(a.name));
}

export function reviewEvidence(review){
  return {schema:'CiiWorkbench.PipelineReview.v1',sourceRevision:SOURCE_REVISION,authority:'REVIEW_ONLY',
    input:review.sourceInput, table1RouteSheets:(review.output.sheets||[]).filter(s=>s.meta).map(s=>({...s,coordinateSourceRows:review.output.table1Points.slice(s.startIndex,s.endIndex+1).map(p=>({lineIndex:p.lineIndex,rawLine:p.rawLine,x:p.x,y:p.y,z:p.z}))})), sourceDiagnostics:review.output.diagnostics, engineeringBlockers:review.blockers,
    localBlockers:review.localBlockers,warnings:review.warnings,exportAllowed:review.exportAllowed,
    coordinateRows:review.output.coordinateRows, inputXmlCoordinateRows:review.output.inputXmlCoordinateRows,
    sourceDocumentPlan:review.output.inputXmlDocumentPlan,reviewEnvelope:adaptReview('pipeline',review,{profile:review.scopedProfile})};
}

/** Source custody handed to the shared InputXML→UXML converter. The native
 * CAESAR writer emits signed deltas but does not store absolute master
 * coordinates. Explicit source ledger is mandatory for this pipeline route. */
export function pipelineConverterInput(review,{exportUxml=true}={}){
  const xml=getReviewedXml(review),out=review.output;
  return {text:xml,filename:'pipeline-3d-model.xml',options:{
    exportUxml,reviewMetadata:{profileKey:review.sourceInput.scopedProfileKey,sourceModelRevision:SOURCE_REVISION},coordinateRows:out.inputXmlCoordinateRows,
    reviewCoordinateRows:out.coordinateRows,
    identityLedgerText:out.identityText,coordinateLedgerText:out.coordinateText,
    verticalAxis:'+Z',analysisRelease:'BLOCKED',
    sourceRevision:SOURCE_REVISION,sourceReviewDiagnostics:out.diagnostics,
    sourceReviewWarnings:review.warnings,sourceReviewInput:review.sourceInput,
  }};
}
export async function sendPipelineToConverter(callback,review,options){
  if(typeof callback!=='function')throw new Error('Shared converter callback unavailable');
  const p=pipelineConverterInput(review,options);
  return callback(p.text,p.filename,p.options);
}

/** Optional owner-local OCR endpoint. Never use a CDN, remote service or
 * auto-apply text. Bytes and returned source digest bound to the proposal. */
export async function requestPipelineOcr(file,{fetchRef=globalThis.fetch,cryptoRef=globalThis.crypto}={}){
  requireLoopbackRuntime();
  if(!file||!['image/png','image/jpeg'].includes(file.type))throw new Error('Choose a PNG or JPEG image');
  if(!(file.size>0&&file.size<=8*1024*1024))throw new Error('Image must be 1 byte to 8 MiB');
  const bytes=new Uint8Array(await file.arrayBuffer());
  if(bytes.length!==file.size||!cryptoRef?.subtle)throw new Error('OCR source byte custody unavailable');
  const sourceSha=Array.from(new Uint8Array(await cryptoRef.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
  let binary='';for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
  const response=await fetchRef('/api/pipeline/ocr',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({imageBase64:btoa(binary),mime:file.type,sourceSha})});
  let value;try{value=await response.json();}catch{throw new Error('Local OCR unavailable; start Workbench launcher and install Tesseract or transcribe manually.');}
  if(!response.ok||value.error)throw new Error(value.error||'Local OCR HOLD');
  if(value.source_sha256!==sourceSha||value.authority!=='OCR_REVIEW_ONLY'||typeof value.text!=='string')throw new Error('OCR response source digest/authority mismatch');
  return {sourceSha,mime:file.type,filename:file.name||'',text:value.text,authority:'OCR_REVIEW_ONLY'};
}
import {parseTable2OcrText} from './source/tabs/pipeline-3d-model/pipeline-3d-model-ocr-table-parser.js';
export function proposePipelineOcrTable2(text){
  const source=checkedText(text,'OCR text');
  try{
    const r=parseTable2OcrText(source);
    return {rows:r.rows,warnings:r.warnings,authority:'OCR_REVIEW_ONLY'};
  }catch(sourceError){
    // Local Tesseract text can return a clean two-column (H, grade) decimal
    // table instead of the original rotated drawing's bracket syntax. Permit
    // only exact two-field lines (optional recognizable heading); otherwise
    // retain upstream error, not heuristically guessed/missing pairs.
    const lines=source.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
    if(lines.length&&/^(Horizontal|Station)\s+(?:Grade\s+)?Elevation/i.test(lines[0]))lines.shift();
    const decimal=/^[+-]?\d+(?:\.\d+)?$/;
    const station=/^\d+\+\d+(?:\.\d+)?$/;
    if(!lines.length||lines.some(line=>{const cells=line.split(/\s+/);return cells.length!==2||(!decimal.test(cells[0])&&!station.test(cells[0]))||!decimal.test(cells[1]);}))throw sourceError;
    const rows=lines.map(line=>{const [rawStationText,rawElevationText]=line.split(/\s+/);const parsed=rawStationText.split('+');return {horizontal:parsed.length===2?Number(parsed[0])*1000+Number(parsed[1]):Number(rawStationText),elevation:Number(rawElevationText),rawStationText,rawElevationText,confidence:0};});
    return {rows,warnings:[{code:'ocr_local_two_column_text_review',message:'Exact two-column local text parsed; OCR confidence not verified. Review every row.'}],authority:'OCR_REVIEW_ONLY'};
  }
}
