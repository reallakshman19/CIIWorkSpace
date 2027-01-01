// Session-only review state. Document replacement clears all rule scopes;
// changing recipes does not silently restore a previously rejected candidate.
import {dynamicRecipeKey} from './dynamic-recipe.mjs';
const defaults=()=>({mode:'string',tolerance:'100',A:{paths:[],separator:'-',pattern:'',group:1,trim:true,ignoreCase:false,unit:'mm'},B:{paths:[],separator:'-',pattern:'',group:1,trim:true,ignoreCase:false,unit:'mm'}});
export function dynamicState(state,rule){
 if(!state.dynamicRules)state.dynamicRules=new Map();
 if(!state.dynamicRules.has(rule.id))state.dynamicRules.set(rule.id,{recipe:defaults(),result:null,selection:new Set(),exclusions:new Map(),page:0,open:false,epoch:0,busy:false});
 return state.dynamicRules.get(rule.id);
}
function cancelDynamic(d){d.epoch++;d.cancel?.();d.busy=false;}
export function dynamicReset(state){
 for(const d of state.dynamicRules?.values()??[])cancelDynamic(d);
 state.dynamicRules=new Map();
}
export function resetDynamic(d,recipe=d.recipe){
 cancelDynamic(d);d.recipe=recipe;d.result=null;d.selection.clear();d.page=0;d.error='';d.open=true;
}
function exclusions(d){
 const key=dynamicRecipeKey(d.recipe);
 if(!d.exclusions.has(key))d.exclusions.set(key,new Set());
 return d.exclusions.get(key);
}
export function setDynamicExcluded(d,key,excluded){
 // A rejection or restoration supersedes any unfinished approval for the old selection.
 if(d.busy)cancelDynamic(d);
 const rejected=exclusions(d);
 if(excluded)rejected.add(key);else rejected.delete(key);
 d.selection.delete(key);
}
export function clearDynamicSelection(d){if(d.busy)cancelDynamic(d);d.selection.clear();}
function occupied(row,usedA,usedB){
 const base=row.baseStatus??row.status;if(row.hitCount!==1)return base;
 const target=row.hits[0].target;
 return usedA.get(row.source)===target&&usedB.get(target)===row.source?'ALREADY_CONFIRMED':usedA.has(row.source)||usedB.has(target)?'EXISTING_MAPPING_CONFLICT':base;
}
export function dynamicVisible(state,rule){
 const d=dynamicState(state,rule);if(!d.result||d.result.recipeKey!==dynamicRecipeKey(d.recipe))return [];
 const rejected=exclusions(d),usedA=new Map(state.pairs.map(p=>[p.source,p.target])),usedB=new Map(state.pairs.map(p=>[p.target,p.source]));
 return d.result.rows.map(r=>({...r,status:rejected.has(r.source)?'USER_EXCLUDED':occupied(r,usedA,usedB)}));
}
export function dynamicSelection(state,rule,keys){
 const available=new Map(dynamicVisible(state,rule).filter(r=>r.status==='CANDIDATE_REVIEW').map(r=>[r.source,r.hits[0].target]));
 if(keys.some(k=>!available.has(k))||new Set(keys).size!==keys.length)throw Error('Selection changed; review the current candidates');
 return keys.map(source=>({source,target:available.get(source)}));
}
export function selectDynamicCandidates(state,rule,highOnly=false){
 const d=dynamicState(state,rule);
 d.selection=new Set(dynamicVisible(state,rule).filter(r=>r.status==='CANDIDATE_REVIEW'&&(!highOnly||r.hits[0].highConfidence)).map(r=>r.source));
}
