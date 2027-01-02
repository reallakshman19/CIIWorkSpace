import {test} from 'node:test';
import assert from 'node:assert/strict';
import {graphSource,buildEvidenceGraph,readEvidenceGraph,inspectGraphInput,physicalRecordLocation,GRAPH_PROFILE} from '../ports/uxml-workflows/graph.mjs';
import {zip,encode} from '../vendor/converters/tabs/model-converters/history/archive.js';
import {convertRoute} from '../ports/converters/core.mjs';
import {discover} from '../ports/uxml-review/core.mjs';
const profile=roles=>({schema:GRAPH_PROFILE,roles}), role=(id='R',source='S',extra={})=>({id,source,type:'Support',fields:[{id:'tag',kind:'text',column:1}],groupBy:[],...extra});
const csv=(text,id='S')=>graphSource(text,{id,name:id+'.csv',format:'table'});
const rec=g=>g.objects.filter(x=>x.raw?.cells);
const axes=[{id:'x',kind:'numeric',column:2,axis:'x',unit:'mm'},{id:'y',kind:'numeric',column:3,axis:'y',unit:'m'},{id:'z',kind:'numeric',column:4,axis:'z',unit:'in'}];
test('single file, one role, multiple hierarchy groups, raw spelling and exact evidence reopen',async()=>{
 const s=await csv('tag,type,zone\n001,Guide,A\n001,Guide,B\n002,Rest,A');
 const p=profile([role('R','S',{fields:[{id:'tag',kind:'text',column:1},{id:'type',kind:'text',column:2},{id:'zone',kind:'text',column:3}],groupBy:['type','zone']})]);
 const g=await buildEvidenceGraph([s],p);
 assert.equal(g.sources.length,1);assert.equal(rec(g).length,3);assert.equal(g.objects.filter(o=>o.type==='Group').length,4+1);
 assert.equal(rec(g)[0].fields.tag.raw,'001');assert.equal(rec(g)[0].fields.tag.normalized,'001');assert.equal(g.edges.length,g.objects.length-1);
 assert.equal(new Set(g.objects.map(o=>o.id)).size,g.objects.length);assert.equal((await readEvidenceGraph(g.text)).sha,g.sha);
 assert.ok(Object.isFrozen(g.objects[1]));assert.equal(g.header.authority,'REPORT_ONLY');
});
test('one physical input, multiple independent role filters and two inputs without artificial A/B',async()=>{
 const a=await csv('Tag,Role\n001,Pipe\n001,Steel\n002,Support');
 const b=await csv('Tag,Role\n001,Steel','S2');
 const g=await buildEvidenceGraph([a,b],profile([role('Pipe','S',{filter:[{column:2,equals:'Pipe'}]}),role('Steel','S',{filter:[{column:2,equals:'Steel'}]}),role('Support','S',{filter:[{column:2,equals:'Support'}]}),role('SteelB','S2')]));
 assert.equal(g.header.sourceCount,2);assert.equal(rec(g).length,4);assert.equal(new Set(rec(g).map(o=>o.id)).size,4);assert.equal(g.edges.length,4);
 assert.equal(rec(g)[0].witness.sha,a.sha);assert.equal(rec(g)[3].witness.sha,b.sha);
});
test('TEXT vs numeric and exactly three distinct coordinate bindings plus frame; malformed rows never become geometry',async()=>{
 const s=await csv('tag,X,Y,Z\n001,1,2,3\n002,1,invalid,3\n003,1,2\n004,1e-400,2,3\n005,1,2,3,extra');
 const g=await buildEvidenceGraph([s],profile([role('R','S',{fields:[{id:'tag',kind:'text',column:1},...axes],frame:'Plant'})]));
 assert.deepEqual(rec(g)[0].geometry.xyz,[1,2000,76.19999999999999]);assert.equal(rec(g)[0].geometry.frame,'Plant');
 assert.ok(rec(g).slice(1).every(o=>o.geometry===null));assert.equal(rec(g)[1].fields.y.state,'INVALID_NUMERIC');
 await assert.rejects(buildEvidenceGraph([s],profile([role('R','S',{fields:axes})])),/frame/);
 await assert.rejects(buildEvidenceGraph([s],profile([role('R','S',{fields:axes.slice(0,2),frame:'Plant'})])),/3 independent/);
 await assert.rejects(buildEvidenceGraph([s],profile([role('R','S',{fields:[axes[0],{...axes[1],column:2},axes[2]],frame:'Plant'})])),/distinct/);
});
test('XML namespace and occurrence hierarchy, lexical JSON numeric fields and explicit typed paths',async()=>{
 const s=await graphSource('<r xmlns:a="urn:a" xmlns:b="urn:b"><a:Item data="{&quot;x&quot;:1.0000000000001,&quot;y&quot;:2,&quot;z&quot;:3}"/><b:Item data="{&quot;x&quot;:4,&quot;y&quot;:5,&quot;z&quot;:6}"/><a:Item data="{&quot;x&quot;:1,&quot;x&quot;:9,&quot;y&quot;:2,&quot;z&quot;:3}"/></r>',{id:'S',name:'source.xml',format:'xml'});
 const fields=axes.map(({column,...a})=>({...a,selector:'data:/'+a.id}));
 const g=await buildEvidenceGraph([s],profile([role('R','S',{fields,xmlPath:[['','r'],['urn:a','Item']],frame:'Plant'})]));
 const items=g.objects.filter(o=>o.type==='Support');
 assert.equal(items.length,2);assert.equal(items[0].fields.x.raw,'1.0000000000001');assert.ok(items[0].geometry);assert.equal(items[1].geometry,null);
 assert.equal(g.objects.filter(o=>o.type==='b:Item').length,1);assert.ok(items[0].witness.start<items[1].witness.start);
 assert.equal((await readEvidenceGraph(g.text)).text,g.text);
});
test('source tampering, profile tampering, duplicate role, graph tampering and malformed XML',async()=>{
 const s=await csv('tag\nA'),p=profile([role()]),g=await buildEvidenceGraph([s],p);
 await assert.rejects(buildEvidenceGraph([{...s,sha:'0'.repeat(64)}],p),/digest/);
 await assert.rejects(buildEvidenceGraph([s],profile([role(),role()])),/Duplicate/);
 await assert.rejects(readEvidenceGraph(g.text.replace('SOURCE_HIERARCHY','MANUAL')),/reproduce/);
 const x=await graphSource('<!DOCTYPE r><r/>',{id:'S',name:'x.xml',format:'xml'});
 await assert.rejects(buildEvidenceGraph([x],profile([role('R','S',{fields:[]})])),/DTD/);
});
const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships',pkg='http://schemas.openxmlformats.org/package/2006/relationships';
async function workbook(){
 return zip(new Map(Object.entries({
  '[Content_Types].xml':'<Types/>',
  'xl/workbook.xml':`<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets><sheet name="Input" r:id="rId1"/></sheets></workbook>`,
  'xl/_rels/workbook.xml.rels':`<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
  'xl/worksheets/sheet1.xml':`<worksheet xmlns="${ns}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Tag</t></is></c><c r="B1" t="inlineStr"><is><t>X</t></is></c></row><row r="2"><c r="A2" t="s"><v>0</v></c><c r="B2"><f>1+2</f><v>3</v></c></row><row r="4"><c r="A4" t="inlineStr"><is><t>B</t></is></c><c r="B4"><v>5</v></c></row></sheetData></worksheet>`,
  'xl/sharedStrings.xml':`<sst xmlns="${ns}"><si><r><t>00</t></r><r><t>1</t></r></si></sst>`
 }).map(([k,v])=>[k,encode(v)])));
}
test('XLSX exact worksheet selection, source rows, shared strings, unverified cache and original bytes',async()=>{
 const b=await workbook();assert.deepEqual(await inspectGraphInput(b,'xlsx'),{sheets:['Input']});
 const t=await inspectGraphInput(b,'xlsx','Input');assert.deepEqual(t.rows.map(r=>r.ordinal),[2,4]);
 const s=await graphSource(b,{id:'S',name:'test.xlsx',format:'xlsx',sheet:'Input'}),g=await buildEvidenceGraph([s],profile([role('R','S',{fields:[{id:'tag',kind:'text',column:1},{id:'X',kind:'numeric',unit:'mm',column:2}]})]));
 assert.equal(rec(g)[0].fields.tag.raw,'001');assert.equal(rec(g)[0].fields.X.raw,'3');assert.equal(rec(g)[0].fields.X.state,'FORMULA_CACHED_ONLY');assert.equal(rec(g)[0].fields.X.normalized,null);
 assert.equal(rec(g)[1].witness.record,4);assert.equal((await readEvidenceGraph(g.text)).sha,g.sha);
 await assert.rejects(inspectGraphInput(b,'xlsx','Other'),/exact worksheet/);
});
test('evidence graph cannot enter native writer or canonical UXML transfer authority',async()=>{
 const s=await csv('tag\nA'),g=await buildEvidenceGraph([s],profile([role()]));
 for(const route of ['uxml-to-cii','uxml-to-xml']){const r=await convertRoute(route,g.text,'evidence.uxml',{historyAction:'projection',xmlMode:'projection',targetVersion:14});assert.equal(r.ok,false);assert.match(r.reason,/report-only/);assert.ok(r.outputs.every(o=>o.name.endsWith('.json')));}
 const d=await discover(g.text);assert.equal(d.canonicalModel,false);assert.equal(d.pristine,false);
});
test('exact header guard, unverified role filters and unsupported schema do not silently bind',async()=>{
 const s=await csv('Other\nA');
 await assert.rejects(buildEvidenceGraph([s],profile([role('R','S',{fields:[{id:'tag',kind:'text',column:1,header:'Tag'}]})])),/Exact header changed/);
 const b=await workbook(),x=await graphSource(b,{id:'S',name:'test.xlsx',format:'xlsx',sheet:'Input'});
 const g=await buildEvidenceGraph([x],profile([role('R','S',{filter:[{column:2,equals:'3'}]})]));
 assert.equal(rec(g).length,0);assert.ok(g.diagnostics.some(d=>d.code==='UNRESOLVED_ROLE_FILTER'));
});
test('explicit literal TSV preserves engineering inch quotes, raw cells and exact reopen without changing strict CSV interpretation',async()=>{
 const raw='ID\tLine\tNote\r\n001\t8" LINE\t=1+1\r\n002\t6" LINE\t"raw quote"\r\n';
 await assert.rejects(inspectGraphInput(raw,'table',undefined,'\t'),/Unexpected quote/);
 const s=await graphSource(raw,{id:'S',name:'engineering.tsv',format:'table',delimiter:'tsv-literal'});
 const t=await inspectGraphInput(raw,'table',undefined,'tsv-literal');
 assert.deepEqual(t.rows.map(r=>r.cells),[['001','8" LINE','=1+1'],['002','6" LINE','"raw quote"']]);
 const g=await buildEvidenceGraph([s],profile([role('R','S',{fields:[{id:'tag',kind:'text',column:1},{id:'line',kind:'text',column:2},{id:'note',kind:'text',column:3}]})]));
 assert.equal(g.sources[0].delimiter,'tsv-literal');assert.equal(g.sources[0].sha,s.sha);assert.deepEqual(rec(g).map(o=>o.raw.cells),t.rows.map(r=>r.cells));
 assert.equal((await readEvidenceGraph(g.text)).sha,g.sha);
 await assert.rejects(graphSource(raw,{id:'S',name:'engineering.tsv',format:'table',delimiter:'invalid'}),/Unsupported table parsing/);
 const quoted=await inspectGraphInput('ID\tLine\n001\t"8"" LINE"','table',undefined,'\t');assert.equal(quoted.rows[0].cells[1],'8" LINE');
});


