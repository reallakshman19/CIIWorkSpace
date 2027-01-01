// Native module host and typed artifact handoff. No iframes, external navigation or implicit A/B imports.
export const PORTS=Object.freeze({
 names:{label:'Find & Replace',description:'Native NodeName editing and reviewed name transfer',load:()=>import('../ports/names/index.mjs')},
 'xml-builder':{label:'XML Builder',description:'Custom tables to XML, InputXML and topology preview',load:()=>import('../ports/xml-builder/index.mjs')},
 pipeline:{label:'Pipeline 3D Model',description:'Sheet transforms, grade profile, marker and pipeline geometry',load:()=>import('../ports/pipeline/index.mjs')},
 'uxml-compare':{label:'UXML Compare',description:'Independent UXML type, object and field review',load:()=>import('../ports/uxml-review/compare.mjs')},
 'uxml-transfer':{label:'UXML Transfer',description:'Reviewed UXML field transfer and new-copy metadata export',load:()=>import('../ports/uxml-review/transfer.mjs')},
 'uxml-workflows':{label:'UXML Workflows',description:'Single or multi-source report-only evidence graph',load:()=>import('../ports/uxml-workflows/workspace.mjs')},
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

// Receipt binds the actual handed-off bytes, not an inferred global model.
// No original source ownership is changed and receipt metadata never drives a writer.
export async function handoffReceipt(scope,kind,name,data,meta={}){
 const {scopeOf,revisionRef,artifactDescriptor}=await import('./review-contract.mjs');
 scopeOf(scope);if(!['xml','cii','uxml'].includes(kind))throw Error('Unsupported handoff artifact type');
 const payload=artifactPayload(data),blob=toDownloadBlob(payload),bytes=new Uint8Array(await blob.arrayBuffer());
 const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 const revision=revisionRef(scope,{sha,revision:meta.revision??meta.sourceRevision??null,profileKey:meta.profileKey??null});
 return Object.freeze({schema:'CIIWorkSpace.Handoff/1',sourceScope:scope,destinationScope:'converters',inputSha256:sha,byteLength:bytes.length,sourceName:artifactName({filename:name},'review.'+kind),kind,revision,
  authority:'REVIEW_ONLY',artifact:artifactDescriptor(scope,{name,format:kind.toUpperCase(),revision}),sourceModelRevision:meta.sourceModelRevision??null});
}
