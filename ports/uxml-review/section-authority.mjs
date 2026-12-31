// Reviewed section comparison: explicit millimetre-suffixed dimensions only.
// Compare exact decimal tokens, never rounded binary values across authority lanes.
export function decimalWitness(field){
 if(!field||!['number','string'].includes(field.type))return null;
 const text=field.type==='number'?field.lexeme:field.value;
 const m=String(text).match(/^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/);
 if(!m||m[2].length+(m[3]?.length??0)>128)return null;
 let power=Number(m[4]??0)-(m[3]?.length??0);
 if(!Number.isInteger(power)||Math.abs(power)>512||!Number.isFinite(Number(text)))return null;
 let n=BigInt(m[2]+(m[3]??''));if(m[1]==='-')n=-n;
 if(n===0n)return {key:'0',positive:false,value:0};
 while(n%10n===0n){n/=10n;power++}
 return {key:n.toString()+'e'+power,positive:n>0n,value:Number(text)};
}
const unitsCache=new WeakMap();
export function sectionAuthority(doc,o){
 if(!unitsCache.has(doc))unitsCache.set(doc,[...doc.objects.values()].find(x=>x.collection==='Units')?.value??{});
 const units=unitsCache.get(doc),reasons=[],fields={};
 // Explicit odMm/wallThicknessMm carry millimetre units. A contradictory
 // document declaration is not silently converted or ignored.
 if((units.bore!==undefined&&units.bore!=='MM')||(units.length!==undefined&&units.length!=='MM'))reasons.push('Section unit declaration contradicts MM field suffix');
 if(Object.hasOwn(o.value.rawAttributes??{},'CATALOGUE-FIELD-SOURCES'))reasons.push('Catalogue authority needs explicit reconciliation');
 for(const key of ['odMm','wallThicknessMm']){
  const base='/derived/engineeringGeometry/'+key,entry=o.fields.get(base),q=decimalWitness(entry),lanes=[];
  for(const prefix of ['/rawAttributes/','/normalized/','/derived/engineeringAttributes/','/derived/engineeringGeometry/']){
   const path=prefix+key,f=o.fields.get(path);if(!f)continue;
   const v=decimalWitness(f);lanes.push({path,token:f.lexeme});
   if(!v||!v.positive||!q||v.key!==q.key||prefix==='/normalized/')reasons.push('Conflicting or unqualified '+key+' authority: '+path);
  }
  if(!q||!q.positive||!(q.value>0))reasons.push('Missing or nonpositive explicit '+key);
  fields[key]={value:q?.value??null,exact:q?.key??null,lanes};
 }
 const od=fields.odMm.value,wt=fields.wallThicknessMm.value;
 if(!(typeof od==='number'&&typeof wt==='number'&&wt*2<od))reasons.push('Incoherent pipe OD/wall');
 return {ok:!reasons.length,odMm:od,wtMm:wt,fields,reasons};
}
