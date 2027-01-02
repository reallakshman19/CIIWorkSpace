import test from 'node:test';
import assert from 'node:assert/strict';
import {SAMPLE,buildXmlBuilder} from '../ports/xml-builder/builder.mjs';
import {installSimpleXmlDom} from '../ports/xml-builder/evidence/simple-xml-dom.test-adapter.mjs';
import {previewSequentialEdit,stationSourceRows,sequentialEditIsCurrent,sequentialUndoIsCurrent} from '../ports/xml-builder/sequential-edit.mjs';
installSimpleXmlDom();
const branch=SAMPLE.coordinateRows.split('\n')[1].split('\t')[0];
const cmd={branch,node:'110',table:'coordinateRows',values:{x:'200600',y:'-1098000',z:'101000'}};
test('sketch command is source-bound, exact undo, postimage exports from existing builder',()=>{
 const p=previewSequentialEdit(SAMPLE,cmd);
 assert.equal(p.authority,'DRAFT_ONLY');assert.equal(p.before.coordinateRows,SAMPLE.coordinateRows);
 for(const k of Object.keys(SAMPLE).filter(k=>k!=='coordinateRows'))assert.equal(p.after[k],SAMPLE[k]);
 assert.deepEqual(p.changes.route.map(x=>x.lengthMm),[600,150]);
 assert.ok(sequentialEditIsCurrent(SAMPLE,p));assert.ok(!sequentialEditIsCurrent(p.after,p));assert.ok(sequentialUndoIsCurrent(p.after,p));
 const after=buildXmlBuilder(p.after);assert.deepEqual(after.canvasModel.rows.find(x=>x.node==='110').sourceXYZ,[200600,-1098000,101000]);
 const original=buildXmlBuilder(SAMPLE),undo=buildXmlBuilder(p.before);for(const f of ['xmlText','psiXmlText','inputXmlText'])assert.equal(undo[f],original[f]);
});
test('support row occurrence editor and append, explicit 3 coordinates and source IDs',()=>{
 const support=previewSequentialEdit(SAMPLE,{branch,node:'110',table:'restraintRows',action:'add',values:{nodeName:'PS-110',restraintType:'REST',gap:'0',stiffness:'1000',friction:'0.2',direction:'+Y'}});
 assert.equal(stationSourceRows(support.after,branch,'110').find(x=>x.table==='restraintRows').rows.length,1);
 const removed=previewSequentialEdit(support.after,{branch,node:'110',table:'restraintRows',action:'remove'});
 assert.equal(stationSourceRows(removed.after,branch,'110').find(x=>x.table==='restraintRows').rows.length,0);
 const append=previewSequentialEdit(SAMPLE,{branch,node:'120',table:'coordinateRows',action:'insert',newNode:'130',values:{x:'201000',y:'-1098000',z:'101000'}});
 assert.equal(buildXmlBuilder(append.after).canvasModel.rows.at(-1).node,'130');
 assert.throws(()=>previewSequentialEdit(SAMPLE,{...cmd,action:'insert',newNode:'120'}),/unique/);
 assert.throws(()=>previewSequentialEdit(SAMPLE,{...cmd,action:'insert',newNode:'115'}),/boundary/);
 assert.throws(()=>previewSequentialEdit(SAMPLE,{...cmd,values:{...cmd.values,z:''}}),/three explicit/);
 assert.throws(()=>previewSequentialEdit(SAMPLE,{...cmd,values:{...cmd.values,x:'200000'}}),/zero-length/);
 assert.throws(()=>previewSequentialEdit(SAMPLE,{...cmd,values:{nodeNumber:'111'}}),/declared source/);
 assert.throws(()=>previewSequentialEdit(SAMPLE,{...cmd,action:'remove'}),/deletion/);
});
test('packed XYZ and CSV literal source values reconcile; stale action denied',()=>{
 const tables={...SAMPLE,coordinateRows:'BranchName,NodeNumber,Position\r\n'+[100,110,120].map((n,i)=>'"'+branch.replaceAll('"','""')+'",'+n+',"'+(200000+i*500)+' -1098000 101000"').join('\r\n')};
 const p=previewSequentialEdit(tables,{...cmd,values:{pos:'200600 -1098000 101000'}});
 assert.equal(p.before.coordinateRows,tables.coordinateRows);assert.ok(!sequentialEditIsCurrent({...tables,weightRows:tables.weightRows+'\n'},p));
 assert.equal(buildXmlBuilder(p.after).canvasModel.rows[1].sourceXYZ[0],200600);
});

test('header-only source retains explicit optional columns and exact undo',()=>{
 const header='BranchName\tNodeNumber\tComponentType\tRigid\tEndpoint\tWeight\tComponentRefNo\tBendRadius';
 const tables={...SAMPLE,weightRows:header};
 const fields=stationSourceRows(tables,branch,'110').find(g=>g.table==='weightRows').fields;
 assert.ok(fields.includes('bendRadius'));
 const p=previewSequentialEdit(tables,{branch,node:'110',table:'weightRows',action:'add',values:{componentType:'PIPE',rigid:'0',endpoint:'2',weight:'0',componentRefNo:'',bendRadius:'150'}});
 assert.match(p.after.weightRows,/bendRadius/);
 assert.equal(stationSourceRows(p.after,branch,'110').find(g=>g.table==='weightRows').rows[0].bendRadius,'150');
 assert.equal(p.before.weightRows,header);
});

test('canonical insertion identity guards both adjacent edges and previews their exact lengths',()=>{
 const tables={...SAMPLE,coordinateRows:'BranchName\tNodeNumber\tX\tY\tZ\n'+[100,110,120].map((n,i)=>[branch,n,200000+i*500,-1098000,101000].join('\t')).join('\n'),weightRows:'',restraintRows:'',dtxrRows:''};
 const insert=(newNode,x)=>previewSequentialEdit(tables,{branch,node:'100',table:'coordinateRows',action:'insert',newNode,values:{x:String(x),y:'-1098000',z:'101000'}});
 for(const id of ['8',' 8 ','\t8\t']){
  assert.throws(()=>insert(id,200000),/zero-length/);
  assert.throws(()=>insert(id,200500),/zero-length/);
  const p=insert(id,200250);
  assert.equal(p.command.newNode,'8');
  assert.deepEqual(p.changes.route,[{from:'100',to:'8',lengthMm:250},{from:'8',to:'110',lengthMm:250}]);
  assert.equal(p.after.coordinateRows,insert('8',200250).after.coordinateRows);
  assert.equal(p.before.coordinateRows,tables.coordinateRows);
 }
});
