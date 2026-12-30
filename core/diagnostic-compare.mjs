import {inspectNativeProfile,shaText} from './native-profile.mjs';
// For unpromoted / incomplete files only: source inspection, never physical mapping.
export async function diagnosticCompare(a,b){
 const side=async text=>{
  const n=inspectNativeProfile(text);
  return {sha:await shaText(text),bytes:new TextEncoder().encode(text).length,profile:n.profile??null,nativeStatus:n.ok?'PARSED':'WARNING',geometryStatus:n.geometryOk?'ASSESSABLE':'NOT_EVALUATED',observedElements:n.elements?.length??null,observedNodes:n.nodes?.length??null,ownerRecords:n.owners?.length??null,problems:n.problems??[]};
 };
 const [source,target]=await Promise.all([side(a),side(b)]);
 return {method:'SOURCE_DIAGNOSTIC_ONLY',sourceSha:source.sha,targetSha:target.sha,source,target,identicalBytes:source.sha===target.sha,status:'REVIEW_ONLY',write_authority:'NONE',warning:'Raw source and native admission diagnostics only. No physical node match, transferable property, engineering equivalence or solver acceptance inferred.'};
}
