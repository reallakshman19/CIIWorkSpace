import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
const root=fileURLToPath(new URL('..',import.meta.url));
const baseline=process.argv[2];if(!baseline)throw Error('Pass exact baseline checkout path');
const servers=[];
async function start(cwd,port){const s=spawn('python3',['launch_preview.py','--no-open','--port',String(port)],{cwd,stdio:['ignore','pipe','pipe']});servers.push(s);const [chunk]=await once(s.stdout,'data');return String(chunk).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];}
function stats(a){const s=a.slice().sort((a,b)=>a-b);return {n:s.length,p50:Math.round(s[Math.ceil(.5*s.length)-1]),p95:Math.round(s[Math.ceil(.95*s.length)-1]),samples:s.map(Math.round)};}
let browser;try{
 const urls={baseline:await start(resolve(baseline),8129),candidate:await start(root,8130)};
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 const data={};
 for(const tag of Object.keys(urls)){
  const measurements={shell:[],pipeline:[],converters:[],warmPipeline:[],warmConverters:[]};
  const network={pipeline:[],converters:[]};
  for(let i=0;i<7;i++){
   const context=await browser.newContext({viewport:{width:1440,height:900}}),page=await context.newPage();
   let t=performance.now();await page.goto(urls[tag]);await page.locator('#fileA').waitFor();measurements.shell.push(performance.now()-t);
   let counts=0;page.on('request',()=>counts++);
   for(const tab of ['pipeline','converters']){
    counts=0;t=performance.now();await page.locator('[data-tab="'+tab+'"]').click();
    await page.locator('.native-port[data-port="'+tab+'"] select').first().waitFor();
    measurements[tab].push(performance.now()-t);network[tab].push(counts);
   }
   for(const [key,measure] of [['pipeline','warmPipeline'],['converters','warmConverters']]){
    t=performance.now();await page.locator('[data-tab="'+key+'"]').click();await page.locator('.native-port[data-port="'+key+'"] select').first().waitFor();measurements[measure].push(performance.now()-t);
   }
   await context.close();
  }
  data[tag]={timingsMs:Object.fromEntries(Object.entries(measurements).map(([k,v])=>[k,stats(v)])),networkRequests:Object.fromEntries(Object.entries(network).map(([k,v])=>[k,stats(v)]))};
 }
 console.log(JSON.stringify({environment:'Same hosted Linux runner, headless Chromium, viewport 1440×900, loopback server, seven fresh contexts each. Includes Playwright control latency; p95 small-sample max. Informational targets, not a timing CI gate.',results:data},null,2));
}finally{if(browser)await browser.close();servers.forEach(s=>s.kill())}
