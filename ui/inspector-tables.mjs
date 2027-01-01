import {FAMILIES} from '../core/native-profile.mjs';
import {hangerInventory} from '../core/hanger-inventory.mjs';
import {extractRestraintRecords} from '../core/cii-graphic-bridge.mjs';

export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

const FIELD_LABELS={
  diameter:'Outer diameter (OD)',
  wall_thickness:'Wall thickness (WT)',
  insulation_thickness:'Insulation thickness',
  corrosion_allowance:'Corrosion allowance',
  temperature1:'Temperature 1',
  temperature2:'Temperature 2',
  temperature3:'Temperature 3',
  temperature4:'Temperature 4',
  temperature5:'Temperature 5',
  temperature6:'Temperature 6',
  temperature7:'Temperature 7',
  temperature8:'Temperature 8',
  temperature9:'Temperature 9',
  pressure1:'Pressure 1',
  pressure2:'Pressure 2',
  pressure3:'Pressure 3',
  pressure4:'Pressure 4',
  pressure5:'Pressure 5',
  pressure6:'Pressure 6',
  pressure7:'Pressure 7',
  pressure8:'Pressure 8',
  pressure9:'Pressure 9',
  insulationDensity:'Insulation density',
  fluidDensity:'Fluid density',
  materialId:'Material ID',
  lineName:'Line name',
};

const FIELD_STATUS={
  VALUE:{text:'VALUE',tone:'good'},
  CARRY_FORWARD:{text:'CARRY',tone:'accent'},
  VALUE_ZERO_C_EXPLICIT:{text:'0 °C',tone:'good'},
  SOURCE_ID_ONLY:{text:'ID',tone:'neutral'},
  SOURCE_LABEL_ONLY:{text:'LABEL',tone:'neutral'},
  NATIVE_ZERO_UNSET:{text:'UNSET',tone:'muted'},
  UNSET_UNRESOLVED:{text:'UNSET',tone:'hold'},
  UNIT_UNASSESSED:{text:'UNIT?',tone:'hold'},
};

export function fmtNum(v,digits=4){
  if(typeof v!=='number'||!Number.isFinite(v))return '—';
  if(Object.is(v,-0)||v===0)return '0';
  const abs=Math.abs(v);
  if(abs<1e-4)return v.toExponential(3);
  if(abs>=1e6)return v.toFixed(0);
  const s=v.toFixed(digits);
  return s.includes('.')?s.replace(/\.?0+$/,''):s;
}

export function badge(text,tone='neutral',title=''){
  const t=title?' title="'+esc(title)+'"':'';
  return '<span class="badge badge--'+esc(tone)+'"'+t+'>'+esc(text)+'</span>';
}

export function humanGateLabel(gate){
  if(!gate)return {label:'Unvalidated',tone:'muted',code:''};
  if(gate==='TOPOFIX_CHECKS_PASS')return {label:'Topology PASS',tone:'good',code:gate};
  if(gate==='NOT_EVALUATED_NATIVE_V14_REQUIRES_EXPLICIT_PREPARATION_CONVERSION'){
    return {label:'V14 · Convert to V11',tone:'hold',code:gate};
  }
  if(gate==='TOPOFIX_HOLD')return {label:'Topology HOLD',tone:'hold',code:gate};
  return {label:String(gate),tone:'hold',code:String(gate)};
}

function sevTone(sev){
  const s=String(sev??'').toUpperCase();
  if(/PASS|GOOD|OK|ACCEPTED|MATCH/.test(s))return 'good';
  if(/HOLD|FAIL|ERROR|CONFLICT|REJECT|COLLISION|UNMATCHED/.test(s))return 'hold';
  if(/WARN|REVIEW|AMBIGUOUS|MODIFIED|PARTIAL|CANDIDATE/.test(s))return 'warn';
  return 'accent';
}

export function rawJsonDisclosure(label,data){
  if(data==null)return '';
  return '<details class="raw-json"><summary>'+esc(label)+'</summary><pre>'+esc(JSON.stringify(data,null,2))+'</pre></details>';
}

function wrapTable(headers,rowsHtml,cls=''){
  const head=headers?.length?'<thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead>':'';
  return '<div class="table-wrap"><table class="eng-table'+(cls?' '+cls:'')+'">'+head+'<tbody>'+rowsHtml+'</tbody></table></div>';
}

function numSpan(v,unit='',digits=4){
  if(typeof v!=='number'||!Number.isFinite(v))return '<span class="muted">—</span>';
  const exact=String(v)+(unit?' '+unit:'');
  return '<span class="num" title="'+esc(exact)+'">'+esc(fmtNum(v,digits))+(unit?' <span class="unit">'+esc(unit)+'</span>':'')+'</span>';
}

function nodeChip(id){
  return '<button type="button" class="link-chip" data-sel-node="'+esc(id)+'" title="Select & focus node '+esc(id)+'">'+esc(id)+'</button>';
}

function elemChip(idx){
  return '<button type="button" class="link-chip" data-sel-el="'+esc(idx)+'" title="Select & focus element #'+esc(idx)+'">#'+esc(idx)+'</button>';
}

