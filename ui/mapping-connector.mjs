// Method C screen-space review links. Never changes physical scene or source bytes.
const HIT_RADIUS = 11;
export function nodeAt(canvas, clientX, clientY, preferred) {
  const rect = canvas.canvas.getBoundingClientRect();
  const x = clientX - rect.left, y = clientY - rect.top;
  if (x < 0 || y < 0 || x > rect.width || y > rect.height) return {point:null};
  const candidates = canvas.points.filter(p => (canvas.showNodes || p.node === preferred) &&
    p.xy[0] >= 0 && p.xy[0] <= rect.width && p.xy[1] >= 0 && p.xy[1] <= rect.height && Math.hypot(p.xy[0]-x,p.xy[1]-y) < HIT_RADIUS);
  const chosen = candidates.find(p => p.node === preferred);
  return {point: chosen ?? (candidates.length === 1 ? candidates[0] : null), ambiguous: !chosen && candidates.length > 1};
}
// Keep every real mapped endpoint represented when zoom/pan pushes it out of
// the canvas. The edge marker is a visual continuation, never a physical hit.
export function projectedEndpoint(xy,rect,splitRect,inset=7){
  const [x,y]=xy??[];
  if(!Number.isFinite(x)||!Number.isFinite(y)||rect.width<=0||rect.height<=0)return null;
  const visible=x>=0&&x<=rect.width&&y>=0&&y<=rect.height;
  let px=x,py=y;
  if(!visible){
    const cx=rect.width/2,cy=rect.height/2,dx=x-cx,dy=y-cy;
    const hx=Math.max(0,cx-inset),hy=Math.max(0,cy-inset);
    const t=Math.min(dx?hx/Math.abs(dx):Infinity,dy?hy/Math.abs(dy):Infinity,1);
    px=cx+dx*t;py=cy+dy*t;
  }
  return {xy:[rect.left-splitRect.left+px,rect.top-splitRect.top+py],visible};
}
export class MappingConnector {
  constructor({split,svg,canvases,pending,pairs,enabled,canStart,onDrop,onMessage,reviewLinks=[],onSelect=null}) {
    Object.assign(this,{split,svg,canvases,pending,pairs,enabled,canStart,onDrop,onMessage,reviewLinks,onSelect});
    this.abort = new AbortController();
    this.drag = null;
    this.frame = 0;
    this.linkElements=new Map();
    const opts = {capture:true,signal:this.abort.signal};
    for (const [side,c] of Object.entries(canvases)) {
      const el=c.canvas;
      el.addEventListener('pointerdown',e=>this.start(side,e),opts);
      el.addEventListener('pointermove',e=>this.move(e),opts);
      el.addEventListener('pointerup',e=>this.end(e),opts);
      el.addEventListener('pointercancel',e=>this.cancelEvent(e),opts);
      el.addEventListener('lostpointercapture',e=>this.cancelEvent(e),opts);
      c.onDraw=()=>this.schedule();
    }
    window.addEventListener('keydown',e=>{if(e.key==='Escape' && this.drag){e.preventDefault();this.cancel('Connector cancelled; mapping unchanged.')}},opts);
    // SVG path hit targets can receive a wheel event instead of the canvas.
    // Forward it to the underlying pane without changing node selection.
    svg.addEventListener('wheel',e=>{
      for(const c of Object.values(canvases)){
        const r=c.canvas.getBoundingClientRect();
        if(e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom){
          e.preventDefault();c.zoomBy(Math.exp(-e.deltaY*.0012),[e.clientX-r.left,e.clientY-r.top]);break;
        }
      }
    },{passive:false,signal:this.abort.signal});
    if(globalThis.ResizeObserver){this.observer=new ResizeObserver(()=>this.schedule());this.observer.observe(split);}
    this.schedule();
  }
  schedule(){if(!this.frame)this.frame=requestAnimationFrame(()=>{this.frame=0;this.paint()});}
  setEnabled(enabled){this.enabled=enabled;this.svg.classList.toggle('connect-active',enabled);if(!enabled)this.cancel();for(const c of Object.values(this.canvases))c.canvas.classList.toggle('map-mode',enabled);}
  start(side,e){
    if(this.drag&&!this.drag.el.hasPointerCapture(this.drag.pointer))this.cancel();
    if(this.drag){e.preventDefault();e.stopImmediatePropagation();return;}
    if(!this.enabled || !this.canStart() || e.isPrimary===false || e.button!==0 || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
    const hit=nodeAt(this.canvases[side],e.clientX,e.clientY,this.pending[side]);
    if(hit.ambiguous){e.preventDefault();e.stopImmediatePropagation();this.onMessage('Overlapping projected nodes: zoom or select the exact node ID first.');return;}
    if(!hit.point)return; // empty space retains normal navigation
    e.preventDefault();e.stopImmediatePropagation();
    this.drag={side,node:hit.point.node,pointer:e.pointerId,el:e.currentTarget,x:e.clientX,y:e.clientY};
    e.currentTarget.setPointerCapture(e.pointerId);
    this.onMessage('Dragging '+side+' node '+hit.point.node+' · drop on an opposite-canvas node');
    this.schedule();
  }
  move(e){
    const d=this.drag;if(!d)return;
    e.preventDefault();e.stopImmediatePropagation();
    if(!d.el.hasPointerCapture(d.pointer)){this.cancel();return;}
    if(d.pointer!==e.pointerId)return;
    d.x=e.clientX;d.y=e.clientY;this.schedule();
  }
  end(e){
    const d=this.drag;if(!d)return;
    e.preventDefault();e.stopImmediatePropagation();
    if(!d.el.hasPointerCapture(d.pointer)){this.cancel();return;}
    if(d.pointer!==e.pointerId)return;
    const other=d.side==='A'?'B':'A';
    const hit=nodeAt(this.canvases[other],e.clientX,e.clientY,this.pending[other]);
    this.cancel();
    if(!this.canStart())return;
    if(!hit.point){this.onMessage(hit.ambiguous?'Ambiguous drop: zoom or select the exact target ID first.':'Drop on an opposite-canvas node; no mapping changed.');return;}
    const pair=d.side==='A'?{A:d.node,B:hit.point.node}:{A:hit.point.node,B:d.node};
    this.onDrop(pair);
  }
  cancelEvent(e){if(this.drag?.pointer===e.pointerId)this.cancel();}
  cancel(message){const d=this.drag;this.drag=null;if(d?.el.hasPointerCapture(d.pointer))d.el.releasePointerCapture(d.pointer);this.schedule();if(message)this.onMessage(message);}
  paint(){
    const rect=this.split.getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    const screen={};
    for(const [side,c] of Object.entries(this.canvases)){
      const r=c.canvas.getBoundingClientRect(), pts=new Map();
      for(const p of c.points){const end=projectedEndpoint(p.xy,r,rect);if(end)pts.set(p.node,end);}
      screen[side]=pts;
    }
    const path=(a,b)=>a&&b?`M${a.xy[0]} ${a.xy[1]} L${b.xy[0]} ${b.xy[1]} `:'';
    let confirmed='',n=0,offscreen=0;
    for(const p of this.pairs){const a=screen.A.get(p.nodeA),b=screen.B.get(p.nodeB),d=path(a,b);if(d){if(!this.onSelect)confirmed+=d;n++;if(!a.visible||!b.visible)offscreen++;}}
    const proposed=this.pairs.some(p=>p.nodeA===this.pending.A&&p.nodeB===this.pending.B)?'':path(screen.A.get(this.pending.A),screen.B.get(this.pending.B));
    let dragging='',drop=null,dropId='';
    if(this.drag){
      const d=this.drag,other=d.side==='A'?'B':'A';
      const hit=nodeAt(this.canvases[other],d.x,d.y,this.pending[other]);
      if(hit.point){drop=screen[other].get(hit.point.node);dropId=hit.point.node;}
      dragging=path(screen[d.side].get(d.node),drop??{xy:[d.x-rect.left,d.y-rect.top]});
    }
    const ring=this.svg.querySelector('[data-drop-ring]'),label=this.svg.querySelector('[data-drop-label]');
    ring.setAttribute('visibility',drop?'visible':'hidden');label.setAttribute('visibility',drop?'visible':'hidden');
    if(drop){ring.setAttribute('cx',drop.xy[0]);ring.setAttribute('cy',drop.xy[1]);label.setAttribute('x',drop.xy[0]+12);label.setAttribute('y',drop.xy[1]-12);label.textContent=dropId;}

    this.svg.setAttribute('viewBox',`0 0 ${rect.width} ${rect.height}`);
    this.svg.querySelector('[data-link="confirmed"]').setAttribute('d',confirmed);
    this.svg.querySelector('[data-link="pending"]').setAttribute('d',proposed);
    this.svg.querySelector('[data-link="dragging"]').setAttribute('d',dragging);
    this.svg.dataset.visibleConfirmed=String(n);this.svg.dataset.offscreenConfirmed=String(offscreen);
    const group=this.svg.querySelector('[data-review-links]');
    if(group){
      const rows=[...this.reviewLinks,...(this.onSelect?this.pairs.map(p=>({...p,kind:'confirmed'})):[])];
      const keep=new Set(),markerKeys=new Set();let count=0;
      const markers=document.createDocumentFragment(),markerGroup=this.svg.querySelector('[data-edge-continuations]');
      for(const p of rows){
        const a=screen.A.get(p.nodeA),b=screen.B.get(p.nodeB),d=path(a,b);if(!d)continue;
        const id=JSON.stringify([p.kind,p.nodeA,p.nodeB]);if(keep.has(id))continue;keep.add(id);
        let e=this.linkElements.get(id);
        if(!e){
          e=document.createElementNS('http://www.w3.org/2000/svg','path');
          e.dataset.reviewLink=p.kind;e.dataset.nodeA=p.nodeA;e.dataset.nodeB=p.nodeB;
          if(this.onSelect){e.setAttribute('tabindex','0');e.setAttribute('role','button');e.append(document.createElementNS(e.namespaceURI,'title'));}
          group.append(e);this.linkElements.set(id,e);
        }
        e.setAttribute('d',d);e.dataset.offscreen=(!a.visible||!b.visible)?'true':'false';
        if(this.onSelect){const label=p.kind+' '+p.nodeA+' → '+p.nodeB+' · '+(p.status??'reviewed')+(!a.visible?' · A off-screen':'')+(!b.visible?' · B off-screen':'');e.setAttribute('aria-label',label);e.firstChild.textContent=label;e.onclick=()=>this.onSelect(p);e.onkeydown=ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();this.onSelect(p);}};}
        count++;
        for(const q of [a,b])if(!q.visible){
          // Coalesce nearby boundary markers for large mapping ledgers.
          const key=JSON.stringify([p.kind,Math.round(q.xy[0]/4),Math.round(q.xy[1]/4)]);
          if(markerKeys.has(key))continue;markerKeys.add(key);
          const marker=document.createElementNS(e.namespaceURI,'circle');
          marker.dataset.edgeContinuation=p.kind;marker.setAttribute('cx',q.xy[0]);marker.setAttribute('cy',q.xy[1]);marker.setAttribute('r','3');
          markers.append(marker);
        }
      }
      for(const [id,e]of this.linkElements)if(!keep.has(id)){e.remove();this.linkElements.delete(id);}
      markerGroup?.replaceChildren(markers);this.svg.dataset.visibleReview=String(count);
    }
  }
  destroy(){this.abort.abort();this.observer?.disconnect();const d=this.drag;this.drag=null;if(d?.el.hasPointerCapture(d.pointer))d.el.releasePointerCapture(d.pointer);if(this.frame)cancelAnimationFrame(this.frame);for(const c of Object.values(this.canvases))c.onDraw=null;}
}
