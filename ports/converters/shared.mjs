export const SOURCE_COMMIT='2ddad1a4f91a3ff55da8559abf9b83d6d7eaa7a6';
export const ROUTES=Object.freeze({
  'cii-dialect':'CII v11 ↔ v14',
  'xml-to-uxml':'PSI116 / CAESAR InputXML → UXML',
  'uxml-to-xml':'UXML → PSI116 XML',
  'cii-to-uxml':'Native CII → UXML',
  'uxml-to-cii':'UXML → Native CII'
});
const MAX_INPUT=128*1024*1024;
const utf8=new TextEncoder();
const decode=b=>new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b);
export const outputBytes=o=>typeof o?.base64==='string'?Uint8Array.from(atob(o.base64),c=>c.charCodeAt(0)):utf8.encode(o?.text??'');
export const outputText=o=>typeof o?.text==='string'?o.text:decode(outputBytes(o));
export async function bytesOf(data){
  let bytes;
  if(typeof data==='string')bytes=utf8.encode(data);
  else if(data instanceof Blob)bytes=new Uint8Array(await data.arrayBuffer());
  else if(data instanceof ArrayBuffer)bytes=new Uint8Array(data.slice(0));
  else if(ArrayBuffer.isView(data))bytes=new Uint8Array(data.buffer,data.byteOffset,data.byteLength).slice();
  else throw Error('Choose XML, UXML, CII or project archive bytes.');
  if(!bytes.byteLength||bytes.byteLength>MAX_INPUT)throw Error('File empty or exceeds 128 MiB Workbench input budget.');
  return bytes;
}