export function renderPrepareOverview({doc,native,report}){
  const n=native,v=report;
  const tol=doc?.options?.frame_tolerance_mm??0.1;
  const g=humanGateLabel(v?.topologyGate);
  const fullSha=doc?.original?.sha??'';
  const shortSha=fullSha?fullSha.slice(0,12):'—';
  const upAxis=n?.izup===1?'Z-up':n?.izup===0?'Y-up':null;
  const profCell=n?.profile
    ?badge(n.profile,n.profile==='V11'?'good':'accent')+(upAxis?' '+badge(upAxis,'neutral','IZUP='+n.izup):'')
    :'<span class="muted">—</span>';
  const gateCell=v?.topologyGate
    ?badge(g.label,g.tone,g.code)+(g.code&&g.code!==g.label?'<div class="sub-code" title="'+esc(g.code)+'">'+esc(g.code)+'</div>':'')
    :'<span class="muted">—</span>';
  const shaCell=fullSha
    ?'<div class="inline-actions"><code class="mono-chip" title="'+esc(fullSha)+'">'+esc(shortSha)+'</code><button type="button" class="mini-btn" data-copy="'+esc(fullSha)+'" title="Copy full SHA-256">Copy</button></div>'
    :'<span class="muted">—</span>';
  const resCell=mm=>{
    if(typeof mm!=='number'||!Number.isFinite(mm))return '<span class="muted">—</span>';
    const pass=mm<=tol;
    return numSpan(mm,'mm',4)+' '+badge(pass?'OK':'HOLD',pass?'good':'hold','Tolerance: '+tol+' mm · exact: '+mm+' mm');
  };

  const kpis='<div class="kpi-grid">'+
    '<div class="kpi-card"><div class="kpi-k">Nodes</div><div class="kpi-v">'+(n?.nodes?.length??'—')+'</div></div>'+
    '<div class="kpi-card"><div class="kpi-k">Elements</div><div class="kpi-v">'+(n?.elements?.length??'—')+'</div></div>'+
    '<div class="kpi-card"><div class="kpi-k">Components</div><div class="kpi-v">'+(n?.frames?.length??'—')+'</div></div>'+
  '</div>';

  const rows=[
    ['Native profile',profCell],
    ['Topology gate',gateCell],
    ['Source SHA',shaCell],
    ['Cycle residual',resCell(n?.maxCycleMm)],
    ['Seed residual',resCell(n?.maxSeedMm)],
  ];
  if(n?.problems?.length!=null){
    const holds=n.problems.filter(p=>p.severity==='HOLD').length;
    rows.push(['Native checks',holds?badge(holds+' HOLD','hold'):badge('Clean','good')]);
  }
  const rowsHtml=rows.map(([k,val])=>'<tr><th>'+esc(k)+'</th><td>'+val+'</td></tr>').join('');
  return kpis+wrapTable(null,rowsHtml,'eng-kv');
}

export function renderValidationSettings(options,enabled){
  const rows=[
    ['Probe length','probe_length_mm','mm'],
    ['Carrier perp. tol.','carrier_perp_mm','mm'],
    ['Frame closure tol.','frame_tolerance_mm','mm'],
    ['Max pair checks','max_pair_checks','pairs'],
  ].map(([label,key,unit])=>
    '<tr><th><label for="opt_'+esc(key)+'">'+esc(label)+'<span class="sub-code">'+esc(key)+'</span></label></th>'+
    '<td><input id="opt_'+esc(key)+'" type="number" min="0.000001" step="any" value="'+esc(options[key])+'"></td>'+
    '<td class="unit">'+esc(unit)+'</td></tr>'
  ).join('');
  return '<details open class="inspector-card"><summary>Validation settings</summary>'+
    wrapTable(['Parameter','Value','Unit'],rows,'eng-settings')+
    '<div class="row"><button id="saveOptions" class="primary full-btn"'+(enabled?'':' disabled')+'>Set and revalidate</button></div>'+
  '</details>';
}

function summarizeOwnersForElement(el,native){
  const ptrs=el.pointers??[];
  const rows=[];
  for(let j=0;j<ptrs.length;j++){
    const ptr=ptrs[j];
    if(!ptr)continue;
    const fam=FAMILIES[j]??('AUX#'+j);
    const owner=native?.owners?.find(o=>o.family===fam&&o.pointer===ptr);
    let summary='Pointer #'+ptr;
    if(fam==='SIF&TEES'&&owner?.rawRows?.length){
      const nums=(owner.rawRows.join(' ').match(/[+-]?(?:\d+(?:\.\d*)?|\.\d+)/g)||[]).slice(0,4);
      if(nums.length>=2)summary='Node '+nums[0]+' · type '+nums[1];
    }else if(fam==='BEND'&&owner?.rawRows?.length){
      const nums=(owner.rawRows[0].match(/[+-]?(?:\d+(?:\.\d*)?|\.\d+)/g)||[]);
      if(nums[0])summary='Raw radius '+fmtNum(Number(nums[0]),1)+' mm';
    }else if(fam==='REDUCERS'&&el.reducerOutlet){
      summary='Outlet OD '+el.reducerOutlet.od+' × WT '+el.reducerOutlet.wall+' mm';
    }else if(fam==='NODENAME'){
      const names=[el.fromName,el.toName].filter(Boolean).join(' / ');
      if(names)summary=names;
    }
    rows.push('<tr><td>'+badge(fam,'accent')+'</td><td class="num">#'+esc(ptr)+'</td><td>'+esc(summary)+'</td></tr>');
  }
  if(!rows.length)return '<p class="muted compact-note">No auxiliary pointers attached (plain pipe run).</p>';
  return wrapTable(['Family','Ptr','Summary'],rows.join(''),'eng-compact');
}

