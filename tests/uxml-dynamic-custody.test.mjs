import {test} from 'node:test';
import assert from 'node:assert/strict';
import {discover,typeRule,objectPair,preview} from '../ports/uxml-review/core.mjs';
import {dynamicCandidates,approveDynamic} from '../ports/uxml-review/dynamic-connectors.mjs';
import {dynamicState,dynamicReset,dynamicVisible,resetDynamic,setDynamicExcluded,clearDynamicSelection,dynamicSelection,selectDynamicCandidates} from '../ports/uxml-review/dynamic-state.mjs';

const xml=rows=>'<UXML><Rows>'+rows.map(o=>'<Item data="'+JSON.stringify(o).replaceAll('&','&amp;').replaceAll('"','&quot;')+'"/>').join('')+'</Rows></UXML>';
const stringSide=path=>({paths:[path],separator:'-',pattern:'',group:1,trim:true,ignoreCase:false});
const recipe=path=>({mode:'string',A:stringSide(path),B:stringSide('/tag')});
const rec=recipe('/first'),other=recipe('/second');
async function fixture(){
 const a=await discover(xml([{id:'a',first:'X',second:'Y'},{id:'b',first:'Z',second:'Z'}]),'A.uxml');
 const b=await discover(xml([{id:'x',tag:'X'},{id:'y',tag:'Y'},{id:'z',tag:'Z'}]),'B.uxml');
 const rule=typeRule(a,b,[...a.types.keys()][0],[...b.types.keys()][0]),c=dynamicCandidates(a,b,rule,rec);
 const [first,second]=c.rows,keys={a:first.source,b:second.source,x:first.hits[0].target,z:second.hits[0].target,y:dynamicCandidates(a,b,rule,other).rows[0].hits[0].target};
 return {a,b,rule,c,keys};
}
const approve=(f,c,selections,prior=[])=>approveDynamic(f.a,f.b,f.rule,c,selections,prior);
test('custody critical 1: original stale receipt with changed recipe cannot approve other target',async()=>{
 const f=await fixture(),stale={...f.c,recipe:other};
 assert.throws(()=>approve(f,stale,[f.keys.a]),/recipe|receipt/);
});
test('custody critical 2: changed displayed target or changed exact evidence cannot be substituted',async()=>{
 const f=await fixture(),c=structuredClone(f.c);
 c.rows[0].hits[0].target=f.keys.y;
 assert.throws(()=>approve(f,c,[f.keys.a]),/Displayed candidate changed/);
 const changed=structuredClone(f.c);changed.rows[0].hits[0].raw=['Y'];
 assert.throws(()=>approve(f,changed,[f.keys.a]),/Displayed candidate changed/);
});
test('custody critical 3: recipe fingerprint cannot validate obsolete displayed rows even when refreshed',async()=>{
 const f=await fixture(),newReceipt=dynamicCandidates(f.a,f.b,f.rule,other),stale={...newReceipt,rows:f.c.rows};
 assert.throws(()=>approve(f,stale,[f.keys.a]),/Displayed candidate changed/);
});
test('custody critical 4: wrong explicit target and mixed batch deny atomically, no mutation',async()=>{
 const f=await fixture(),prior=[],sel=[{source:f.keys.b,target:f.keys.z},{source:f.keys.a,target:f.keys.y}];
 assert.throws(()=>approve(f,f.c,sel,prior),/Displayed candidate changed/);
 assert.deepEqual(prior,[]);assert.equal(f.c.rows.length,2);
});
test('custody critical 5: conflict, stale revision/rule and duplicate selected/displayed sources denied',async()=>{
 const f=await fixture(),k=f.keys.a,prior=[objectPair(f.a,f.b,f.rule,k,f.keys.y)];
 assert.throws(()=>approve(f,f.c,[k],prior),/unique/);
 assert.throws(()=>approveDynamic({...f.a,sha:'different'},f.b,f.rule,f.c,[k]),/revision/);
 assert.throws(()=>approveDynamic(f.a,f.b,{...f.rule,id:'different'},f.c,[k]),/revision/);
 assert.throws(()=>approveDynamic(f.a,f.b,{...f.rule,cardinality:'N:1 REVIEW'},f.c,[k]),/revision/);
 assert.throws(()=>approve(f,f.c,[k,k]),/unique/);
 assert.throws(()=>approve(f,{...f.c,rows:[...f.c.rows,f.c.rows[0]]},[k]),/Duplicate displayed/);
});
test('custody general 1: current explicit tuple approves the literal expected target, no field authorization',async()=>{
 const f=await fixture(),pairs=approve(f,f.c,[{source:f.keys.a,target:f.keys.x}]);
 assert.equal(f.b.objects.get(pairs[0].target).id,'x');assert.equal(pairs[0].authority,'USER_REVIEWED_PAIR');
 assert.equal(preview(f.a,f.b,[f.rule],pairs,[]).rows.length,0);
});
test('custody general 2: unrelated valid pair still approves and removed confirmed pair may be reviewed again',async()=>{
 const f=await fixture(),prior=[objectPair(f.a,f.b,f.rule,f.keys.a,f.keys.x)];
 const displayed=dynamicCandidates(f.a,f.b,f.rule,rec,prior);
 assert.equal(displayed.rows[0].status,'ALREADY_CONFIRMED');
 assert.equal(approve(f,displayed,[f.keys.a])[0].target,f.keys.x);
 assert.equal(approve(f,displayed,[f.keys.b],prior)[1].target,f.keys.z);
});
async function session(){
 const f=await fixture(),state={pairs:[],dynamicRules:new Map()},d=dynamicState(state,f.rule);
 resetDynamic(d,rec);d.result=f.c;
 const statuses=()=>dynamicVisible(state,f.rule).map(r=>r.status);
 const rerun=(r=rec)=>{resetDynamic(d,r);d.result=dynamicCandidates(f.a,f.b,f.rule,r,state.pairs)};
 return {...f,state,d,statuses,rerun};
}
test('exclusion critical 1: same recipe rerun retains explicit rejection, no implicit restore',async()=>{
 const s=await session();setDynamicExcluded(s.d,s.keys.a,true);s.rerun(structuredClone(rec));
 assert.deepEqual(s.statuses(),['USER_EXCLUDED','CANDIDATE_REVIEW']);
});
test('exclusion critical 2: select-all and high confidence never include rejected rows; mixed request denies',async()=>{
 const s=await session();setDynamicExcluded(s.d,s.keys.a,true);s.rerun();
 for(const high of [false,true]){selectDynamicCandidates(s.state,s.rule,high);assert.deepEqual([...s.d.selection],[s.keys.b]);}
 assert.throws(()=>dynamicSelection(s.state,s.rule,[s.keys.a,s.keys.b]),/Selection changed/);
 const downloaded={...s.d.result,rows:dynamicVisible(s.state,s.rule)};
 assert.throws(()=>approve(s,downloaded,[{source:s.keys.a,target:s.keys.x}]),/Displayed candidate changed/);
});
test('exclusion critical 3: cancel and clear selection retain exclusions, invalidate pending approval epoch',async()=>{
 const s=await session();setDynamicExcluded(s.d,s.keys.a,true);s.d.busy=true;const epoch=s.d.epoch;
 resetDynamic(s.d);assert.equal(s.d.busy,false);assert.ok(s.d.epoch>epoch);
 s.rerun();selectDynamicCandidates(s.state,s.rule);clearDynamicSelection(s.d);
 assert.deepEqual([...s.d.selection],[]);assert.deepEqual(s.statuses(),['USER_EXCLUDED','CANDIDATE_REVIEW']);
});
test('exclusion critical 4: distinct recipe scope, leaving and returning restores previous rejection',async()=>{
 const s=await session();setDynamicExcluded(s.d,s.keys.a,true);s.rerun(other);
 assert.deepEqual(s.statuses(),['CANDIDATE_REVIEW','CANDIDATE_REVIEW']);
 setDynamicExcluded(s.d,s.keys.b,true);s.rerun();
 assert.deepEqual(s.statuses(),['USER_EXCLUDED','CANDIDATE_REVIEW']);s.rerun(other);
 assert.deepEqual(s.statuses(),['CANDIDATE_REVIEW','USER_EXCLUDED']);
});
test('exclusion critical 5: rule and document replacement do not leak rejected rows',async()=>{
 const s=await session();setDynamicExcluded(s.d,s.keys.a,true);
 const distinct={...s.rule,id:'different-rule'},d=dynamicState(s.state,distinct);resetDynamic(d,rec);
 d.result=dynamicCandidates(s.a,s.b,distinct,rec);
 assert.deepEqual(dynamicVisible(s.state,distinct).map(r=>r.status),['CANDIDATE_REVIEW','CANDIDATE_REVIEW']);
 dynamicReset(s.state);const fresh=dynamicState(s.state,s.rule);resetDynamic(fresh,rec);fresh.result=s.c;
 assert.deepEqual(dynamicVisible(s.state,s.rule).map(r=>r.status),['CANDIDATE_REVIEW','CANDIDATE_REVIEW']);
});
test('exclusion critical 6: rejecting while approval in flight supersedes selection and invalidates epoch',async()=>{
 const s=await session();selectDynamicCandidates(s.state,s.rule);s.d.busy=true;const epoch=s.d.epoch;
 setDynamicExcluded(s.d,s.keys.a,true);
 assert.equal(s.d.busy,false);assert.ok(s.d.epoch>epoch);assert.deepEqual([...s.d.selection],[s.keys.b]);
 assert.deepEqual(s.statuses(),['USER_EXCLUDED','CANDIDATE_REVIEW']);
});
test('exclusion general 1: explicit restore enables original pair; unrelated pair can still approve',async()=>{
 const s=await session();setDynamicExcluded(s.d,s.keys.a,true);s.rerun();selectDynamicCandidates(s.state,s.rule,true);
 const pairs=approve(s,s.d.result,dynamicSelection(s.state,s.rule,[...s.d.selection]));
 assert.equal(s.b.objects.get(pairs[0].target).id,'z');s.state.pairs=pairs;
 setDynamicExcluded(s.d,s.keys.a,false);selectDynamicCandidates(s.state,s.rule);
 assert.deepEqual([...s.d.selection],[s.keys.a]);assert.deepEqual(s.statuses(),['CANDIDATE_REVIEW','ALREADY_CONFIRMED']);
});
test('exclusion general 2: inactive recipe controls do not restore an excluded numeric candidate',async()=>{
 const s=await session();const numeric={mode:'numeric',tolerance:'100',A:{paths:['/first'],unit:'unitless'},B:{paths:['/tag'],unit:'unitless'}};
 resetDynamic(s.d,numeric);s.d.result=dynamicCandidates(s.a,s.b,s.rule,numeric);
 setDynamicExcluded(s.d,s.keys.a,true);
 const inactive={...numeric,A:{...numeric.A,pattern:'unused'}};resetDynamic(s.d,inactive);s.d.result=dynamicCandidates(s.a,s.b,s.rule,inactive);
 assert.equal(s.statuses()[0],'USER_EXCLUDED');
});
