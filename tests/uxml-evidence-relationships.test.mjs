import {test} from 'node:test';import assert from 'node:assert/strict';
import {graphSource,buildEvidenceGraph,GRAPH_PROFILE} from '../ports/uxml-workflows/graph.mjs';
import {openRelationshipSession,RELATIONSHIP_SCHEMA} from '../ports/uxml-workflows/relationships.mjs';
const field=(id,col,kind='text',unit,axis)=>({id,column:col,kind,...(unit?{unit}:{}),...(axis?{axis}:{})});
const fields=[field('tag',1),field('role',2),field('kind',3),field('x',4,'numeric','mm','x'),field('y',5,'numeric','m','y'),field('z',6,'numeric','in','z'),field('load',7,'numeric','kN')];
const role=(id,source='S',frame='Plant')=>({id,source,type:id,fields,groupBy:[],filter:[{column:2,equals:id}],frame});
const schema=RELATIONSHIP_SCHEMA;
const strings=(pathsA=['tag'],pathsB=['tag'],patternA='',patternB='')=>({mode:'string',A:{paths:pathsA,separator:'|',pattern:patternA,group:0,trim:true,ignoreCase:false},B:{paths:pathsB,separator:'|',pattern:patternB,group:0,trim:true,ignoreCase:false}});
const recipe=(joins=[strings()],cardinality='1:1')=>({schema,sourceRole:'Pipe',targetRole:'Steel',kind:'ATTACHMENT_CANDIDATE',cardinality,joins});
async function graph(rows,roles=[role('Pipe'),role('Steel')]){const s=await graphSource('Tag,Role,Kind,X,Y,Z,Load\n'+rows,{id:'S',name:'one.csv',format:'table'});return buildEvidenceGraph([s],{schema:GRAPH_PROFILE,roles})}
const ids=(s)=>{const p=s.page();return [p.a.items[0].id,p.b.items[0].id]};
test('intra-file two logical roles, scoped text regex + AND with exact compatible numeric and true XYZ',async()=>{
 const g=await graph('PS-01.1,Pipe,G,1,2,3,1\nPS-01,Steel,G,26,2,3,1.0000000000001\nPS-01,Steel,R,1,2,3,1');
 const r=recipe([strings(['tag'],['tag'],'PS-01',''),strings(['kind'],['kind']),{mode:'numeric',A:{paths:['load']},B:{paths:['load']},tolerance:'0.000000001'},{mode:'srss',tolerance:'25'}]);
 const s=await openRelationshipSession(g.text,r),p=s.page(),[a,b]=ids(s);assert.equal(p.inventory.candidates,1);
 const e=s.inspect(a,b);assert.equal(e.classification,'ELIGIBLE_CANDIDATE_REVIEW');assert.equal(e.predicates[3].distance,25);
 assert.equal(e.predicates[3].toleranceUnit,'mm');
 const receipt=await s.decide({a,b,disposition:'REVIEWED_CANDIDATE',reason:'reviewed scope',expectedRunSha:p.runSha,expectedReceiptSha:p.receiptSha});
 assert.equal(receipt.decisions.length,1);assert.equal(receipt.decisions[0].authority,'REPORT_REVIEW_ONLY');assert.equal(receipt.graphSha,g.sha);
 await assert.rejects(s.decide({a,b,disposition:'REVOKE',reason:'stale',expectedRunSha:p.runSha,expectedReceiptSha:p.receiptSha}),/Stale/);
 const cleared=await s.decide({a,b,disposition:'REVOKE',reason:'revoke',expectedRunSha:p.runSha,expectedReceiptSha:receipt.receiptSha});assert.equal(cleared.decisions.length,0);
});
test('numeric tolerance boundary exact; same value across mixed length units and distinct frame denied',async()=>{
 const g=await graph('P,Pipe,G,0,0,0,0\nP,Steel,G,25.0000000000000001,0,0,0');
 const s=await openRelationshipSession(g.text,recipe([{mode:'srss',tolerance:'25'}]));
 assert.equal(s.page().inventory.candidates,0);const [a,b]=ids(s);assert.equal(s.inspect(a,b).predicates[0].status,'MISMATCH');
 const other=await graph('P,Pipe,G,0,0,0,0\nP,Steel,G,0,0,0,0',[role('Pipe'),role('Steel','S','Other')]);
 await assert.rejects(openRelationshipSession(other.text,recipe([{mode:'srss',tolerance:'25'}])),/same explicit frame/);
});
test('numeric cannot use text; composite join output TEXT preserves leading zero',async()=>{
 const g=await graph('001,Pipe,G,0,0,0,0\n1,Steel,G,0,0,0,0');
 await assert.rejects(openRelationshipSession(g.text,recipe([{mode:'numeric',A:{paths:['tag']},B:{paths:['tag']},tolerance:'25'}])),/declared numeric/);
 const s=await openRelationshipSession(g.text,recipe([strings(['tag','kind'],['tag','kind'])]));assert.equal(s.page().inventory.candidates,0);
 const [a,b]=ids(s);assert.equal(s.inspect(a,b).predicates[0].resultType,'TEXT');assert.equal(s.inspect(a,b).predicates[0].sourceKey,'001|G');
});
test('cardinality and ambiguity: 1:N explicit eligibility, 1:1 review only and manual conflict protection',async()=>{
 const g=await graph('P,Pipe,G,0,0,0,0\nP,Steel,G,0,0,0,0\nP,Steel,R,1,0,0,0');
 const a=await openRelationshipSession(g.text,recipe()),p=a.page(),first=p.a.items[0].id,b=p.b.items[0].id,c=p.b.items[1].id;
 assert.equal(a.inspect(first,b).classification,'CARDINALITY_REVIEW');
 await assert.rejects(a.decide({a:first,b,disposition:'REVIEWED_CANDIDATE',reason:'wrong',expectedRunSha:p.runSha,expectedReceiptSha:p.receiptSha}),/ambiguous/);
 const rec=await a.decide({a:first,b,disposition:'MANUAL_REPORT_ONLY',reason:'explicit manual',expectedRunSha:p.runSha,expectedReceiptSha:p.receiptSha});
 await assert.rejects(a.decide({a:first,b:c,disposition:'MANUAL_REPORT_ONLY',reason:'conflict',expectedRunSha:p.runSha,expectedReceiptSha:rec.receiptSha}),/cardinality/);
 const s=await openRelationshipSession(g.text,recipe([strings()],'1:N'));assert.equal(s.inspect(first,b).classification,'ELIGIBLE_CANDIDATE_REVIEW');assert.equal(s.inspect(first,c).classification,'ELIGIBLE_CANDIDATE_REVIEW');
});
test('unknown key never becomes reviewed unique; noncandidate manual is explicitly report-only and stale scope denied',async()=>{
 const g=await graph('P,Pipe,G,0,0,0,0\nP,Steel,G,0,0,0,0\n,Steel,G,0,0,0,0');
 const s=await openRelationshipSession(g.text,recipe()),p=s.page(),[a,b]=ids(s);assert.equal(s.inspect(a,b).classification,'INCOMPLETE_JOIN_EVIDENCE');
 await assert.rejects(s.decide({a,b,disposition:'REVIEWED_CANDIDATE',reason:'bad',expectedRunSha:p.runSha,expectedReceiptSha:p.receiptSha}),/incomplete/);
 const r=await openRelationshipSession(g.text,recipe([strings(['kind'],['kind'])]));
 await assert.rejects(r.decide({a,b,disposition:'MANUAL_REPORT_ONLY',reason:'stale',expectedRunSha:p.runSha,expectedReceiptSha:p.receiptSha}),/Stale/);
 await assert.rejects(openRelationshipSession(g.text,{...recipe(),sourceRole:'Pipe',targetRole:'Pipe'}),/distinct/);
});
test('review receipt is atomic against concurrent stale decisions',async()=>{
 const g=await graph('P,Pipe,G,0,0,0,0\nP,Steel,G,0,0,0,0');
 const s=await openRelationshipSession(g.text,recipe()),p=s.page(),[a,b]=ids(s),args={a,b,disposition:'REVIEWED_CANDIDATE',reason:'explicit',expectedRunSha:p.runSha,expectedReceiptSha:p.receiptSha};
 const result=await Promise.allSettled([s.decide(args),s.decide(args)]);assert.equal(result.filter(x=>x.status==='fulfilled').length,1);assert.equal(result.filter(x=>x.status==='rejected').length,1);assert.equal(s.receipt().revision,1);
});
test('ragged record does not establish a TEXT identity even when its key is present',async()=>{
 const g=await graph('P,Pipe,G,0,0,0,0\nP,Steel,G,0,0,0');
 const s=await openRelationshipSession(g.text,recipe()),p=s.page(),[a,b]=ids(s);assert.equal(p.inventory.candidates,0);assert.equal(s.inspect(a,b).classification,'INCOMPLETE_JOIN_EVIDENCE');
});
