import {scopeOf} from './review-contract.mjs';
const has=(o,k)=>Object.hasOwn(o,k);
const missing=v=>v===null||v===undefined||typeof v==='string'&&v.trim()==='';
const positive=v=>!missing(v)&&Number.isFinite(Number(v))&&Number(v)>0;
const defaults=Object.freeze({'prepare:A':1.5,'prepare:B':1.5,'xml-builder':1.5,pipeline:5});
export function createScopedProfile(scope,overrides={}){
 scopeOf(scope);if(!overrides||typeof overrides!=='object'||Array.isArray(overrides))throw Error('Invalid profile overrides');
 const applicable=has(defaults,scope);
 for(const key of Object.keys(overrides))if(key!=='bendRadiusD'||!applicable)throw Error('Setting '+key+' not applicable to '+scope);
 const value=has(overrides,'bendRadiusD')?overrides.bendRadiusD:defaults[scope];
 if(applicable&&(!positive(value)||Number(value)>1000))throw Error('Bend radius multiplier must be >0 and <=1000 D');
 return Object.freeze({schema:'CIIWorkSpace.ScopedProfile/1',scope,bendRadiusD:applicable?Number(value):null,source:applicable?(has(overrides,'bendRadiusD')?'TAB_OVERRIDE':'OWNER_PROFILE_DEFAULT'):'NOT_APPLICABLE'});
}
export function validateScopedProfile(scope,profile){
 if(!profile)return createScopedProfile(scope);
 if(profile.scope!==scope||profile.schema!=='CIIWorkSpace.ScopedProfile/1')throw Error('Profile belongs to another tab/document');
 const candidate=createScopedProfile(scope,profile.source==='TAB_OVERRIDE'?{bendRadiusD:profile.bendRadiusD}:{});
 if(candidate.bendRadiusD!==profile.bendRadiusD||candidate.source!==profile.source)throw Error('Invalid scoped profile');
 return candidate;
}
export const profileKey=profile=>JSON.stringify([profile.schema,profile.scope,profile.bendRadiusD,profile.source]);
export function radiusProposal(profile,{sourceRadiusMm,odMm,sourceRadiusD,explicitMissing=false}={}){
 validateScopedProfile(profile.scope,profile);
 if(positive(sourceRadiusMm)||positive(sourceRadiusD))return {status:'SOURCE_RETAINED',sourceRadiusMm:positive(sourceRadiusMm)?Number(sourceRadiusMm):null,sourceRadiusD:positive(sourceRadiusD)?Number(sourceRadiusD):null};
 if(profile.bendRadiusD===null)return {status:'NOT_APPLICABLE'};
 if(!explicitMissing&&(!missing(sourceRadiusMm)||!missing(sourceRadiusD)))return {status:'INVALID_SOURCE_REVIEW',warning:'Source radius is explicitly invalid; retained, not overwritten.'};
 if(!positive(odMm))return {status:'UNKNOWN_OD',warning:'Outside diameter missing; no radius inferred.'};
 return {status:'PROPOSAL_ONLY',radiusD:profile.bendRadiusD,radiusMm:Number(odMm)*profile.bendRadiusD,diameterBasis:'EXPLICIT_OD',origin:profile.source,warning:'Configured review radius '+profile.bendRadiusD+'D × explicit OD; not source-measured or catalogued.'};
}
// Use the already-supported normal metallic field; do not choose a fitting
// policy, GRE/B31.4 law, OD, governing code, or absolute radius on the user's behalf.
export function pipelineRadiusSettings(values={},profile,extra={}){
 const selected=validateScopedProfile('pipeline',profile),resolved={...values},issues=[];
 if(values.profileId==='normal-metallic'&&String(values.normalFittingPolicyId??'').trim()&&missing(values.normalRadiusD)&&missing(values.normalRadiusMm)&&positive(values.outsideDiameterMm)&&!extra.normalPolicies){
  resolved.normalRadiusD=selected.bendRadiusD;
  issues.push({code:'PIPELINE_PROFILE_RADIUS_DEFAULT',severity:'WARNING',message:'No normal bend radius supplied. Using configured '+selected.bendRadiusD+'D (explicit OD basis) for review; not independently verified.',profileKey:profileKey(selected),field:'normalRadiusD',value:selected.bendRadiusD,origin:selected.source});
 }
 return {values:resolved,profile:selected,issues};
}
// CII Prepare only: native BEND owner first value is intentionally preserved.
// Sentinel/zero are candidates for review; no authoring of BEND raw fields here.
export function nativeBendProposals(native,profile){
 if(!profile.scope.startsWith('prepare:'))throw Error('Native bend proposals require a Prepare side');
 validateScopedProfile(profile.scope,profile);
 if(!native?.ok||!native?.engineeringUnits?.diameter?.verified||!native?.engineeringUnits?.length?.verified)return [];
 const byEl=new Map(native.elements.map(e=>[e.index,e]));
 return native.owners.filter(o=>o.family==='BEND').flatMap(o=>{
  const e=byEl.get(o.element),v=String(o.rawRows?.[0]??'').trim().split(/\s+/)[0];
  const raw=v===''?null:Number(v.replace(/[dD]/g,'E'));
  if(!e||positive(raw))return [];
  const r=radiusProposal(profile,{sourceRadiusMm:raw,odMm:e.od,explicitMissing:raw===null||raw===0||Math.abs(raw+1.0101)<1e-4});
  return [{...r,element:o.element,node:e.to,pointer:o.pointer,section:'BEND',rawRadius:raw,rawRows:o.rawRows}];
 });
}
