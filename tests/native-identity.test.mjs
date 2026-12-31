import {test} from 'node:test';
import assert from 'node:assert/strict';
import {exactNativeIdentity,nativeIdentityIndex,mappedIdentityHold} from '../core/native-identity.mjs';
test('Endpoint decimal identity compares exact coefficient and exponent, never rounded Number',()=>{
 const f=t=>t.padStart(13,' ');
 for(const v of ['19','19.0000000000','1.9D+1','190E-1','+19','019'])assert.equal(exactNativeIdentity(f(v), '19'),true,v);
 for(const v of ['0x13','0b10011','19.0000000001','19.00001','1E-400','Infinity','NaN','20','-19','0'])assert.equal(exactNativeIdentity(f(v),'19'),false,v);
 assert.equal(exactNativeIdentity(f('1.0000000001'),'1'),false);
 assert.equal(exactNativeIdentity(f('9.00719925E15'),'9007199250000000'),true);
 assert.equal(exactNativeIdentity(f('9.00719925E16'),'90071992500000000'),false);
});
test('All endpoint witnesses and matching seed checked, unrelated node remains independent',()=>{
 const row=(a,b)=>'  '+a.padStart(13,' ')+b.padStart(13,' ');
 const model={elements:[{index:0,from:'19',to:'20'},{index:1,from:'19',to:'30'}],seeds:[{node:'20'}]};
 const rows=Array(30).fill('');rows[0]=row('19','20');rows[15]=row('0x13','30');
 const x=nativeIdentityIndex(model,{sections:new Map([['ELEMENTS',rows],['COORDS',['1',row('2.0D+1','0')]]])});
 assert.deepEqual([...x],['19']);assert.equal(mappedIdentityHold(x,new Set(),{node:'30'},{node:'30'}),false);assert.equal(mappedIdentityHold(x,new Set(),{nodes:['19','20']},{nodes:['19','20']}),true);
});
