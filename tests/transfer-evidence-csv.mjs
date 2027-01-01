import assert from 'node:assert/strict';
// Independent CSV consumer: quoted cells, doubled quotes, CRLF and multiline values.
export function readCsv(text){
 const rows=[];let row=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){const ch=text[i];if(ch==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(!quoted&&ch===','){row.push(cell);cell='';}else if(!quoted&&ch==='\r'&&text[i+1]==='\n'){row.push(cell);rows.push(row);row=[];cell='';i++;}else cell+=ch;}
 assert.equal(quoted,false);assert.ok(!row.length&&!cell);const h=rows.shift();assert.equal(new Set(h).size,h.length);return rows.map(r=>{assert.equal(r.length,h.length,'CSV header/row mismatch');return Object.fromEntries(h.map((k,i)=>[k,r[i]]))});
}
