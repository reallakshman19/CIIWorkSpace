import {parseStrictXml} from '../../core/strict-xml.mjs';
import {requireLoopbackRuntime} from '../../core/runtime-mode.mjs';
/**
 * Standalone Workbench adapter to the audited 3D_Converters PR588 routes.
 * The original source modules are vendored with their relative imports intact.
 * Native source write scope and validation are upstream; this module only
 * handles local invocation, explicit authority, byte custody and artifact names.
 */
import {readCiiVersion,readCii} from '../../vendor/converters/converters/uxml-cii/cii-reader.js';
import {fromUxmlXml} from '../../vendor/converters/vendor/from-uxml-xml.js';
import {toUxmlXml} from '../../vendor/converters/converters/uxml-cii/uxml-writer.js';
import {hash} from '../../vendor/converters/tabs/model-converters/history/archive.js';
import {parsePsi116Structure} from '../../vendor/converters/vendor/UxmlPsi116SchemaMapper.js';
import {provenancePolicy,asciiLower,normalizeProvenance,markerName,knownMarker} from './provenance-policy.mjs';

import {SOURCE_COMMIT,ROUTES,bytesOf,outputBytes,outputText} from './shared.mjs';
export {SOURCE_COMMIT,ROUTES,bytesOf,outputBytes,outputText};
const MAX_INPUT=128*1024*1024;
const utf8=new TextEncoder();
const decode=b=>new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b);
const basename=name=>String(name||'model').split(/[\\/]/).at(-1)||'model';
const stem=name=>basename(name).replace(/[^\w.() -]/g,'_').replace(/\.[^.]+$/,'')||'model';
const audit=(name,report)=>({name,text:JSON.stringify(report,null,2)+'\n',mime:'application/json;charset=utf-8'});
const info=(report={})=>({sourceCommit:SOURCE_COMMIT,analysisRelease:'HOLD',...report});
function held(name,message,outputs=[]){
  return {ok:false,blocked:true,reviewOnly:true,reason:String(message),outputs:[...outputs,audit(stem(name)+'.workbench-hold.audit.json',info({releaseBlocked:true,message:String(message)}))],logs:{stdout:[],stderr:[String(message)]}};
}
function evidenceGraphRoot(root){
  return ['uxml-evidence-graph-v1','uxml-evidence-report-v1'].includes(root.attributes?.schemaVersion)||['UXML-EVIDENCE-GRAPH','UXML-EVIDENCE-REPORT'].includes(root.attributes?.profile)||root.children.some(n=>['GraphSources','GraphObjects','GraphRelations','GraphDiagnostics','EvidenceReportRows','EvidenceReportDiagnostics'].includes(n.name.split(':').at(-1)));
}
function checkXml(text){
  if(/<!\s*(DOCTYPE|ENTITY)\b/i.test(text))throw Error('DTD and entity declarations are not accepted.');
}
function input(name,bytes,role='primary'){return {role,name:basename(name),bytes};}
const endpoint=(baseUrl,path)=>{
  if(!baseUrl)return path;
  const origin=new URL(baseUrl);
  if(origin.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(origin.hostname))throw Error('Only an explicit loopback converter backend is permitted.');
  return origin.origin+path;
};
async function post(path,body,options={}){
  requireLoopbackRuntime();
  const baseUrl=options.baseUrl||(typeof process!=='undefined'&&process.versions?.node?process.env?.CII_WORKBENCH_CONVERTER_BASE_URL:null);
  const response=await fetch(endpoint(baseUrl,path),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  let result;
  try{result=await response.json();}catch{throw Error('Local converter unavailable. Run Launch_Local_Preview.cmd; no remote fallback.');}
  if(!response.ok||result?.error)throw Error(result?.error||'Local writer refused input.');
  if(result.source_sha256!==body.sourceSha||typeof result.output_text!=='string'||await hash(utf8.encode(result.output_text))!==result.post_sha256)
    throw Error('Local writer byte custody verification failed.');
  return result;
}

async function versionAdapter(context,options={}){
  const primary=context.inputFiles.find(f=>f.role==='primary');
  const bytes=await bytesOf(primary.bytes),target=Number(context.options.targetVersion),text=decode(bytes);
  if(![11,14].includes(target)||context.options.allowLossy===true)throw Error('Lossless native version conversion only.');
  const sourceSha=await hash(bytes);
  const out=await post('/api/convert',{text,sourceSha,target},options);
  if(readCiiVersion(out.output_text)!==target)throw Error('Local version converter returned different dialect.');
  if(out.audit?.loss_events?.length)throw Error('Unexpected lossy native conversion.');
  return {ok:true,outputs:[{name:stem(primary.name)+'_v'+target+'.cii',text:out.output_text,mime:'application/octet-stream'},
    audit(stem(primary.name)+'_v'+target+'.audit.json',info(out.audit))],logs:{stdout:['Native version and fixed-field target validated.'],stderr:[],audit:out.audit}};
}
async function workerRunner(context,options={}){
  if(context.converterId!=='xml_to_cii'||context.options?.createEnrichedXml!==false)
    throw Error('Only the un-enriched, source-mapped PSI116 writer is available.');
  const primary=context.inputFiles.find(f=>f.role==='primary'),bytes=await bytesOf(primary.bytes),text=decode(bytes);
  checkXml(text);
  if(isBuilderSource(text,{requireXml:true}))throw Error('XML Builder source review cannot generate native CII.');
  const out=await post('/api/converters/psi',{operation:'psi-to-cii-v11',text,sourceSha:await hash(bytes)},options);
  if(readCiiVersion(out.output_text)!==11)throw Error('PSI writer returned unexpected dialect.');
  return {ok:true,reviewOnly:true,outputs:[{name:stem(primary.name)+'.cii',text:out.output_text,mime:'application/octet-stream'},audit(stem(primary.name)+'.writer.audit.json',info(out.audit))],
    logs:{stdout:['Authored PSI projection structurally checked, not engineering release.'],stderr:[]}};
}

async function xmlProjection(text,name,sourceSha,missingLengthUnit){
  const [{convertPsi116ToUxml},{geometryReview}]=await Promise.all([import('../../vendor/converters/converters/xml-to-uxml/convert.js'),import('../../vendor/converters/converters/xml-to-uxml/review.js')]);
  checkXml(text);
  const result=convertPsi116ToUxml(text,{sourceName:name,sha256:sourceSha,missingLengthUnit:missingLengthUnit??''});
  const review=geometryReview(result,{recover:true});
  return {result,review};
}

// Origin is a semantic property of the embedded source, not the spelling
// of its markup or a caller's editable UXML metadata. Use the same DTD-free
// structural reader as PSI import; it resolves predefined/numeric character
// references and CDATA. Match expanded local names conservatively even if a
// marker uses a different namespace, rather than treating it as new authority.
const psiSource=s=>s?.id==='PSI116'||s?.id==='PSI116-SOURCE'||s?.format==='PSI116';
const localName=node=>asciiLower(String(node?.name??'').split(':').at(-1));
const looksLikeXml=text=>typeof text==='string'&&/^(?:\uFEFF)?[\x20\t\r\n]*</.test(text);
export function isBuilderSource(text,{requireXml=false}={}){
 if(!looksLikeXml(text)){
   if(requireXml)throw Error('Malformed XML source envelope; no regeneration.');
   return false;
 }
 checkXml(text);
 const root=parsePsi116Structure(text),stack=[{node:root,parent:null,namespaces:Object.create(null)}];
 const psi=localName(root)==='pipestressexport';
 while(stack.length){
   const {node,namespaces:inherited}=stack.pop(),name=localName(node);
   // Resolve in-scope namespace declarations (including rebinding). The
   // identity gate is intentionally conservative: a known marker in a
   // foreign namespace is still not permission to regenerate native data.
   const declarations=Object.entries(node.attributes||{}).filter(([k])=>k==='xmlns'||k.startsWith('xmlns:'));
   const namespaces=declarations.length?Object.assign(Object.create(inherited),Object.fromEntries(declarations.map(([k,v])=>[k==='xmlns'?'':k.slice(6),v]))):inherited;
   const prefix=node.name.includes(':')?node.name.split(':')[0]:'';
   const namespace=namespaces[prefix];
   if(psi&&markerName(name)&&prefix&&namespace===undefined)throw Error('Unbound PSI provenance namespace; no regeneration.');

   // Use the same simple-content policy as the native endpoint, anywhere
   // in a PSI tree; nested provenance is ambiguous, not new write authority.
   if(psi&&markerName(name)&&node.children.length)throw Error('Ambiguous PSI source-origin marker; no regeneration.');
   if(knownMarker(name,node.text))return true;
   // Native InputXML JobName is also known Builder origin.
   if(name==='pipingmodel'&&Object.entries(node.attributes||{}).some(([k,v])=>asciiLower(k.split(':').at(-1))==='jobname'&&normalizeProvenance(v)===provenancePolicy.nativeJobName))return true;
   for(const child of node.children||[])stack.push({node:child,parent:node,namespaces});
 }
 return false;
}
function builderOrigin(doc){
 const sources=doc.sources||[];
 // Do not allow malformed or disguised embedded PSI records to fall through
 // as unrelated authored geometry. Non-XML native/ledger records are skipped.
 let known=doc.header?.reviewKind==='XML_BUILDER_SOURCE_REVIEW';
 for(const source of sources){
   const raw=source.sourceText;
   if(psiSource(source)&&!looksLikeXml(raw))throw Error('Embedded PSI116 source text missing or malformed; no regeneration.');
   if(isBuilderSource(raw,{requireXml:psiSource(source)}))known=true;
 }
 return known;
}
function builderReviewGraph(doc){
  if(!doc)return doc;
  return {...doc,header:{...doc.header,analysisRelease:'BLOCKED',reviewKind:'XML_BUILDER_SOURCE_REVIEW',purpose:'geometry-review-only',notes:'Authored XML Builder source review. Engineering release remains unqualified; recover exact embedded source, not regenerated CII.'}};
}
async function xmlToUxml(bytes,name,options){
  const text=decode(bytes),sourceSha=await hash(bytes);
  const {looksLikeCaesarInputXml,mapCaesarInputXmlReview}=await import('./inputxml.mjs');
  if(looksLikeCaesarInputXml(text)){
    const mapped=await mapCaesarInputXmlReview(text,name,sourceSha,options);
    return {ok:true,reviewOnly:true,reviewMessage:mapped.doc.header.notes,outputs:[{name:stem(name)+'.inputxml.geometry-review.uxml',text:toUxmlXml(mapped.doc),mime:'application/xml;charset=utf-8'},audit(stem(name)+'.inputxml-uxml.audit.json',info(mapped.report))],logs:{stdout:[mapped.doc.header.notes],stderr:[]}};
  }
  const builderReview=isBuilderSource(text,{requireXml:true})||(options.xmlBuilderReview===true&&options.analysisRelease==='BLOCKED');
  const {result,review}=await xmlProjection(text,name,sourceSha,options.missingLengthUnit);
  const {doc,...rest}=result,report=info({...rest,sourceSha256:sourceSha,sourceFormat:'PSI116',geometryReviewAvailable:!!review,analysisReleaseBlocked:result.releaseBlocked});
  // The audit uses upstream diagnostic and repair scanner; never commit a
  // topology/support suggestion during converter export.
  const outputs=[];
  if(builderReview)report.analysisReleaseBlocked=true;
  if(!result.releaseBlocked&&doc)outputs.push({name:stem(name)+(builderReview?'.builder-review.uxml':'.uxml'),text:toUxmlXml(builderReview?builderReviewGraph(doc):doc),mime:'application/xml;charset=utf-8'});
  if(review)outputs.push({name:stem(name)+'.geometry-review.uxml',text:toUxmlXml(builderReview?builderReviewGraph(review):review),mime:'application/xml;charset=utf-8'});
  const graph=result.releaseBlocked?review:doc;
  if(graph){
    const [{auditRepairTopology},{proposeSupportLocations}]=await Promise.all([import('../../vendor/converters/converters/xml-to-uxml/repair-topology.js'),import('../../vendor/converters/converters/xml-to-uxml/repair-support-locations.js')]);
    report.topology=auditRepairTopology(graph);
    report.supportLocationScan=proposeSupportLocations(graph,5);
    if(review){report.reviewKind=review.header.reviewKind;report.reviewWarning=review.header.notes;}
  }
  outputs.push(audit(stem(name)+'.xml-to-uxml.audit.json',report));
  if(!outputs.some(o=>/\.uxml$/i.test(o.name)))return held(name,'PSI116 source conversion blocked; download the audit. No UXML emitted.',outputs);
  return {ok:true,reviewOnly:result.releaseBlocked||builderReview,reviewMessage:builderReview?'XML Builder source review; engineering release HOLD.':review?.header.notes??'Source mapping completed; engineering release remains subject to review.',outputs,
    logs:{stdout:[JSON.stringify(result.summary)],stderr:result.diagnostics.filter(d=>d.severity==='error').map(d=>d.code+': '+d.message)}};
}
const stable=value=>JSON.stringify(value,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
function stableProjection(doc){
  const copy=structuredClone(doc);
  if(copy.header)delete copy.header.createdAt;
  return stable(copy);
}
function transferReviewOrigin(text){
 const root=parseStrictXml(text);if(localName(root)!=='uxml')return false;
 const headers=root.children.filter(n=>localName(n)==='header');
 for(const n of headers){if(n.attributes.data==null)continue;const h=JSON.parse(n.attributes.data);if(Object.hasOwn(h,'uxmlTransferReview'))return true;}return false;
}
async function uxmlToXml(bytes,name,options){
  const text=decode(bytes);
  checkXml(text);if(evidenceGraphRoot(parseStrictXml(text)))return held(name,'Evidence graph UXML is report-only; native XML regeneration is unavailable.');
  const doc=fromUxmlXml(text);
  const builder=builderOrigin(doc);
  const inputXml=doc.sources.filter(s=>s.id==='INPUTXML-ORIGINAL'||s.format==='CAESARII_INPUTXML'&&typeof s.sourceText==='string');
  if(inputXml.length){
    if(inputXml.length!==1)return held(name,'Ambiguous original InputXML sources.');
    const source=inputXml[0],ledger=doc.sources.filter(s=>s.id==='INPUTXML-COORDINATE-IDENTITY-LEDGER');
    if(typeof source.sourceText!=='string'||await hash(utf8.encode(source.sourceText))!==source.hash||ledger.length!==1||ledger[0].sourceSha256!==source.hash||await hash(utf8.encode(ledger[0].sourceText??''))!==ledger[0].hash)return held(name,'InputXML source or coordinate/identity ledger hash mismatch.');
    const {mapCaesarInputXmlReview}=await import('./inputxml.mjs');
    const baseline=await mapCaesarInputXmlReview(source.sourceText,source.name,source.hash,JSON.parse(ledger[0].sourceText));
    const unchanged=stableProjection(fromUxmlXml(toUxmlXml(baseline.doc)))===stableProjection(doc);
    if(!unchanged&&options.xmlMode!=='original')return held(name,'Edited InputXML review projection held; choose original recovery explicitly. No native XML patch scope is qualified.');
    return {ok:true,reviewOnly:true,reviewMessage:unchanged?'Exact original InputXML and source ledger verified.':'Original InputXML recovered; all edited geometry excluded.',outputs:[{name:stem(source.name)+(unchanged?'':'-original')+'.input.xml',text:source.sourceText,mime:'application/xml;charset=utf-8'},audit(stem(name)+'.inputxml-restore.audit.json',info({byteExact:true,sourceSha256:source.hash,ledgerSha256:ledger[0].hash,editsApplied:false}))],logs:{stdout:['Verified original InputXML only'],stderr:[]}};
  }
  const records=doc.sources.filter(psiSource);
  if(records.length>1)return held(name,'Ambiguous original PSI116 source records.');
  const mode=options.xmlMode||'exact';
  if(records.length===1){
    const source=records[0],raw=source.sourceText;
    if(typeof raw!=='string'||typeof source.hash!=='string'||await hash(utf8.encode(raw))!==source.hash)
      return held(name,'Original XML source hash mismatch; no export.');
    const {result,review}=await xmlProjection(raw,source.name||'model.xml',source.hash,doc.header.reviewLengthUnit??options.missingLengthUnit);
    const matches=[(!result.releaseBlocked&&result.doc)||null,review].filter(Boolean)
      .some(g=>stableProjection(fromUxmlXml(toUxmlXml(builder?builderReviewGraph(g):g)))===stableProjection(doc));
    if(matches||mode==='original'){
      const note=matches?'Unchanged source-backed model; exact embedded XML recovered.':'Original source only; edited model fields not applied.';
      return {ok:true,reviewOnly:true,reviewMessage:note,outputs:[{name:stem(source.name||name)+(matches?'':'-original')+'.xml',text:raw,mime:'application/xml;charset=utf-8'},
        audit(stem(name)+'.uxml-xml.audit.json',info({mode:matches?'exact source restore':'explicit original only',sourceSha256:source.hash,editsApplied:false,byteExact:true,message:note}))],logs:{stdout:[note],stderr:[]}};
    }
    if(mode!=='projection')return held(name,'Edited source-backed UXML; exact restore held. Choose explicitly original XML (exclude edits), or reviewed PSI projection.');
  }else if(mode!=='projection')return held(name,'No embedded PSI116 source to restore. Choose reviewed geometry projection explicitly.');
  // No projection of a held, incomplete model may be used to write data.
  if(builder||transferReviewOrigin(text)||doc.header?.analysisRelease==='BLOCKED')return held(name,'UXML carries an engineering HOLD; no PSI geometry regeneration. Use verified original source recovery if present.');
  const {convertUxmlToPsiXml,uxmlPsiTraceToCsv}=await import('../../vendor/converters/converters/uxml-cii/uxml-to-psi-xml.js');
  const result=convertUxmlToPsiXml(doc,{sourceName:name,keepLoopVectors:true,keepStationIdentity:true,keepShortCiiSpans:true,keepCiiStations:true});
  const report=info({mode:'reviewed PSI geometry projection',byteExact:false,releaseBlocked:result.releaseBlocked,summary:result.summary,diagnostics:result.diagnostics,
    sourceDataNotice:'Geometry projection does not reconstruct all unknown raw source/native sections. No engineering release.'});
  const outputs=[audit(stem(name)+'.uxml-xml.audit.json',report),
    {name:stem(name)+'.uxml-xml.trace.csv',text:uxmlPsiTraceToCsv(result.trace),mime:'text/csv;charset=utf-8'}];
  if(result.releaseBlocked)return held(name,'UXML→PSI116 geometry conversion blocked.',outputs);
  outputs.unshift({name:stem(name)+'.review.psi.xml',text:result.xmlText,mime:'application/xml;charset=utf-8'});
  return {ok:true,reviewOnly:true,reviewMessage:report.sourceDataNotice,outputs,logs:{stdout:[report.sourceDataNotice],stderr:[]}};
}

async function nativeContext(files,options,version){
  const {run:route}=await (version===14?import('../../vendor/converters/tabs/model-converters/converters/uxml-to-cii14.js'):import('../../vendor/converters/tabs/model-converters/converters/uxml-to-cii.js'));
  const ctx={inputFiles:files,options,workerRunner:{runJob:job=>workerRunner(job,options)},converterId:'workbench_native'};
  const result=await route(ctx,{versionAdapter:c=>versionAdapter(c,options),xmlToCiiDefaults:{coordsMode:'first',weightScale:10}});
  return result;
}
async function ciiToUxml(bytes,name,options){
  const version=readCiiVersion(decode(bytes));
  if(![11,14].includes(version))return held(name,'Only native CII v11 or v14 is authorized for embedded-source export.');
  const files=[input(name,bytes),...(options.traceBytes?[input(options.traceName||'trace.csv',await bytesOf(options.traceBytes),'secondary')]:[])];
  const out=await nativeContext(files,{...options,preserveSource:true,generateHistory:options.generateHistory===true,useHistory:true,allowLossy:false},version);
  if(!out.ok)return out;
  const primary=out.outputs.find(o=>/\.uxml$/i.test(o.name));
  const {extractHistory}=await import('../../vendor/converters/tabs/model-converters/history/embedded.js');
  if(!primary||!await extractHistory(primary.text))return held(name,'Native embedded history unavailable. No projected UXML fallback; original CII is retained.',out.outputs.filter(o=>!(/\.uxml$|\.project\.zip$|\.ciihistory\.zip$/i.test(o.name))));
  const nativeGraph=fromUxmlXml(primary.text);
  return {...out,reviewOnly:!!out.reviewOnly||/geometry-review/i.test(primary.name)||nativeGraph.header?.analysisRelease==='BLOCKED',analysisRelease:'HOLD',sourceSha256:await hash(bytes)};
}
async function uxmlToCii(bytes,name,options){
  let files=[input(name,bytes)];
  if(/\.zip$/i.test(name))files=await (await import('../../vendor/converters/tabs/model-converters/history/run.js')).unpackProject(files[0]);
  else if(options.historyBytes)files.push(input(options.historyName||'external.ciihistory.zip',await bytesOf(options.historyBytes),'history'));
  const primary=files.find(f=>f.role==='primary'),text=decode(primary.bytes);
  checkXml(text);if(evidenceGraphRoot(parseStrictXml(text)))return held(name,'Evidence graph UXML is report-only; native CII generation is unavailable.');
  const {isPtsReviewArchive,ptsOriginalSource}=await import('../../vendor/converters/tabs/model-converters/history/pts-review-source.js');
  const pts=isPtsReviewArchive(text),inner=pts?ptsOriginalSource(text):text;if(pts)parseStrictXml(inner);const doc=fromUxmlXml(inner);
  for(const source of doc.sources||[])if(psiSource(source)&&typeof source.sourceText==='string'&&await hash(utf8.encode(source.sourceText))!==source.hash)return held(name,'Embedded PSI116 source hash mismatch; no native write.');
  if(builderOrigin(doc))return held(name,'XML Builder origin is source-review only, regardless of the editable UXML header. Native CII generation is not qualified.');
  const sourceVersion=/^CII (11|14)$/.exec(doc.header?.axes?.source?.format||'')?.[1];
  const nativeOrigin=!!(pts||sourceVersion||doc.header?.ciiHistory||doc.sources.some(s=>['cii14-source-v1','cii-native-history-v1'].includes(s.kind))||files.some(f=>f.role==='history'));
  const target=Number(options.targetVersion||sourceVersion||14);
  if(![11,14].includes(target))return held(name,'Choose target v11 or v14 explicitly.');
  const action=options.historyAction||'unchanged';
  if(!['unchanged','audit','apply','original','projection'].includes(action))return held(name,'Unrecognized history decision.');
  if(transferReviewOrigin(text)&&action!=='original')return held(name,'UXML Transfer review copy: native regeneration held; choose original-only recovery.');
  if(nativeOrigin){
    if(sourceVersion&&target!==Number(sourceVersion))return held(name,'Selected dialect differs from immutable source. Restore original native CII first, then explicitly convert v11/v14.');
    if(action==='projection')return held(name,'Native-origin UXML cannot fall back to lossy geometry projection.');
    if(pts&&action!=='original')return held(name,'Reviewed CII14 archive: explicitly choose original-only recovery; sketch edits excluded.');
  }else{
    if(action!=='projection')return held(name,'Authored UXML has no native source. Choose reviewed geometry projection explicitly.');
    if(doc.header?.analysisRelease==='BLOCKED')return held(name,'Authored UXML has an engineering HOLD; no CII written.');
  }
  const historyDecisions=action==='unchanged'||action==='projection'?undefined:{action,...options.historyDecisions,action};
  const result=await nativeContext(files,{...options,preserveSource:true,generateHistory:options.generateHistory===true,useHistory:true,allowLossy:false,
    requireUnchangedNative:action==='unchanged'||pts,historyDecisions},target);
  // Generated CII is a geometry candidate, never a qualified native edit.
  if(!nativeOrigin&&result.ok)return {...result,reviewOnly:true,reviewMessage:'Authored geometry candidate: structurally checked; engineering release HOLD.'};
  return result;
}
/** Single asynchronous entry point. Returns artifacts, audit and explicit HOLD, never overwrites an input. */
export async function convertRoute(route,data,name,options={}){
  name=basename(name);
  try{
    const bytes=await bytesOf(data);
    if(route==='cii-dialect'){
      const before=readCiiVersion(decode(bytes)),target=Number(options.targetVersion|| (before===11?14:11));
      if(![11,14].includes(before)||!([11,14].includes(target)&&target!==before))return held(name,'Choose a native v11↔v14 conversion; source and target must differ.');
      return await versionAdapter({inputFiles:[input(name,bytes)],options:{targetVersion:String(target),allowLossy:false}},options);
    }
    if(route==='xml-to-uxml')return await xmlToUxml(bytes,name,options);
    if(route==='uxml-to-xml')return await uxmlToXml(bytes,name,options);
    if(route==='cii-to-uxml')return await ciiToUxml(bytes,name,options);
    if(route==='uxml-to-cii')return await uxmlToCii(bytes,name,options);
    return held(name,'Unknown converter route.');
  }catch(error){return held(name,error instanceof Error?error.message:String(error));}
}

export {fromUxmlXml,toUxmlXml,readCiiVersion,readCii};
