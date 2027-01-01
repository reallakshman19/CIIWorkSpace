import {test} from 'node:test';
import assert from 'node:assert/strict';
import {exactNativeIdentity,nativeIdentityIndex,mappedIdentityHold,exactNativeCoordinate,exactCoordsRow,mappedIdentityReason} from '../core/native-identity.mjs';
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
 const model={elements:[{index:0,from:'19',to:'20'},{index:1,from:'19',to:'30'}],seeds:[{node:'20',xyz:[0,0,0]}]};
 const rows=Array(30).fill('');rows[0]=row('19','20');rows[15]=row('0x13','30');
 const x=nativeIdentityIndex(model,{sections:new Map([['ELEMENTS',rows],['COORDS',['  '+'1'.padStart(13),row('2.0D+1','0')+'0'.padStart(13)+'0'.padStart(13)]]])});
 assert.deepEqual([...x],['19']);assert.equal(mappedIdentityHold(x,new Set(),{node:'30'},{node:'30'}),false);assert.equal(mappedIdentityHold(x,new Set(),{nodes:['19','20']},{nodes:['19','20']}),true);
});

test('Exact native COORDS rows validate complete fields, width, prefix and decimal round trip',()=>{
 const f=x=>String(x).padStart(13,' '),seed={node:'10',xyz:[0,1040,-2.125]};
 const row='  '+[10,'0E+20','1.04D+3','-2.125'].map(f).join('');
 for(const suffix of ['', '   '])assert.ok(exactCoordsRow(row+suffix,seed));
 for(const bad of [row+'XYZ',row+'\t','X '+row.slice(2),row.slice(1),row.slice(0,-1),row.slice(0,15)+f('0X')+row.slice(28)])assert.equal(exactCoordsRow(bad,seed),false,bad);
 for(const [v,n] of [['1.04D+3',1040],['-0',0],['0E+300',0],['1.234567E-9',1.234567e-9]])assert.ok(exactNativeCoordinate(f(v),n),v);
 for(const [v,n] of [['1E-400',0],['1.00001E-323',1e-323],['1E+309',Infinity],['212000.0000X',212000],['0x10',16],['1',2]])assert.equal(exactNativeCoordinate(f(v),n),false,v);
});
test('Malformed COORDS seed holds its complete propagated frame, not independent frame',()=>{
 const f=x=>String(x).padStart(13),el=(a,b)=>'  '+f(a)+f(b),row=(n,s)=>'  '+f(n)+f(s)+f(0)+f(0),rows=Array(30).fill('');
 rows[0]=el(10,20);rows[15]=el(30,40);
 const model={elements:[{index:0,from:'10',to:'20'},{index:1,from:'30',to:'40'}],seeds:[{node:'10',xyz:[0,0,0]},{node:'30',xyz:[1040,0,0]}],frames:[{nodes:['10','20'],witnesses:['10']},{nodes:['30','40'],witnesses:['30']}]};
 const build=(count='  '+f(2),a=row(10,0)+'junk',b=row(30,1040))=>nativeIdentityIndex(model,{sections:new Map([['ELEMENTS',rows],['COORDS',[count,a,b]]])});
 const x=build();assert.deepEqual([...x],['10','20']);assert.match(mappedIdentityReason(x,new Set(),{node:'20'},{node:'20'}),/COORDS/);assert.equal(mappedIdentityHold(x,new Set(),{nodes:['30','40']},{nodes:['30','40']}),false);
 assert.deepEqual([...build('  '+f('2X'))],['10','20','30','40']);
 assert.deepEqual([...build('  '+f(2),row(10,0))],[]);
});
