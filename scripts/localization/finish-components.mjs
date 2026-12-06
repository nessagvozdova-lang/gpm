import ts from 'typescript';import{readFile,writeFile}from'node:fs/promises';
for(const file of ['src/components/admin.tsx','src/components/customer.tsx','src/components/catalog.tsx','src/components/shell.tsx']){
 let source=await readFile(file,'utf8');const sf=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),edits=[];
 function visit(n){
  if(ts.isJsxElement(n)&&n.openingElement.tagName.getText(sf)==='option'&&!n.openingElement.attributes.properties.some(a=>a.name?.getText(sf)==='value')){
   const e=n.children.find(ts.isJsxExpression)?.expression;
   if(e&&ts.isCallExpression(e)&&e.expression.getText(sf)==='tr')edits.push({p:n.openingElement.end-1,end:n.openingElement.end-1,text:` value={${e.arguments[0].getText(sf)}}`});
  }
  if(ts.isCallExpression(n)&&n.expression.getText(sf)==='money'&&n.arguments.length<3){const count=n.arguments.length;edits.push({p:n.arguments.end,end:n.arguments.end,text:(source[n.arguments.end-1]===','?'':',')+(count===1?' "EUR",':'')+' tr.locale'});}
  if(ts.isStringLiteral(n)&&n.text==='en-GB')edits.push({p:n.getStart(sf),end:n.end,text:'tr.locale'});
  ts.forEachChild(n,visit);
 }
 visit(sf);for(const e of edits.sort((a,b)=>b.p-a.p))source=source.slice(0,e.p)+e.text+source.slice(e.end);
 // Customer-authored details are data, not UI vocabulary.
 for(const expr of ['s.user?.name','r.user.name','r.body','u.name','m.name','m.message','m.subject','m.email','o.name','a.name','order.name','order.address.line1','order.address.city','selectedOrder.name','selectedOrder.email','selectedOrder.address.line1','selectedOrder.address.city'])source=source.replaceAll(`tr(${expr})`,expr);
 await writeFile(file,source);
}
