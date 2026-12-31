// Exact lexical JSON field inventory; duplicate keys and unsafe names rejected.
const escapePointer=s=>s.replaceAll('~','~0').replaceAll('/','~1');
const unsafe=new Set(['__proto__','constructor','prototype']);
const typeOf=v=>v===null?'null':Array.isArray(v)?'array':typeof v;
export function jsonFields(raw){
 // Lexical scanner: reject duplicate names, unrepresentable values and prototype aliases.
 // Keep exact number tokens and scalar offsets, so numbers never imply exact equality by rounding.
 let i=0;const fields=new Map();const ws=()=>{while(/[ \t\r\n]/.test(raw[i]??'X'))i++};
 const str=()=>{const m=raw.slice(i).match(/^"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/);if(!m)throw Error('Invalid JSON string');i+=m[0].length;return JSON.parse(m[0])};
 function visit(path,depth){
  if(depth>80)throw Error('JSON nesting limit');ws();const start=i,c=raw[i];let value;
  if(c==='{'){i++;value=Object.create(null);ws();if(raw[i]!=='}')while(true){ws();const k=str();if(unsafe.has(k)||Object.hasOwn(value,k))throw Error('Duplicate or unsafe JSON key '+k);ws();if(raw[i++]!==':')throw Error('Invalid JSON member');value[k]=visit(path+'/'+escapePointer(k),depth+1);ws();if(raw[i]!==',')break;i++;}if(raw[i++]!=='}')throw Error('Invalid JSON object');}
  else if(c==='['){i++;value=[];ws();if(raw[i]!==']')while(true){value.push(visit(path+'/'+value.length,depth+1));ws();if(raw[i]!==',')break;i++;}if(raw[i++]!==']')throw Error('Invalid JSON array');}
  else if(c==='"')value=str();
  else {const m=raw.slice(i).match(/^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/);if(!m)throw Error('Invalid JSON value');i+=m[0].length;value=JSON.parse(m[0]);if(typeof value==='number'&&(!Number.isFinite(value)||(value===0&&/[1-9]/.test(m[0].split(/[eE]/)[0]))))throw Error('Unrepresentable JSON number');}
  if(path&&(!value||typeof value!=='object'))fields.set(path,{value,type:typeOf(value),lexeme:raw.slice(start,i),start,end:i,layer:layer(path),arrayPath:/\/\d+(?:\/|$)/.test(path)});
  return value;
 }
 const value=visit('',0);ws();if(i!==raw.length)throw Error('Trailing JSON');if(!value||Array.isArray(value)||typeof value!=='object')throw Error('UXML item must be JSON object');// Provide stable semantic aliases for uniquely keyed arrays; retain ordinal paths
 // as raw evidence only. Unknown/duplicate keys aren't silently guessed.
 const walk=(v,path)=>{if(Array.isArray(v)){
  const keys=v.map(x=>x&&typeof x==='object'&&!Array.isArray(x)?(typeof x.id==='string'?'id='+x.id:typeof x.key==='string'?'key='+x.key:typeof x.kind==='string'&&typeof x.direction==='string'?'kind='+x.kind+';direction='+x.direction:typeof x.type==='string'&&typeof x.direction==='string'?'type='+x.type+';direction='+x.direction:null):null);
  if(keys.every(Boolean)&&new Set(keys).size===keys.length){const prefix=path+'/';for(const [k,f] of [...fields])if(k.startsWith(prefix)){const rest=k.slice(prefix.length),idx=rest.indexOf('/'),j=Number(rest.slice(0,idx));if(idx>0&&Number.isInteger(j)&&keys[j]&&String(j)===rest.slice(0,idx))fields.set(prefix+'@'+escapePointer(keys[j])+rest.slice(idx),{...f,semanticKey:true,arrayPath:false});}}
  for(let j=0;j<v.length;j++)walk(v[j],path+'/'+j);
 }else if(v&&typeof v==='object')for(const [k,z] of Object.entries(v))walk(z,path+'/'+escapePointer(k));};
 walk(value,'');return {value,fields};
}
function layer(path){return /^\/rawAttributes(?:\/|$)/.test(path)?'raw':/^\/normalized(?:\/|$)/.test(path)?'normalized':/^\/derived(?:\/|$)/.test(path)?'derived':'object'}
