// Workbench presentation contract; not a replacement model, writer or solver.
export const REVIEW_SCHEMA='CIIWorkSpace.Review/1';
export const SCOPES=Object.freeze(['prepare:A','prepare:B','compare','names','xml-builder','pipeline','converters','transfer','info']);
const scopeSet=new Set(SCOPES);
const freeze=o=>Object.freeze(o);
export const scopeOf=value=>{if(!scopeSet.has(value))throw Error('Unknown Workbench scope: '+value);return value;};
export const CAPABILITIES=freeze({
 'prepare:A':freeze(['inspect','validate','preview-topology','reviewed-native-copy','original','receipt']),
 'prepare:B':freeze(['inspect','validate','preview-topology','reviewed-native-copy','original','receipt']),
 compare:freeze(['inspect','method-a','method-c','reconcile','receipt']),
 names:freeze(['inspect','preview-name-edits','reviewed-name-copy','original','receipt']),
 'xml-builder':freeze(['inspect','author-tables','preview-short-elements','xml','inputxml','uxml','receipt']),
 pipeline:freeze(['inspect','author-profile','preview-cad','coordinate-tsv','inputxml','uxml','receipt']),
 converters:freeze(['inspect','convert','original-recovery','reviewed-native-copy','receipt']),
 transfer:freeze(['inspect-lock']),info:freeze(['inspect-basis'])
});
export const hasCapability=(scope,action)=>CAPABILITIES[scopeOf(scope)].includes(action);
const str=v=>String(v??'');
const refKinds=new Set(['node','element','pointer','source-row','component','field','mapping','artifact']);
export function entityRef(scope,kind,id,extra={}){
 scopeOf(scope);if(!refKinds.has(kind)||id==null||str(id)==='')throw Error('Invalid review entity reference');
 return freeze({scope,kind,id:str(id),...(extra.side?{side:str(extra.side)}:{}),...(extra.section?{section:str(extra.section)}:{}),...(extra.branch?{branch:str(extra.branch)}:{})});
}
export function revisionRef(scope,{sha=null,revision=null,profileKey=null}={}){
 scopeOf(scope);if(sha!==null&&!/^[a-f0-9]{64}$/i.test(sha))throw Error('Invalid revision SHA256');
 return freeze({scope,sha:sha?.toLowerCase()??null,revision,profileKey});
}
const list=v=>Array.isArray(v)?v:v==null?[]:[v];
const own=(o,k)=>Object.hasOwn(o,k);
function reps(scope,raw){
 const ids=[],side=scope.startsWith('prepare:')?scope.at(-1):raw.side??(scope==='compare'&&raw.kind==='UNMAPPED_ATTACHMENT_A'?'A':scope==='compare'&&raw.kind==='UNMAPPED_ATTACHMENT_B'?'B':undefined);
 for(const n of list(raw.nodes??raw.node??raw.nodeId??raw.nodeNumber))if(n!=null&&str(n)!=='')ids.push(entityRef(scope,'node',n,{side,branch:raw.branch}));
 for(const e of list(raw.elements??raw.element??raw.elementIndex))if(Number.isInteger(e)||typeof e==='string'&&e)ids.push(entityRef(scope,'element',e,{side}));
 if(scope==='compare'){if(raw.nodeA!=null)ids.push(entityRef(scope,'node',raw.nodeA,{side:'A'}));if(raw.nodeB!=null)ids.push(entityRef(scope,'node',raw.nodeB,{side:'B'}));if(raw.elementA!=null)ids.push(entityRef(scope,'element',raw.elementA,{side:'A'}));if(raw.elementB!=null)ids.push(entityRef(scope,'element',raw.elementB,{side:'B'}));}
 if(raw.pointer!=null)ids.push(entityRef(scope,'pointer',raw.pointer,{side,section:raw.section??raw.family}));
 if(raw.sourceRow!=null)ids.push(entityRef(scope,'source-row',raw.sourceRow,{branch:raw.branch}));
 return ids;
}
// Source statuses remain unchanged. An unavailable requested operation is WARN
// in the common UI, not a successful or qualified target artifact.
export function normalizeIssue(scope,value,{origin='adapter',kind='WARNING',revision=null}={}){
 scopeOf(scope);const raw=typeof value==='string'?{message:value}:value&&typeof value==='object'?value:{message:str(value)};
 const code=str(raw.code??raw.blockerCode??raw.kind??raw.status??kind),sourceStatus=str(raw.severity??raw.disposition??raw.status??kind);
 const message=str(raw.message??raw.detail??raw.reason??raw.warning??raw.sources?.join?.(', ')??code);
 const severity=/^(INFO|NOTE|PASS|OK)$/i.test(sourceStatus)?'INFO':'WARNING';
 const refs=reps(scope,raw);
 const identity=[scope,origin,code,raw.id??null,refs.map(x=>[x.kind,x.id,x.side??'',x.section??'']),message];
 return freeze({schema:REVIEW_SCHEMA,id:JSON.stringify(identity),scope,origin,code,message,severity,sourceStatus,refs,revision,raw});
}
export function issueLedger(scope,groups,revision=null){
 const items=[],seen=new Set();
 for(const [origin,values] of Object.entries(groups??{}))for(const raw of list(values)){
  const issue=normalizeIssue(scope,raw,{origin,revision});
  if(!seen.has(issue.id)){seen.add(issue.id);items.push(issue);}
 }
 return freeze(items);
}
export function artifactDescriptor(scope,{name,format,role='review',availability='AVAILABLE',authority='REVIEW_ONLY',revision=null,issues=[]}={}){
 scopeOf(scope);if(!name||!format||!['source','review','evidence'].includes(role)||!['AVAILABLE','UNAVAILABLE','NOT_EVALUATED'].includes(availability))throw Error('Invalid artifact descriptor');
 return freeze({schema:REVIEW_SCHEMA,scope,name:str(name),format:str(format),role,availability,authority:str(authority),revision,issueIds:issues.map(x=>x.id)});
}
export function reviewEnvelope(scope,{revision=null,groups={},artifacts=[],profile=null}={}){
 const issues=issueLedger(scope,groups,revision);
 return freeze({schema:REVIEW_SCHEMA,scope,revision,profile,capabilities:CAPABILITIES[scopeOf(scope)],issues,artifacts,summary:{warnings:issues.filter(i=>i.severity==='WARNING').length,information:issues.filter(i=>i.severity==='INFO').length}});
}
