import policy from './provenance-policy.json' with {type:'json'};
// Explicit fixed union of Unicode White_Space, historical Python strip controls
// and ECMAScript BOM. XML 1.0 parsing still rejects invalid XML characters.
// Do not use runtime-dependent trim/\s/lowercase on provenance marker values.
const spaces=new Set(policy.whitespaceCodePoints);
export const provenancePolicy=Object.freeze({...policy,whitespaceCodePoints:Object.freeze([...policy.whitespaceCodePoints]),markers:Object.freeze({...policy.markers})});
export const asciiLower=value=>String(value??'').replace(/[A-Z]/g,c=>String.fromCharCode(c.charCodeAt(0)+32));
export function normalizeProvenance(value){
 let result='',pending=false;
 for(const c of String(value??'')){
   if(spaces.has(c.codePointAt(0))){if(result)pending=true;continue;}
   if(pending){result+=' ';pending=false;}
   result+=asciiLower(c);
 }
 return result;
}
export const markerName=name=>Object.hasOwn(provenancePolicy.markers,name);
export const knownMarker=(name,value)=>markerName(name)&&normalizeProvenance(value)===provenancePolicy.markers[name];
