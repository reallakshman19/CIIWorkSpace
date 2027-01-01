import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nativeEncodingNotice} from '../ui/native-encoding-notice.mjs';
import {asciiUniform} from '../core/transfer-preview.mjs';
for(const version of ['V11','V14'])for(const direction of ['A_TO_B','B_TO_A'])for(const bad of ['A','B']){
 test(version+' '+direction+' '+bad+' encoding warning retains existing admission',()=>{
  const clean='VERSION '+version+'\nELEMENTS\n1 2\n', unicode=clean+'NAME Å\n',a=bad==='A'?unicode:clean,b=bad==='B'?unicode:clean;
  assert.equal(asciiUniform(a)&&asciiUniform(b),false);
  const role=(direction==='A_TO_B'&&bad==='A'||direction==='B_TO_A'&&bad==='B')?'Source':'Target';
  const text=nativeEncodingNotice(a,b,direction);assert.ok(text.includes(role+' '+bad+': non-ASCII'));assert.ok(text.includes('policy remains unchanged'));assert.ok(text.includes('Review proposals and evidence remain available'));
 });
}
test('Clean ASCII LF and CRLF do not show encoding warning',()=>{assert.equal(nativeEncodingNotice('V11\n1\n','V14\r\n2\r\n','A_TO_B'),'')});
test('Mixed CRLF/LF and standalone CR identify the affected revisions',()=>{const msg=nativeEncodingNotice('ABC\r\nD\n','ABC\rD','A_TO_B');assert.ok(msg.includes('Source A: mixed'));assert.ok(msg.includes('Target B: mixed'))});
