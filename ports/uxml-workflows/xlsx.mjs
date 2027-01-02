// Browser-local OOXML tabular ingress. No formula evaluation or external links.
import {parseStrictXml} from '../../core/strict-xml.mjs';
import {declaredTableLayout,chooseTableRows,tableLayoutPreview,unresolvedLayoutPreview} from './table-layout.mjs';
const S='http://schemas.openxmlformats.org/spreadsheetml/2006/main', R='http://schemas.openxmlformats.org/package/2006/relationships', O='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const dec=new TextDecoder('utf-8',{fatal:true}), local=n=>n.name.split(':').at(-1);
const kids=(n,name,uri=S)=>n.children.filter(x=>local(x)===name&&x.uri===uri);
const one=(n,name,uri=S)=>{const v=kids(n,name,uri);if(v.length!==1)throw Error('Expected one '+name);return v[0]};
function strings(n){return n.children.filter(x=>x.uri===S&&['t','r'].includes(local(x))).map(x=>local(x)==='t'?x.text:one(x,'t').text).join('')}
function col(ref){const m=/^([A-Z]{1,3})([1-9][0-9]*)$/.exec(ref);if(!m)throw Error('Invalid cell reference');let n=0;for(const c of m[1])n=n*26+c.charCodeAt(0)-64;return [n,Number(m[2])]}
// ZIP32 only, validated central/local offsets and CRC, no filesystem writes.
const crcTable=Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n});
function crc(bytes){let n=-1;for(const b of bytes)n=crcTable[(n^b)&255]^(n>>>8);return (n^-1)>>>0}
async function unzip(bytes){
 const b=new Uint8Array(bytes),v=new DataView(b.buffer),u=i=>v.getUint16(i,true),n=i=>v.getUint32(i,true),files=new Map();
 const end=b.length-22;if(end<0||n(end)!==0x06054b50||u(end+4)||u(end+6)||u(end+8)!==u(end+10)||u(end+20))throw Error('Unsupported ZIP32 workbook');
 let pos=n(end+16),total=0;const startDir=pos,count=u(end+10);
 if(count>2048||pos+n(end+12)!==end)throw Error('Invalid workbook directory');
 for(let k=0;k<count;k++){
  if(pos+46>end||n(pos)!==0x02014b50)throw Error('Malformed workbook directory');
  const off=n(pos+42),method=u(pos+10),size=n(pos+24),packed=n(pos+20),flags=u(pos+8),nameLen=u(pos+28),next=pos+46+nameLen+u(pos+30)+u(pos+32);
  if(next>end||off+30>startDir||n(off)!==0x04034b50||flags&1||![0,8].includes(method)||u(off+8)!==method||u(off+6)!==flags)throw Error('Invalid workbook ZIP entry');
  const name=dec.decode(b.slice(pos+46,pos+46+nameLen)),localName=dec.decode(b.slice(off+30,off+30+u(off+26)));
  const bodyStart=off+30+u(off+26)+u(off+28);
  if(name!==localName||files.has(name)||name.includes('..')||!/^([\w.-]+\/)*(?:[\w.-]+|\[Content_Types\]\.xml)$/.test(name)||bodyStart+packed>startDir||(total+=size)>128*1024*1024)throw Error('Invalid workbook ZIP path or budget');
  const body=b.slice(bodyStart,bodyStart+packed);let raw=body;
  if(method===8){const reader=new Blob([body]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(),parts=[];let length=0;for(;;){const {done,value}=await reader.read();if(done)break;if((length+=value.length)>size){await reader.cancel();throw Error('Workbook ZIP inflated size mismatch')}parts.push(value)}raw=new Uint8Array(await new Blob(parts).arrayBuffer())}
  if(raw.length!==size||crc(raw)!==n(pos+16))throw Error('Workbook CRC mismatch');files.set(name,raw);pos=next;
 }
 if(pos!==end)throw Error('Workbook directory count mismatch');return files;
}
export async function workbookTable(bytes,sheetName,tableLayout,{previewOnLayoutError=false}={}){
 const layout=declaredTableLayout(tableLayout);
 const files=await unzip(bytes);
 const xml=path=>{const value=files.get(path);if(!value)throw Error('Workbook part missing: '+path);return parseStrictXml(dec.decode(value))};
 const w=xml('xl/workbook.xml'),rels=xml('xl/_rels/workbook.xml.rels');
 if(local(w)!=='workbook'||w.uri!==S||local(rels)!=='Relationships'||rels.uri!==R)throw Error('Unsupported workbook envelope');
 const sheets=kids(one(w,'sheets'),'sheet'),names=sheets.map(s=>s.attributes.name);
 if(names.some(n=>typeof n!=='string'||!n)||new Set(names).size!==names.length)throw Error('Ambiguous workbook sheets');
 if(sheetName===undefined)return {sheets:names};
 const sheet=sheets.find(s=>s.attributes.name===sheetName);if(!sheet)throw Error('Choose an exact worksheet name');
 // Resolve only internal worksheet relationships, not hyperlinks or connections.
 const relId=Object.entries(sheet.attributes).filter(([k])=>k.endsWith(':id'));if(relId.length!==1)throw Error('Missing worksheet relationship');
 const rr=kids(rels,'Relationship',R).filter(x=>x.attributes.Id===relId[0][1]);if(rr.length!==1||rr[0].attributes.TargetMode==='External'||rr[0].attributes.Type!==O+'/worksheet')throw Error('Invalid worksheet relationship');
 const target=rr[0].attributes.Target;if(!/^\/?(?:xl\/)?worksheets\/[\w.-]+\.xml$/.test(target)||target.includes('..'))throw Error('Unsupported worksheet target');
 const data=xml(target.startsWith('/')?target.slice(1):target.startsWith('xl/')?target:'xl/'+target);
 if(local(data)!=='worksheet'||data.uri!==S)throw Error('Unsupported worksheet');
 let shared=[];
 if(files.has('xl/sharedStrings.xml')){const ss=xml('xl/sharedStrings.xml');if(local(ss)!=='sst'||ss.uri!==S)throw Error('Malformed shared strings');shared=kids(ss,'si').map(strings)}
 const rows=[],diagnostics=[];let prior=0,total=0,max=0;
 for(const row of kids(one(data,'sheetData'),'row')){
  const ordinal=Number(row.attributes.r);if(!Number.isInteger(ordinal)||ordinal<=prior||ordinal>100001)throw Error('Invalid/oversize worksheet row');prior=ordinal;
  const cells=[],seen=new Set(),cellStatus={};
  for(const c of kids(row,'c')){
   const [n,r]=col(c.attributes.r);if(r!==ordinal||n>512||seen.has(n))throw Error('Ambiguous/oversize worksheet cell');seen.add(n);max=Math.max(max,n);
   const t=c.attributes.t??'n',vs=kids(c,'v');if(vs.length>1)throw Error('Duplicate cell value');let v=vs[0]?.text??'';
   if(t==='s'){if(!/^\d+$/.test(v)||shared[Number(v)]===undefined)throw Error('Invalid shared string index');v=shared[Number(v)]}
   else if(t==='inlineStr')v=strings(one(c,'is'));
   else if(!['n','str','b','d','e'].includes(t))throw Error('Unsupported workbook cell type');
   if(t==='e'){diagnostics.push({code:'WORKBOOK_ERROR_CELL',cell:c.attributes.r});cellStatus[n]='WORKBOOK_ERROR_CELL'}
   if(kids(c,'f').length){diagnostics.push({code:'FORMULA_CACHED_ONLY',cell:c.attributes.r});cellStatus[n]='FORMULA_CACHED_ONLY'} // retained raw, no computed value authority
   if(v.length>262144)throw Error('Workbook cell limit');cells[n-1]=v;
  }
  rows.push({ordinal,cells,cellStatus});if((total+=cells.length)>2000000)throw Error('Workbook cell limit');
 }
 try{
  if(!rows.length||!max)throw Error('Worksheet must have header in row 1');
  const {header,body,selection}=chooseTableRows(rows,layout,'xlsx');
  if(Object.keys(header.cellStatus).length)throw Error('Worksheet header contains an unevaluated formula or error');const width=header.cells.length;if(!width||layout&&!header.cells.some(c=>c?.trim()))throw Error('Empty worksheet header');
  const normalize=a=>Array.from({length:Math.max(width,a.length)},(_,i)=>a[i]??'');
  return {sheets:names,columns:normalize(header.cells),rows:body.map(r=>({ordinal:r.ordinal,cells:normalize(r.cells),cellStatus:r.cellStatus})),diagnostics,layoutPreview:tableLayoutPreview(rows,selection)};
 }catch(e){if(!previewOnLayoutError)throw e;return {sheets:names,layoutError:e.message,layoutPreview:unresolvedLayoutPreview(rows,layout)}}
}
