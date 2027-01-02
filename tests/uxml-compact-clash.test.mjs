import test from 'node:test';
import assert from 'node:assert/strict';
import {graphSource,buildEvidenceGraph,readEvidenceGraph,inspectGraphInput,GRAPH_PROFILE,GRAPH_SCHEMA,COMPACT_GRAPH_SCHEMA} from '../ports/uxml-workflows/graph.mjs';
import {clashRole} from '../ports/uxml-workflows/clash.mjs';
import {COMPACT_STORAGE,compactClashXml,decodeCompactIndex,rawOccurrence} from '../ports/uxml-workflows/compact-xml.mjs';
import {logicalObjects} from '../ports/uxml-workflows/membership.mjs';
import {parseStrictXml} from '../core/strict-xml.mjs';
import {decodeSource} from '../ports/workflow-templates/table-source.mjs';
const encode=new TextEncoder(),role=clashRole('C','Clash',{unit:'m',frame:'Grid'}),profile={schema:GRAPH_PROFILE,roles:[role]};
const row=(id,name='Clash')=>`<clashresult guid="${id}" name="${name}" status="active" distance="0.002"><clashpoint><pos3f x="1e-3" y="-2" z="3"/></clashpoint><clashobjects><clashobject><pathlink><node>/A/B1</node><node>PS-1.1</node></pathlink></clashobject><clashobject><pathlink><node>/A/B1</node><node>PS-1.2</node></pathlink></clashobject></clashobjects></clashresult>`;
const xml=rows=>`<?xml version="1.0"?><exchange xmlns="urn:clash" units="m"><batchtest><clashtests>${rows.map((x,i)=>`<clashtest name="Test${i}"><clashresults>${x}</clashresults></clashtest>`).join('')}</clashtests></batchtest></exchange>`;
const build=async(text,storage)=>buildEvidenceGraph([await graphSource(text,{id:'C',name:'sample.xml',format:'xml',storage})],profile);
test('compact raw index reconciles complete tree, exact selected observations, role membership, and source/profile reopen',async()=>{
 const text=xml([row('duplicate','Café')+row('unique','A&amp;B'),row('duplicate')]);
 const old=await build(text),g=await build(text,COMPACT_STORAGE);assert.equal(old.schema,GRAPH_SCHEMA);assert.equal(g.schema,COMPACT_GRAPH_SCHEMA);assert.equal(g.header.analysisRelease,'BLOCKED');
 assert.deepEqual(logicalObjects(g),logicalObjects(old));assert.deepEqual(g.diagnostics,old.diagnostics);
 assert.equal(logicalObjects(g).filter(x=>x.fields.identityStatus.raw==='OBSERVATION_IDENTITY_REVIEW').length,2);
 const idx=g.rawIndexes[0],view=decodeCompactIndex(idx),expected=[];
 const walk=(n,parent=null,path=[])=>{const ordinal=expected.length,next=[...path,[n.uri,n.name]];expected.push({ordinal,parent,name:[n.uri,n.name],path:next,start:n.start,end:n.end});for(const c of n.children)walk(c,ordinal,next)};
 walk(parseStrictXml(text));assert.equal(idx.count,expected.length);for(let i=0;i<idx.count;i++)assert.deepEqual(rawOccurrence(idx,view,i),expected[i]);
 const r=await readEvidenceGraph(g.text);assert.equal(r.sha,g.sha);assert.equal(r.rawIndexes[0].sha,idx.sha);assert.equal(new TextDecoder().decode(decodeSource(r.sources[0].bytesBase64)),text);
 assert.equal((await readEvidenceGraph(old.text)).text,old.text);
 await assert.rejects(()=>readEvidenceGraph(g.text.replace(idx.sha,'0'.repeat(64))),/exact source\/profile/);
 await assert.rejects(()=>readEvidenceGraph(g.text.replace('REPORT_ONLY','ENGINEERING_GO')),/exact source\/profile/);
});
test('namespace and exact path membership, malformed or unsupported compact source fails closed',async()=>{
 const text=xml([row('proper')]).replace('</clashresults>','<foreign:clashresult xmlns:foreign="urn:other" guid="foreign"/><nested>'+row('nested')+'</nested></clashresults>');
 const g=await build(text,COMPACT_STORAGE);assert.equal(logicalObjects(g).length,1);assert.ok(g.rawIndexes[0].count>g.objects.length);
 for(const bad of [text.slice(0,-12),'<exchange><batchtest/></exchange>','<!DOCTYPE exchange [<!ENTITY a "x">]>'+text.replace('<?xml version="1.0"?>',''),text.replace('</exchange>','<unclosed></exchange>'),text.replace('</exchange>','<viewpoints/></exchange>')])await assert.rejects(()=>build(bad,COMPACT_STORAGE));
 await assert.rejects(()=>graphSource('A,B\n1,2',{id:'C',name:'x.csv',format:'table',storage:COMPACT_STORAGE}),/Invalid compact/);
 const source=await graphSource(text,{id:'C',name:'x.xml',format:'xml',storage:COMPACT_STORAGE});
 await assert.rejects(()=>buildEvidenceGraph([source],{schema:GRAPH_PROFILE,roles:[{id:'Generic',source:'C',type:'Record',groupBy:[],fields:[]}]}),/only declared clash/);
});
test('chunk-spanning UTF-16 source ranges match strict parser including BOM/CRLF, entity and astral text',()=>{
 const text='\ufeff'+xml([row('x','🧪é')]).replace('<batchtest>','<padding>'+('x'.repeat(65513))+'\r\n&amp;🎨</padding><batchtest>');
 const p=compactClashXml(text),expected=[];const walk=(n,parent=null)=>{const i=expected.length;expected.push([parent,n.start,n.end,n.uri,n.name]);for(const c of n.children)walk(c,i)};walk(parseStrictXml(text));const v=new DataView(p.bytes.buffer);const actual=Array.from({length:p.count},(_,i)=>[v.getUint32(i*16,true)===0xffffffff?null:v.getUint32(i*16,true),v.getUint32(i*16+4,true),v.getUint32(i*16+8,true),...p.names[v.getUint32(i*16+12,true)]]);assert.deepEqual(actual,expected);
});
test('large compact source admits previously held size while retaining every raw occurrence',async()=>{
 const payload='x'.repeat(17*1024*1024),text=xml([row('x')]).replace('<batchtest>','<padding>'+payload+'</padding><batchtest>');
 await assert.rejects(()=>build(text),/Graph source size limit/);const inspected=await inspectGraphInput(encode.encode(text),'xml',undefined,'auto',COMPACT_STORAGE);assert.equal(inspected.rowCount,1);
 const g=await build(text,COMPACT_STORAGE);assert.equal(logicalObjects(g).length,1);assert.equal(g.rawIndexes[0].count,inspected.rawElementCount);assert.equal((await readEvidenceGraph(g.text)).sha,g.sha);
});
test('compact path prefix never revives below foreign or lookalike ancestors and exact raw index preserves expanded-name identities',async()=>{
 const foreign='<f:batchtest xmlns:f="urn:other"><clashtests><clashtest><clashresults>'+row('foreign-ancestor')+'</clashresults></clashtest></clashtests></f:batchtest>';
 const wrong='<wrapper><batchtest><clashtests><clashtest><clashresults>'+row('wrapped-ancestor')+'</clashresults></clashtest></clashtests></batchtest></wrapper>';
 const text=xml([row('proper')]).replace('</exchange>',foreign+wrong+'<same xmlns="urn:other"><same xmlns="urn:clash"/><f:same xmlns:f="urn:other"/></same></exchange>');
 const g=await build(text,COMPACT_STORAGE),full=await build(text);
 assert.deepEqual(logicalObjects(g),logicalObjects(full));assert.equal(logicalObjects(g).length,1);
 const idx=g.rawIndexes[0],view=decodeCompactIndex(idx),expected=[];
 const walk=(n,parent=null,path=[])=>{const ordinal=expected.length,next=[...path,[n.uri,n.name]];expected.push({ordinal,parent,name:[n.uri,n.name],path:next,start:n.start,end:n.end});for(const c of n.children)walk(c,ordinal,next)};
 walk(parseStrictXml(text));assert.equal(idx.count,expected.length);
 for(let i=0;i<idx.count;i++)assert.deepEqual(rawOccurrence(idx,view,i),expected[i]);
 // A root child in the canonical namespace is prohibited even if empty.
 await assert.rejects(()=>build(text.replace('</exchange>','<viewpoints/></exchange>'),COMPACT_STORAGE),/unambiguous/);
});
