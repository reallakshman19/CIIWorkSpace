import {test} from 'node:test';
import assert from 'node:assert/strict';
import {discover,typeRule,objectPair,register} from '../ports/uxml-review/core.mjs';
import {project,projectScene,geometryScene,viewport,inside,clipSegment,segmentVisible,zoomAt,newViews,filteredObjectKeys,resolveSpatialHit,ownsPointer,gestureSelection} from '../ports/uxml-review/geometry-model.mjs';
import {physicalFixture} from './geometry-fixture.mjs';
const near=(a,b,t=1e-7)=>assert.ok(Math.abs(a-b)<=t,a+' != '+b);
for(const [projection,expected] of [['XY',[10,-20]],['XZ',[10,-30]],['YZ',[20,-30]],['orbit',[10,-30]],['oblique',[-9.5,3]]])test('Exact display projection '+projection,()=>{const x=[10,20,30];const actual=project(x,{projection,yaw:0,pitch:0});actual.forEach((v,i)=>near(v,expected[i]));assert.deepEqual(x,[10,20,30])});
test('Clipping rejects external segments and retains true intersections',()=>{assert.deepEqual(clipSegment([-10,5],[10,5],[0,0,8,8]),[[0,5],[8,5]]);assert.equal(clipSegment([-10,-5],[10,-5],[0,0,8,8]),null);assert.deepEqual(clipSegment([3,2],[7,4],[0,0,8,8]),[[3,2],[7,4]])});
test('Cursor-centered zoom retains exact displayed point in narrow and wide viewports',()=>{const scene={points:[{key:'p',xyz:[10,20,0]},{key:'z',xyz:[100,100,0]}]},p=projectScene(scene,{projection:'XY'});for(const w of [320,700,1440])for(const i of [0,1]){const v=newViews()[i?'B':'A'],q=viewport(p,v,i,w,430).at('p');zoomAt(v,i,w,430,q,-500);const r=viewport(p,v,i,w,430).at('p');r.forEach((n,j)=>near(n,q[j]));assert.ok(inside(r,viewport(p,v,i,w,430).bounds))}});
const setup=async(n,options={})=>{const a=await discover(physicalFixture('A',n,options)),b=await discover(physicalFixture('B',n,options));const t=[...a.types.values()].find(x=>x.semantic==='Anchors'),u=[...b.types.values()].find(x=>x.semantic==='Anchors'),r=typeRule(a,b,t.key,u.key);const pairs=t.objects.map((k,i)=>objectPair(a,b,r,k,u.objects[i]));return {a,b,t,u,pairs}};
for(const n of [3,8,16,32])test('Known 90-degree rotation + translation with '+n+' real UXML anchors in both directions',async()=>{
 const {a,b,pairs}=await setup(n),before=JSON.stringify(pairs);
 const f=register(a,b,pairs,.001),rev=register(b,a,pairs.map(p=>({...p,source:p.target,target:p.source})),.001);
 assert.ok(f.accepted,JSON.stringify(f));assert.ok(rev.accepted,JSON.stringify(rev));f.residuals.forEach(v=>near(v,0));rev.residuals.forEach(v=>near(v,0));
 const result=f.rotation.map((row,i)=>row.reduce((sum,v,j)=>sum+v*[123,456,789][j],f.translation[i]));
 result.forEach((v,i)=>near(v,[544,2123,3789][i]));assert.equal(JSON.stringify(pairs),before);
});
for(const [name,options] of [['collinear',{collinear:true}],['reflection',{reflect:true}],['outlier',{outlier:true}],['wrong unit',{units:'IN'}]])test('Registration falsifier: '+name,async()=>{const {a,b,pairs}=await setup(8,options);assert.equal(register(a,b,pairs,.001).accepted,false)});
test('Registration rejects repeated source/target and oversized anchor sets',async()=>{const {a,b,pairs}=await setup(33);assert.equal(register(a,b,pairs,1).accepted,false);assert.equal(register(a,b,[pairs[0],pairs[0],pairs[2]],1).accepted,false);assert.equal(register(a,b,[pairs[0],{...pairs[1],target:pairs[0].target},pairs[2]],1).accepted,false)});
test('No display truncation; preserves full exact point/segment identity and filter',async()=>{const {a,t,pairs}=await setup(1000);const s=geometryScene(a,t.objects,'A-00999',new Set([pairs[0].source]));assert.equal(s.points.length,1000);assert.equal(s.segments.length,999);assert.equal(s.points.filter(p=>p.selectable).length,1);assert.equal(s.points[0].paired,true);assert.equal(s.points[0].selectable,false);assert.equal(s.points.at(-1).id,'A-00999');assert.equal(projectScene(s,{projection:'XY'}).byKey.size,1000)});

