import {newViews,geometryScene,projectScene,viewport,inside,clipSegment,zoomAt} from './geometry-model.mjs';
const sides=['A','B'],H=430,DETAIL=800,OVERLAY=240;
const color={A:'#38bdf8',B:'#f59e0b'};
const candidateColor=p=>p.dynamic?(p.ambiguous?'#f59e0b':'#a78bfa'):'#94a3b8';
const linkLabel=p=>p.dotted?(p.dynamic?(p.ambiguous?'Review ambiguous dynamic candidate':'Review dynamic candidate'):'Confirm candidate'):'Remove confirmed pair';
const svgNS='http://www.w3.org/2000/svg';

export function mountGeometry(root,{state,rule,links,connect,handleLink}){
 const container=root.querySelector('.ux-geometry'),svg=container.querySelector('svg'),raster=container.querySelector('canvas'),ctx=raster.getContext('2d');
 const status=root.querySelector('[data-id="geometryStatus"]'),camera=state.camera;
 const paired={A:new Set(),B:new Set()};
 for(const p of state.pairs){paired.A.add(p.source);paired.B.add(p.target)}
 const scenes=Object.fromEntries(sides.map(s=>[s,geometryScene(state.docs[s],state.docs[s].types.get(s==='A'?rule.source:rule.target).objects,state.filter[s],paired[s])]));
 const dense=sides.some(s=>scenes[s].points.length>DETAIL||scenes[s].segments.length>DETAIL)||links.length>DETAIL;
 let projected={},transforms={},frame=0,raf=0,pending=null,gesture=null,viewWidth=0;
 let visible={A:[],B:[]},ambiguousNotice='';
 function reproject(){for(const s of sides)projected[s]=projectScene(scenes[s],camera)}
 function node(tag,attrs,parent=svg){const el=document.createElementNS(svgNS,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);parent.append(el);return el}
 function line(a,b,attrs){return node('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],...attrs})}
 function schedule(){if(!raf)raf=requestAnimationFrame(()=>{raf=0;draw()})}
 function point(p,s,q){
  const e=node('circle',{cx:q[0],cy:q[1],r:dense?4:5,fill:pending?.side===s&&pending.key===p.key?'#fff':color[s],stroke:'var(--panel)','stroke-width':1,tabindex:0,role:'button','aria-label':s+' '+p.id,'data-side':s,'data-key':p.key});
  node('title',{},e).textContent=p.id;
  e.onkeydown=ev=>{if(ev.key==='Enter'||ev.code==='Space'){ev.preventDefault();choose(s,p.key)}};
 }
 function linkEndpoints(p){const a=transforms.A.at(p.source),b=transforms.B.at(p.target);if(!a||!b)return null;
  // Offscreen endpoints terminate at the real panel boundary, not an invented object.
  const clip=(q,t)=>{const box=t.bounds;if(inside(q,box))return q;const center=[(box[0]+box[2])/2,H/2];return clipSegment(center,q,box)?.[1]??center};
  return [clip(a,transforms.A),clip(b,transforms.B)];
 }
 function interactiveLink(p,x,y){const e=line(x,y,{stroke:p.dotted?candidateColor(p):'#14b8a6','stroke-width':2,'stroke-dasharray':p.dotted?'5 5':'none','pointer-events':'stroke',tabindex:0,role:'button','aria-label':linkLabel(p)});
  e.onclick=()=>handleLink(p,false);e.onkeydown=ev=>{if(ev.key==='Enter'||ev.key==='Delete'){ev.preventDefault();handleLink(p,ev.key==='Delete')}}}
 function draw(){
  if(!container.isConnected)return;
  const start=performance.now(),w=container.clientWidth;if(w<2)return;viewWidth=w;
  const dpr=devicePixelRatio||1;svg.setAttribute('viewBox','0 0 '+w+' '+H);svg.replaceChildren();
  if(raster.width!==Math.round(w*dpr)||raster.height!==Math.round(H*dpr)){raster.width=Math.round(w*dpr);raster.height=Math.round(H*dpr)}
  raster.hidden=!dense;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,H);
  let total=0,segments=0,overlay=0,visibleCount=0,linkCount=0,linkOverlay=0;
  for(const [i,s] of sides.entries()){
   const scene=scenes[s],t=transforms[s]=viewport(projected[s],state.views[s],i,w,H),b=t.bounds;
   total+=scene.points.length;node('rect',{x:b[0],y:0,width:w/2,height:H,fill:'none',stroke:'var(--border)'});
   ctx.save();ctx.beginPath();ctx.rect(b[0],0,w/2,H);ctx.clip();ctx.strokeStyle=s==='A'?'#258bc0':'#c87a37';ctx.globalAlpha=.55;ctx.lineWidth=2;
   if(dense)ctx.beginPath();
   for(const [a,z] of scene.segments){const clipped=clipSegment(t.at(a),t.at(z),b);if(!clipped)continue;segments++;
    if(dense){ctx.moveTo(...clipped[0]);ctx.lineTo(...clipped[1])}
    else line(...clipped,{stroke:ctx.strokeStyle,'stroke-width':2,opacity:.55});
   }
   if(dense)ctx.stroke();ctx.globalAlpha=1;ctx.fillStyle=color[s];
   const items=[];for(const p of scene.points){const q=t.at(p.key);if(!inside(q,b))continue;visibleCount++;
    if(dense){ctx.fillRect(q[0]-1,q[1]-1,2,2)}
    if(p.selectable)items.push({p,q});
   }visible[s]=items;
   const detail=dense?items.filter(({p})=>p.priority||pending?.key===p.key).slice(0,OVERLAY):items;
   if(dense&&detail.length<OVERLAY){const used=new Set(detail.map(({p})=>p.key));for(const item of items){if(!used.has(item.p.key))detail.push(item);if(detail.length===OVERLAY)break}}
   for(const {p,q} of detail){point(p,s,q);overlay++}
   ctx.restore();
  }
  // Dense candidate/confirmed connectors remain plotted; the bounded SVG overlay is for keyboard focus.
  for(const p of links){const endpoints=linkEndpoints(p);if(!endpoints)continue;const [x,y]=endpoints;linkCount++;
   if(dense){ctx.strokeStyle=p.dotted?candidateColor(p):'#14b8a6';ctx.lineWidth=1;ctx.setLineDash(p.dotted?[5,5]:[]);ctx.beginPath();ctx.moveTo(...x);ctx.lineTo(...y);ctx.stroke()}
   if(!dense||linkOverlay<OVERLAY){interactiveLink(p,x,y);linkOverlay++}
  }
  Object.assign(svg.dataset,{mode:dense?'canvas':'svg',totalPoints:String(total),visiblePoints:String(visibleCount),segments:String(segments),pointOverlay:String(overlay),links:String(linkCount),linkOverlay:String(linkOverlay),frame:String(++frame),frameMs:String(performance.now()-start)});
  status.textContent=ambiguousNotice||visibleCount+' / '+total+' visible spatial objects · '+segments+' visible segments · '+linkCount+' connectors'+(dense?' · '+overlay+' keyboard-focus points; click any unambiguous plotted point or use exact ID / ledger.':'');
 }
 function choose(s,key){ambiguousNotice='';if(!pending||pending.side===s){pending={side:s,key};schedule();return}const a=s==='A'?key:pending.key,b=s==='B'?key:pending.key;pending=null;connect(a,b)}
 function local(e){const r=svg.getBoundingClientRect();return [(e.clientX-r.left)*viewWidth/r.width,(e.clientY-r.top)*H/r.height]}
 function side(q){return q[0]<viewWidth/2?'A':'B'}
 function hit(q,s){const hits=visible[s].filter(({q:p})=>Math.hypot(p[0]-q[0],p[1]-q[1])<=6);if(hits.length>1){ambiguousNotice='Overlapping plotted points: zoom or choose the exact object ID. No pair inferred.';schedule();return null}return hits[0]?.p.key??null}
 svg.addEventListener('pointerdown',e=>{
  if(e.target.tagName==='line'&&e.target.getAttribute('role')==='button')return;
  const q=local(e),s=side(q),key=e.target.dataset?.key;
  gesture={s,q,initial:q,key:key||null,orbit:camera.projection==='orbit'&&(e.shiftKey||e.button===2),pointer:e.pointerId};svg.setPointerCapture(e.pointerId);
 });
 svg.addEventListener('pointermove',e=>{
  if(!gesture||gesture.key&&!gesture.orbit)return;const q=local(e),dx=q[0]-gesture.q[0],dy=q[1]-gesture.q[1];gesture.q=q;
  if(gesture.orbit){camera.yaw=(camera.yaw+dx*.4)%360;camera.pitch=Math.max(-89,Math.min(89,camera.pitch+dy*.4));reproject();syncCamera()}
  else{const v=state.views[gesture.s];v.x+=dx;v.y+=dy}schedule();
 });
 svg.addEventListener('pointerup',e=>{
  if(!gesture)return;const g=gesture;gesture=null;if(svg.hasPointerCapture(e.pointerId))svg.releasePointerCapture(e.pointerId);
  const q=local(e),s=side(q),moved=Math.hypot(q[0]-g.initial[0],q[1]-g.initial[1])>=5;if(g.orbit)return;
  if(g.key&&moved&&s!==g.s){const key=dense?hit(q,s):document.elementFromPoint(e.clientX,e.clientY)?.dataset?.key;if(key){pending={side:g.s,key:g.key};choose(s,key)}}
  else if(!moved){const key=dense?hit(q,s):g.key;if(key)choose(s,key)}
 });
 svg.addEventListener('pointercancel',()=>gesture=null);
 svg.addEventListener('keydown',e=>{if(e.key==='Escape'){pending=null;gesture=null;ambiguousNotice='';schedule()}});
 svg.addEventListener('contextmenu',e=>{if(camera.projection==='orbit')e.preventDefault()});
 svg.addEventListener('wheel',e=>{e.preventDefault();const q=local(e),s=side(q);zoomAt(state.views[s],s==='A'?0:1,viewWidth,H,q,e.deltaY);schedule()},{passive:false});
 const el=id=>root.querySelector('[data-id="'+id+'"]');
 function syncCamera(){el('projection').value=camera.projection;el('yaw').value=camera.yaw;el('pitch').value=camera.pitch;el('yaw').disabled=el('pitch').disabled=camera.projection!=='orbit'}
 el('projection').onchange=e=>{camera.projection=e.target.value;reproject();syncCamera();schedule()};
 for(const axis of ['yaw','pitch'])el(axis).oninput=e=>{camera[axis]=Number(e.target.value);reproject();schedule()};
 el('fit').onclick=()=>{state.views=newViews();ambiguousNotice='';schedule()};
 const obs=new ResizeObserver(schedule);obs.observe(container);root._uxCleanup=()=>{obs.disconnect();if(raf)cancelAnimationFrame(raf)};
 syncCamera();reproject();draw();
}
