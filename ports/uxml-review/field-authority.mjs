// Source-aware, exact-rational engineering field comparison. A field's name is
// not authority. Native raw attributes, dimensions, material codes and mixed
// unit writes remain read-only; only sole authored derived process fields may
// generate an explicitly marked UXML review copy.
import {authoredObject,uniqueCanonicalObject} from './identity.mjs';
import {jsonFields} from './json-fields.mjs';
import {sectionAuthority} from './section-authority.mjs';
const geometry=new Set(['odMm','wallThicknessMm','reducerSmallOdMm','reducerSmallWallThicknessMm','branchOdMm','branchWallThicknessMm']);
const attr=new Set([...Array.from({length:9},(_,i)=>'TEMPERATURE-'+(i+1)),...Array.from({length:9},(_,i)=>'PRESSURE-'+(i+1)),'CORROSION-ALLOWANCE','INSULATION-THICKNESS','FLUID-DENSITY-KG-M3','INSULATION-DENSITY-KG-M3','WEIGHT','CII-MATERIAL-NUMBER']);
const index=new WeakMap();
function metadata(d){if(!index.has(d)){const entries=[...d.objects.values()];index.set(d,{header:entries.find(o=>o.collection==='Header')?.value,units:entries.find(o=>o.collection==='Units')?.value??{}})}return index.get(d);}
function parse(path){const m=path.match(/^\/(rawAttributes|normalized|derived\/engineeringAttributes|derived\/engineeringGeometry)\/([^/]+)$/);if(!m)return null;const key=m[2].replaceAll('~1','/').replaceAll('~0','~');if(!geometry.has(key)&&!attr.has(key))return null;return {key,lane:m[1],family:geometry.has(key)?'geometry':key.startsWith('TEMPERATURE-')?'temperature':key.startsWith('PRESSURE-')?'pressure':key.endsWith('KG-M3')?'density':key==='CII-MATERIAL-NUMBER'?'material':key==='WEIGHT'?'weight':'length'};}
const abs=n=>n<0n?-n:n;
const gcd=(a,b)=>{a=abs(a);while(b){[a,b]=[b,a%b]}return a||1n};
function rational(n,d=1n){if(d<0n){n=-n;d=-d}const g=gcd(n,d);return {n:n/g,d:d/g}}
function decimal(f){if(!f||!['string','number'].includes(f.type))return null;const raw=f.type==='number'?f.lexeme:f.value;const m=String(raw).match(/^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/);if(!m||m[2].length+(m[3]?.length??0)>128)return null;const pow=Number(m[4]??0)-(m[3]?.length??0);if(!Number.isInteger(pow)||Math.abs(pow)>512)return null;let n=BigInt(m[2]+(m[3]??''));if(m[1]==='-')n=-n;return pow>=0?rational(n*10n**BigInt(pow)):rational(n,10n**BigInt(-pow))}
const add=(a,b)=>rational(a.n*b.d+b.n*a.d,a.d*b.d);
const mul=(a,b)=>rational(a.n*b.n,a.d*b.d);
const eq=(a,b)=>a.n===b.n&&a.d===b.d;
const show=a=>a?String(a.n)+(a.d===1n?'':'/'+String(a.d)):null;
function unit(doc,desc){const u=metadata(doc).units;
 if(desc.family==='temperature')return u.temperature??null;
 if(desc.family==='pressure')return u.pressure??null;
 if(desc.family==='geometry')return u.bore==='MM'?'MM':null;
 if(desc.family==='length')return u.length??null;
 if(desc.family==='weight')return u.weight??null;
 if(desc.family==='density')return 'KG/M3'; // explicit key carries unit
 if(desc.family==='material')return 'CATALOGUE_CODE';
 return null;
}
function canonical(q,family,rawUnit){
 const u=String(rawUnit??'').toUpperCase();if(!q)return null;
 if(family==='temperature'){if(u==='C')return add(q,rational(27315n,100n));if(u==='F')return add(mul(add(q,rational(-32n)),rational(5n,9n)),rational(27315n,100n));if(u==='K')return q;return null}
 if(family==='pressure'){const factors={PA:rational(1n,1000n),KPA:rational(1n),MPA:rational(1000n),BAR:rational(100n)};return factors[u]?mul(q,factors[u]):null}
 if(family==='geometry'||family==='length'){const factors={MM:rational(1n),CM:rational(10n),M:rational(1000n),IN:rational(254n,10n)};return factors[u]?mul(q,factors[u]):null}
 if(family==='density'&&u==='KG/M3'||family==='weight'&&u==='KG'||family==='material'&&u==='CATALOGUE_CODE')return q;return null;
}
function lanes(o,key){const path=key.replaceAll('~','~0').replaceAll('/','~1'),names=['/rawAttributes/','/normalized/','/derived/engineeringAttributes/','/derived/engineeringGeometry/'];
 return names.map(p=>({path:p+path,f:o.fields.get(p+path)})).filter(x=>x.f&&x.f.value!==null&&x.f.value!=='');}
