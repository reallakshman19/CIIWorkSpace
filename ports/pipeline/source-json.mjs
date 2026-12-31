import {integerDecimal,losslessDecimalNumber,nativeDecimal} from './numeric-admission.mjs';
const integerKeys=/^(?:startElementIndex|endElementIndex|elementIndex|materialNumber|materialCode|bendTypeCode|nodeNumber|fromNode|toNode|frameIndex2|frameIndex3|frame2|frame3)$/i;
const aliasKey=key=>key==='materialCode'?'materialNumber':key==='boreMm'?'diameter':/^p[1-9]$/.test(key)?'pressure'+key.slice(1):/^t[1-9]$/.test(key)?'temperature'+key.slice(1):key;
const nativeKeys=/^(?:outsideDiameterMm|diameter|boreMm|wallThickness|corrosionAllowance|insulationThickness|insulationDensity|fluidDensity|hydroPressure|pressure\d+|temperature\d+|p\d+|t\d+)$/i;
// JSON lexical admission, then native JSON.parse. Keys are decoded before
// duplicate checking; raw exact numeric tokens are checked before conversion.
// All JSON entry routes use this parser, not just the Engineering JSON textarea.
export function parsePipelineSourceJson(source){
 const raw=String(source??'');if(raw.length>40_000_000)throw Error('Pipeline source JSON exceeds 40MB');let i=0;
 const ws=()=>{while(i<raw.length&&/[ \t\r\n]/.test(raw[i]))i++;};
 const fail=msg=>{throw Error(`Pipeline source JSON ${msg} at character ${i+1}`);};
 const str=()=>{if(raw[i]!=='"')fail('expected quoted string');const start=i++;while(i<raw.length){const c=raw[i++];if(c==='\\'){if(i>=raw.length)fail('incomplete escape');i++;continue;}if(c==='"'){try{return JSON.parse(raw.slice(start,i));}catch{fail('invalid string');}}}fail('unterminated string');};
 const numeric=(token,key)=>{
   if(!losslessDecimalNumber(token))fail(`numeric value for ${key||'array item'} loses exact source authority`);
   if(integerKeys.test(key)&&!integerDecimal(token,/^(?:materialNumber|materialCode)$/i.test(key)?1:0))fail(`invalid exact integer ${key}`);
   if(nativeKeys.test(key)&&!nativeDecimal(token))fail(`native field ${key} is not representable`);
 };
 const value=(key='',depth=0)=>{
   if(depth>128)fail('nesting exceeds 128');ws();const c=raw[i];
   if(c==='{'){i++;ws();const seen=new Set();if(raw[i]==='}'){i++;return;}while(true){ws();const name=str();const canonical=aliasKey(name);if(seen.has(canonical))fail(`duplicate or conflicting field ${name}`);seen.add(canonical);ws();if(raw[i++]!==':')fail('expected colon');value(name,depth+1);ws();const end=raw[i++];if(end==='}')return;if(end!==',')fail('expected comma or object end');}}
   if(c==='['){i++;ws();if(raw[i]===']'){i++;return;}while(true){value(key,depth+1);ws();const end=raw[i++];if(end===']')return;if(end!==',')fail('expected comma or array end');}}
   if(c==='"'){const token=str();if(integerKeys.test(key)||nativeKeys.test(key)){if(token.trim()!=='')numeric(token,key);}return;}
   for(const lit of ['true','false','null'])if(raw.startsWith(lit,i)){i+=lit.length;return;}
   const m=/-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;m.lastIndex=i;const n=m.exec(raw);if(!n)fail('invalid value');i=m.lastIndex;numeric(n[0],key);
 };
 value();ws();if(i!==raw.length)fail('unexpected trailing input');return JSON.parse(raw);
}
export function parseEngineeringJson(raw){
 const result=parsePipelineSourceJson(raw);if(!result||Array.isArray(result)||typeof result!=='object')throw Error('Engineering JSON must be an object');return result;
}