function renderSelectedElement(el,native){
  const dx=el.delta?.[0]??0,dy=el.delta?.[1]??0,dz=el.delta?.[2]??0;
  const len=Math.hypot(dx,dy,dz);
  const fams=(el.pointers??[]).map((p,i)=>p?FAMILIES[i]:null).filter(f=>f&&f!=='NODENAME'&&f!=='RESTRANT'&&f!=='ALLOWBLS');
  const typeTag=fams[0]||'PIPE';
  const lineVal=el.lineName||el.engineeringProperties?.lineName?.value||'';

  const idRows=[
    ['Route',nodeChip(el.from)+' <span class="muted">→</span> '+nodeChip(el.to)+(el.fromName||el.toName?'<div class="sub-code">'+esc((el.fromName||'—')+' → '+(el.toName||'—'))+'</div>':'')],
    ['Witness','<code>'+esc(el.witness??('ELEMENTS#'+(el.index+1)))+'</code>'],
    ['Line name',lineVal?'<code class="wrap-code">'+esc(lineVal)+'</code>':'<span class="muted">—</span>'],
    ['Delta XYZ (mm)','<span class="num">'+esc([fmtNum(dx,2),fmtNum(dy,2),fmtNum(dz,2)].join(', '))+'</span>'],
    ['Length',numSpan(len,'mm',2)],
  ];
  if(el.reducerOutlet){
    idRows.push(['Reducer outlet','<span class="num">OD '+esc(fmtNum(el.reducerOutlet.od,2))+' · WT '+esc(fmtNum(el.reducerOutlet.wall,3))+' mm</span>']);
  }

  let propBlock='';
  const ep=el.engineeringProperties;
  if(ep&&typeof ep==='object'){
    const activeRows=[],unsetRows=[];
    for(const [k,rec]of Object.entries(ep)){
      if(k==='lineName')continue;
      const label=FIELD_LABELS[k]??k;
      const meta=FIELD_STATUS[rec?.status]??{text:rec?.status??'—',tone:'neutral'};
      const idxHint=rec?.index!=null?'#'+rec.index:'';
      const tip=[idxHint,rec?.raw!=null?'raw '+rec.raw:'',rec?.sourceUnit??''].filter(Boolean).join(' · ');
      const valHtml=rec?.value!=null
        ?'<span class="num" title="'+esc(tip)+'">'+esc(typeof rec.value==='number'?fmtNum(rec.value,5):String(rec.value))+(rec.unit?' <span class="unit">'+esc(rec.unit)+'</span>':'')+'</span>'
        :'<span class="muted" title="'+esc(tip)+'">—</span>';
      const rowHtml='<tr><td>'+esc(label)+(idxHint?' <span class="idx-tag">'+esc(idxHint)+'</span>':'')+'</td><td>'+valHtml+'</td><td>'+badge(meta.text,meta.tone,tip)+'</td></tr>';
      if(rec?.status==='NATIVE_ZERO_UNSET'||rec?.status==='UNSET_UNRESOLVED')unsetRows.push(rowHtml);
      else activeRows.push(rowHtml);
    }
    propBlock='<div class="sub-head">Engineering properties</div>'+
      wrapTable(['Property','Value','Status'],activeRows.join('')||'<tr><td colspan="3" class="muted">No populated properties</td></tr>','eng-compact')+
      (unsetRows.length?'<details class="sub-details"><summary>Unset slots ('+unsetRows.length+')</summary>'+wrapTable(['Slot','Value','Status'],unsetRows.join(''),'eng-compact')+'</details>':'');
  }else if(el.resolvedProperties){
    const rows=Object.entries(el.resolvedProperties).map(([k,v])=>'<tr><td>'+esc(FIELD_LABELS[k]??k)+'</td><td class="num">'+esc(v??'—')+'</td></tr>').join('');
    propBlock='<div class="sub-head">Resolved properties</div>'+wrapTable(['Property','Value'],rows,'eng-compact');
  }

  const auxBlock='<div class="sub-head">Auxiliary pointers</div>'+summarizeOwnersForElement(el,native);

  const rawRows=(el.rawFields??[]).map((val,idx)=>({idx:idx+1,val})).filter(r=>r.val!==0);
  const rawDetails='<details class="raw-json"><summary>Raw element JSON &amp; non-zero native fields ('+rawRows.length+'/'+(el.rawFields?.length??0)+')</summary>'+
    (rawRows.length?wrapTable(['Field #','Raw value'],rawRows.map(r=>'<tr><td class="num">#'+r.idx+'</td><td class="num">'+esc(String(r.val))+'</td></tr>').join(''),'eng-compact'):'')+
    '<pre>'+esc(JSON.stringify(el,null,2))+'</pre></details>';

  return '<details open class="inspector-card"><summary>Selected Element #'+esc(el.index)+' '+badge(typeTag,'accent')+'</summary>'+
    wrapTable(null,idRows.map(([k,v])=>'<tr><th>'+esc(k)+'</th><td>'+v+'</td></tr>').join(''),'eng-kv')+
    propBlock+auxBlock+rawDetails+
  '</details>';
}

function findNodeOwners(nodeId,native){
  const out=[];
  for(const o of native?.owners??[]){
    if(!['SIF&TEES','DISPLMNT','FORCMNT','FLANGES','EQUIPMNT'].includes(o.family))continue;
    const raw=o.rawRows??[];
    const step=o.family==='RESTRANT'?4:(o.family==='SIF&TEES'||o.family==='DISPLMNT'||o.family==='FORCMNT')?Math.max(1,Math.floor(raw.length/2)):raw.length;
    for(let i=0;i<raw.length;i+=step){
      const nums=(raw.slice(i,i+step).join(' ').match(/[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[EeDd][+-]?\d+)?/g)||[]).map(x=>Number(x.replace(/[dD]/g,'E')));
      const nid=nums.length?String(Math.round(nums[0])):null;
      if(nid===String(nodeId)){
        let detail='Type '+(nums[1]??'—');
        if(o.family==='RESTRANT'){
          const cnode=nums[5]>0?' · CNode '+Math.round(nums[5]):'';
          const gap=nums[3]>0?' · gap '+fmtNum(nums[3],2)+' mm':'';
          const mu=Number.isFinite(nums[4])?' · μ '+fmtNum(nums[4],4):'';
          detail='Code '+Math.round(nums[1]??0)+gap+mu+cnode+' · slot '+(i/4+1);
        }
        out.push({family:o.family,pointer:o.pointer,element:o.element,detail});
      }
    }
  }
  for(const r of extractRestraintRecords(native).filter(r=>r.nodeId===String(nodeId))){
    out.push({family:'RESTRANT',pointer:r.pointer,element:r.elementIndex,detail:'Code '+r.typeCode+' · slot '+r.slot+' · raw gap '+fmtNum(r.gapMm,2)+' mm · μ '+fmtNum(r.friction,4)+(r.cnode?' · CNode '+r.cnode:'')+' · owners '+r.ownerElements.join(', ')});
  }
  return out;
}

