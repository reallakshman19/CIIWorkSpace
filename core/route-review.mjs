// Keep shortest-edge route from the pinned Method C function as evidence,
// but do not label an alternate/looped path uniquely identified.
export function routeUniqueness(graph,route,{maxChecks=500000}={}){
 if(!route?.ids?.length)return {status:'NO_ROUTE',checks:0};
 const adj=new Map();for(const e of graph.edges){if(!adj.has(e.from))adj.set(e.from,[]);if(!adj.has(e.to))adj.set(e.to,[]);adj.get(e.from).push({to:e.to,index:e.index});adj.get(e.to).push({to:e.from,index:e.index})}
 let checks=0;const start=route.ids[0],end=route.ids.at(-1);
 for(let i=0;i<route.ids.length-1;i++){const x=route.ids[i],y=route.ids[i+1],edges=(adj.get(x)??[]).filter(e=>e.to===y);if(edges.length!==1)return {status:'AMBIGUOUS_PARALLEL_ROUTE',checks,segment:[x,y]};const skip=edges[0].index,seen=new Set([start]),queue=[start];for(let j=0;j<queue.length;j++){for(const e of adj.get(queue[j])??[]){if(++checks>maxChecks)return {status:'NOT_EVALUATED_ROUTE_BUDGET',checks};if(e.index===skip||seen.has(e.to))continue;seen.add(e.to);queue.push(e.to)}if(seen.has(end))return {status:'ALTERNATE_ROUTE_HOLD',checks,segment:[x,y]}}}
 return {status:'UNIQUE_CONNECTED_ROUTE_REVIEW',checks}
}
