import {csv} from './csv-export.mjs';
import {restraintLawCandidates} from './restraint-transfer-postimage.mjs';

// Inspection only: a property disposition is not an authorization.
// The two restraint selectors may refer to the same physical law group.
export function propertyAudit(preview, catalog){
 const selected=new Set(preview?.properties??[]), groups=new Map(catalog.map(p=>[p.id,{property:p.id,scope:p.scope,selected:selected.has(p.id),expected:selected.has(p.id)?(p.scope==='node'?preview?.counts?.pairs??0:preview?.counts?.members??0):0,rows:0,byStatus:{},nativeCandidates:0,lawPairAliases:0,warningRows:0}]));
 const lawPairs=new Set(restraintLawCandidates(preview).map(x=>JSON.stringify([x.sourceNode,x.targetNode])));
 for(const r of preview?.rows??[]){
  const g=groups.get(r.property);if(!g)continue;
  g.rows++;g.byStatus[r.status]=(g.byStatus[r.status]??0)+1;
  if(r.nativeTransfer?.eligible===true)g.nativeCandidates++;
  if(['nodeRestraints','nodeAttachments'].includes(r.property)&&lawPairs.has(JSON.stringify([r.source?.node,r.target?.node])))g.lawPairAliases++;
  if(r.warnings?.length)g.warningRows++;
 }
 return [...groups.values()].map(g=>({...g,disposition:!g.selected?'NOT_SELECTED':g.rows!==g.expected?'ACCOUNTING_MISMATCH_WARNING':!g.rows?'NO_SELECTED_MAPPING_WARNING':'REVIEWED_ROWS_ACCOUNTED',writeAuthority:'NONE'}));
}
export function propertyAuditCsv(p,catalog){return csv(['from_sha','to_sha','preview_sha','direction','property','scope','selected','expected_rows','actual_rows','status_counts','native_edit_candidates','restraint_law_pair_aliases_not_additive','warning_rows','disposition','write_authority'],propertyAudit(p,catalog).map(g=>[p.fromSha,p.toSha,p.receiptSha256,p.direction,g.property,g.scope,g.selected,g.expected,g.rows,g.byStatus,g.nativeCandidates,g.lawPairAliases,g.warningRows,g.disposition,g.writeAuthority]));}

const formulaRisk=v=>typeof v==='string'&&/^[\s]*[=+\-@\t\r]/.test(v);
export function namesImportDisposition(q){
 if(q.property!=='nodeName')return 'LINE_LABEL_REVIEW_ONLY';
 if(q.status!=='PROPOSED_REVIEW_ONLY')return q.status==='UNCHANGED'?'UNCHANGED_NO_EDIT':'REVIEW_ONLY';
 if(typeof q.proposed?.value!=='string'||!q.proposed.value.trim())return 'REVIEW_ONLY';
 if(formulaRisk(q.proposed.value)||formulaRisk(q.before?.value))return 'SPREADSHEET_UNSAFE_REVIEW_ONLY';
 return 'NAMES_TAB_REVIEW_CANDIDATE';
}
export function namesAuditCsv(p){return csv(['from_sha','to_sha','preview_sha','direction','property','source_node','target_node','source_element_1based','target_element_1based','before_target','proposed_source','status','names_tab_disposition','native_copy_candidate','native_copy_reason','source_name_owners','target_name_owners','source_record_witness','target_record_witness','warnings','write_authority'],(p.rows??[]).filter(q=>['nodeName','lineName'].includes(q.property)).map(q=>[p.fromSha,p.toSha,p.receiptSha256,p.direction,q.property,q.source?.node,q.target?.node,q.source?.element==null?null:q.source.element+1,q.target?.element==null?null:q.target.element+1,q.before?.value,q.proposed?.value,q.status,namesImportDisposition(q),q.nativeTransfer?.eligible===true,q.nativeTransfer?.reason,q.proposed?.aliases,q.before?.aliases,q.proposed?.fieldWitness,q.before?.fieldWitness,q.warnings,'NONE']));}

export function operatingCaseState(property,v){
 if(!/^(temperature|pressure)[1-9]$/.test(property))return null;
 if(!v||v.value==null)return v?.status??'MISSING';
 if(!Number.isFinite(v.value))return 'NUMERIC_UNREPRESENTABLE';
 // Review state only. Do not infer lower/upper material limits, pressure
 // reference, or native copy authority from a converted nominal value.
 if(property.startsWith('temperature')&&v.unit==='°C'){const native=v.sourceUnit?.trim().toUpperCase(),raw=v.status==='CARRY_FORWARD'?v.fieldWitness?.carryForward?.origin?.rawNumeric:v.raw;if(native==='C'&&raw< -273.15||native==='F'&&raw< -459.67)return 'BELOW_ABSOLUTE_ZERO_WARNING';}
 return v.status??'VALUE';
}