function renderSelectedNode(node,native){
  const xyz=node.xyz??[0,0,0];
  const frameShort=node.coordinateFrame?.startsWith('ORIGINAL')?'COORDS SEED':'RELATIVE';
  const rows=[
    ['Node ID','<strong>'+esc(node.id)+'</strong>'+(node.nodeName?' '+badge(node.nodeName,'accent'):'')],
    ['Coordinates (mm)','<span class="num">X '+esc(fmtNum(xyz[0],3))+' · Y '+esc(fmtNum(xyz[1],3))+' · Z '+esc(fmtNum(xyz[2],3))+'</span>'],
    ['Component / Frame','Comp #'+esc(node.component)+' '+badge(frameShort,frameShort==='COORDS SEED'?'good':'warn',node.coordinateFrame)],
    ['Pipe OD / Wall','<span class="num">'+(node.od!=null?esc(fmtNum(node.od,2))+' mm':'—')+' / '+(node.wall!=null?esc(fmtNum(node.wall,3))+' mm':'—')+'</span>'],
    ['Incident ('+esc(node.degree)+')','<div class="chip-wrap">'+(node.incident??[]).map(elemChip).join('')+'</div>'],
  ];
  if(node.nameConflicts?.length)rows.push(['Name conflicts',badge(node.nameConflicts.join(', '),'hold')]);

  const attached=findNodeOwners(node.id,native);
  const attachBlock=attached.length
    ?'<div class="sub-head">Attached restraints / fittings</div>'+wrapTable(['Family','Ptr','El','Details'],attached.map(a=>'<tr><td>'+badge(a.family,'accent')+'</td><td>#'+esc(a.pointer)+'</td><td>'+elemChip(a.element)+'</td><td>'+esc(a.detail)+'</td></tr>').join(''),'eng-compact')
    :'';

  return '<details open class="inspector-card"><summary>Selected Node '+esc(node.id)+' '+badge('Deg '+node.degree,'neutral')+'</summary>'+
    wrapTable(null,rows.map(([k,v])=>'<tr><th>'+esc(k)+'</th><td>'+v+'</td></tr>').join(''),'eng-kv')+
    attachBlock+renderNativeHangers(node,native)+rawJsonDisclosure('Raw node JSON',node)+
  '</details>';
}

function renderNativeHangers(node,native){
  const inventory=hangerInventory(native);
  const records=inventory.records.filter(r=>r.node===String(node.id));
  if(!records.length) return '';
  return '<div class="sub-head">Native hanger records · review only</div>'+
    wrapTable(['Slot','CNode','Authority'],records.map(r=>'<tr><td>#'+esc(r.slot)+'</td><td>'+esc(r.cnode??'—')+'</td><td>'+esc(inventory.authority)+'</td></tr>').join(''),'eng-compact')+
    rawJsonDisclosure('Raw hanger records (no spring law inferred)',records);
}
export function renderSelectedEntity(selection,native){
  if(!selection||!native)return '';
  if(selection.kind==='node'){
    const node=native.nodes?.find(a=>a.id===selection.id);
    return node?renderSelectedNode(node,native):'';
  }
  const el=native.elements?.find(a=>a.index===selection.id);
  return el?renderSelectedElement(el,native):'';
}

function formatCellValue(k,v){
  if(v==null)return '<span class="muted">—</span>';
  if((k==='element'||k==='elementIndex'||k==='element_index')&&Number.isInteger(v))return elemChip(v);
  if(k==='elements'&&Array.isArray(v))return '<div class="chip-wrap">'+v.map(x=>Number.isInteger(x)?elemChip(x):esc(x)).join('')+'</div>';
  if((k==='node'||k==='nodeA'||k==='nodeB')&&(typeof v==='string'||typeof v==='number'))return nodeChip(v);
  if(k==='nodes'&&Array.isArray(v))return '<div class="chip-wrap">'+v.map(nodeChip).join('')+'</div>';
  if(/Mm$|residual/i.test(k)&&typeof v==='number')return numSpan(v,'mm',4)+' '+badge('HOLD','hold');
  if(typeof v==='boolean')return badge(v?'YES':'NO',v?'good':'muted');
  if(typeof v==='number')return numSpan(v,'',4);
  if(Array.isArray(v)){
    if(v.every(x=>typeof x==='number'))return '<span class="num">['+v.map(x=>fmtNum(x,4)).join(', ')+']</span>';
    if(v.every(x=>typeof x!=='object'||x===null))return v.map(x=>'<code>'+esc(x)+'</code>').join(', ');
    return '<span class="muted">('+v.length+' items)</span>';
  }
  if(typeof v==='string'){
    if(/^(HOLD|PASS|GOOD|WARN|REVIEW|NONE|TOPOFIX_|DIAGNOSTIC_|NOT_EVALUATED)/.test(v))return badge(v,sevTone(v));
    return '<span class="wrap-code">'+esc(v)+'</span>';
  }
  return '<span class="muted">object</span>';
}

export function renderObjectTable(obj,{title='Details',open=true,skipKeys=[],rawLabel='Raw JSON'}={}){
  if(obj==null||typeof obj!=='object')return obj==null?'':'<p class="muted">'+esc(String(obj))+'</p>';
  const skip=new Set(skipKeys);
  const scalarRows=[],nested=[];
  for(const [k,v]of Object.entries(obj)){
    if(skip.has(k)||v===undefined)continue;
    if(v!==null&&typeof v==='object'&&(!Array.isArray(v)||(v.length&&typeof v[0]==='object'))){
      nested.push([k,v]);
    }else{
      scalarRows.push('<tr><th>'+esc(k)+'</th><td>'+formatCellValue(k,v)+'</td></tr>');
    }
  }
  let nestedHtml='';
  for(const [k,v]of nested){
    if(Array.isArray(v)){
      const cols=[...new Set(v.slice(0,50).flatMap(r=>r&&typeof r==='object'?Object.keys(r):['value']))].slice(0,6);
      const rows=v.slice(0,50).map(r=>'<tr>'+cols.map(c=>'<td>'+formatCellValue(c,r?.[c]??r)+'</td>').join('')+'</tr>').join('');
      nestedHtml+='<div class="sub-head">'+esc(k)+' ('+v.length+')</div>'+wrapTable(cols,rows,'eng-compact');
    }else{
      const subRows=Object.entries(v).map(([sk,sv])=>'<tr><th>'+esc(sk)+'</th><td>'+formatCellValue(sk,sv)+'</td></tr>').join('');
      nestedHtml+='<div class="sub-head">'+esc(k)+'</div>'+wrapTable(null,subRows,'eng-kv');
    }
  }
  return '<details'+(open?' open':'')+' class="inspector-card"><summary>'+esc(title)+'</summary>'+
    (scalarRows.length?wrapTable(null,scalarRows.join(''),'eng-kv'):'')+
    nestedHtml+rawJsonDisclosure(rawLabel,obj)+
  '</details>';
}

