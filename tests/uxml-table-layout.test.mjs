import {test} from 'node:test';
import assert from 'node:assert/strict';
import {graphSource,inspectGraphInput,buildEvidenceGraph,readEvidenceGraph,physicalRecordLocation,GRAPH_PROFILE} from '../ports/uxml-workflows/graph.mjs';
import {zip,encode} from '../vendor/converters/tabs/model-converters/history/archive.js';
import {decodeSource} from '../ports/workflow-templates/table-source.mjs';
const profile=(header='Tag')=>({schema:GRAPH_PROFILE,roles:[{id:'R',source:'S',type:'Record',groupBy:[],fields:[{id:'tag',kind:'text',column:1,header},{id:'note',kind:'text',column:2}]}]});
const rec=g=>g.objects.filter(o=>o.raw?.cells);
const source=(raw,tableLayout,delimiter=',')=>graphSource(raw,{id:'S',name:'source.csv',format:'table',delimiter,tableLayout});
const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships',pkg='http://schemas.openxmlformats.org/package/2006/relationships';
const inline=(r,s)=>`<c r="${r}" t="inlineStr"><is><t>${s}</t></is></c>`;
const book=async(sheetData)=>zip(new Map(Object.entries({
 '[Content_Types].xml':'<Types/>','xl/workbook.xml':`<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets><sheet name="ASIM" r:id="rId1"/></sheets></workbook>`,
 'xl/_rels/workbook.xml.rels':`<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
 'xl/worksheets/sheet1.xml':`<worksheet xmlns="${ns}"><sheetData>${sheetData}</sheetData></worksheet>`
}).map(([k,v])=>[k,encode(v)])));
const xsource=(b,tableLayout)=>graphSource(b,{id:'S',name:'source.xlsx',format:'xlsx',sheet:'ASIM',tableLayout});
test('G13 explicit logical header/data start retains multiline physical spans, metadata, original source SHA, stable IDs and exact reopen',async()=>{
 const raw='Meta,"line one\r\nline two"\r\nTag,Note\r\nUnits,text\r\n001,"multi\r\nline"\r\n002,last\r\n',layout={headerRow:2,dataStartRow:4};
 const s=await source(raw,layout),t=await inspectGraphInput(raw,'table',undefined,',',undefined,layout);assert.deepEqual(t.columns,['Tag','Note']);assert.deepEqual(t.rows.map(r=>r.ordinal),[4,5]);assert.deepEqual(t.layoutPreview.selection,{headerRow:2,dataStartRow:4,sourceRows:5,excludedRecords:2});
 const g=await buildEvidenceGraph([s],profile());assert.equal(g.sources[0].sha,(await source(raw)).sha);assert.deepEqual(g.sources[0].tableLayout,layout);
 assert.deepEqual(rec(g).map(o=>o.raw.cells),[['001','multi\r\nline'],['002','last']]);assert.deepEqual(rec(g).map(o=>o.witness.record),[4,5]);assert.deepEqual(rec(g).map(o=>[physicalRecordLocation(g,o.witness).physicalLine,physicalRecordLocation(g,o.witness).physicalEndLine]),[[5,6],[7,7]]);
 const d=g.diagnostics.find(x=>x.code==='DECLARED_TABLE_LAYOUT');assert.equal(d.headerPhysicalLine,3);assert.equal(d.excludedRecords,2);
 assert.equal(new TextDecoder().decode(decodeSource(s.bytesBase64)),raw);const reopened=await readEvidenceGraph(g.text);assert.equal(reopened.text,g.text);assert.deepEqual(reopened.sources[0].tableLayout,layout);
 await assert.rejects(readEvidenceGraph(g.text.replace('dataStartRow&quot;:4','dataStartRow&quot;:5')),/reproduce|header|data-start/);
});
test('G13 explicit default declaration normalizes to legacy identical source and graph',async()=>{
 const raw='Tag,Note\n001,REST';const a=await source(raw),b=await source(raw,{headerRow:1,dataStartRow:2});assert.deepEqual(a,b);assert.equal((await buildEvidenceGraph([a],profile())).text,(await buildEvidenceGraph([b],profile())).text);
});
test('G13 bad declaration and missing header/data start never silently rebase source record positions',async()=>{
 const raw='Tag,Note\n1,R';
 for(const layout of [null,{}, {headerRow:0,dataStartRow:2},{headerRow:1,dataStartRow:1},{headerRow:1.5,dataStartRow:2},{headerRow:1,dataStartRow:3,extra:true},{headerRow:'1',dataStartRow:2},{headerRow:1,dataStartRow:100003}])await assert.rejects(source(raw,layout),/table layout|valid header/);
 await assert.rejects(inspectGraphInput(raw,'table',undefined,',',undefined,{headerRow:3,dataStartRow:4}),/does not exist/);
 await assert.rejects(inspectGraphInput(raw,'table',undefined,',',undefined,{headerRow:1,dataStartRow:4}),/outside/);
 await assert.rejects(graphSource('<r/>',{id:'S',name:'x.xml',format:'xml',tableLayout:{headerRow:2,dataStartRow:3}}),/only to delimited/);
 const s=await source('Meta,0\nTag,Note\n001,REST',{headerRow:2,dataStartRow:3});await assert.rejects(buildEvidenceGraph([s],profile('Meta')),/Exact header changed/);
});
test('G13 explicit literal TSV preserves quotes and excluded row physical provenance',async()=>{
 const raw='1\t2\r\nTag\tNote\r\n001\t8" PIPE\r\n',s=await source(raw,{headerRow:2,dataStartRow:3},'tsv-literal'),g=await buildEvidenceGraph([s],profile());
 assert.equal(rec(g)[0].raw.cells[1],'8" PIPE');assert.equal(rec(g)[0].witness.record,3);assert.equal(physicalRecordLocation(g,rec(g)[0].witness).physicalLine,3);
});
test('G13 exact Excel row-2 header, physical gaps, data-start 4, metadata and formula status',async()=>{
 const b=await book(`<row r="1">${inline('A1','1')}${inline('B1','2')}</row><row r="2">${inline('A2','Tag')}${inline('B2','Note')}</row><row r="3">${inline('A3','metadata')}</row><row r="4">${inline('A4','001')}<c r="B4"><f>1+2</f><v>3</v></c></row><row r="7">${inline('A7','002')}${inline('B7','END')}</row>`);
 const layout={headerRow:2,dataStartRow:4},s=await xsource(b,layout),g=await buildEvidenceGraph([s],profile()),legacy=await inspectGraphInput(b,'xlsx','ASIM');
 assert.equal(legacy.rows.length,4);assert.equal(legacy.layoutPreview.numberedHeader,true);assert.deepEqual(rec(g).map(o=>o.witness.record),[4,7]);assert.equal(rec(g)[0].fields.note.state,'FORMULA_CACHED_ONLY');assert.equal(rec(g)[0].fields.note.normalized,null);assert.equal(rec(g)[1].fields.note.raw,'END');
 assert.ok(g.diagnostics.some(x=>x.code==='DECLARED_TABLE_LAYOUT'&&x.coordinate==='WORKSHEET_ROW'&&x.sheet==='ASIM'&&x.excludedRecords===2));
 assert.deepEqual(decodeSource(s.bytesBase64),b);assert.equal((await readEvidenceGraph(g.text)).text,g.text);
 await assert.rejects(inspectGraphInput(b,'xlsx','ASIM','auto',undefined,{headerRow:5,dataStartRow:6}),/does not exist/);
});
test('G13 workbook header explicit row must exist and formulas cannot become authority',async()=>{
 const b=await book(`<row r="2"><c r="A2"><f>1+2</f><v>3</v></c>${inline('B2','Note')}</row><row r="3">${inline('A3','001')}</row>`);
 await assert.rejects(inspectGraphInput(b,'xlsx','ASIM'),/row 1/);await assert.rejects(inspectGraphInput(b,'xlsx','ASIM','auto',undefined,{headerRow:2,dataStartRow:3}),/unevaluated formula/);
});
test('G13 invalid default workbook layout can be previewed for recovery but never built as a graph',async()=>{
 const b=await book(`<row r="3">${inline('A3','Tag')}${inline('B3','Note')}</row><row r="5">${inline('A5','001')}${inline('B5','REST')}</row>`);
 await assert.rejects(inspectGraphInput(b,'xlsx','ASIM'),/row 1/);
 const v=await inspectGraphInput(b,'xlsx','ASIM','auto',undefined,undefined,{previewOnLayoutError:true});assert.match(v.layoutError,/row 1/);assert.equal(v.columns,undefined);assert.deepEqual(v.layoutPreview.rows.map(r=>r.ordinal),[3,5]);
 const g=await buildEvidenceGraph([await xsource(b,{headerRow:3,dataStartRow:5})],profile());assert.equal(rec(g).length,1);assert.equal(rec(g)[0].witness.record,5);
});
test('G13-IR-F01 explicit later literal TSV header admits blank leading CRLF/LF/BOM records with original bytes and line witnesses',async()=>{
 for(const {raw,headerRow,dataStartRow} of [
  {raw:'\r\nTag\tNote\r\n0001\t8" pipe\r\n',headerRow:2,dataStartRow:3},
  {raw:'\n\nTag\tNote\n0001\t8" pipe\n',headerRow:3,dataStartRow:4},
  {raw:'\uFEFF\r\n\r\nTag\tNote\r\n0001\t8" pipe\r\n',headerRow:3,dataStartRow:4}
 ]){
  const layout={headerRow,dataStartRow};
  // The historical/default ingress still denies a leading blank header.
  await assert.rejects(inspectGraphInput(raw,'table',undefined,'tsv-literal'),/Missing table header/);
  const s=await source(raw,layout,'tsv-literal'),t=await inspectGraphInput(raw,'table',undefined,'tsv-literal',undefined,layout);
  assert.deepEqual(t.columns,['Tag','Note']);assert.deepEqual(t.rows,[{ordinal:dataStartRow,cells:['0001','8" pipe']}]);assert.equal(t.layoutPreview.selection.excludedRecords,headerRow-1);
  const g=await buildEvidenceGraph([s],profile());assert.deepEqual(decodeSource(s.bytesBase64),new TextEncoder().encode(raw));assert.equal(g.sources[0].sha,s.sha);assert.equal(rec(g).length,1);assert.equal(rec(g)[0].witness.record,dataStartRow);assert.equal(physicalRecordLocation(g,rec(g)[0].witness).physicalLine,dataStartRow);assert.equal(physicalRecordLocation(g,rec(g)[0].witness).physicalEndLine,dataStartRow);assert.equal((await readEvidenceGraph(g.text)).text,g.text);
 }
});
test('G13-IR-F01 genuinely blank explicitly selected header and missing header are denied, only opt-in later selection bypasses the parser precondition',async()=>{
 const raw='\n\nTag\tNote\n0001\t8" pipe';
 for(const layout of [{headerRow:2,dataStartRow:3},{headerRow:9,dataStartRow:10}]){
  const s=await source(raw,layout,'tsv-literal');await assert.rejects(buildEvidenceGraph([s],profile()),/header record is empty|does not exist/);const v=await inspectGraphInput(raw,'table',undefined,'tsv-literal',undefined,layout,{previewOnLayoutError:true});assert.ok(v.layoutError);assert.equal(v.columns,undefined);assert.ok(v.layoutPreview.rows.length);
 }
 const legacy=await source(raw,{headerRow:1,dataStartRow:2},'tsv-literal');assert.equal(legacy.tableLayout,undefined);await assert.rejects(buildEvidenceGraph([legacy],profile()),/Missing table header/);
});
