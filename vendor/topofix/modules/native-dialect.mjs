// Same topology policy, native record envelope only. No dialect conversion.
// The Rust input report and independent native profile must agree before a writer.
export function dialectFromText(text){
 const lines=String(text).split(/\r?\n/),i=lines.findIndex(l=>l.trim().replace(/^\uFEFF/,'')==='#$ VERSION');
 if(i<0)return null;const v=lines[i+1]?.trim().split(/\s+/).map(Number);
 return v?.[0]===5&&[11,14].includes(v[1])?'V'+v[1]:null;
}
export function layoutFor(dialect){
 if(dialect==='V11')return Object.freeze({dialect,sifRows:10,sifSlotRows:5,reducerRows:1,equipmentCountSlot:19});
 if(dialect==='V14')return Object.freeze({dialect,sifRows:14,sifSlotRows:7,reducerRows:2,equipmentCountSlot:18});
 throw Error('Unsupported native dialect');
}
export function admittedProfile(report,dialect=null){
 const ver=report?.header?.version?.[1];const p=[11,14].includes(ver)?'V'+ver:null;
 return p&&(!dialect||dialect===p)&&report.admission==='PASS_BOUNDED_'+p&&report.header.profile===p+'_NATIVE_BOUNDED'&&report.scan_complete===true?p:null;
}
export function rawReducerBlocks(text){
 const dialect=dialectFromText(text);if(!dialect)return [];
 const stride=layoutFor(dialect).reducerRows,ls=text.split(/\r?\n/),i=ls.findIndex(l=>l.trim()==='#$ REDUCERS');if(i<0)return [];
 let j=ls.findIndex((l,k)=>k>i&&l.trim().startsWith('#$'));if(j<0)j=ls.length;
 const rows=ls.slice(i+1,j);if(rows.length%stride!==0)return [];
 const out=[];
 for(let k=0;k<rows.length;k+=stride){const block=rows.slice(k,k+stride);const a=block[0].trim().split(/\s+/).map(v=>Number(v.replace(/[dD]/,'E')));
  out.push(a.length===5&&a.every(Number.isFinite)&&a[0]>0&&a[1]>0?{od_mm:a[0],wt_mm:a[1],outlet_od_mm:a[0],outlet_wt_mm:a[1],raw:a,rawRows:block,dialect}:null);
 }
 return out;
}