test('Exact label and exact composite key outrank 750 substring distractors and paired context',async()=>{
 const keys=Array.from({length:750},(_,i)=>'key-'+i).concat('exact-key','paired-key'),objects=new Map(keys.map((key,i)=>[key,{key,id:key==='exact-key'?'A-1':key==='paired-key'?'A-OTHER':'A-1-'+i,xyz:[0,0,0],collection:'Anchors',value:{}}])),doc={objects};
 assert.deepEqual(filteredObjectKeys(doc,keys,'A-1'),['exact-key']);assert.deepEqual(filteredObjectKeys(doc,keys,'exact-key'),['exact-key']);
 const scene=geometryScene(doc,keys,'A-1',new Set(keys.slice(0,750).concat('paired-key')));assert.equal(scene.points.length,752);assert.deepEqual(scene.points.filter(p=>p.selectable).map(p=>p.key),['exact-key']);assert.equal(scene.points.filter(p=>p.paired).length,751);
});
const hitItem=(key,x,y)=>({p:{key},q:[x,y]}),box=[0,0,100,100];
test('Overlapping source or target and off-panel releases cannot resolve a physical key',()=>{
 const pts=[hitItem('A1',6,50),hitItem('A2',6,50),hitItem('B1',99,50)];
 assert.deepEqual(resolveSpatialHit(pts,[6,50],box),{kind:'ambiguous'});assert.deepEqual(resolveSpatialHit(pts,[102,50],box),{kind:'outside'});assert.deepEqual(resolveSpatialHit(pts,[99,50],box),{kind:'unique',key:'B1'});assert.deepEqual(resolveSpatialHit(pts,[50,50],box),{kind:'empty'});
});
test('Gesture ownership, exact same-key stationary selection, and unique cross-side target',()=>{
 const g={pointer:11,s:'A',key:'a',initial:[20,20]};
 assert.ok(ownsPointer(g,{pointerId:11}));assert.equal(ownsPointer(g,{pointerId:12}),false);assert.equal(ownsPointer(null,{pointerId:11}),false);
 assert.deepEqual(gestureSelection(g,[21,21],'A',{kind:'unique',key:'a'}),{side:'A',key:'a'});
 assert.equal(gestureSelection(g,[21,21],'A',{kind:'unique',key:'b'}),null);
 assert.equal(gestureSelection(g,[90,20],'B',{kind:'ambiguous'}),null);
 assert.equal(gestureSelection({...g,key:null},[90,20],'B',{kind:'unique',key:'b'}),null);
 assert.equal(gestureSelection({...g,orbit:true},[90,20],'B',{kind:'unique',key:'b'}),null);
 assert.deepEqual(gestureSelection(g,[90,20],'B',{kind:'unique',key:'b'}),{from:'a',fromSide:'A',key:'b',side:'B'});
});

test('Exact display ID colliding with internal key remains explicit rather than silently discarded',()=>{
 const objects=new Map([['o4',{id:'OTHER'}],['o5',{id:'o4'}]]);
 assert.deepEqual(filteredObjectKeys({objects},['o4','o5'],'o4'),['o4','o5']);
});
test('Cached-raster segment visibility equals original exact clipping for fit, crossings and offscreen controls',()=>{
 for(const a of [[-10,-10],[0,0],[3,3],[10,10],[7,-5],[20,3]])for(const b of [[-2,9],[4,4],[0,0],[8,8],[9,3],[5,20]])assert.equal(segmentVisible(a,b,[0,0,8,8]),!!clipSegment(a,b,[0,0,8,8]));
});