export function renderFindingDetails(q){
  if(!q)return '';
  const title=q.kind??q.code??'Finding';
  const sev=q.severity??'INFO';
  const msg=q.detail??q.message??'';
  const xyzCompare=(Array.isArray(q.expectedXYZ)&&Array.isArray(q.existingXYZ))
    ?'<div class="sub-head">Coordinate discrepancy (mm)</div>'+wrapTable(
      ['Axis','Expected','Existing','Δ (Ext − Exp)'],
      ['X','Y','Z'].map((axis,i)=>{
        const a=q.expectedXYZ[i],b=q.existingXYZ[i],d=(typeof a==='number'&&typeof b==='number')?b-a:null;
        return '<tr><th>'+axis+'</th><td>'+numSpan(a,'',4)+'</td><td>'+numSpan(b,'',4)+'</td><td>'+numSpan(d,'',4)+'</td></tr>';
      }).join(''),
      'eng-compact'
    ):'';

  const skip=['kind','severity','detail','message','expectedXYZ','existingXYZ'];
  const scalarRows=[],nested=[];
  for(const [k,v]of Object.entries(q)){
    if(skip.includes(k)||v===undefined)continue;
    if(v!==null&&typeof v==='object'&&(!Array.isArray(v)||(v.length&&typeof v[0]==='object')))nested.push([k,v]);
    else scalarRows.push('<tr><th>'+esc(k)+'</th><td>'+formatCellValue(k,v)+'</td></tr>');
  }
  let nestedHtml='';
  for(const [k,v]of nested){
    if(Array.isArray(v)){
      const cols=[...new Set(v.slice(0,50).flatMap(r=>r&&typeof r==='object'?Object.keys(r):['value']))].slice(0,5);
      nestedHtml+='<div class="sub-head">'+esc(k)+' ('+v.length+')</div>'+wrapTable(cols,v.slice(0,50).map(r=>'<tr>'+cols.map(c=>'<td>'+formatCellValue(c,r?.[c]??r)+'</td>').join('')+'</tr>').join(''),'eng-compact');
    }else{
      nestedHtml+='<div class="sub-head">'+esc(k)+'</div>'+wrapTable(null,Object.entries(v).map(([sk,sv])=>'<tr><th>'+esc(sk)+'</th><td>'+formatCellValue(sk,sv)+'</td></tr>').join(''),'eng-kv');
    }
  }

  return '<details open class="inspector-card"><summary>Exact finding · '+esc(title)+' '+badge(sev,sevTone(sev))+'</summary>'+
    (msg?'<p class="callout">'+esc(msg)+'</p>':'')+
    (scalarRows.length?wrapTable(null,scalarRows.join(''),'eng-kv'):'')+
    xyzCompare+nestedHtml+rawJsonDisclosure('Raw finding JSON',q)+
  '</details>';
}

export function renderMappingEvidenceSummary(r){
  if(!r)return '<p class="muted">Unique reciprocal spatial candidates; no ID fallback. Straight carrier coverage is compared independently.</p>';
  const rows=[
    ['Matched pairs',r.geometry?.pairs?.length??0],
    ['Unresolved nodes',r.geometry?.unresolved?.length??0],
    ['Relocated stations',r.geometry?.relocatedStationCandidates?.length??0],
    ['Interval records',r.geometry?.intervals?.length??0],
    ['Semantic changes',r.semantic?.changes?.length??0],
    ['Authority',badge(r.geometry?.authority??r.status??'—',sevTone(r.status))],
  ];
  const note=r.geometry?.reason??r.geometry?.limitations??r.status;
  return wrapTable(null,rows.map(([k,v])=>'<tr><th>'+esc(k)+'</th><td>'+v+'</td></tr>').join(''),'eng-kv')+
    (note?'<p class="callout">'+esc(note)+'</p>':'');
}

export function renderRegistrationTable(reg,{title='Independent registration receipt'}={}){
  if(!reg)return '';
  if(Array.isArray(reg.registrations)){
    const rows=reg.registrations.map(q=>'<tr><td>'+esc(q.group)+'</td><td>'+esc(q.sourceComponents?.join(', ')??'—')+' → '+esc(q.targetComponents?.join(', ')??'—')+'</td><td>'+badge(q.status,sevTone(q.status))+'</td><td>'+esc(reg.coverage?.find(c=>c.group===q.group)?.matched??'—')+'</td></tr>').join('');
    return '<details open class="inspector-card"><summary>Independent component registrations</summary><p class="callout">'+esc(reg.status)+' · only reviewed component scopes shown in aligned canvas. Unregistered components remain in unresolved ledger.</p>'+wrapTable(['Group','A → B','Review status','Pairs'],rows,'eng-compact')+reg.registrations.filter(q=>q.accepted).map(q=>renderRegistrationTable(q,{title:'Group '+q.group+' registration'})).join('')+rawJsonDisclosure('Raw component scope receipt',reg)+'</details>';
  }
  const trans=Array.isArray(reg.translation)?reg.translation.map(v=>fmtNum(v,3)).join(', ')+' mm':'—';
  const rows=[
    ['Accepted',badge(reg.accepted?'YES':'NO',reg.accepted?'good':'hold')],
    ['Status',badge(reg.status??'—',sevTone(reg.status))],
    ['Components','A #'+esc(reg.sourceComponent??'—')+' → B #'+esc(reg.targetComponent??'—')],
    ['Translation',esc(trans)],
    ['Max residual',numSpan(reg.maxResidualMm,'mm',4)],
    ['Scale / Det',esc(fmtNum(reg.scale??1,4)+' / '+fmtNum(reg.determinant??1,6))],
  ];
  const resRows=(reg.residuals??[]).map(x=>'<tr><td>'+esc(x.source)+'</td><td>'+esc(x.target)+'</td><td>'+numSpan(x.residualMm,'mm',4)+'</td></tr>').join('');
  return '<details open class="inspector-card"><summary>'+esc(title)+'</summary>'+
    wrapTable(null,rows.map(([k,v])=>'<tr><th>'+esc(k)+'</th><td>'+v+'</td></tr>').join(''),'eng-kv')+
    (resRows?'<div class="sub-head">Anchor residuals</div>'+wrapTable(['Source','Target','Residual'],resRows,'eng-compact'):'')+
    rawJsonDisclosure('Raw registration JSON',reg)+
  '</details>';
}

