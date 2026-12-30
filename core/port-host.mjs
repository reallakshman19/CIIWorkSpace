// Native module host and typed artifact handoff. No iframes, external navigation or implicit A/B imports.
export const PORTS=Object.freeze({
 names:{label:'Find & Replace',description:'Native NodeName editing and reviewed name transfer',load:()=>import('../ports/names/index.mjs')},
 'xml-builder':{label:'XML Builder',description:'Custom tables to XML, InputXML and topology preview',load:()=>import('../ports/xml-builder/index.mjs')},
 pipeline:{label:'Pipeline 3D Model',description:'Sheet transforms, grade profile, marker and pipeline geometry',load:()=>import('../ports/pipeline/index.mjs')},
 converters:{label:'Converters',description:'CII dialect, XML and lossless UXML conversion routes',load:()=>import('../ports/converters/index.mjs')}
});
export function artifactPayload(value){
 if(value instanceof Blob||value instanceof ArrayBuffer||ArrayBuffer.isView(value)||typeof value==='string')return value;
 if(value&&typeof value==='object'){
  const data=value.bytes??value.blob??value.text??value.data;
  if(data instanceof Blob||data instanceof ArrayBuffer||ArrayBuffer.isView(data)||typeof data==='string')return data;
 }
 throw Error('Converter did not return a valid downloadable artifact');
}
export function artifactName(value,fallback){
 const name=String(value?.filename??value?.name??fallback??'review-output').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').trim();
 if(!name||name==='.'||name==='..')throw Error('Invalid artifact filename');
 return name;
}
export function toDownloadBlob(data,mime='application/octet-stream'){
 if(data instanceof Blob)return data;
 if(data instanceof ArrayBuffer||ArrayBuffer.isView(data)||typeof data==='string')return new Blob([data],{type:mime});
 return new Blob([JSON.stringify(data,null,2)],{type:mime});
}
export function convertedArtifact(value,fallback){
 if(value?.status==='HOLD'||value?.status==='BLOCKED'||value?.error)throw Error(value.error??value.reason??'Conversion held; no authoritative artifact produced');
 const data=artifactPayload(value);
 return {data,name:artifactName(value,fallback),mime:value?.mime??value?.type??'application/octet-stream',reviewOnly:value?.reviewOnly===true};
}
