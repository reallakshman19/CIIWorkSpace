// Authoritative namespace-aware XML parser; no browser DOM or external entities.
// Positions are UTF-16 indices into the ORIGINAL input (including BOM/CRLF).
import {SaxesParser} from '../vendor/xml-strict/saxes.mjs';
export function parseStrictXml(text){
 if(typeof text!=='string'||!text.length)throw Error('XML_EMPTY');
 const p=new SaxesParser({xmlns:true}),stack=[];let root=null,start=-1;
 p.on('error',e=>{throw Error('XML_INVALID: '+e.message)});
 p.on('doctype',()=>{throw Error('XML_DTD_FORBIDDEN')});
 p.on('xmldecl',d=>{if(d.encoding&&!/^utf-8$/i.test(d.encoding))throw Error('XML input encoding must be UTF-8')});
 p.on('opentagstart',()=>{start=text.lastIndexOf('<',p.position-1)});
 p.on('opentag',t=>{
  const end=p.position;
  if(start<0||text[start]!=='<'||text[end-1]!=='>'||stack.length>1024)throw Error('XML offset/depth invalid');
  const attributes=Object.create(null);for(const [k,v] of Object.entries(t.attributes))attributes[k]=v.value;
  const node={name:t.name,uri:t.uri,attributes,children:[],text:'',start,openEnd:end,closeStart:t.isSelfClosing?start:-1,end:t.isSelfClosing?end:-1};
  if(stack.length)stack.at(-1).children.push(node);else{if(root)throw Error('XML_MULTIPLE_ROOTS');root=node}
  stack.push(node);
 });
 const addText=t=>{if(stack.length)stack.at(-1).text+=t};
 p.on('text',addText);p.on('cdata',addText);
 p.on('closetag',t=>{
  const n=stack.pop();if(!n||n.name!==t.name||text[p.position-1]!=='>')throw Error('XML close offset invalid');
  if(!t.isSelfClosing){n.closeStart=text.lastIndexOf('</',p.position-1);n.end=p.position;if(n.closeStart<n.openEnd)throw Error('XML closing tag offset invalid')}
 });
 p.write(text).close();
 if(!root||stack.length)throw Error('XML_UNCLOSED_DOCUMENT');return root;
}
export function xmlAttribute(value){
 // XML attribute-value normalization would change literal CR/TAB/LF. Encode
 // them as references so the decoded JSON and its exact scalar lexemes survive.
 return value.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\r','&#13;').replaceAll('\n','&#10;').replaceAll('\t','&#9;');
}
