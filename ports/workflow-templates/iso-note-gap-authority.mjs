// Additional report-only evidence admission, not a change to the upstream project.
// Upstream extraction identifies types/phrases; exact original numeric tokens,
// unsupported/negated claims and absence of evidence govern disposition.
import {compareEngineeringGaps,compareRestraintCoverage,parseTypedGaps,parseRestraintEvidence,GAP_KINDS} from './vendor/iso-note/XmlCompareIsoNoteEngineeringRules.js';
const clean=v=>String(v??'').trim();
function exactDecimal(token){const s=token.replace(',','.'),m=s.match(/^(\d+)(?:\.(\d+))?$/);if(!m||m[1].length+(m[2]?.length??0)>128)return null;let n=BigInt(m[1]+(m[2]??'')),p=-(m[2]?.length??0);if(!n)return '0';while(n%10n===0n){n/=10n;p++;}return `${n}e${p}`;}
const kindFromPrefix=s=>{const nearby=s.match(/\b(LINE\s*STOP|LINESTOP|STOP|GUIDE|REST|VERTICAL|BOP\s*(?:TO|AND)\s*TOS)\s*(?:\[|\(|:|-|\s)*$/i)?.[1]??'';return /GUIDE/i.test(nearby)?'guide':/STOP/i.test(nearby)?'lineStop':'rest';};
export function auditGapInput(input,options={}){const text=clean(input),parsed=parseTypedGaps(text,options),evidence=[],issues=[];const add=(kind,code,phrase,offset)=>{if(!issues.some(i=>i.code===code&&i.offset===offset))issues.push({kind,code,phrase,offset});};
 for(const e of parsed.evidence){const phrase=e.phrase,offset=e.offset,end=offset+phrase.length,number=phrase.match(/(\d+(?:[.,]\d+)?)\s*(?:mm|millimet(?:re|er)s?)\b/i),literal=number?.[1]??'',key=exactDecimal(literal);const numericAt=number?offset+number.index:offset,preNumeric=text.slice(Math.max(0,numericAt-12),numericAt);
  // A dash used as a separator may also be a sign. Do not silently discard it
  // or parse the positive suffix of a signed/exponent/partial numeric token.
  const signed=/[-\u2212]\s*$/.test(preNumeric)||/\b(?:GAP|CLEARANCE)\s*(?:[=:]\s*)?[-\u2212]\s*\d/i.test(phrase);const partial=number&&/[\d.,eE+-]/.test(text[numericAt-1]??'')&&!/\s$/.test(preNumeric);
  const unitTail=number?text.slice(numericAt+number[0].length):'';const compoundUnit=/^(?:[A-Za-z0-9²³^]|\s*\/)/.test(unitTail);if(compoundUnit){add(e.kind,'UNSUPPORTED_COMPOUND_GAP_UNIT',phrase,offset);continue;}if(signed||partial){add(e.kind,'SIGNED_OR_PARTIAL_GAP_TOKEN',phrase,offset);continue;}if(!key){add(e.kind,'UNVERIFIED_EXACT_GAP_TOKEN',phrase,offset);continue;}evidence.push({...e,rawDecimal:literal.replace(',','.'),exactKey:key,start:offset,end});
 }
 // Each stated GAP/CLEARANCE requirement must have its own parsed evidence.
 // An extra unknown unit, unitless or malformed requirement cannot disappear
 // from a seemingly matching aggregate. Unqualified language is REVIEW.
 const spans=parsed.evidence.map(e=>[e.offset,e.offset+e.phrase.length]);for(const m of text.matchAll(/\b(?:GAP|CLEARANCE)\b/gi)){if(spans.some(([a,b])=>m.index>=a&&m.index+m[0].length<=b))continue;const prefix=text.slice(Math.max(0,m.index-40),m.index),tail=text.slice(m.index,Math.min(text.length,m.index+100));add(kindFromPrefix(prefix),'UNPARSED_GAP_REQUIREMENT',tail,m.index);}
 if(options.supportGapColumn&&text&&!parsed.evidence.length&&!issues.length)add('rest','UNPARSED_SUPPORT_GAP_VALUE',text,0);
 return {evidence,issues};}
const unique=xs=>[...new Set(xs)];
export function compareAuditedGaps(a,b,identityStatus='MATCH'){
 const base=compareEngineeringGaps(a,b,identityStatus);if(identityStatus!=='MATCH')return base;
 const A=auditGapInput(a,{supportGapColumn:true}),B=auditGapInput(b),byType={...base.byType},changed=new Set(),fieldName={rest:'Rest',guide:'Guide',lineStop:'LineStop'};
 for(const kind of GAP_KINDS){const ea=A.evidence.filter(e=>e.kind===kind),eb=B.evidence.filter(e=>e.kind===kind),keysA=unique(ea.map(e=>e.exactKey)),keysB=unique(eb.map(e=>e.exactKey)),issues=[...A.issues,...B.issues].filter(i=>i.kind===kind);let status=base.byType[kind].status,reason=base.byType[kind].reason;
  if(issues.length){status='REVIEW';reason='Unresolved signed, malformed or unsupported '+kind+' gap evidence; inspect original note and units.';}
  else if(keysA.length>1||keysB.length>1){status='REVIEW';reason='Multiple distinct exact '+kind+' clearances require review.';}
  else if(keysA.length===1&&keysB.length===1&&keysA[0]!==keysB[0]){status='MISMATCH';reason='Different exact '+kind+' clearance in mm.';if(base.byType[kind].status==='MISMATCH')reason=base.byType[kind].reason;}
  const altered=status!==base.byType[kind].status||reason!==base.byType[kind].reason||issues.length>0;
  if(altered){changed.add(kind);byType[kind]={...base.byType[kind],status,reason,s1ExactMm:unique(ea.map(e=>e.rawDecimal)),s2ExactMm:unique(eb.map(e=>e.rawDecimal))};}
 }
 if(!changed.size)return base;
 const unresolved=GAP_KINDS.filter(k=>byType[k].status==='REVIEW'),mismatches=GAP_KINDS.filter(k=>byType[k].status==='MISMATCH'),status=mismatches.length?'MISMATCH':unresolved.length?'REVIEW':GAP_KINDS.some(k=>byType[k].status==='MATCH')?'MATCH':'NOT_SPECIFIED';
 const reason=(mismatches.length?mismatches:unresolved).map(k=>byType[k].reason).join(' ')+(mismatches.length&&unresolved.length?' Other gap types require review.':'');const result={...base,byType,status,reason:reason||base.reason,unresolvedTypes:unresolved,exactEvidence:{A,B,policy:'EXACT_GAP_TOKEN_REVIEW_V1'}};
 for(const kind of changed){const f=fieldName[kind];result['s1'+f+'Mm']=byType[kind].s1ExactMm.join(', ');result['s2'+f+'Mm']=byType[kind].s2ExactMm.join(', ');}return result;
}
// The reference recognizes DO NOT REST; explicit negative/ambiguous guide or
// stop wording is equally unsuitable as positive restraint coverage evidence.
export function additionalRestraintWarnings(note){return [...new Set([...clean(note).matchAll(/\b(?:DO\s+NOT|NO)\s+(?:GUIDE|LINE\s*STOP|LINESTOP)\b/gi)].map(m=>'Negated or ambiguous restraint wording: '+m[0]))];}
export function auditedRestraintEvidence(note){const base=parseRestraintEvidence(note),warnings=additionalRestraintWarnings(note);return warnings.length?{...base,uncertain:[...base.uncertain,...warnings]}:base;}
export function compareAuditedCoverage(a,b,identityStatus='MATCH'){const base=compareRestraintCoverage(a,b,identityStatus);if(identityStatus!=='MATCH')return base;const sourceWarnings=[...clean(a).matchAll(/\b(?:DO\s+NOT|NO)\s+(?:PIPE\s+REST|REST|GUIDE|LINE\s*STOP|LINESTOP)\b/gi)].map(m=>'Negated or ambiguous DTXR wording: '+m[0]);const warnings=[...sourceWarnings,...additionalRestraintWarnings(b)];return warnings.length?{...base,status:'REVIEW',reason:[base.reason,...warnings].join('; ')+'; do not treat parsed positive tokens as verified restraint requirements.',warnings:[...base.warnings,...warnings]}:base;}
