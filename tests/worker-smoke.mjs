import fs from 'node:fs';const old=globalThis.fetch;globalThis.fetch=async u=>String(u).startsWith('file:')?new Response(fs.readFileSync(new URL(u)),{headers:{'Content-Type':'application/wasm'}}):old(u);
let last;globalThis.self={postMessage:m=>last=m};await import('../workers/workbench-worker.js');
export async function run(kind,args){last=null;await self.onmessage({data:{request:1,kind,...args}});return last}
