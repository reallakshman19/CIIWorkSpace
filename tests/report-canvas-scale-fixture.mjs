import {createHash} from 'node:crypto';
// independent synthetic oracle: IDs are unique text and each target is exactly
// 25mm from its corresponding source; all other IDs cannot match.
export function scaleFixture(n){
 const A=['ID,X,Y,Z,Value'],B=['ID,X,Y,Z,Value'],expected=['"SOURCE ROW","TARGET ROW","CANDIDATE STATUS","REASON","Field 1 A","Field 1 B","Field 1 STATUS"'];
 for(let i=0;i<n;i++){const j=i+1,id='ID-'+String(j).padStart(6,'0'),x=i*100;
  A.push(`${id},${x},${i%17},${i%11},old`);B.push(`${id},${x+25},${i%17},${i%11},new`);
  expected.push(`"r${j}","r${j}","UNIQUE_CANDIDATE_EVIDENCE","CANDIDATE_REVIEW","old","new","DIFFERENT"`);
 }
 const csv=expected.join('\r\n')+'\r\n';return {A:A.join('\n'),B:B.join('\n'),csv,sha:createHash('sha256').update(csv).digest('hex')};
}
