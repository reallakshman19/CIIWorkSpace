// Parser strictly limited to the XML Builder's own generated tag stream (not a
// general XML import parser). This is the same serializer used for the source
// receipt: text escapes &, < and >, the only attribute is the fixed PSI root
// namespace, and there are no comments, processing instructions or mixed content.
export function generatedXmlTree(xml){
  const declaration='<?xml version="1.0" encoding="UTF-8"?>';
  if(!xml.startsWith(declaration))throw Error('Generated XML declaration missing');
  const doc={children:[]},stack=[doc];
  const decode=s=>s.replace(/&(?:amp|lt|gt);/g,m=>({'&amp;':'&','&lt;':'<','&gt;':'>'})[m]);
  const token=/<\/?[A-Za-z][A-Za-z0-9_]*(?: xmlns="http:\/\/aveva.com\/pipeStress116.xsd")?>|[^<]+/gy;
  token.lastIndex=declaration.length;
  while(token.lastIndex<xml.length){
    const at=token.lastIndex,m=token.exec(xml);if(!m)throw Error('Unexpected generated XML at '+at);
    const v=m[0],parent=stack.at(-1);
    if(v.startsWith('</')){
       if(stack.length<2||v.slice(2,-1)!==parent.localName)throw Error('Unbalanced generated XML');
       stack.pop();continue;
    }
    if(v.startsWith('<')){
       if(parent.textContent?.trim())throw Error('Mixed content is not generated XML');
       const name=v.slice(1,-1).split(' ')[0],child={localName:name,children:[],textContent:''};
       if(v.includes(' ')&&(stack.length!==1||name!=='PipeStressExport'))throw Error('Unexpected generated XML attributes');
       parent.children.push(child);stack.push(child);continue;
    }
    if(parent===doc||parent.children.length){if(v.trim())throw Error('Unexpected generated XML text');}
    else {if(/&(?!(?:amp|lt|gt);)/.test(v))throw Error('Unexpected generated XML entity');parent.textContent+=decode(v);}
  }
  if(stack.length!==1||doc.children.length!==1||doc.children[0].localName!=='PipeStressExport')throw Error('Incomplete generated PSI tree');
  return doc;
}
