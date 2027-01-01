// Display-only projections. Physical coordinates, mapping keys and registration never change here.
export const newViews=()=>({A:{x:0,y:0,z:1},B:{x:0,y:0,z:1}});
export const projections=['oblique','XY','XZ','YZ','orbit'];
export function project(p,{projection='oblique',yaw=35,pitch=25}={}){
 const [x,y,z]=p;
 if(projection==='XY')return [x,-y];
 if(projection==='XZ')return [x,-z];
 if(projection==='YZ')return [y,-z];
 if(projection!=='orbit')return [x-.65*z,-.75*y+.45*x+.45*z];
 const a=yaw*Math.PI/180,b=pitch*Math.PI/180,u=Math.cos(a)*x-Math.sin(a)*y,v=Math.sin(a)*x+Math.cos(a)*y;
 return [u,-Math.sin(b)*v-Math.cos(b)*z];
}
// Exact composite keys and display IDs precede substring search. If they collide, retain both for explicit choice.
export function filteredObjectKeys(doc,keys,filter){
 const query=String(filter??'').trim(),needle=query.toLowerCase(),all=[...keys];
 if(!needle)return all;
 const exact=all.filter(k=>String(k)===query||String(doc.objects.get(k)?.id??k).toLowerCase()===needle);if(exact.length)return exact;
 return all.filter(k=>String(doc.objects.get(k)?.id??k).toLowerCase().includes(needle)||String(k).toLowerCase()===needle);
}
export function geometryScene(doc,keys,filter,paired){
 const selected=new Set(filteredObjectKeys(doc,keys,filter)),needle=String(filter??'').trim().toLowerCase(),points=[],anchors=new Map(),duplicates=new Set(),segments=[];
 for(const o of doc.objects.values()){
  if(!Array.isArray(o.xyz)||o.xyz.length!==3||!o.xyz.every(Number.isFinite))continue;
  const item={key:o.key,id:o.id,xyz:o.xyz,selectable:selected.has(o.key),paired:paired.has(o.key),priority:paired.has(o.key)||!!needle&&(String(o.id).toLowerCase()===needle||String(o.key).toLowerCase()===needle)};
  points.push(item);
  if(o.collection==='Anchors'){if(anchors.has(o.id))duplicates.add(o.id);else anchors.set(o.id,item)}
 }
 for(const id of duplicates)anchors.delete(id);
 for(const o of doc.objects.values()){const a=anchors.get(o.value.startAnchorId),b=anchors.get(o.value.endAnchorId);if(a&&b)segments.push([a.key,b.key])}
 return {points,segments};
}
export function projectScene(scene,camera){
 const byKey=new Map(),lo=[Infinity,Infinity],hi=[-Infinity,-Infinity];
 for(const p of scene.points){const q=project(p.xyz,camera);byKey.set(p.key,q);for(let i=0;i<2;i++){lo[i]=Math.min(lo[i],q[i]);hi[i]=Math.max(hi[i],q[i])}}
 return {byKey,center:scene.points.length?lo.map((v,i)=>(v+hi[i])/2):[0,0],span:scene.points.length?lo.map((v,i)=>Math.max(1,hi[i]-v)):[1,1]};
}
export function viewport(projected,view,index,width,height){
 const W=width/2,margin=Math.min(30,W/5,height/5),base=Math.min((W-2*margin)/projected.span[0],(height-2*margin)/projected.span[1]),scale=base*view.z;
 const bounds=[index*W,0,(index+1)*W,height],cx=index*W+W/2+view.x,cy=height/2+view.y;
 return {bounds,scale,center:[cx,cy],at(key){const p=projected.byKey.get(key);return p?[cx+(p[0]-projected.center[0])*scale,cy+(p[1]-projected.center[1])*scale]:null}};
}
export const inside=(p,b)=>p[0]>=b[0]&&p[0]<=b[2]&&p[1]>=b[1]&&p[1]<=b[3];
// Same hit rule for sparse SVG, dense overlay, and all raster-only points. No DOM-order authority.
export function resolveSpatialHit(items,q,bounds,radius=6){
 if(!bounds||!inside(q,bounds))return {kind:'outside'};
 let key=null;
 for(const {p,q:at} of items){
  if(Math.hypot(at[0]-q[0],at[1]-q[1])>radius)continue;
  if(key!==null&&key!==p.key)return {kind:'ambiguous'};
  key=p.key;
 }
 return key===null?{kind:'empty'}:{kind:'unique',key};
}
export const ownsPointer=(gesture,event)=>!!gesture&&gesture.pointer===event.pointerId;
// Only the exact start key may be selected by a stationary click. A cross-panel drag
// requires unique identities at both ends; empty-space motion can only navigate.
export function gestureSelection(g,q,s,hit){
 if(!g?.key||g.orbit||hit.kind!=='unique')return null;
 const moved=Math.hypot(q[0]-g.initial[0],q[1]-g.initial[1])>=5;
 if(moved&&s!==g.s)return {from:g.key,fromSide:g.s,key:hit.key,side:s};
 if(!moved&&s===g.s&&hit.key===g.key)return {key:g.key,side:s};
 return null;
}
// Liang–Barsky: preserve actual direction and never invent a segment along a viewport edge.
export function segmentVisible(a,b,box){
 if(inside(a,box)&&inside(b,box))return true;
 if(Math.max(a[0],b[0])<box[0]||Math.min(a[0],b[0])>box[2]||Math.max(a[1],b[1])<box[1]||Math.min(a[1],b[1])>box[3])return false;
 return !!clipSegment(a,b,box);
}
export function clipSegment(a,b,box){
 let lo=0,hi=1;const dx=b[0]-a[0],dy=b[1]-a[1];
 for(const [p,q] of [[-dx,a[0]-box[0]],[dx,box[2]-a[0]],[-dy,a[1]-box[1]],[dy,box[3]-a[1]]]){
  if(p===0){if(q<0)return null;continue}const t=q/p;if(p<0)lo=Math.max(lo,t);else hi=Math.min(hi,t);if(lo>hi)return null;
 }
 return [[a[0]+lo*dx,a[1]+lo*dy],[a[0]+hi*dx,a[1]+hi*dy]];
}
export function zoomAt(view,index,width,height,point,delta){
 const z=Math.max(.1,Math.min(100,view.z*Math.exp(-delta*.0015))),ratio=z/view.z,cx=(index+.5)*width/2,cy=height/2;
 view.x=point[0]-cx-(point[0]-cx-view.x)*ratio;
 view.y=point[1]-cy-(point[1]-cy-view.y)*ratio;view.z=z;
}