test('physical record lines derive from verified source and declared dialect; canonical v1 stays exact',async()=>{
 const source=await graphSource('ID,Note\r\nA,"first\r\nsecond"\r\nB,"third"\r\n',{id:'S',name:'line.csv',format:'table',delimiter:','});
 const g=await buildEvidenceGraph([source],profile([role()]));
 assert.equal(g.sha,'ef47ef6b1c07c9e7f995ff41290171e8194984ad7ed454f1827df55941088d9f');
 assert.deepEqual(rec(g).map(o=>[physicalRecordLocation(g,o.witness).physicalLine,physicalRecordLocation(g,o.witness).physicalEndLine]),[[2,3],[4,4]]);
 const reopened=await readEvidenceGraph(g.text);assert.equal(reopened.text,g.text);
 assert.deepEqual(reopened.tableRecordLines,g.tableRecordLines);
 assert.equal(physicalRecordLocation(g,{...rec(g)[1].witness,sha:'bad'}),null);
 assert.equal(physicalRecordLocation(g,{...rec(g)[1].witness,record:10000}),null);
 for(const [delimiter,raw,expected] of [
  ['auto','ID;Note\rA;"x\ry"\rB;z',[[2,3],[4,4]]],
  ['\t','ID\tNote\nA\t"x\ny\nz"\nB\tq',[[2,4],[5,5]]],
  ['tsv-literal','ID\tNote\r\nA\t8"\rB\t"q"\n',[[2,2],[3,3]]],
  [',','\ufeffID,Note\nA,"quote ""a""\r\nb",\nB,z',[[2,3],[4,4]]]
 ]){
  const src=await graphSource(raw,{id:'S',name:'other.csv',format:'table',delimiter});
  const result=await buildEvidenceGraph([src],profile([role()]));
  assert.deepEqual(rec(result).map(o=>{const x=physicalRecordLocation(result,o.witness);return [x.physicalLine,x.physicalEndLine]}),expected);
 }
});
