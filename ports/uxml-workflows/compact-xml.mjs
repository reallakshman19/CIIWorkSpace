// Compact, source-backed clash XML. Exact UTF-16 offsets into immutable UTF-8
// source; no DOM/full raw hierarchy graph objects. One row subtree at a time.
// Saxes validates the entire document, including unselected elements.
import {SaxesParser} from '../../vendor/xml-strict/saxes.mjs';
import {hashBytes,stableJson} from '../../core/workflow/contracts.mjs';
import {encodeSource} from '../workflow-templates/table-source.mjs';
import {readClashRow} from './clash.mjs';
export const COMPACT_STORAGE='compact-clash-v1', COMPACT_XML_BYTES=32*1024*1024;
const MAX_ELEMENTS=1_000_000,MAX_ROWS=50000,MAX_DEPTH=64,MAX_ROW_ELEMENTS=10000,MAX_ROW_TEXT=2*1024*1024,MAX_NAMES=4096;
const sentinel=0xffffffff,local=n=>n.name.split(':').at(-1);
const clashPath=['exchange','batchtest','clashtests','clashtest','clashresults','clashresult'];
const attrs=t=>{const a=Object.create(null);for(const [k,v] of Object.entries(t.attributes))a[k]=v.value;return a};
export function compactClashXml(text,{inspectOnly=false}={}){
 if(typeof text!=='string'||!text.length)throw Error('XML_EMPTY');
 const parser=new SaxesParser({xmlns:true}),stack=[],names=[],nameIds=new Map(),rows=[],tests=[],scopes=[];
 let root=null,start=-1,count=0,storage=new Uint32Array(4*4096),active=null,rowElements=0,rowText=0,viewpoints=false;
 function grow(){if(count*4<storage.length)return;const next=new Uint32Array(Math.min(MAX_ELEMENTS*4,storage.length*2));next.set(storage);storage=next}
 parser.on('error',e=>{throw Error('XML_INVALID: '+e.message)});
 parser.on('doctype',()=>{throw Error('XML_DTD_FORBIDDEN')});
 parser.on('xmldecl',d=>{if(d.encoding&&!/^utf-8$/i.test(d.encoding))throw Error('XML input encoding must be UTF-8')});
 parser.on('opentagstart',()=>{start=text.lastIndexOf('<',parser.position-1)});
 parser.on('opentag',t=>{
  const end=parser.position;if(start<0||text[start]!=='<'||text[end-1]!=='>'||stack.length>=MAX_DEPTH||count>=MAX_ELEMENTS)throw Error('Compact XML offset/depth/element budget');
  let nsNames=nameIds.get(t.uri);if(!nsNames){nsNames=new Map();nameIds.set(t.uri,nsNames)}let ni=nsNames.get(t.name);
  if(ni===undefined){if(names.length>=MAX_NAMES)throw Error('Compact XML name budget');ni=names.length;names.push([t.uri,t.name]);nsNames.set(t.name,ni)}
  grow();const index=count++,parent=stack.at(-1);storage[index*4]=parent?.index??sentinel;storage[index*4+1]=start;storage[index*4+2]=0;storage[index*4+3]=ni;
  const frame={index,name:t.name,uri:t.uri,start,end:0,depth:stack.length,node:null,test:null,scope:null,prefix:0};
  if(!stack.length){if(root)throw Error('XML_MULTIPLE_ROOTS');root={name:t.name,uri:t.uri,attributes:attrs(t),start,end:0}}
  // Exact root-to-element path prefix. A foreign or unexpected ancestor
  // permanently disqualifies its descendants, without rescanning the stack.
  const ns=root.uri,n=local(frame),prior=parent?.prefix??0;
  if(t.uri===ns&&(!parent||prior>0)&&clashPath[prior]===n)frame.prefix=prior+1;
  if(prior===1&&t.uri===ns&&n==='viewpoints')viewpoints=true;
  if(frame.prefix>=1&&frame.prefix<=4){frame.scope={name:t.name,uri:t.uri,attributes:attrs(t),start,end:0,index,parentStart:parent?.scope?.start??null};scopes.push(frame.scope);if(frame.prefix===4){frame.test=frame.scope;tests.push(frame.test)}}
  if(frame.prefix===6){
   if(rows.length>=MAX_ROWS)throw Error('Compact clash observation budget');
   active={index,test:stack[3].test};rowElements=0;rowText=0;
  }
  if(active){if(++rowElements>MAX_ROW_ELEMENTS)throw Error('Compact clash row element budget');const n={name:t.name,uri:t.uri,attributes:attrs(t),children:[],text:'',start,end:0};frame.node=n;if(parent?.node)parent.node.children.push(n)}
  stack.push(frame);
 });
 function addText(t){const n=stack.at(-1)?.node;if(n){if((rowText+=t.length)>MAX_ROW_TEXT)throw Error('Compact clash row text budget');n.text+=t}}
 parser.on('text',addText);parser.on('cdata',addText);
 parser.on('closetag',t=>{
  const f=stack.pop(),end=parser.position;if(!f||f.name!==t.name||text[end-1]!=='>'||end<=f.start)throw Error('Compact XML close offset invalid');
  f.end=end;storage[f.index*4+2]=end;if(f.scope)f.scope.end=end;if(f.node)f.node.end=end;if(!stack.length)root.end=end;
  if(active?.index===f.index){rows.push(readClashRow(f.node,active.test,root.uri));active=null}
 });
 // Chunked writes bound parser's transient input; offsets remain absolute.
 for(let i=0;i<text.length;i+=65536)parser.write(text.slice(i,i+65536));
 parser.close();if(!root||stack.length||active)throw Error('XML_UNCLOSED_DOCUMENT');
 if(local(root)!=='exchange'||viewpoints||!tests.length)throw Error('Compact storage requires an unambiguous legacy clash exchange');
 if(!inspectOnly){const byStart=new Map(tests.map(t=>[t.start,t]));for(const n of rows)n.test.end=byStart.get(n.test.start).end;}
 // Explicit little-endian portable index; 16 bytes per raw element.
 const bytes=new Uint8Array(count*16),view=new DataView(bytes.buffer);for(let i=0;i<count*4;i++)view.setUint32(i*4,storage[i],true);
 return {root,tests,scopes,rows,count,names,bytes};
}
export async function compactIndex(data){
 const sha=await hashBytes(data.bytes),nameSha=await hashBytes(stableJson(data.names));
 return {count:data.count,names:data.names,bytesBase64:encodeSource(data.bytes),sha,nameSha,offsets:'UTF16_SOURCE_CODE_UNITS',stride:16};
}
export function decodeCompactIndex(index){const s=atob(index.bytesBase64);const bytes=new Uint8Array(s.length);for(let i=0;i<s.length;i++)bytes[i]=s.charCodeAt(i);if(bytes.length!==index.count*16)throw Error('Compact index length mismatch');return new DataView(bytes.buffer)}
export function rawOccurrence(index,view,ordinal){
 if(!Number.isInteger(ordinal)||ordinal<0||ordinal>=index.count)throw Error('Raw occurrence out of bounds');
 const get=(n,k)=>view.getUint32(n*16+k*4,true),name=index.names[get(ordinal,3)],parent=get(ordinal,0),path=[];let cursor=ordinal;
 while(cursor!==sentinel){if(path.length>=MAX_DEPTH||cursor>=index.count)throw Error('Compact index parent invalid');path.unshift(index.names[get(cursor,3)]);const next=get(cursor,0);if(next!==sentinel&&next>=cursor)throw Error('Compact index cycle');cursor=next}
 return {ordinal,parent:parent===sentinel?null:parent,name,path,start:get(ordinal,1),end:get(ordinal,2)};
}
