// Stable identity of the active inputs; inactive controls cannot change matching.
// Preserve exact ordered paths, tolerance spelling and explicit transforms.
export function dynamicRecipeKey(recipe){
 const side=s=>recipe.mode==='string'
  ?[s?.paths,s?.separator,s?.pattern,s?.group,Boolean(s?.trim),Boolean(s?.ignoreCase)]
  :[s?.paths,s?.unit];
 return JSON.stringify([recipe.mode,side(recipe.A),side(recipe.B),recipe.mode==='string'?null:recipe.tolerance]);
}
