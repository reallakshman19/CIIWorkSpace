// Shared catalogue interpretation for both section correspondence and
// individual engineering fields. Marker presence is authority evidence,
// including falsey and malformed values; no route may silently ignore it.
import {jsonFields} from './json-fields.mjs';
export const geometryKeys=new Set(['odMm','wallThicknessMm','reducerSmallOdMm','reducerSmallWallThicknessMm','branchOdMm','branchWallThicknessMm']);
export const engineeringAttributeKeys=new Set([...Array.from({length:9},(_,i)=>'TEMPERATURE-'+(i+1)),...Array.from({length:9},(_,i)=>'PRESSURE-'+(i+1)),'CORROSION-ALLOWANCE','INSULATION-THICKNESS','FLUID-DENSITY-KG-M3','INSULATION-DENSITY-KG-M3','WEIGHT','CII-MATERIAL-NUMBER']);
export const canonicalCatalogueKey=s=>String(s).trim().replace(/[-_\s]/g,'').toUpperCase();
const catalogueKeys=new Set([...geometryKeys,...engineeringAttributeKeys].map(canonicalCatalogueKey));
const escapePointer=s=>s.replaceAll('~','~0').replaceAll('/','~1');
function finiteDecimal(field){
 if(!field||!['number','string'].includes(field.type))return false;
 // Always validate original number lexeme, or exact decoded string payload.
 // Number/string normalization is never the authority for coefficient bounds.
 const text=field.type==='number'?field.lexeme:field.value,m=text.match(/^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/);
 if(!m||m[2].length+(m[3]?.length??0)>128)return false;
 const exponent=Number(m[4]??0),power=exponent-(m[3]?.length??0);
 return Number.isInteger(exponent)&&Math.abs(exponent)<=512&&Number.isInteger(power)&&Math.abs(power)<=512&&Number.isFinite(Number(text))&&!(Number(text)===0&&/[1-9]/.test(text.split(/[eE]/)[0]));
}
const cache=new WeakMap();
function inspect(o){
 if(cache.has(o))return cache.get(o);
 const raw=Object.hasOwn(o.value,'rawAttributes')?o.value.rawAttributes:{};
 if(!raw||typeof raw!=='object'||Array.isArray(raw)){const result={seen:new Set(),reason:'Malformed rawAttributes authority container; require explicit map'};cache.set(o,result);return result;}
 const markers=Object.keys(raw).filter(k=>canonicalCatalogueKey(k)==='CATALOGUEFIELDSOURCES');
 const seen=new Set();let reason=null;
 if(markers.length>1)reason='Ambiguous catalogue marker aliases';
 else if(markers.length===1){
  const marker=markers[0],cat=raw[marker];let c,fields,prefix;
  try{if(typeof cat==='string'){const parsed=jsonFields(cat);c=parsed.value;fields=parsed.fields;prefix='';}
   else {c=cat;fields=o.fields;prefix='/rawAttributes/'+escapePointer(marker);}}
  catch{reason='Invalid embedded catalogue JSON or duplicate key'}
  if(!reason&&(!c||typeof c!=='object'||Array.isArray(c)))reason='Malformed catalogue ownership declaration';
  if(!reason)for(const [k,v] of Object.entries(c)){
   const normalized=canonicalCatalogueKey(k);
   if(seen.has(normalized)||!catalogueKeys.has(normalized)||!v||typeof v!=='object'||Array.isArray(v)||!Object.hasOwn(v,'sourceValue')){reason='Unresolved or malformed catalogue field authority: '+k;break;}
   seen.add(normalized);
   if(!finiteDecimal(fields?.get(prefix+'/'+escapePointer(k)+'/sourceValue'))){reason='Invalid catalogue source value: '+k;break;}
  }
 }
 const result={seen,reason};cache.set(o,result);return result;
}
export function catalogueAuthority(o,field){
 const {seen,reason}=inspect(o);if(reason)return {held:true,reason};
 const held=seen.has(canonicalCatalogueKey(field));return {held,reason:held?'Catalogue owns the selected field':null};
}