export function renderTargetCoverageTable(items){
 const list=items??[];if(!list.length)return '';
 const remaining=list.filter(q=>q.status!=='FULL_TARGET_COVERAGE'),rows=remaining.slice(0,100).map(q=>'<tr><td>#'+esc(q.elementB)+'</td><td>'+numSpan(q.lengthMm,'',2)+'</td><td>'+numSpan(q.coveredMm,'',2)+'</td><td>'+badge(q.status,'warn')+'</td></tr>').join('');
 return '<details class="inspector-card"><summary>Target coverage ('+(list.length-remaining.length)+' full / '+remaining.length+' review)</summary>'+wrapTable(['Target member','Length mm','Covered mm','Status'],rows,'eng-compact')+'<p class="muted">Complete reverse coverage is required for whole-member review; see interval CSV for every target row.</p></details>';
}
export function renderRelocatedTable(items){
  const list=items??[];
  if(!list.length)return '<details class="inspector-card"><summary>Relocated station proposals (0)</summary><p class="muted compact-note">None detected.</p></details>';
  const rows=list.slice(0,100).map(q=>'<tr><td>'+esc(q.nodeA)+'</td><td>'+esc(q.nodeB)+'</td><td>'+numSpan(q.distanceMm,'',2)+'</td><td>'+badge(q.status,sevTone(q.status))+'</td></tr>').join('');
  return '<details class="inspector-card"><summary>Relocated station proposals ('+list.length+')</summary>'+
    wrapTable(['Node A','Node B','Δ mm','Status'],rows,'eng-compact')+rawJsonDisclosure('Raw relocated JSON',list.slice(0,100))+
  '</details>';
}

export function renderUnresolvedTable(items){
  const list=items??[];
  if(!list.length)return '<details class="inspector-card"><summary>Unresolved nodes (0)</summary><p class="muted compact-note">None.</p></details>';
  const rows=list.slice(0,100).map(u=>'<tr><td>'+badge(u.side,'accent')+'</td><td>'+esc(u.node)+'</td><td>'+badge(u.status,sevTone(u.status))+'</td><td class="num">'+(u.alternatives?.length??0)+'</td></tr>').join('');
  return '<details class="inspector-card"><summary>Unresolved nodes ('+list.length+')</summary>'+
    wrapTable(['Side','Node','Status','Alts'],rows,'eng-compact')+rawJsonDisclosure('Raw unresolved JSON',list.slice(0,100))+
  '</details>';
}

function formatSemanticVal(v){
  if(v==null)return '<span class="muted">—</span>';
  if(typeof v==='object'){
    if(Array.isArray(v.values))return '<code>['+v.values.slice(0,4).map(x=>typeof x==='number'?fmtNum(x,3):esc(x)).join(', ')+(v.values.length>4?'…':'')+']</code>';
    return '<code>'+esc(JSON.stringify(v).slice(0,48))+'</code>';
  }
  return typeof v==='number'?numSpan(v,'',4):esc(String(v));
}

export function renderSemanticChangesTable(items,{title='Semantic changes'}={}){
  const list=items??[];
  if(!list.length)return '<details class="inspector-card"><summary>'+esc(title)+' (0)</summary><p class="muted compact-note">No differences recorded.</p></details>';
  const rows=list.slice(0,100).map(c=>{
    const target=c.nodeA!=null?(c.nodeA+'→'+(c.nodeB??'')):c.elementA!=null?('#'+c.elementA+'→#'+c.elementB):'—';
    const prop=c.field??c.family??c.kind??'—';
    return '<tr><td>'+esc(target)+'</td><td>'+esc(prop)+'</td><td>'+formatSemanticVal(c.a)+'</td><td>'+formatSemanticVal(c.b)+'</td><td>'+badge(c.status??c.authority??'—',sevTone(c.status))+'</td></tr>';
  }).join('');
  return '<details class="inspector-card"><summary>'+esc(title)+' ('+list.length+')</summary>'+
    wrapTable(['Target','Field / Family','A','B','Status'],rows,'eng-compact')+rawJsonDisclosure('Raw semantic JSON',list.slice(0,100))+
  '</details>';
}

export function renderUnassessedTable(items){
  const list=items??[];
  if(!list.length)return '<details class="inspector-card"><summary>Unassessed ('+list.length+')</summary><p class="muted compact-note">None.</p></details>';
  const rows=list.slice(0,100).map(u=>{
    const tgt=u.node??(u.nodeA!=null?u.nodeA+'→'+u.nodeB:u.elementA!=null?'A #'+u.elementA:u.elementB!=null?'B #'+u.elementB:'—');
    const detail=u.detail??u.field??(u.records?u.records.length+' records':u.status??'—');
    return '<tr><td>'+badge(u.kind??'UNASSESSED','warn')+'</td><td>'+esc(tgt)+'</td><td>'+esc(detail)+'</td></tr>';
  }).join('');
  return '<details class="inspector-card"><summary>Unassessed ('+list.length+')</summary>'+
    wrapTable(['Kind','Target','Detail'],rows,'eng-compact')+rawJsonDisclosure('Raw unassessed JSON',list.slice(0,100))+
  '</details>';
}

