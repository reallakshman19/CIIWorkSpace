// Legacy clash XML is imported as an observation, not a physical verdict.
import {dimension} from '../workflow-templates/typed-report.mjs';
import {familyRoot} from './staged.mjs';
import {identityToken,identityKey} from './membership.mjs';
const local=n=>n.name.split(':').at(-1),kids=(n,k,ns)=>n.children.filter(x=>x.uri===ns&&local(x)===k),scalar=n=>n&&!n.children.length?n.text:undefined,unique=a=>[...new Set(a.filter(Boolean))];
const field=id=>({id,kind:'text',selector:'clash:'+id});
export function clashFields(unit,frame){return ['clashGuid','clashName','clashStatus','testName','rawDistance','objectA','objectB','scopeA','scopeB','familyA','familyB','pathA','pathB','identityStatus'].map(field).concat(['x','y','z'].map(id=>dimension(unit)==='length'?{id,kind:'numeric',unit,selector:'clash:'+id,...(frame?{axis:id}:{})}:field(id)))}
export function clashRole(source,id,{unit,frame}={}){return {id,source,type:'ClashObservation',adapter:'clash-observations',groupBy:[],fields:clashFields(unit,frame),...(unit?{clashUnit:unit}:{}),...(frame?{frame}:{})}}
function side(n,ns){const path=kids(n,'pathlink',ns),nodes=path.length===1?kids(path[0],'node',ns).map(scalar).filter(v=>typeof v==='string'):[],smart=kids(n,'smarttags',ns).flatMap(x=>kids(x,'smarttag',ns)),names=unique(smart.filter(x=>kids(x,'name',ns).length===1&&scalar(kids(x,'name',ns)[0])==='Item Name').flatMap(x=>kids(x,'value',ns).map(scalar)));
 const last=nodes.at(-1),identity=names.length===1?names[0]:!names.length?last:undefined,conflict=names.length>1||!!(last&&identity&&last.trim()!==identity.trim());
 const scopes=unique(nodes.filter(x=>/\/B\d+$/i.test(x.trim()))),families=unique([identity,...nodes].map(familyRoot));return {identity:conflict?undefined:identity,rawIdentity:identity??null,scope:scopes.length===1?scopes[0]:undefined,family:families.length===1?families[0]:undefined,path:JSON.stringify(nodes),conflict:conflict||scopes.length>1||families.length>1};
}
// Shared row interpreter for the full hierarchy and streaming compact storage.
// The raw source paths and occurrence offsets have identical meaning in both.
export function readClashRow(n,test,ns){
 const groups=kids(n,'clashobjects',ns),objects=groups.length===1?kids(groups[0],'clashobject',ns):[],a=objects.length===2?side(objects[0],ns):{},b=objects.length===2?side(objects[1],ns):{},geo=kids(n,'clashpoint',ns),points=geo.length===1?kids(geo[0],'pos3f',ns):[],p=points.length===1?points[0]:null,guid=n.attributes.guid;
 const identityInvalid=!identityToken(guid)||objects.length!==2||a.conflict||b.conflict||!a.identity||!b.identity;
 const values={clashGuid:guid,clashName:n.attributes.name,clashStatus:n.attributes.status,testName:test.attributes.name,rawDistance:n.attributes.distance,objectA:a.identity,objectB:b.identity,scopeA:a.scope,scopeB:b.scope,familyA:a.family,familyB:b.family,pathA:a.path,pathB:b.path,...(p?{x:p.attributes.x,y:p.attributes.y,z:p.attributes.z}:{})};
 return {node:{start:n.start,end:n.end},test:{start:test.start,end:test.end,attributes:test.attributes},values,raw:{attributes:n.attributes,pathA:a.path??null,pathB:b.path??null,rawIdentityA:a.rawIdentity??null,rawIdentityB:b.rawIdentity??null,sourceDistance:n.attributes.distance??null},position:p?{start:p.start,end:p.end}:null,identityInvalid};
}
export function finalizeClashRows(rows,root,role){
 const unit=root.attributes.units,valid=dimension(role.clashUnit)==='length'&&(!unit||unit===role.clashUnit),counts=new Map(),diagnostics=[],occurrences=[];
 for(const n of rows){const k=identityKey(n.values.clashGuid);if(k)counts.set(k,(counts.get(k)??0)+1)}
 for(const n of rows){const guid=n.values.clashGuid,state=n.identityInvalid||counts.get(guid)!==1?'OBSERVATION_IDENTITY_REVIEW':'OBSERVATION_SOURCE_ONLY';
  if(state!=='OBSERVATION_SOURCE_ONLY')diagnostics.push({code:state,start:n.node.start,guid:guid??null});
  occurrences.push({...n,values:{...n.values,identityStatus:state},geometryAllowed:valid});
 }
 return {occurrences,diagnostics};
}
export function clashOccurrences(root,role){
 const ns=root.uri;
 if(local(root)!=='exchange')throw Error('Expected legacy clash exchange XML');
 const tests=kids(root,'batchtest',ns).flatMap(n=>kids(n,'clashtests',ns)).flatMap(n=>kids(n,'clashtest',ns));
 if(!tests.length)throw Error('No clash test inventory');
 const rows=tests.flatMap(test=>kids(test,'clashresults',ns).flatMap(n=>kids(n,'clashresult',ns)).map(n=>readClashRow(n,test,ns)));
 return finalizeClashRows(rows,root,role);
}
