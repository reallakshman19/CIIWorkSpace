import {guardFittingTransaction} from './fitting-transaction.mjs';
import {guardNewReducerPostimage} from './reducer-write-guard.mjs';
import {createScopedProfile,profileKey} from './scoped-review-profile.mjs';
import {shaText,inspectNativeProfile} from './native-profile.mjs';
export const DEFAULT_OPTIONS=Object.freeze({probe_length_mm:25,probe_lateral_mm:1,port_angle_deg:2,gap_mm:7,carrier_perp_mm:1,overlap_mm:1,angle_deg:.5,frame_tolerance_mm:.1,max_pair_checks:500000,dry_run:true});
const copy=v=>structuredClone(v);const must=(v,m)=>{if(!v)throw Error(m)};
export class DocumentSession{
 constructor(side){must(side==='A'||side==='B','Invalid side');this.side=side;this.generation=0;this.name='';this.history=[];this.cursor=-1;this.validation=null;this.promoted=null;this.options=copy(DEFAULT_OPTIONS);this.reviewProfile=createScopedProfile('prepare:'+side)}
 get current(){return this.history[this.cursor]??null}get original(){return this.history[0]??null}get canUndo(){return this.cursor>0}get canRedo(){return this.cursor+1<this.history.length}
 async load(name,bytes){const rev=++this.generation;must(bytes instanceof Uint8Array,'Original bytes required');must(bytes.byteLength>0&&bytes.byteLength<=128*1024*1024,'Invalid file size');
  const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),round=new TextEncoder().encode(text);must(round.length===bytes.length&&round.every((x,i)=>x===bytes[i]),'Non-byte-preserving input encoding');
  const sha=await shaText(text);if(rev!==this.generation)return false;this.name=String(name);this.history=[Object.freeze({text,sha,reason:'ORIGINAL',parent:null,kind:'original',at:new Date().toISOString()})];this.cursor=0;this.validation=null;this.promoted=null;return true}
 invalidate(){this.generation++;this.validation=null;this.promoted=null}
 setOptions(options){this.options={...DEFAULT_OPTIONS,...options};this.invalidate()}
 setReviewProfile(overrides){const next=createScopedProfile('prepare:'+this.side,overrides);if(profileKey(next)!==profileKey(this.reviewProfile)){this.reviewProfile=next;this.invalidate();}return this.reviewProfile;}
 async ticket(){must(this.current,'No loaded file');return Object.freeze({side:this.side,generation:this.generation,sha:this.current.sha,profileKey:profileKey(this.reviewProfile),optionsHash:await shaText(JSON.stringify(this.options))})}
 async currentTicket(t){const same=()=>!!this.current&&t.side===this.side&&t.generation===this.generation&&t.sha===this.current.sha&&t.profileKey===profileKey(this.reviewProfile);if(!same())return false;const options=JSON.stringify(this.options),hash=await shaText(options);return same()&&options===JSON.stringify(this.options)&&t.optionsHash===hash}
 async acceptValidation(ticket,report){must(await this.currentTicket(ticket),'Stale validation receipt');must(report.sourceSha===ticket.sha,'Validation digest mismatch');const inherited=this.history.slice(0,this.cursor+1).filter(h=>h.receipt?.engineeringHold===true);this.validation={ticket,report:inherited.length?{...report,engineeringHold:true,revisionReviewHold:inherited.map(h=>({sha:h.sha,reason:h.reason,basis:h.receipt.basis}))}:report};return this.validation}
 async commit(ticket,preview,{confirmed=false,reason='Reviewed repair'}={}){
  must(confirmed===true,'Explicit reviewed confirmation required');ticket=copy(ticket);preview=copy(preview);must(await this.currentTicket(ticket),'Stale write preview');must(preview.source_sha256===ticket.sha&&typeof preview.output_text==='string','Preview source or output missing');const hash=await shaText(preview.output_text);must(hash===preview.post_sha256,'Postimage digest mismatch');must(hash!==ticket.sha,'No change in working copy');
  const native=inspectNativeProfile(preview.output_text,{frameTol:this.options.frame_tolerance_mm});must(native.ok&&native.geometryOk,'Postimage native admission or geometry gate failed');guardNewReducerPostimage(this.current.text,preview.output_text,preview);const commitOptions=JSON.stringify(this.options);await guardFittingTransaction(this.current.text,preview,copy(this.options));must(await this.currentTicket(ticket),'Source changed during commit');must(ticket.generation===this.generation&&ticket.sha===this.current?.sha&&ticket.profileKey===profileKey(this.reviewProfile)&&commitOptions===JSON.stringify(this.options),'Source changed during commit');
  this.history.splice(this.cursor+1);this.history.push(Object.freeze({text:preview.output_text,sha:hash,parent:ticket.sha,reason:String(reason),kind:preview.kind??'reviewed-repair',receipt:copy({...preview,output_text:undefined}),at:new Date().toISOString()}));this.cursor++;this.invalidate();return this.current
 }
 undo(){must(this.canUndo,'Nothing to undo');this.cursor--;this.invalidate();return this.current}
 redo(){must(this.canRedo,'Nothing to redo');this.cursor++;this.invalidate();return this.current}
 restoreOriginal(){must(this.original,'No file');this.cursor=0;this.invalidate();return this.current}
 async promote({acknowledgeHold=false}={}){
  must(this.validation&&await this.currentTicket(this.validation.ticket),'Run current validation first');const v=this.validation.report;
  must(v.native?.ok&&v.native?.geometryOk,'Physical comparison requires admitted geometry');
  const hold=v.engineeringHold===true||v.topologyGate!=='TOPOFIX_CHECKS_PASS'||this.history.slice(0,this.cursor+1).some(h=>h.receipt?.engineeringHold===true);must(!hold||acknowledgeHold,'Explicit diagnostic-only acknowledgement required for unresolved checks');
  this.promoted=Object.freeze({side:this.side,sha:this.current.sha,generation:this.generation,optionsHash:this.validation.ticket.optionsHash,authority:hold?'DIAGNOSTIC_REVIEW_ONLY':'VALIDATED_GEOMETRY_REVIEW_ONLY',validation:this.validation.report});return this.promoted
 }
 getExport(){must(this.current,'No file');return this.current.text}
 summary(){return {side:this.side,name:this.name,originalSha:this.original?.sha??null,currentSha:this.current?.sha??null,revision:this.cursor,revisionCount:this.history.length,reviewProfile:this.reviewProfile,promoted:this.promoted?.authority??null,history:this.history.map(({sha,parent,reason,kind,at,receipt})=>({sha,parent,reason,kind,at,receipt}))}}
}
export class WorkbenchSession{
 constructor(){this.A=new DocumentSession('A');this.B=new DocumentSession('B');this.methods=new Map();this.methodEpoch=0;this.methodTokens={A:0,C:0,RECONCILE:0}}
 side(s){must(s==='A'||s==='B','Invalid document side');return this[s]}
 pair(){must(this.A.current&&this.B.current&&this.A.promoted&&this.B.promoted,'Promote prepared A and B first');must(this.A.promoted.sha===this.A.current.sha&&this.B.promoted.sha===this.B.current.sha,'Stale promoted file');return {a:this.A.current,b:this.B.current,generations:[this.A.generation,this.B.generation],epoch:this.methodEpoch,methodTokens:{...this.methodTokens},authority:[this.A.promoted.authority,this.B.promoted.authority],validation:[this.A.promoted.validation,this.B.promoted.validation]}}
 invalidateMethods(){this.methodEpoch++;this.methods.clear();for(const k of Object.keys(this.methodTokens))this.methodTokens[k]++}
 invalidateMethod(method){must(['A','C','RECONCILE'].includes(method),'Unknown method');this.methodTokens[method]++;this.methods.delete(method);if(method!=='RECONCILE'){this.methodTokens.RECONCILE++;this.methods.delete('RECONCILE')}}
 commitMethod(method,pair,receipt){must(['A','C','RECONCILE'].includes(method),'Method B TBA / disabled');const c=this.pair();must(c.a.sha===pair.a.sha&&c.b.sha===pair.b.sha&&c.epoch===pair.epoch&&c.methodTokens[method]===pair.methodTokens[method]&&JSON.stringify(c.generations)===JSON.stringify(pair.generations),'Stale comparison pair');must(receipt.sourceSha===c.a.sha&&receipt.targetSha===c.b.sha,'Compare receipt hash mismatch');this.methods.set(method,receipt);if(method!=='RECONCILE'){this.methodTokens.RECONCILE++;this.methods.delete('RECONCILE')}return receipt}
 currentMethod(method){const r=this.methods.get(method);if(!r||r.sourceSha!==this.A.current?.sha||r.targetSha!==this.B.current?.sha||!this.A.promoted||!this.B.promoted)return null;return r}
}
