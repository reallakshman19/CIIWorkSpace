import {TEMPLATE_SCHEMA,AUTHORITY,exactKeys,immutable,makeArtifact} from '../../core/workflow/contracts.mjs';
import {operatorRegistry,executeWorkflow} from '../../core/workflow/runner.mjs';
import {sourceInput} from './table-source.mjs';
import {buildReportUxml,validateProfile,PS_MAPPING,ISO_NOTES} from './report-uxml.mjs';
export const reportOperator={id:'table.reportUxml',version:'1.0.0',inputs:['table.source'],output:'report.uxml',validate(p){exactKeys(p,['profile'],'report conversion parameters');validateProfile(p.profile);},async run([source],{profile}){const report=await buildReportUxml(source,profile);return {status:report.diagnostics.length?'REVIEW':'PASS',data:{text:report.text,sha:report.sha,role:profile.role,rows:report.header.rowCount,diagnostics:report.diagnostics},diagnostics:report.diagnostics};}};
export const foundationRegistry=operatorRegistry([reportOperator]);
export function dualReportTemplate(profileA=PS_MAPPING,profileB=ISO_NOTES){return immutable({schema:TEMPLATE_SCHEMA,id:'dual-report-uxml',version:'1.0.0',label:'Independent report UXML conversion',authority:AUTHORITY,inputs:[{id:'A',kind:'table.source'},{id:'B',kind:'table.source'}],steps:[{id:'uxmlA',op:reportOperator.id,version:reportOperator.version,inputs:['A'],params:{profile:validateProfile(profileA)}},{id:'uxmlB',op:reportOperator.id,version:reportOperator.version,inputs:['B'],params:{profile:validateProfile(profileB)}}],outputs:['uxmlA','uxmlB']});}
export async function tableArtifact(data,options){return makeArtifact('table.source',await sourceInput(data,options));}
export const dualReportRun=(a,b,template=dualReportTemplate(),options={})=>executeWorkflow(template,{A:a,B:b},foundationRegistry,options);
