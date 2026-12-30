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
export class MappingConnector {
  constructor({split,svg,canvases,pending,pairs,enabled,canStart,onDrop,onMessage,reviewLinks=[],onSelect=null}) {
    Object.assign(this,{split,svg,canvases,pending,pairs,enabled,canStart,onDrop,onMessage,reviewLinks,onSelect});
    this.abort = new AbortController();
    this.drag = null;
    this.frame = 0;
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
    this.schedule();
  }
  schedule(){if(!this.frame)this.frame=requestAnimationFrame(()=>{this.frame=0;this.paint()});}
  setEnabled(enabled){this.enabled=enabled;this.svg.classList.toggle('connect-active',enabled);if(!enabled)this.cancel();for(const c of Object.values(this.canvases))c.canvas.classList.toggle('map-mode',enabled);}
  start(side,e){
    if(!this.enabled || !this.canStart() || e.button!==0 || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || this.drag) return;
    const hit=nodeAt(this.canvases[side],e.clientX,e.clientY,this.pending[side]);
    if(hit.ambiguous){e.preventDefault();e.stopImmediatePropagation();this.onMessage('Overlapping projected nodes: zoom or select the exact node ID first.');return;}
    if(!hit.point)return; // empty space retains normal navigation
    e.preventDefault();e.stopImmediatePropagation();
    this.drag={side,node:hit.point.node,pointer:e.pointerId,el:e.currentTarget,x:e.clientX,y:e.clientY};
    e.currentTarget.setPointerCapture(e.pointerId);
    this.onMessage('Dragging '+side+' node '+hit.point.node+' · drop on an opposite-canvas node');
    this.schedule();
  }
  move(e){if(this.drag?.pointer!==e.pointerId)return;e.preventDefault();e.stopImmediatePropagation();this.drag.x=e.clientX;this.drag.y=e.clientY;this.schedule();}
  end(e){
    const d=this.drag;if(d?.pointer!==e.pointerId)return;
    e.preventDefault();e.stopImmediatePropagation();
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
      for(const p of c.points)if(p.xy[0]>=0&&p.xy[0]<=r.width&&p.xy[1]>=0&&p.xy[1]<=r.height) pts.set(p.node,[r.left-rect.left+p.xy[0],r.top-rect.top+p.xy[1]]);
      screen[side]=pts;
    }
    const path=(a,b)=>a&&b?`M${a[0]} ${a[1]} L${b[0]} ${b[1]} `:'';
    let confirmed='',n=0;
    for(const p of this.pairs){const d=path(screen.A.get(p.nodeA),screen.B.get(p.nodeB));if(d){confirmed+=d;n++;}}
    const proposed=this.pairs.some(p=>p.nodeA===this.pending.A&&p.nodeB===this.pending.B)?'':path(screen.A.get(this.pending.A),screen.B.get(this.pending.B));
    let dragging='',drop=null,dropId='';
    if(this.drag){
      const d=this.drag,other=d.side==='A'?'B':'A';
      const hit=nodeAt(this.canvases[other],d.x,d.y,this.pending[other]);
      if(hit.point){drop=screen[other].get(hit.point.node);dropId=hit.point.node;}
      dragging=path(screen[d.side].get(d.node),drop??[d.x-rect.left,d.y-rect.top]);
    }
    const ring=this.svg.querySelector('[data-drop-ring]'),label=this.svg.querySelector('[data-drop-label]');
    ring.setAttribute('visibility',drop?'visible':'hidden');label.setAttribute('visibility',drop?'visible':'hidden');
    if(drop){ring.setAttribute('cx',drop[0]);ring.setAttribute('cy',drop[1]);label.setAttribute('x',drop[0]+12);label.setAttribute('y',drop[1]-12);label.textContent=dropId;}

    this.svg.setAttribute('viewBox',`0 0 ${rect.width} ${rect.height}`);
    this.svg.querySelector('[data-link="confirmed"]').setAttribute('d',confirmed);
    this.svg.querySelector('[data-link="pending"]').setAttribute('d',proposed);
    this.svg.querySelector('[data-link="dragging"]').setAttribute('d',dragging);
    this.svg.dataset.visibleConfirmed=String(n);
    const group=this.svg.querySelector('[data-review-links]');
    if(group){
      const rows=[...this.reviewLinks,...(this.onSelect?this.pairs.map(p=>({...p,kind:'confirmed'})):[])];
      const elements=[];let count=0;
      for(const p of rows){
        const d=path(screen.A.get(p.nodeA),screen.B.get(p.nodeB));if(!d)continue;
        const e=document.createElementNS('http://www.w3.org/2000/svg','path');
        e.setAttribute('d',d);e.dataset.reviewLink=p.kind;e.dataset.nodeA=p.nodeA;e.dataset.nodeB=p.nodeB;
        if(this.onSelect){e.setAttribute('tabindex','0');e.setAttribute('role','button');const label=p.kind+' '+p.nodeA+' → '+p.nodeB+' · '+(p.status??'reviewed');e.setAttribute('aria-label',label);const title=document.createElementNS(e.namespaceURI,'title');title.textContent=label;e.append(title);e.onclick=()=>this.onSelect(p);e.onkeydown=ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();this.onSelect(p);}};}
        elements.push(e);count++;
      }
      group.replaceChildren(...elements);this.svg.dataset.visibleReview=String(count);
    }
  }
  destroy(){this.abort.abort();const d=this.drag;this.drag=null;if(d?.el.hasPointerCapture(d.pointer))d.el.releasePointerCapture(d.pointer);if(this.frame)cancelAnimationFrame(this.frame);for(const c of Object.values(this.canvases))c.onDraw=null;}
}
