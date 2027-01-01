// Saved recipes composed from the same public operator registry. No utility-specific matching engine.
import {AUTHORITY,TEMPLATE_SCHEMA,jsonCopy} from '../../core/workflow/contracts.mjs';
import {PROFILE_SCHEMA} from './report-uxml.mjs';
import {validateMacro} from './macro-operators.mjs';
const v='1.0.0',step=(id,op,inputs,params={})=>({id,op,version:v,inputs,params});
const f=(id,aliases,required=true)=>({id,aliases:[aliases],kind:'text',required});
const profile=(role,fields)=>({schema:PROFILE_SCHEMA,id:role,role,version:v,groupBy:[],fields});
const source=(slot,fields)=>[step(slot+'Uxml','table.reportUxml',[slot],{profile:profile(slot,fields)}),step(slot+'Table','macro.fromReport',[slot+'Uxml'])];
const transform=(id,src,columns)=>step(id,'macro.transform',[src],{columns});
const capture=(out,source,pattern,capture=1,kind='text',unit,required=true)=>({out,mode:'regex',source,pattern,capture,kind,...(unit?{unit}:{}),required});
const tokenSet=(out,source,rules)=>({out,source,mode:'set',rules,reviewPattern:'\\b(?:ANCHOR|HANGER|SPRING|SNUBBER|DAMPER|TBD|TBC|UNKNOWN|UNVERIFIED|VERIFY)\\b',required:true});
const token=(label,pattern,exclude)=>({label,pattern,ignoreCase:true,...(exclude?{exclude}:{})});
const join=(id,A,B,leftKeys,rightKeys,prefix,statusField,mode='full',cardinality='one-to-one')=>step(id,'macro.join',[A,B],{leftKeys,rightKeys,prefix,statusField,mode,cardinality});
const group=(id,src,keys,source,out)=>step(id,'macro.group',[src],{keys,sets:[{source,out}]});
const csv=(id,src,columns)=>step(id,'macro.csv',[src],{includeEvidence:true,columns:columns.map(([field,label])=>({field,label}))});
const make=(id,label,slots,steps,outputs)=>validateMacro({schema:TEMPLATE_SCHEMA,id,label,version:v,authority:AUTHORITY,inputs:slots.map(id=>({id,kind:'table.source'})),steps,outputs});
const restraintRules=[token('GUIDE','\\bGUIDE\\b','\\b(?:DO\\s+NOT|NO)\\s+GUIDE\\b'),token('REST','\\bREST\\b','\\b(?:DO\\s+NOT|NO)\\s+REST\\b'),token('LINE_STOP','\\b(?:LINE\\s+STOP|PIPE\\s+STOP)\\b','\\b(?:DO\\s+NOT|NO)\\s+(?:LINE\\s+STOP|PIPE\\s+STOP)\\b')];
const gapNum='([+]?(?:[0-9]+(?:\\.[0-9]+)?|\\.[0-9]+))';
export function psMappingMacro({allowUnitlessGaps=false}={}){
 const slots=['model','reference'],steps=[
 ...source('model',[f('support','Support No'),f('bore','Bore',false),f('pipe','pipe'),f('dtxr','DTXR'),f('gap','Support Gap',false),f('mandatory','Mandatory',false)]),
 ...source('reference',[f('line','Line No'),f('node','Node'),f('support','Support No'),f('size','Pipe size',false),f('note','ISONOTE'),f('mandatory','Mandatory',false)]),
 transform('modelFields','modelTable',[capture('lineKey','pipe','\\b(S[0-9]+)\\b'),tokenSet('provided','dtxr',restraintRules),capture('gapMm','gap','^\\s*'+gapNum+(allowUnitlessGaps?'(?:\\s*mm(?:\\s+GAP BETWEEN BOP AND TOS)?)?':'\\s*mm(?:\\s+GAP BETWEEN BOP AND TOS)?')+'\\s*$',1,'decimal','mm',false)]),
 transform('referenceFields','referenceTable',[capture('lineKey','line','\\b(S[0-9]+)\\b'),tokenSet('required','note',restraintRules),capture('guideGap','note','GUIDE GAP\\s*=\\s*'+gapNum+'\\s*mm\\b',1,'decimal','mm',false),capture('stopGap','note','LINE STOP GAP\\s*=\\s*'+gapNum+'\\s*mm\\b',1,'decimal','mm',false),capture('restClearance','note','DO NOT REST\\s*\\[\\s*'+gapNum+'\\s*mm\\s+GAP\\s*\\]',1,'decimal','mm',false)]),
 join('componentPairs','modelFields','referenceFields',['support','lineKey'],['support','lineKey'],'ref_','identity','full'),
 step('componentEvidence','macro.compareNumbers',['componentPairs'],{rules:[{out:'guideGapStatus',left:'gapMm',right:'ref_guideGap',whenField:'provided',whenValue:'GUIDE',tolerance:'0'},{out:'stopGapStatus',left:'gapMm',right:'ref_stopGap',whenField:'provided',whenValue:'LINE_STOP',tolerance:'0'},{out:'restClearanceStatus',left:'gapMm',right:'ref_restClearance',whenField:'provided',whenValue:'REST',tolerance:'0'}]}),
 group('referenceGroups','referenceFields',['lineKey','node'],'required','requiredSet'),
 step('referenceParticipants','macro.selectRelationSide',['componentPairs'],{side:'target'}),
 group('modelGroups','referenceParticipants',['ref_lineKey','ref_node'],'provided','providedSet'),
 join('groupPairs','referenceGroups','modelGroups',['lineKey','node'],['ref_lineKey','ref_node'],'model_','groupIdentity','full'),
 step('groupEvidence','macro.setDifference',['groupPairs'],{required:'requiredSet',provided:'model_providedSet',missing:'missing',extra:'extra',status:'coverage'}),
 step('missingEvents','macro.explodeSet',['groupEvidence'],{source:'missing',out:'missingToken'}),
 csv('missingCsv','missingEvents',[['lineKey','Line key'],['node','Reference node'],['missingToken','Missing evidence token (not a model row)'],['coverage','Group evidence']]),
 csv('componentsCsv','componentEvidence',[['support','Model support'],['ref_support','Reference support'],['ref_node','Reference node'],['pipe','Model line'],['ref_line','Reference line'],['identity','Correspondence'],['dtxr','Model DTXR'],['ref_note','Reference ISONOTE'],['gap','Raw model gap'],['gapMm','Model gap (declared mm)'],['guideGapStatus','Guide gap evidence'],['stopGapStatus','Line stop gap evidence'],['restClearanceStatus','REST clearance evidence']]),
 csv('groupsCsv','groupEvidence',[['lineKey','Line key'],['node','Reference node'],['requiredSet','Required tokens'],['model_providedSet','Provided component tokens'],['missing','Missing tokens (review)'],['extra','Extra tokens (review)'],['coverage','Group coverage evidence']])];
 return make('ps-mapping-macro','PS Mapping · component and group evidence',slots,steps,['modelUxml','referenceUxml','modelFields','referenceFields','componentPairs','referenceParticipants','componentEvidence','groupEvidence','missingEvents','componentsCsv','groupsCsv','missingCsv']);
}
// Opt-in contextual PS recipe. Explicit nominal size interpretation, not a
// pipe OD conversion or a qualified engineering catalogue. Old exact recipe
// remains unchanged and reusable.
const nominalSizes=[['0.5','15'],['0.75','20'],['1','25'],['1.25','32'],['1.5','40'],['2','50'],['2.5','65'],['3','80'],['4','100'],['5','125'],['6','150'],['8','200'],['10','250'],['12','300'],['14','350'],['16','400'],['18','450'],['20','500'],['24','600']];
const exactEntries=entries=>entries.map(([key,value])=>({key,value}));
export function psMappingContextMacro({assumeNominalBoreMm=false,allowUnitlessGaps=false}={}){
 const t=jsonCopy(psMappingMacro({allowUnitlessGaps})),get=id=>t.steps.find(x=>x.id===id);
 t.id='ps-context-macro';t.label='PS Mapping · contextual family and nominal size candidates';
 const linePattern='(?:^|[^A-Za-z0-9])([A-Z][0-9]{7}(?:[A-Za-z][A-Za-z0-9]*)?)(?![A-Za-z0-9])',full='^\\s*/?((?:PS|SL)-[0-9]+(?:-[A-Z][A-Z0-9]*)?(?:\\.{1,2}[0-9]+)*)\\s*$',family='^\\s*/?((?:PS|SL)-[0-9]+(?:-[A-Z][A-Z0-9]*)?)(?:\\.{1,2}[0-9]+)*\\s*$';
 for(const id of ['modelFields','referenceFields']){const s=get(id);s.params.columns.find(x=>x.out==='lineKey').pattern=linePattern;s.params.columns.push({...capture('supportKey','support',full),warnPattern:'\\.\\.'},{...capture('familyKey','support',family),warnPattern:'\\.\\.'});}
 get('modelFields').params.columns.push(capture('sizeToken','bore','^\\s*([0-9]+)(?:\\.0+)?\\s*$'));
 get('referenceFields').params.columns.push(capture('sizeToken','size','^\\s*([0-9]+(?:\\.[0-9]+)?)\\s*$'));
 get('modelFields').params.columns.find(x=>x.out==='provided').emptyPattern='\\bWEAR\\s+PLATE\\b';
 const modelLookup=step('modelNominal','macro.lookupText',['modelFields'],{source:'sizeToken',out:'nominalKey',entries:exactEntries(nominalSizes.map(([,v])=>[v,v])),enabled:assumeNominalBoreMm,declaration:'Opt-in assumption: model Bore is nominal millimetres, not physical outer diameter. Report candidate evidence only.'});
 const refLookup=step('referenceNominal','macro.lookupText',['referenceFields'],{source:'sizeToken',out:'nominalKey',entries:exactEntries(nominalSizes),declaration:'Explicit nominal NPS-to-DN lookup, not dimensional multiplication; report candidate evidence only.'});
 const at=t.steps.findIndex(x=>x.id==='componentPairs');t.steps.splice(at,0,modelLookup,refLookup);
 const j=get('componentPairs');j.op='macro.resolveIdentity';j.inputs=['modelNominal','referenceNominal'];j.params={leftContext:['lineKey','nominalKey'],rightContext:['lineKey','nominalKey'],diagnosticContext:[1],tiers:[{id:'FULL_ID_CONTEXT',leftKeys:['supportKey'],rightKeys:['supportKey']},{id:'FAMILY_CONTEXT',leftKeys:['familyKey'],rightKeys:['familyKey']}],prefix:'ref_',statusField:'identity',basisField:'identityBasis'};
 const g=get('modelGroups');g.op='macro.groupEvidence';g.params={keys:['ref_lineKey','ref_node'],source:'provided',out:'providedSet',completeness:'membershipCompleteness',relationStatus:'identity',membership:'membership'};
 get('groupEvidence').params.providedCompleteness='model_membershipCompleteness';get('groupEvidence').params.membership='model_membership';
 get('componentsCsv').params.columns.push(...[['identityBasis','Identity tier'],['familyKey','Model family key'],['ref_familyKey','Reference family key'],['nominalKey','Model nominal key (assumed)'],['ref_nominalKey','Reference nominal key']].map(([field,label])=>({field,label})));
 get('groupsCsv').params.columns.push({field:'model_membershipCompleteness',label:'Provided evidence completeness'},{field:'model_membership',label:'Reference membership evidence'});
 t.outputs.push('modelNominal','referenceNominal');
 return validateMacro(t);
}
export function psnmMacro({allowUnitlessBore=false}={}){
 const slots=['ps','nodes','diameter','mandatoryPs','mandatoryNodes'],num='([+-]?(?:[0-9]+(?:\\.[0-9]+)?|\\.[0-9]+))',coord='^\\s*'+num+'\\s*mm\\.?\\s*$',borePattern='^\\s*'+gapNum+(allowUnitlessBore?'(?:\\s*mm\\.?)?':'\\s*mm\\.?')+'\\s*$';
 const steps=[...source('ps',[f('psName','PS NAME'),f('position','Position'),f('bore','p1bore',false),f('mandatoryRaw','Mandatory',false)]),
 ...source('nodes',[f('node','Node'),f('rawX','X'),f('rawY','Y'),f('rawZ','Z'),f('bore','Bore',false),f('mandatoryRaw','Mandatory',false)]),
 ...source('diameter',[f('node','Node'),f('od','Dia(mm)')]),...source('mandatoryPs',[f('name','Mandatory PS Name')]),...source('mandatoryNodes',[f('name','Mandatory Node No')]),
 transform('psFields','psTable',[capture('e','position','\\bE\\s+'+num+'\\s*mm\\b',1,'decimal','mm'),capture('u','position','\\bU\\s+'+num+'\\s*mm\\b',1,'decimal','mm'),capture('s','position','\\bS\\s+'+num+'\\s*mm\\b',1,'decimal','mm'),capture('boreMm','bore',borePattern,1,'decimal','mm',false)]),
 transform('nodeFields','nodesTable',[capture('x','rawX',coord,1,'decimal','mm'),capture('y','rawY',coord,1,'decimal','mm'),capture('z','rawZ',coord,1,'decimal','mm'),capture('boreMm','bore',borePattern,1,'decimal','mm',false)]),
 join('psMaster','psFields','mandatoryPsTable',['psName'],['name'],'mandatory_','mandatoryLookup','left','many-to-one'),
 join('nodesWithOd','nodeFields','diameterTable',['node'],['node'],'diameter_','odLookup','left','many-to-one'),
 join('nodeMaster','nodesWithOd','mandatoryNodesTable',['node'],['name'],'mandatory_','mandatoryLookup','left','many-to-one'),
 join('mandatoryPsInventory','mandatoryPsTable','psFields',['name'],['psName'],'source_','inventory','full','one-to-one'),
 join('mandatoryNodeInventory','mandatoryNodesTable','nodeFields',['name'],['node'],'source_','inventory','full','one-to-one'),
 step('alignedNodes','macro.registerFrame',['nodeMaster','psMaster'],{sourceAxes:['x','y','z'],targetAxes:['e','u','s'],outAxes:['alignedE','alignedU','alignedS'],tolerance:'1',review:null}),
 step('spatialPairs','macro.spatialJoin',['psMaster','alignedNodes'],{leftAxes:['e','u','s'],rightAxes:['alignedE','alignedU','alignedS'],tolerance:'25',prefix:'node_',statusField:'spatialStatus',distanceField:'distanceMm'}),
 step('matchEvidence','macro.compareNumbers',['spatialPairs'],{rules:[{out:'boreComparison',left:'boreMm',right:'node_boreMm',tolerance:'0'}]}),
 step('spatialCandidates','macro.candidateRows',['psMaster','alignedNodes','spatialPairs'],{leftAxes:['e','u','s'],rightAxes:['alignedE','alignedU','alignedS'],tolerance:'25',sourceLabel:'psName',targetLabel:'node'}),
 step('psCoverage','macro.coverage',['mandatoryPsInventory','spatialPairs'],{inventoryKey:'name',inventoryStatus:'inventory',matchKey:'psName',matchStatus:'spatialStatus',out:'coverage'}),
 step('nodeCoverage','macro.coverage',['mandatoryNodeInventory','spatialPairs'],{inventoryKey:'name',inventoryStatus:'inventory',matchKey:'node_node',matchStatus:'spatialStatus',out:'coverage'}),
 csv('candidateCsv','spatialCandidates',[['sourceLabel','PS Name'],['targetLabel','Node'],['source','PS master row'],['target','Node master row'],['distance','Spatial distance mm (display)'],['squaredExact','Exact squared distance mm2'],['deltaExact','Exact axis deltas mm'],['classification','Candidate class']]),
 csv('psMasterCsv','psMaster',[['psName','PS Name'],['position','Raw position'],['e','E mm'],['u','U mm'],['s','S mm'],['bore','PS bore raw'],['mandatoryLookup','Mandatory list lookup'],['mandatory_name','Mandatory PS Name']]),
 csv('nodeMasterCsv','nodeMaster',[['node','Node'],['x','X mm'],['y','Y mm'],['z','Z mm'],['bore','Node bore raw'],['diameter_od','OD raw (distinct from bore)'],['odLookup','Diameter lookup'],['mandatoryLookup','Mandatory list lookup']]),
 csv('matchCsv','matchEvidence',[['psName','PS Name'],['node_node','Node'],['spatialStatus','Spatial candidate disposition'],['distanceMm','3D distance mm (review)'],['bore','PS bore raw'],['node_bore','Node bore raw'],['boreComparison','Bore numeric evidence (declared units only)'],['boreComparisonDelta','Bore delta mm'],['mandatoryLookup','PS mandatory lookup'],['node_mandatoryLookup','Node mandatory lookup'],['node_alignedE','Aligned E'],['node_alignedU','Aligned U'],['node_alignedS','Aligned S']]),
 csv('mandatoryPsCsv','psCoverage',[['name','Mandatory PS name'],['source_psName','Source PS name'],['inventory','Inventory evidence'],['coverage','Coverage review']]),
 csv('mandatoryNodesCsv','nodeCoverage',[['name','Mandatory node'],['source_node','Source node'],['inventory','Inventory evidence'],['coverage','Coverage review']])];
 return make('psnm-macro','PSNM · master tables and reviewed spatial candidates',slots,steps,[...slots.map(x=>x+'Uxml'),'psMaster','nodeMaster','mandatoryPsInventory','mandatoryNodeInventory','alignedNodes','spatialPairs','matchEvidence','spatialCandidates','psCoverage','nodeCoverage','candidateCsv','psMasterCsv','nodeMasterCsv','matchCsv','mandatoryPsCsv','mandatoryNodesCsv']);
}
export function bindReviewedFrame(template,stepId,review){const t=jsonCopy(template),s=t.steps.find(x=>x.id===stepId&&x.op==='macro.registerFrame');if(!s)throw Error('Unknown registration step');s.params.review=review;return validateMacro(t);}
export function unbindFrames(template){const t=jsonCopy(template);for(const s of t.steps)if(s.op==='macro.registerFrame')s.params.review=null;else if(s.op==='macro.resolveIdentity')delete s.params.conflictReview;return validateMacro(t);}
export const savedMacros={'ps-mapping':psMappingMacro,'ps-context':psMappingContextMacro,'psnm':psnmMacro};
