import {reviewEnvelope,revisionRef,artifactDescriptor,scopeOf} from './review-contract.mjs';
import {validateScopedProfile,profileKey} from './scoped-review-profile.mjs';
const arr=x=>Array.isArray(x)?x:[];
const formatFor=n=>/\.uxml$/i.test(n)?'UXML':/\.cii$/i.test(n)?'CII':/\.xml$/i.test(n)?'XML':/\.tsv$/i.test(n)?'TSV':/\.json$/i.test(n)?'JSON':/\.zip$/i.test(n)?'ZIP':'BYTES';
export function adaptReview(scope,result={},options={}){
 scopeOf(scope);const profile=validateScopedProfile(scope,options.profile);
 const candidateSha=options.sha??result.sourceSha??result.sourceSha256??null;
 const revision=revisionRef(scope,{sha:typeof candidateSha==='string'&&/^[a-f0-9]{64}$/i.test(candidateSha)?candidateSha:null,revision:options.revision??null,profileKey:profileKey(profile)});
 let groups={},descs=[];
 const artifact=(name,format,available,role='review')=>artifactDescriptor(scope,{name,format,role,availability:available?'AVAILABLE':'UNAVAILABLE',revision});
 if(scope.startsWith('prepare:')){
  groups={native:result.native?.problems,topology:result.topo?.issues,profile:options.profileIssues??result.bendProposals,diagnostic:result.legacyValidation?.issues};
  descs=[artifact('original.CII','CII',!!options.sha,'source'),artifact('working.CII','CII',!!options.sha),artifact('validation.json','JSON',!!result.native,'evidence')];
 }else if(scope==='pipeline'){
  groups={geometry:arr(result.warnings).filter(w=>!arr(result.profileIssues).includes(w)),sourceReadiness:[...arr(result.blockers),...arr(result.localBlockers)],profile:result.profileIssues};
  descs=[artifact('coordinate.tsv','TSV',!!result.output?.coordinateText),artifact('pipeline.input.xml','InputXML',!!result.exportAllowed),artifact('pipeline.uxml','UXML',!!result.exportAllowed),artifact('review.json','JSON',!!result.output,'evidence')];
 }else if(scope==='xml-builder'){
  groups={builder:result.warnings,inputXml:result.hold,uxml:result.uxmlHold,profile:result.bendProposals?.map(p=>({...p,code:'BUILDER_BEND_PROPOSAL',message:p.warning}))};
  const pending=arr(result.shortPlan).some(x=>x.eligible)&&!result.dropDecision;
  descs=[artifact('builder.xml','XML',!!result.xmlText),artifact('builder.psi.xml','PSI XML',!!result.psiXmlText&&!arr(result.uxmlHold).length&&!pending),artifact('builder.input.xml','InputXML',!!result.inputXmlText&&!pending),artifact('builder-review.json','JSON',!!result.xmlText,'evidence')];
 }else if(scope==='compare'){
  groups={geometry:[...arr(result.geometry?.unresolved),...arr(result.manualGeometry?.unresolved)],semantic:result.semantic?.unassessed,registration:result.error?[result.error]:[],reconciliation:arr(result.rows).filter(r=>!r.selected)};
  descs=[artifact('compare-review.json','JSON',!!result.method,'evidence')];
 }else if(scope==='names'){
  groups={names:result.conflicts??result.diagnostics??result.issues,operation:result.error?[result.error]:[]};
 }else if(scope==='converters'){
  groups={converter:[...arr(result.logs?.stderr),...(result.reason?[result.reason]:[]),...(result.reviewMessage?[result.reviewMessage]:[])]};
  descs=arr(result.outputs).map(o=>artifact(o.name,formatFor(o.name),!!(o.text!=null||o.base64!=null),/\.json$/i.test(o.name)?'evidence':'review'));
 }
 return reviewEnvelope(scope,{revision,profile,groups,artifacts:descs});
}
