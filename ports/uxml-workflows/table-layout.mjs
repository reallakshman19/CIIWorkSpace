// Explicit source layout; omitted means historical header row/record 1, data 2.
// Never rewrite source bytes or silently infer a header.
import {exactKeys} from '../../core/workflow/contracts.mjs';
export const DEFAULT_TABLE_LAYOUT=Object.freeze({headerRow:1,dataStartRow:2});
export function declaredTableLayout(value){
 if(value===undefined)return undefined;
 exactKeys(value,['headerRow','dataStartRow'],'table layout');
 const {headerRow,dataStartRow}=value;
 if(!Number.isSafeInteger(headerRow)||headerRow<1||headerRow>100001||!Number.isSafeInteger(dataStartRow)||dataStartRow<=headerRow||dataStartRow>100002)throw Error('Choose a valid header row and a later data-start row');
 return headerRow===1&&dataStartRow===2?undefined:{headerRow,dataStartRow};
}
export function chooseTableRows(rows,layout,kind){
 const {headerRow,dataStartRow}=declaredTableLayout(layout)??DEFAULT_TABLE_LAYOUT;
 const header=rows.find(r=>r.ordinal===headerRow);
 if(!header)throw Error(kind==='xlsx'&&headerRow===1?'Worksheet must have header in row 1':'Declared header row/record does not exist');
 if(dataStartRow>(rows.at(-1)?.ordinal??0)+1)throw Error('Declared data-start row/record is outside the source');
 const body=rows.filter(r=>r.ordinal>=dataStartRow);
 return {header,body,selection:{headerRow,dataStartRow,sourceRows:rows.length,excludedRecords:rows.length-body.length-1}};
}
// Inspect-only bounded display: no preview truncation is ever substituted for raw data.
export function unresolvedLayoutPreview(rows,layout,recordLines){
 const {headerRow,dataStartRow}=declaredTableLayout(layout)??DEFAULT_TABLE_LAYOUT;
 const dataRecords=rows.filter(r=>r.ordinal>=dataStartRow).length;
 const selection={headerRow,dataStartRow,sourceRows:rows.length,excludedRecords:rows.length-dataRecords-Number(rows.some(r=>r.ordinal===headerRow))};
 return tableLayoutPreview(rows,selection,recordLines);
}
export function tableLayoutPreview(rows,selection,recordLines){
 const h=selection.headerRow,d=selection.dataStartRow,header=rows.find(r=>r.ordinal===h),after=rows.find(r=>r.ordinal>h),numberedHeader=!!header&&header.cells.length>=2&&Array.from(header.cells).every((v,i)=>String(v??'').trim()===String(i+1))&&!!after?.cells.some(v=>typeof v==='string'&&v.trim()&&!/^\d+$/.test(v.trim())),keep=new Set([...rows.slice(0,6),...rows.filter(r=>r.ordinal===h||r.ordinal>=d&&r.ordinal<d+3)]);
 return {selection,numberedHeader,rows:[...keep].sort((a,b)=>a.ordinal-b.ordinal).map(r=>({ordinal:r.ordinal,...(recordLines?.[r.ordinal-1]?{physicalLine:recordLines[r.ordinal-1][0],physicalEndLine:recordLines[r.ordinal-1][1]}:{}),kind:r.ordinal===h?'HEADER':r.ordinal>=d?'DATA':'EXCLUDED_METADATA',cells:r.cells.slice(0,12).map(x=>{const v=x??'';return v.length>96?v.slice(0,96)+'…':v}),columnCount:r.cells.length}))};
}
