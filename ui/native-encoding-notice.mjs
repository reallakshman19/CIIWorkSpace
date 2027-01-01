import {asciiUniform} from '../core/transfer-preview.mjs';
// Display the pre-existing conservative native-write scope without altering a receipt or admission.
export function nativeEncodingNotice(a,b,direction){
 const sides=direction==='B_TO_A'?[['Source B',b],['Target A',a]]:[['Source A',a],['Target B',b]];
 const problems=[];
 for(const [label,text] of sides){
  if(typeof text!=='string'||asciiUniform(text))continue;
  const reasons=[];
  if(/[^\x09\x0A\x0D\x20-\x7E]/.test(text))reasons.push('non-ASCII or unsupported control characters');
  if(/\r(?!\n)/.test(text)||/\r\n/.test(text)&&/(?<!\r)\n/.test(text))reasons.push('mixed or unsupported line endings');
  problems.push(label+': '+(reasons.join('; ')||'non-uniform native text encoding'));
 }
 return problems.length?'Native review-copy scope warning — '+problems.join(' · ')+'. The existing ASCII/uniform-line-ending policy remains unchanged. Review proposals and evidence remain available; no encoding normalization or native write is inferred.':'';
}
