import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nodeAt,projectedEndpoint} from '../ui/mapping-connector.mjs';
const view=(points,showNodes=true)=>({canvas:{getBoundingClientRect:()=>({left:100,top:200,width:400,height:300})},points,showNodes});
const p=(node,x,y)=>({node,xy:[x,y]});
test('Method C pointer hit uses CSS coordinates, exact visible points, and no geometry mutation',()=>{
 const a=p('4960',50,70),b=p('1060',180,110),v=view([a,b]);const before=JSON.stringify(v.points);
 assert.equal(nodeAt(v,150,270).point,a);
 assert.equal(nodeAt(v,280,310).point,b);
 assert.equal(nodeAt(v,299,310).point,null);
 assert.equal(nodeAt(v,99,270).point,null);
 assert.equal(JSON.stringify(v.points),before);
});
test('projected node ambiguity needs explicit exact-ID selection, never nearest guess',()=>{
 const a=p('4960',50,70),b=p('4961',54,70),v=view([a,b]);
 assert.equal(nodeAt(v,150,270).point,null);
 assert.equal(nodeAt(v,150,270).ambiguous,true);
 assert.equal(nodeAt(v,150,270,'4960').point,a);
 assert.equal(nodeAt(v,150,270,'4961').point,b);
 assert.equal(nodeAt(v,150,270,'unknown').point,null);
});
test('hidden nodes and off-canvas projected nodes are not picked',()=>{
 const a=p('7',50,70),b=p('8',-3,70),v=view([a,b],false);
 assert.equal(nodeAt(v,150,270).point,null);
 assert.equal(nodeAt(v,150,270,'7').point,a);
 assert.equal(nodeAt(view([b]),101,270).point,null);
});

test('Offscreen projected mapping endpoint clips to the correct pane edge but is never a real node hit',()=>{
 const rect={left:100,top:200,width:400,height:300},split={left:90,top:180};
 assert.deepEqual(projectedEndpoint([50,70],rect,split),{xy:[60,90],visible:true});
 const left=projectedEndpoint([-500,150],rect,split);assert.equal(left.visible,false);assert.ok(Math.abs(left.xy[0]-17)<1e-9);assert.equal(left.xy[1],170);
 const right=projectedEndpoint([5000,150],rect,split);assert.equal(right.visible,false);assert.ok(Math.abs(right.xy[0]-403)<1e-9);assert.equal(right.xy[1],170);
 assert.equal(projectedEndpoint([Infinity,10],rect,split),null);
 assert.equal(nodeAt(view([p('8',-500,150)]),107,350).point,null);
});