const canonicalCatalogueKey=s=>String(s).trim().replace(/[-_\s]/g,'').toUpperCase();
const catalogueKeys=new Set([...geometry,...attr,'weight'].map(canonicalCatalogueKey));
function catalogueAuthority(o,key){
 const raw=o.value.rawAttributes??{},markers=Object.keys(raw).filter(k=>canonicalCatalogueKey(k)==='CATALOGUEFIELDSOURCES');
 if(!markers.length)return {held:false,reason:null};
 if(markers.length!==1)return {held:true,reason:'Ambiguous catalogue marker aliases'};
 const cat=raw[markers[0]];let c;
 try{c=typeof cat==='string'?jsonFields(cat).value:cat}catch{return {held:true,reason:'Invalid embedded catalogue JSON or duplicate key'};}
 if(!c||typeof c!=='object'||Array.isArray(c))return {held:true,reason:'Malformed catalogue ownership declaration'};
 const seen=new Set(),wanted=canonicalCatalogueKey(key);
 for(const [k,v] of Object.entries(c)){
  const normalized=canonicalCatalogueKey(k);
  if(seen.has(normalized)||!catalogueKeys.has(normalized)||!v||typeof v!=='object'||Array.isArray(v)||!Object.hasOwn(v,'sourceValue'))return {held:true,reason:'Unresolved or malformed catalogue field authority: '+k};
  seen.add(normalized);
  const value=v.sourceValue;
  if(!['number','string'].includes(typeof value)||!decimal({type:typeof value,value,lexeme:String(value)}))return {held:true,reason:'Invalid catalogue source value: '+k};
 }
 return {held:seen.has(wanted),reason:seen.has(wanted)?'Catalogue owns the selected field':null};
}
function authority(o,desc){const entries=lanes(o,desc.key),values=entries.map(x=>({...x,q:decimal(x.f)}));
 // A normalized classification number is not an independent approved engineering lane.
 const invalid=values.some(x=>!x.q||x.path.startsWith('/normalized/'));
 const mismatch=values.length>1&&values.some(x=>!x.q||!values[0].q||!eq(x.q,values[0].q));
 const c=catalogueAuthority(o,desc.key),catalogue=c.held;
 return {entries:entries.map(({path,f})=>({path,token:f.lexeme,value:f.value})),count:entries.length,conflict:invalid||mismatch,catalogue,catalogueReason:c.reason};
}
export function engineeringFieldReview(a,b,x,y,fp,tp,s,t){
 if(x.collection!=='Components'||y.collection!=='Components')return null;
 const A=parse(fp),B=parse(tp);if(!A&&!B)return null;
 if(!A||!B||A.key!==B.key||A.family!==B.family)return {status:'FIELD_FAMILY_MISMATCH',reason:'Source and target engineering keys/families differ; explicit review only'};
 const ua=unit(a,A),ub=unit(b,B),la=authority(x,A),lb=authority(y,B),sa=canonical(decimal(s),A.family,ua),tb=canonical(decimal(t),B.family,ub);
 const evidence={family:A.family,key:A.key,sourceUnit:ua,targetUnit:ub,...(A.family==='pressure'?{sourcePressureBasis:metadata(a).units.pressureBasis??null,targetPressureBasis:metadata(b).units.pressureBasis??null}:{}),canonicalBasis:{temperature:'K',pressure:'kPa',geometry:'mm',length:'mm',density:'kg/m³',weight:'kg',material:'catalogue code'}[A.family],sourceCanonical:show(sa),targetCanonical:show(tb),sourceLanes:la.entries,targetLanes:lb.entries,sourceCatalogue:la.catalogue,targetCatalogue:lb.catalogue,sourceCatalogueReason:la.catalogueReason,targetCatalogueReason:lb.catalogueReason};
 const out=(status,reason)=>({status,reason,evidence});
 if(!s||!t)return out('MISSING_FIELD','No value inferred for absent lane');
 if(la.conflict||lb.conflict||la.catalogue||lb.catalogue||A.lane==='normalized'||B.lane==='normalized')return out('ENGINEERING_AUTHORITY_REVIEW','Conflicting, classification or catalogue authority requires explicit reconciliation');
 if(A.family==='geometry'&&['odMm','wallThicknessMm'].includes(A.key)&&(!sectionAuthority(a,x).ok||!sectionAuthority(b,y).ok))return out('ENGINEERING_AUTHORITY_REVIEW','Shared section authority requires coherent millimetre OD/wall and no conflicting lanes');
 if(!sa||!tb)return out('UNIT_OR_VALUE_UNASSESSED','Explicit supported units and finite exact decimal required');
 if(A.family==='temperature'&&(sa.n<0n||tb.n<0n))return out('ENGINEERING_RANGE_HOLD','Temperature below absolute zero');
 if(['density','length','geometry','weight'].includes(A.family)&&(sa.n<0n||tb.n<0n))return out('ENGINEERING_RANGE_HOLD','Negative physical quantity');
 if(A.family==='material')return out('ENGINEERING_AUTHORITY_REVIEW','Material code requires a verified common catalogue');
 // Geometry, insulation/corrosion and weight have coupled dependencies; no blind scalar copy.
 const basisA=metadata(a).units.pressureBasis,basisB=metadata(b).units.pressureBasis;
 if(A.family==='pressure'&&(basisA==='ABSOLUTE'&&sa.n<0n||basisB==='ABSOLUTE'&&tb.n<0n))return out('ENGINEERING_RANGE_HOLD','Negative absolute pressure');
 if(A.family==='pressure'&&(!['GAUGE','ABSOLUTE'].includes(basisA)||basisA!==basisB))return out('PRESSURE_BASIS_UNASSESSED','Gauge/absolute pressure basis missing or differs; no physical equivalence or transfer asserted');
 const allowed=['temperature','pressure','density'].includes(A.family)&&(A.family!=='pressure'||(['GAUGE','ABSOLUTE'].includes(basisA)&&basisA===basisB));
 const author=(d,o)=>authoredObject(d,o)&&d.canonicalModel&&/^(?:authored|synthetic)/i.test(metadata(d).header?.axes?.source?.format??'');
 const sole=(la,desc)=>la.count===1&&desc.lane==='derived/engineeringAttributes';
 const writable=allowed&&x.semantic==='PIPE'&&y.semantic==='PIPE'&&uniqueCanonicalObject(a,x)&&uniqueCanonicalObject(b,y)&&author(a,x)&&author(b,y)&&sole(la,A)&&sole(lb,B)&&s.type==='number'&&t.type==='number'&&String(ua).toUpperCase()===String(ub).toUpperCase()&&!a.duplicateObjectIds.has(JSON.stringify([x.collection,x.id]))&&!b.duplicateObjectIds.has(JSON.stringify([y.collection,y.id]));
 if(allowed&&(!author(a,x)||!author(b,y)))return out('ENGINEERING_AUTHORITY_REVIEW','Affected object or its owned graph has unresolved/native provenance or lacks authored authority');
 if(eq(sa,tb))return out('ENGINEERING_EQUIVALENT_REVIEW','Exact canonical physical values coincide; no write needed');
 return writable?out('AUTHORED_PROCESS_COPY_REVIEW','Sole authored derived process lane, explicit same units, exact lexical copy; review-only UXML'):out('ENGINEERING_DIFFERENCE_REVIEW','Exact canonical difference; source, coupled or mixed-unit writes not qualified');
}
