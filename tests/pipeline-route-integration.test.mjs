import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildPipelineReview,getReviewedXml,pipelineConverterInput,reviewEvidence} from '../ports/pipeline/core.mjs';
import {convertRoute} from '../ports/converters/core.mjs';
const values={profileId:'normal-metallic',jobName:'SYNTHETIC-INTEGRATION',issueNo:'A',caesarVersion:'14.00',branchName:'B1',lineNo:'LINE-1',outsideDiameterMm:100,wallThickness:6,materialNumber:106,corrosionAllowance:0,insulationThickness:0,insulationDensity:0,fluidDensity:100,hydroPressure:15,pressure1:10,temperature1:120,bendScreeningEnabled:false,emitToInputXml:true,screeningOnlyAcknowledged:true,normalFittingPolicyId:'normal-standard-elbow',normalRadiusD:1.5};
const base={table2Text:'0\t1\n10\t2',table3Text:'PM-001\t0\t0',engineeringValues:values,sourceReference:'Synthetic integration review only'};
const a='at point X=100 Y=200 Z=0',b='at point X=110 Y=200 Z=0',points=a+'\n'+b;
let posted;globalThis.self={postMessage:x=>posted=x};await import('../ports/pipeline/review-worker.mjs');
function worker(raw,token){posted=undefined;self.onmessage({data:{input:{...base,table1Text:raw},token}});assert.equal(posted?.token,token);return posted;}
test('Integrated PR12 route authority: fresh metadata and precision falsifiers through actual worker; positives preserve source bytes',async()=>{
 const cases=[
 ['duplicate-handle','LWPOLYLINE Layer: "R"\nHandle = a\nHandle = b\n'+points,false],
 ['duplicate-open','Open\n\nOpen\n'+points,false],
 ['closed-after-vertices','Open\n'+points+'\n\nClosed',false],
 ['inherited-meta-second-entity','LWPOLYLINE Layer: "R"\nOpen\nlength 10\n'+points+'\n\nLWPOLYLINE Layer: "S"\n'+a+'\n'+b,false],
 ['no-gap-entity','Open\n'+points+'\nLWPOLYLINE Layer: "S"\n'+points,false],
 ['anonymous-split',a+'\n\n'+b,false],
 ['metadata-tail','Open\n'+points+'\n\nHandle = f',false],
 ['precision-excess','Open\nlength 10.0000001\n'+points,false],
 ['zero-length','Open\nlength 0\n'+points,false],
 ['nonplanar','Open\nlength 10\n'+a+'\n'+b.replace('Z=0','Z=1'),false],
 ['unsupported-curvature','Open\nlength 10\n'+a+'\nbulge 1\n'+b,false],
 ['valid-exponent','LWPOLYLINE Layer: "R"\nOpen\nlength 1e1\n'+points,true],
 ['valid-padded','LWPOLYLINE Layer: "R"\n\nSpace: Model space\nHandle = A1\n\nOpen\nlength 10.000\n\n'+points,true],
 ['valid-pages','Open\nlength 10\n'+a+'\nPress ENTER to continue:\n'+b,true]
 ];
 let positiveXml;
 for(const [id,raw,expected] of cases){
  const out=worker(raw,id);assert.equal(!!out.review?.exportAllowed,expected,id);
  if(expected){
   const r=out.review,xml=getReviewedXml(r),input=pipelineConverterInput(r),cv=await convertRoute('xml-to-uxml',input.text,input.filename,input.options);
   assert.equal(cv.ok,true,id);assert.deepEqual(r.output.coordinateRows.map(p=>[p.x,p.y,p.z]),[[100000,200000,1000],[110000,200000,2000]]);
   assert.equal(reviewEvidence(r).table1RouteSheets[0].meta.length,10);assert.equal(reviewEvidence(r).table1RouteSheets[0].meta.measuredHorizontalLength,10);
   if(positiveXml===undefined)positiveXml=xml;else assert.equal(xml,positiveXml,id);
  }else if(out.review){assert.throws(()=>getReviewedXml(out.review),/HOLD/);assert.throws(()=>pipelineConverterInput(out.review),/HOLD/);}
  console.log(JSON.stringify({id,expected,allowed:!!out.review?.exportAllowed,result:'PASS'}));
 }
});
