// Read-only workflow contracts. No native topology or writer authority.
export const TEMPLATE_SCHEMA='CIIWorkSpace.WorkflowTemplate/1';
export const ARTIFACT_SCHEMA='CIIWorkSpace.WorkflowArtifact/1';
export const AUTHORITY='REPORT_ONLY';
const enc=new TextEncoder();
export const hashBytes=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',typeof bytes==='string'?enc.encode(bytes):bytes)),x=>x.toString(16).padStart(2,'0')).join('');
// Canonical JSON for portable data, rejecting ambiguous or non-JSON values.
export function stableJson(v){
 if(v===null||typeof v==='boolean'||typeof v==='string')return JSON.stringify(v);
 if(typeof v==='number'&&Number.isFinite(v)&&!Object.is(v,-0))return JSON.stringify(v);
 if(Array.isArray(v)){if(Object.keys(v).length!==v.length)throw Error('Sparse or extended array');return '['+v.map(stableJson).join(',')+']';}
 if(v&&typeof v==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(v)))return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stableJson(v[k])).join(',')+'}';
 throw Error('Expected finite JSON data');
}
export function immutable(v){if(v&&typeof v==='object'&&!Object.isFrozen(v)){for(const x of Object.values(v))immutable(x);Object.freeze(v);}return v;}
export const jsonCopy=v=>JSON.parse(stableJson(v));
const idPattern=/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/;
export function identifier(id,label='identifier'){if(typeof id!=='string'||!idPattern.test(id)||['constructor','prototype','__proto__'].includes(id))throw Error('Invalid '+label);return id;}
export function exactKeys(obj,allowed,label){if(!obj||typeof obj!=='object'||Array.isArray(obj)||Object.keys(obj).some(k=>!allowed.includes(k)))throw Error('Invalid '+label);return obj;}
export async function makeArtifact(kind,payload){identifier(kind,'artifact kind');const canonical=stableJson([kind,payload]);const data=JSON.parse(canonical)[1];return immutable({schema:ARTIFACT_SCHEMA,kind,authority:AUTHORITY,sha:await hashBytes(canonical),data});}
export async function verifyArtifact(a,kind){exactKeys(a,['schema','kind','authority','sha','data'],'artifact');if(a.schema!==ARTIFACT_SCHEMA||a.authority!==AUTHORITY||a.kind!==kind)throw Error('Unexpected artifact kind or authority');const rebuilt=await makeArtifact(kind,a.data);if(rebuilt.sha!==a.sha)throw Error('Artifact digest mismatch');return rebuilt;}