export function renderMethodCReceipt(r){
  if(!r)return '<p>Candidate search is diagnostic only; no automatic pair promotion.</p>';
  const summaryRows=[
    ['Status',badge(r.status??'—',sevTone(r.status))],
    ['Confirmed pairs',r.pairs?.length??0],
    ['Active overlay scope',esc(r.activeComponent??'—')],
    ['Other/unregistered manual pairs',r.pairs?.filter(p=>p.registrationScope==='UNREGISTERED_COMPONENT_REVIEW').length??0],
    ['Semantic diffs',r.semantic?.changes?.length??0],
    ['Near candidates',r.candidates?.nearSourceCount??'—'],
    ['Collision targets',r.candidates?.collisionTargets?.length??0],
  ];
  if(r.error)summaryRows.push(['Error / Hold',badge(r.error,'hold')]);
  return wrapTable(null,summaryRows.map(([k,v])=>'<tr><th>'+esc(k)+'</th><td>'+v+'</td></tr>').join(''),'eng-kv')+
    (r.transform?renderRegistrationTable(r.transform,{title:'Transform'}):'')+
    (r.routeReview?renderObjectTable(r.routeReview,{title:'Route review',open:false,rawLabel:'Raw route JSON'}):'')+
    (r.semantic?.changes?.length?renderSemanticChangesTable(r.semantic.changes,{title:'Confirmed semantic diffs'}):'')+
    rawJsonDisclosure('Raw Method C receipt JSON',{transform:r.transform,route:r.routeReview,error:r.error,pairs:r.pairs,semantic:r.semantic});
}

export function renderMethodCCandidatesTable(candidates,ledger=null){
  if(!candidates)return '';
  const disposition=new Map((ledger?.rows??[]).map(row=>[String(row.source),row]));
  const rows=(candidates.rows??[]).slice(0,150).map(row=>{
    const d=disposition.get(String(row.source)),span=row.segment?.between?.join('–');
    const context=(row.alternatives??[]).map(a=>a.target+' · '+(Number.isFinite(a.distance)?a.distance.toFixed(3):'—')+' mm · degree '+(row.degree??'—')+'→'+(a.degree??'—')).join('; ');
    return '<tr><td>'+esc(row.source)+'</td><td>'+esc(row.target??span??'—')+'</td><td>'+numSpan(row.distance,'mm',3)+'</td><td>'+esc(context||'—')+'</td><td>'+badge(row.status,sevTone(row.status))+'</td><td>'+esc(d?.disposition?.replaceAll('_',' ')??'—')+(d?.confirmedTarget!=null?' → '+esc(d.confirmedTarget):'')+'</td></tr>';
  }).join('');
  return '<details style="padding:0 14px 12px"><summary>Nearest candidate evidence ('+(candidates.rows?.length??0)+' source nodes)</summary>'+
    wrapTable(['Source','Target / Span','Dist','Alternatives / degree evidence','Status','Review decision'],rows,'eng-compact')+
    rawJsonDisclosure('Raw candidates JSON',candidates)+
    (ledger?rawJsonDisclosure('Full review decision ledger',ledger):'')+
  '</details>';
}

export function renderRevisionHistoryTable(summary){
  if(!summary)return '';
  const metaRows=[
    ['Side / File',esc(summary.side)+' · '+esc(summary.name||'—')],
    ['Revision',esc(summary.revision)+' of '+esc(summary.revisionCount)],
    ['Promoted',summary.promoted?badge(summary.promoted,'good'):badge('Not promoted','muted')],
  ];
  const histRows=(summary.history??[]).map((h,i)=>
    '<tr><td class="num">r'+i+'</td><td><code>'+esc(h.sha?.slice(0,12)??'—')+'</code></td><td>'+badge(h.kind??'—','neutral')+'</td><td>'+esc(h.reason??'—')+'</td></tr>'
  ).join('');
  return '<details open class="inspector-card"><summary>Revision history</summary>'+
    wrapTable(null,metaRows.map(([k,v])=>'<tr><th>'+esc(k)+'</th><td>'+v+'</td></tr>').join(''),'eng-kv')+
    wrapTable(['Rev','SHA','Kind','Reason'],histRows,'eng-compact')+
    rawJsonDisclosure('Raw session summary JSON',summary)+
  '</details>';
}

