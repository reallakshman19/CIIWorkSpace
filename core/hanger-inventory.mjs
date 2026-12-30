// Pinned dual-layout inventory and native primary payload structure from
// cii2019_section_rules.py / native MISCEL_1. Record data remain raw review:
// catalogue spring selection, CNode, free flags and load theory not inferred.
const nums=s=>(String(s).match(/[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[EeDd][+-]?\d+)?/g)||[]).map(x=>Number(x.replace(/[dD]/g,'E')));
function packed(rows,count){const out=[];for(const r of rows){if(!/^(?:\s*[+-]?\d+)+\s*$/.test(r))return null;out.push(...r.trim().split(/\s+/).map(Number))}if(out.length<count||out.slice(count).some(v=>v!==0)||!out.every(Number.isSafeInteger))return null;return out.slice(0,count)}
export function hangerInventory(model){const m=model.miscState;if(!m)return {authority:'UNASSESSED',records:[],reason:'No native misc section'};const h=m.hangerCount,prefix=Math.ceil(m.materialCount/6)+m.nozzleCount*4,rows=m.rows,execution=rows.slice(-4),rawNozzles=rows.slice(Math.ceil(m.materialCount/6),prefix),physical=new Set(model.nodes.map(x=>x.id));
 if(!h)return {authority:rows.length===prefix+4?'DECLARED_NONE':'UNASSESSED',records:[],declared:h,execution,rawNozzles,reason:rows.length===prefix+4?null:'Zero hanger count but unexplained MISCEL_1 tail'};
 const count=Math.ceil(h/6),a=packed(rows.slice(prefix+2,prefix+2+count),h),b=packed(rows.slice(prefix,prefix+count),h),valid=x=>x&&x.every(n=>n>0&&physical.has(String(n)));
 if(valid(a)&&valid(b)&&JSON.stringify(a)!==JSON.stringify(b))return {authority:'UNASSESSED',records:[],declared:h,execution,rawNozzles,reason:'Competing hanger node layouts'};
 const nodeList=valid(a)?a:valid(b)?b:null;if(!nodeList)return {authority:'UNASSESSED',records:[],declared:h,execution,rawNozzles,reason:'Hanger nodes unresolved'};
 if(!valid(a)||rows.length!==prefix+2+5*count+5*h+4)return {authority:'NODE_PRESENCE_ONLY',records:nodeList.map((id,i)=>({node:String(id),slot:i+1,rawOnly:true})),declared:h,execution,rawNozzles,reason:'Native hanger payload layout not exact; only node inventory reviewed'};
 const start=prefix+2+count,header=rows.slice(prefix,prefix+2),dat=rows.slice(start,start+2*h),tags=rows.slice(start+2*h,start+4*h),free=rows.slice(start+4*h,start+5*h),arrays={};for(const [k,name]of ['IHGRNUM','IHGRTABLE','IHGRSHORT','IHGRCN'].entries()){const q=packed(rows.slice(start+5*h+k*count,start+5*h+(k+1)*count),h);if(!q)return {authority:'NODE_PRESENCE_ONLY',records:nodeList.map((id,i)=>({node:String(id),slot:i+1,rawOnly:true})),declared:h,execution,rawNozzles,reason:'Hanger packed auxiliary array unresolved'};arrays[name]=q}
 const records=nodeList.map((id,i)=>({node:String(id),slot:i+1,rawOnly:true,hgrdat:dat.slice(2*i,2*i+2).map(nums),tagGuid:tags.slice(2*i,2*i+2).map(x=>x.trim()),ihgrFree:free[i]?.trim(),ihgrNum:arrays.IHGRNUM[i],ihgrTable:arrays.IHGRTABLE[i],ihgrShort:arrays.IHGRSHORT[i],cnode:arrays.IHGRCN[i]>0?String(arrays.IHGRCN[i]):null}));
 return {authority:'NATIVE_RAW_HANGER_RECORD_REVIEW',declared:h,records,header,execution,rawNozzles,reason:null};
}
