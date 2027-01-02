// Navis review markup adapter. Reads the public exchange/view/comment/rltag
// envelope; never borrows match logic or converts remarks into restraint laws.
import {dimension} from '../workflow-templates/typed-report.mjs';
import {identityToken,identityKey} from './membership.mjs';
const local=n=>n.name.split(':').at(-1),kids=(n,k,ns)=>n.children.filter(x=>local(x)===k&&x.uri===ns);
const textField=id=>({id,kind:'text',selector:'navis:'+id});
export function navisFields(unit,frame){
 const basic=['viewGuid','viewName','tagId','commentId','rawNote','supportHint','noteStatus'].map(textField);
 return basic.concat(['x','y','z'].map(axis=>dimension(unit)==='length'?{id:axis,kind:'numeric',unit,selector:'navis:'+axis,...(frame?{axis}:{})}:textField(axis)));
}
export function navisRole(source,id,{unit,frame}={}){
 return {id,source,type:'Annotation',adapter:'navis-tags',groupBy:[],fields:navisFields(unit,frame),...(unit?{navisUnit:unit}:{}),...(frame?{frame}:{})};
}
const witness=n=>({start:n.start,end:n.end,element:n.name,namespace:n.uri});
const safeScalar=n=>n&&!n.children.length?n.text:undefined;
export function noteTokens(text){
 if(typeof text!=='string')return [];
 const re=/\b(?:DATUM\s+REST|LINE\s+STOP|REST(?:RAINT)?|GUIDE|GAP|LOAD)\b(?:\s*(?:[:=])?\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*(mm|kN|N)\b)?/gi,out=[];
 for(const m of text.matchAll(re)){const token=m[0],category=token.match(/^(DATUM\s+REST|LINE\s+STOP|REST(?:RAINT)?|GUIDE|GAP|LOAD)/i)[0].replace(/\s+/g,' ').toUpperCase();out.push({raw:token,category,offset:m.index,end:m.index+token.length,quantity:m[1]??null,unit:m[2]??null,authority:'PARSED_TEXT_ONLY'})}
 return out;
}
export function navisOccurrences(root,role){
 const ns=root.uri,diagnostics=[],out=[];
 if(local(root)!=='exchange')throw Error('Navis adapter requires exchange XML');
 const rootUnit=root.attributes.units,unit=role.navisUnit;
 const geometryUnitValid=dimension(unit)==='length'&&(!rootUnit||rootUnit===unit);
 if(!geometryUnitValid)diagnostics.push({code:'NAVIS_LENGTH_UNIT_UNRESOLVED',declared:unit??null,sourceUnit:rootUnit??null});
 const viewRoots=kids(root,'viewpoints',ns);if(viewRoots.length!==1)throw Error('Navis exchange must contain one viewpoints section');
 const views=[],stack=[viewRoots[0]];while(stack.length){const n=stack.pop();if(n.uri!==ns)continue;if(local(n)==='view'){views.push(n);continue}if(['viewpoints','viewfolder','folder'].includes(local(n)))for(let i=n.children.length-1;i>=0;i--)stack.push(n.children[i])}
 const guids=new Map();for(const v of views){const g=identityKey(v.attributes.guid);if(g)guids.set(g,(guids.get(g)??0)+1)}
 for(const view of views){
  const guid=view.attributes.guid,name=view.attributes.name,commentGroups=kids(view,'comments',ns),redlineGroups=kids(view,'redlines',ns),comments=commentGroups.flatMap(n=>kids(n,'comment',ns)),tags=redlineGroups.flatMap(n=>kids(n,'rltag',ns)),commentIndex=new Map(),tagCounts=new Map();
  for(const c of comments){const id=identityKey(c.attributes.id);if(!id)continue;if(!commentIndex.has(id))commentIndex.set(id,[]);commentIndex.get(id).push(c)}
  for(const t of tags){const id=identityKey(t.attributes.id);if(id)tagCounts.set(id,(tagCounts.get(id)??0)+1)}
  for(const tag of tags){
   const tagId=tag.attributes.id,commentId=tag.attributes.commentid,cs=commentIndex.get(identityKey(commentId))??[],c=identityToken(commentId)&&cs.length===1&&identityToken(cs[0].attributes.id)?cs[0]:null,bodies=c?kids(c,'body',ns):[],body=bodies.length===1?safeScalar(bodies[0]):undefined;
   const identity=identityToken(guid)&&guids.get(guid)===1&&identityToken(tagId)&&tagCounts.get(tagId)===1&&identityToken(commentId)&&commentGroups.length===1&&redlineGroups.length===1;
   const status=!identity?'AMBIGUOUS_TAG_IDENTITY':!c?'COMMENT_UNRESOLVED':typeof body!=='string'||!body.trim()?'COMMENT_BODY_UNRESOLVED':'COMMENT_RESOLVED';
   const hints=typeof body==='string'?[...new Set(body.match(/\b(?:PS|SL)-[A-Za-z0-9]+(?:\.[A-Za-z0-9]+)*\b/gi)??[])]:[];
   const pos3d=kids(tag,'pos3d',ns),points=pos3d.length===1?kids(pos3d[0],'pos3f',ns):[],point=points.length===1?points[0]:null;
   const values={viewGuid:guid,viewName:name,tagId,commentId,rawNote:body,supportHint:hints.length===1?hints[0]:undefined,noteStatus:status,...(point?{x:point.attributes.x,y:point.attributes.y,z:point.attributes.z}:{})};
   const witnesses=Object.fromEntries(Object.keys(values).map(k=>[k,['viewGuid','viewName'].includes(k)?witness(view):['rawNote','supportHint'].includes(k)&&bodies.length===1?witness(bodies[0]):['x','y','z'].includes(k)&&point?witness(point):witness(tag)]));
   if(status!=='COMMENT_RESOLVED')diagnostics.push({code:status,tagStart:tag.start,viewGuid:guid??null,tagId:tagId??null,commentId:commentId??null});
   if(hints.length>1)diagnostics.push({code:'MULTIPLE_SUPPORT_TEXT_HINTS',tagStart:tag.start,hints});
   if(!point)diagnostics.push({code:'NAVIS_NO_DIRECT_XYZ',tagStart:tag.start}); // bounds are not a point
   out.push({view,tag,comment:c,bodyNode:bodies.length===1?bodies[0]:null,values,witnesses,geometryAllowed:geometryUnitValid&&identity&&!!c,status,tokens:noteTokens(body)});
  }
 }
 return {occurrences:out,diagnostics};
}
