// Dense geometry visual cache. Every projected point and segment is drawn once per
// orientation/resolution; navigation composites that bitmap without changing identity.
export function buildGeometryRaster(scene,projected,width,height,dpr,color,lineColor){
 const [sx,sy]=projected.span,limit=Math.max(512,Math.min(4096,Math.ceil(Math.max(width,height)*Math.max(1,dpr)*2)));
 const scale=Math.min((limit-12)/sx,(limit-12)/sy),pad=6;
 const bitmap=document.createElement('canvas');bitmap.width=Math.max(14,Math.ceil(sx*scale)+2*pad);bitmap.height=Math.max(14,Math.ceil(sy*scale)+2*pad);
 const ctx=bitmap.getContext('2d'),center=[bitmap.width/2,bitmap.height/2],at=key=>{const p=projected.byKey.get(key);return [center[0]+(p[0]-projected.center[0])*scale,center[1]+(p[1]-projected.center[1])*scale]};
 // Line and marker widths are measured at the cached display resolution.
 const fitScale=Math.min(Math.max(1,width-60)/sx,Math.max(1,height-60)/sy),pixel=Math.max(1,scale/fitScale);
 ctx.strokeStyle=lineColor;ctx.globalAlpha=.55;ctx.lineWidth=Math.min(6,2*pixel);ctx.beginPath();
 for(const [a,b] of scene.segments){const x=at(a),y=at(b);ctx.moveTo(x[0],x[1]);ctx.lineTo(y[0],y[1])}
 ctx.stroke();ctx.globalAlpha=1;ctx.fillStyle=color;const r=Math.min(3,Math.max(.75,pixel));
 for(const p of scene.points){const q=at(p.key);ctx.fillRect(q[0]-r,q[1]-r,2*r,2*r)}
 return {bitmap,scale};
}
export function paintGeometryRaster(ctx,cache,transform){
 const ratio=transform.scale/cache.scale,w=cache.bitmap.width*ratio,h=cache.bitmap.height*ratio;
 ctx.drawImage(cache.bitmap,transform.center[0]-w/2,transform.center[1]-h/2,w,h);
}
