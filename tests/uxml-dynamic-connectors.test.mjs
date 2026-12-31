import {test} from 'node:test';
import assert from 'node:assert/strict';
import {discover,typeRule,objectPair,register} from '../ports/uxml-review/core.mjs';
import {dynamicCandidates,approveDynamic} from '../ports/uxml-review/dynamic-connectors.mjs';
const esc=s=>s.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
async function docs(aa,bb){
 const xml=rows=>'<UXML><Rows>'+rows.map(o=>'<Item data="'+esc(typeof o==='string'?o:JSON.stringify(o))+'"/>').join('')+'</Rows></UXML>';
 const a=await discover(xml(aa),'A.uxml'),b=await discover(xml(bb),'B.uxml'),r=typeRule(a,b,[...a.types.keys()][0],[...b.types.keys()][0]);return [a,b,r];
}
const str=(paths,pattern='',group=1,separator='-',ignoreCase=false)=>({paths,pattern,group,separator,trim:true,ignoreCase});
const srecipe={mode:'string',A:str(['/key1','/key2'],'^(SL-\\d+)(?:\\.\\d+)?$'),B:str(['/tag'])};
const num=(paths,unit='mm')=>({paths,unit});
const srss={mode:'srss',tolerance:'100',A:num(['/E','/N','/EL']),B:num(['/X','/Y','/Z'])};
test('independent composite fields and regex capture, no implicit object/transfer approval',async()=>{
 const [a,b,r]=await docs([{id:'a',key1:'SL',key2:'101.1'}],[{id:'b',tag:'SL-101'}]);const c=dynamicCandidates(a,b,r,srecipe);
 assert.equal(c.rows[0].status,'CANDIDATE_REVIEW');assert.equal(c.rows[0].key,'SL-101');assert.equal(c.authority,'CANDIDATE_EVIDENCE_ONLY');
 const pairs=approveDynamic(a,b,r,c,[c.rows[0].source]);assert.equal(pairs[0].authority,'USER_REVIEWED_PAIR');assert.equal(pairs[0].dynamicEvidence.sourceRaw[1],'101.1');
 assert.equal(register(a,b,pairs,100).accepted,false);
});
test('SRSS user example, exact inclusive tolerance and diagonal outside',async()=>{
 const [a,b,r]=await docs([{id:'a',E:100,N:100,EL:101}],[{id:'b',X:100,Y:50,Z:100},{id:'c',X:180,Y:180,Z:101}]);
 const c=dynamicCandidates(a,b,r,srss);assert.equal(c.rows[0].hitCount,1);assert.ok(Math.abs(c.rows[0].hits[0].distance-Math.sqrt(2501))<1e-8);
 const [d,e,q]=await docs([{id:'a',E:0,N:0,EL:0}],[{id:'b',X:60,Y:80,Z:0},'{"id":"outside","X":60,"Y":80.000000000000000001,"Z":0}']);
 const result=dynamicCandidates(d,e,q,srss);assert.equal(result.rows[0].hitCount,1);assert.equal(result.rows[0].hits[0].distance,100);
});
test('very large coordinates, signed decimal and explicit unequal units retain exact distance',async()=>{
 const [a,b,r]=await docs(['{"id":"a","E":100000000000000000000,"N":-5,"EL":0}'],['{"id":"b","X":100000000000000000101,"Y":-5,"Z":0}']);
 assert.equal(dynamicCandidates(a,b,r,srss).rows[0].status,'UNMAPPED');
 const [d,e,q]=await docs([{id:'a',E:1,N:-1,EL:0}],[{id:'b',X:1000,Y:-1000,Z:0}]);
 const c=dynamicCandidates(d,e,q,{...srss,A:num(['/E','/N','/EL'],'m')});assert.equal(c.rows[0].hits[0].distance,0);assert.equal(c.rows[0].hits[0].highConfidence,true);
});
test('duplicate targets and reverse reuse stay ambiguous, even other source has multiple hits',async()=>{
 const [a,b,r]=await docs([{id:'1',key1:'SL',key2:'101.1'},{id:'2',key1:'SL',key2:'101.2'}],[{id:'t',tag:'SL-101'}]);
 const c=dynamicCandidates(a,b,r,srecipe);assert.deepEqual(c.rows.map(x=>x.status),['AMBIGUOUS_TARGET_REUSE','AMBIGUOUS_TARGET_REUSE']);assert.throws(()=>approveDynamic(a,b,r,c,[c.rows[0].source]),/unique/);
 const [d,e,q]=await docs([{id:'a',E:0,N:0,EL:0},{id:'z',E:150,N:0,EL:0}],[{id:'b',X:50,Y:0,Z:0},{id:'c',X:200,Y:0,Z:0}]);
 assert.deepEqual(dynamicCandidates(d,e,q,srss).rows.map(x=>x.status),['AMBIGUOUS_TARGET_REUSE','AMBIGUOUS']);
});
test('missing fields, ordinal path, malformed decimal and regex syntax cannot match',async()=>{
 const [a,b,r]=await docs([{id:'a',E:'10abc',N:'0',EL:'0'},{id:'b',N:'0',EL:'0'}],[{id:'c',X:10,Y:0,Z:0}]);
 const c=dynamicCandidates(a,b,r,srss);assert.deepEqual(c.rows.map(x=>x.status),['NONDECIMAL_KEY','MISSING_OR_ORDINAL_KEY']);
 const [d,e,q]=await docs([{id:'1',key1:'SL',key2:'xxx'}],[{id:'t',tag:'SL-101'}]);
 assert.equal(dynamicCandidates(d,e,q,srecipe).rows[0].status,'REGEX_NO_MATCH');assert.throws(()=>dynamicCandidates(d,e,q,{...srecipe,A:{...srecipe.A,pattern:'['}}),/regular expression/);
});
test('existing pair, stale file hash, duplicate selection and changed recipe rechecked',async()=>{
 const [a,b,r]=await docs([{id:'a',key1:'SL',key2:'101.1'}],[{id:'b',tag:'SL-101'},{id:'other',tag:'SL-999'}]);
 const c=dynamicCandidates(a,b,r,srecipe),key=c.rows[0].source,other=[...b.objects.keys()][1],prior=[objectPair(a,b,r,key,other)];
 assert.equal(dynamicCandidates(a,b,r,srecipe,prior).rows[0].status,'EXISTING_MAPPING_CONFLICT');assert.throws(()=>approveDynamic(a,b,r,c,[key],prior),/unique/);
 assert.throws(()=>approveDynamic({...a,sha:'changed'},b,r,c,[key]),/revision/);assert.throws(()=>approveDynamic(a,b,r,c,[key,key]),/unique/);
 assert.throws(()=>approveDynamic(a,b,r,{...c,recipe:{...srecipe,A:{...srecipe.A,pattern:'NO_MATCH'}}},[key]),/unique/);
});
test('scalar unitless tolerance and explicit normalization only',async()=>{
 const [a,b,r]=await docs([{id:'a',x:'1.25'}],[{id:'b',v:'1.5'}]);
 const rec={mode:'numeric',tolerance:'.25',A:num(['/x'],'unitless'),B:num(['/v'],'unitless')};
 assert.equal(dynamicCandidates(a,b,r,rec).rows[0].hits[0].distance,0.25);
 rec.tolerance='0.25';assert.equal(dynamicCandidates(a,b,r,rec).rows[0].hits[0].distance,0.25);
 assert.throws(()=>dynamicCandidates(a,b,r,{...rec,B:num(['/v'],'mm')}),/compatible units/);
});
test('50,000 indexed numeric candidate pairs avoid all-pairs search',async()=>{
 const n=50000,make=(side)=>{const objects=new Map(),fields=new Map([['/x',{}]]);for(let i=0;i<n;i++){const x=i*1000+(side==='B'?50:0),key=side+i;objects.set(key,{key,fields:new Map([['/x',{type:'number',lexeme:String(x),value:x}]])})}return {sha:side,objects,types:new Map([['r',{fields,objects:[...objects.keys()]}]])}};
 const a=make('A'),b=make('B'),r={source:'r',target:'r',id:'rule',cardinality:'1:1'},t=performance.now(),out=dynamicCandidates(a,b,r,{mode:'numeric',tolerance:'100',A:num(['/x']),B:num(['/x'])});assert.equal(out.rows.filter(x=>x.status==='CANDIDATE_REVIEW').length,n);console.log('50k dynamic index',Math.round(performance.now()-t),'ms');
});