export function renderTable(headers,rows,{emptyText='No rows recorded.',scroll=true}={}){
  const body=rows.length
    ?rows.map(r=>'<tr>'+r.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')
    :'<tr><td colspan="'+headers.length+'" class="muted">'+esc(emptyText)+'</td></tr>';
  return '<div class="table-wrap'+(scroll?' table-scroll':'')+'"><table class="eng-table eng-compact"><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>';
}

export function renderComponentsTable(native,{open=false}={}){
  const frames=native?.frames??[];
  if(!frames.length)return '';
  const rows=frames.map(f=>{
    const seed=f.coordinateFrame?.startsWith('ORIGINAL');
    const first=f.nodes?.[0];
    const compBtn=first!=null?'<button type="button" class="link-chip" data-sel-node="'+esc(first)+'" title="Jump to component #'+f.component+' (node '+esc(first)+')">#'+esc(f.component)+'</button>':'#'+esc(f.component);
    return '<tr><td>'+compBtn+'</td><td class="num">'+esc(f.nodeCount)+'</td><td>'+badge(seed?'SEEDED':'RELATIVE',seed?'good':'warn',f.coordinateFrame)+'</td><td>'+numSpan(f.seedResidualMm,'mm',4)+'</td></tr>';
  }).join('');
  return '<details'+(open?' open':'')+' class="inspector-card"><summary>Components ('+frames.length+')</summary>'+
    wrapTable(['Comp','Nodes','Frame','Seed Δ'],rows,'eng-compact')+
  '</details>';
}

export function renderMethodCSettingsTable(cOptions){
  const tol=Object.values(cOptions.tolerance??{x:100,y:100,z:100}).join(', ');
  const rows=[
    ['XYZ search tolerance','<input id="cTol" value="'+esc(tol)+'" aria-label="XYZ search tolerance mm">','mm'],
    ['Orientation mode','<select id="orientationMode" aria-label="Orientation mode"><option value="MANUAL_PREVIEW" '+(cOptions.orientationMode==='MANUAL_PREVIEW'?'selected':'')+'>Manual preview</option><option value="AUTO_GEOMETRIC_PREVIEW" '+(cOptions.orientationMode==='AUTO_GEOMETRIC_PREVIEW'?'selected':'')+'>AUTO original geometry (1 anchor; unverified)</option></select>','mode'],
    ['Preview Euler','<input id="euler" value="'+esc((cOptions.euler??[0,0,0]).join(', '))+'" aria-label="Preview Euler degrees">','deg'],
    ['Preview twist','<input id="twist" type="number" value="'+esc(cOptions.twist??0)+'" aria-label="Preview twist degrees">','deg'],
    ['Source route','<input id="routeA" placeholder="start, end" value="'+esc((cOptions.routeA??[]).join(', '))+'" aria-label="Source route">','nodes'],
    ['Target route','<input id="routeB" placeholder="start, end" value="'+esc((cOptions.routeB??[]).join(', '))+'" aria-label="Target route">','nodes'],
  ].map(([label,ctrl,unit])=>'<tr><th>'+esc(label)+'</th><td>'+ctrl+'</td><td class="unit">'+esc(unit)+'</td></tr>').join('');
  return '<div class="sub-head">Registration parameters</div>'+wrapTable(['Parameter','Value','Unit'],rows,'eng-settings');
}

export function renderPickCandidatesTable(candidates){
  const rows=(candidates??[]).map((q,i)=>{
    const xyz=q.xyz??[0,0,0];
    return '<tr><td>'+badge(q.side,'accent')+'</td><td class="num"><strong>'+esc(q.node)+'</strong></td><td class="num">'+esc(xyz[0].toFixed(3))+'</td><td class="num">'+esc(xyz[1].toFixed(3))+'</td><td class="num">'+esc(xyz[2].toFixed(3))+'</td><td><button id="pick'+i+'" class="primary">Select</button></td></tr>';
  }).join('');
  return wrapTable(['Side','Node ID','X (mm)','Y (mm)','Z (mm)','Action'],rows,'eng-compact');
}

export function renderTransferLockedView(){
  const gates=[
    ['Compare writer authority','LOCKED','hold','No comparison result holds writer authority; exports are review evidence only.'],
    ['Transfer transaction','NOT IMPLEMENTED','hold','Independent physical transfer transaction is excluded from this review build.'],
    ['Pointer rebind ledger','NOT IMPLEMENTED','hold','Cross-model restraint/tee/reducer pointer rebinding requires audited transaction custody.'],
    ['Native round-trip qualification','HOLD','hold','Licensed solver acceptance and vendor native round-trip verification remain outside app scope.'],
  ].map(([gate,state,tone,detail])=>'<tr><td><strong>'+esc(gate)+'</strong></td><td>'+badge(state,tone)+'</td><td>'+esc(detail)+'</td></tr>').join('');
  return '<section class="panel"><div class="titleline"><h2>Transfer locked</h2>'+badge('Read-only review build','hold')+'</div>'+
    '<p class="callout">No comparison result has writer authority. Read-only transfer proposal evidence may be reviewed and exported below. No merge or property transfer is performed.</p>'+
    wrapTable(['Qualification gate','State','Requirement / boundary'],gates,'eng-compact')+
  '</section>';
}

export function renderInfoBasisView({repairBasis=[],workbenchBasis=[],search='',area='ALL',statusFilter='ALL'}={}){
  const all=[...repairBasis,...workbenchBasis];
  const areas=['ALL',...new Set(all.map(b=>b.area))];
  const statuses=['ALL',...new Set(all.map(b=>b.status))];
  const q=search.trim().toLowerCase();
  const filtered=all.filter(b=>
    (area==='ALL'||b.area===area)&&
    (statusFilter==='ALL'||b.status===statusFilter)&&
    (!q||[b.id,b.area,b.status,b.title,b.rule,b.evidence].some(x=>String(x).toLowerCase().includes(q)))
  );
  const rows=filtered.map(b=>
    '<tr><td class="num"><code>'+esc(b.id)+'</code></td><td>'+badge(b.area,'neutral')+'</td><td>'+badge(b.status,sevTone(b.status))+'</td><td><strong>'+esc(b.title)+'</strong><div class="basis-rule">'+esc(b.rule)+'</div><div class="sub-code">Evidence: '+esc(b.evidence)+'</div></td></tr>'
  ).join('');
  return '<div class="titleline"><h1>Repair basis and limits</h1><span class="pill">'+filtered.length+' / '+all.length+' source-linked rules</span></div>'+
    '<p class="callout">Historical evidence is not new-app qualification. Transfer remains locked; native CAESAR review, complex repair writing and unresolved source authority remain distinct gates.</p>'+
    '<section class="panel">'+
      '<div class="toolbar">'+
        '<input id="basisSearch" value="'+esc(search)+'" placeholder="Filter by rule, ID, evidence…" style="min-width:220px;flex:1">'+
        '<select id="basisArea" aria-label="Filter by area">'+areas.map(a=>'<option value="'+esc(a)+'" '+(a===area?'selected':'')+'>Area: '+esc(a)+'</option>').join('')+'</select>'+
        '<select id="basisStatus" aria-label="Filter by status">'+statuses.map(s=>'<option value="'+esc(s)+'" '+(s===statusFilter?'selected':'')+'>Status: '+esc(s)+'</option>').join('')+'</select>'+
      '</div>'+
      wrapTable(['ID','Area','Status','Rule & source evidence'],rows||'<tr><td colspan="4" class="muted">No rules match the active filter.</td></tr>','eng-compact')+
    '</section>';
}
