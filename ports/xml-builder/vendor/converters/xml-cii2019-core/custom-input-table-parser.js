const ALIAS = {
  branchName: ['branchname','branch','line','branch name'], nodeNumber: ['node','nodenumber','node no','node number'],
  boreMm: ['bore','boremm','dn','nb','size'], wallThickness: ['wall','wallthk','wall thickness','wallthickness','wt'],
  p1: ['p1','pressure1','design pressure'], hydroPressure: ['hydro','hydropressure','hydro/test pressure','test pressure'],
  t1: ['t1','temperature1','design temp'], t2: ['t2','temperature2'], t3: ['t3','temperature3'], fluidDensity: ['density','fluiddensity','fluid density'],
  insulationThickness: ['insulation','insulationthickness','insul'], corrosionAllowance: ['corrosion','corrosionallowance','ca'],
  pipingClass: ['pipingclass','piping class','spec'], rating: ['rating','class'], materialName: ['material','materialname'], materialCode: ['materialcode','matcode'],
  x: ['x','east','e'], y: ['y','north','s'], z: ['z','elev','u'], pos: ['pos','position'],
  outsideDiameter: ['outsidediameter','outside diameter','od','odmm'], bendRadius: ['bendradius','bend radius'], sif: ['sif'], connectionType: ['connectiontype','connection type'], elementLengthMm: ['elementlengthmm','element length mm','lengthmm'], lineKey: ['linekey','line no','lineno'], componentType: ['componenttype','type','component'], rigid: ['rigid'], endpoint: ['endpoint','end'], weight: ['weight','weightkg','wtkg'], componentRefNo: ['componentrefno','ref'],
  nodeName: ['nodename','node name','ps','support'], restraintType: ['restrainttype','restraint','supporttype','type'], gap: ['gap'], stiffness: ['stiffness'], friction: ['friction'], direction: ['direction','dir'],
  dtxr: ['dtxr','dtxr_pos','dtxr_ps','description']
};
function key(v){return String(v??'').trim().toLowerCase().replace(/[_\-.]+/g,' ').replace(/\s+/g,' ')}
function split(line){
  if(line.includes('\t')) return line.split('\t');
  const out=[];let cur='',state='start';
  for(let i=0;i<line.length;i++){
    const ch=line[i];
    if(state==='quoted'){if(ch==='"'){if(line[i+1]==='"'){cur+='"';i++;}else state='closed';}else cur+=ch;continue;}
    if(ch===','){out.push(cur);cur='';state='start';continue;}
    if(state==='closed'){if(ch===' ')continue;throw Error('Unexpected character after quoted CSV field');}
    if(ch==='"'){if(state!=='start'||cur.trim())throw Error('Quote in unquoted CSV field');cur='';state='quoted';continue;}
    cur+=ch;if(ch!==' ')state='plain';
  }
  if(state==='quoted')throw Error('Unbalanced CSV quote; use TSV or a quoted field.');
  out.push(cur);return out;
}
function canonical(header){
  const h=key(header);
  for(const [name, aliases] of Object.entries(ALIAS)) if(aliases.some(a=>key(a)===h)) return name;
  return h.replace(/[^a-z0-9]+(.)/g,(_,c)=>c.toUpperCase()).replace(/[^a-zA-Z0-9]/g,'');
}
// Shared explicit header resolution also retains a header-only draft's
// declared optional fields; never infer a different schema from zero rows.
export function customInputTableHeaders(text,{defaultHeaders=[]}={}){
 const firstLine=String(text||'').split(/\r?\n/).find(l=>l.trim());
 if(!firstLine)return {headers:defaultHeaders.map(h=>key(h)==='type'&&defaultHeaders.includes('restraintType')?'restraintType':canonical(h)),hasHeader:false};
 const first=split(firstLine).map(s=>s.trim()),recognized=first.map(canonical);
 const hasHeader=recognized.includes('branchName')&&(recognized.includes('nodeNumber')||recognized.filter((c,i)=>Object.hasOwn(ALIAS,c)&&i>0).length>=2);
 const headers=(hasHeader?first:defaultHeaders).map(h=>key(h)==='type'&&defaultHeaders.includes('restraintType')?'restraintType':canonical(h));
 if(new Set(headers).size!==headers.length)throw Error('Duplicate or ambiguous table headings');
 return {headers,hasHeader};
}
export function parseCustomInputTable(text,{defaultHeaders=[]}={}){
  if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(String(text||'')))throw Error('Illegal XML control character in source table');
  const lines=String(text||'').split(/\r?\n/).filter(l=>l.trim());
  if(!lines.length) return [];
  const {headers,hasHeader}=customInputTableHeaders(text,{defaultHeaders});
  const data=hasHeader?lines.slice(1):lines;
  return data.map((line, rowIndex)=>{
    const cells=split(line); if(cells.length>headers.length)throw Error('Row '+(rowIndex+1)+' has more cells than headings'); const row={_rowIndex:rowIndex};
    headers.forEach((h,i)=>{ row[h]=String(cells[i]??'').trim(); });
    return row;
  }).filter(row=>Object.values(row).some(v=>String(v).trim() && !String(v).startsWith('_')));
}
export function parseCustomInputTables(payload={}){
  return Object.fromEntries(Object.entries(payload).map(([k,v])=>[k,Array.isArray(v)?v:parseCustomInputTable(v||'')]));
}
