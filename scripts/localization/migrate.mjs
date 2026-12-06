import ts from 'typescript';
import { readFile, writeFile } from 'node:fs/promises';
import {files,human,normalized} from './extract.mjs';
const visible=new Set(['alt','title','label','placeholder','aria-label']);
const skipAttr=new Set(['className','style','name','id','value','defaultValue','href','src','type','key','sizes']);
const used=new Set();
for(const file of files){
 const source=await readFile(file,'utf8');
 const sf=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const edits=[];let count=0;
 const edit=(start,end,value)=>edits.push({start,end,value});
 const wrap=(n)=>{edit(n.getStart(sf),n.getStart(sf),'tr(');edit(n.end,n.end,')');};
 function visit(n,component=false){
  if(ts.isFunctionDeclaration(n)&&n.name&&/^[A-Z]/.test(n.name.text)&&n.body){
   component=true;count++;edit(n.body.getStart(sf)+1,n.body.getStart(sf)+1,'\n  const tr = useTranslate();');
  }
  if(component){
   if(ts.isJsxText(n)&&/[a-zA-Z]/.test(n.text)){
    const text=normalized(n.text);used.add(text);
    edit(n.getStart(sf),n.end,`${/^\s/.test(n.text)?' ':''}{tr(${JSON.stringify(text)})}${/\s$/.test(n.text)?' ':''}`);
   } else if(ts.isJsxAttribute(n)&&visible.has(n.name.getText(sf))&&n.initializer){
    if(ts.isStringLiteral(n.initializer)){const text=n.initializer.text;used.add(normalized(text));edit(n.initializer.getStart(sf),n.initializer.end,`{tr(${JSON.stringify(text)})}`);}
    else if(ts.isJsxExpression(n.initializer)&&n.initializer.expression)wrap(n.initializer.expression);
   } else if(ts.isJsxExpression(n)&&n.expression&&ts.isJsxElement(n.parent)||component&&ts.isJsxExpression(n)&&n.expression&&ts.isJsxFragment(n.parent)){
    wrap(n.expression);
   } else if(ts.isStringLiteral(n)||ts.isNoSubstitutionTemplateLiteral(n)||ts.isTemplateExpression(n)){
    let p=n.parent,skip=false;
    while(p&&!ts.isFunctionDeclaration(p)){
     if(ts.isJsxAttribute(p)){if(skipAttr.has(p.name.getText(sf))||visible.has(p.name.getText(sf)))skip=true;break;}
     if(ts.isJsxExpression(p)&&!ts.isJsxAttribute(p.parent)){skip=true;break;}
     p=p.parent;
    }
    if(!skip){
     if(ts.isStringLiteral(n)&&n.text==='en-GB'&&ts.isCallExpression(n.parent)){edit(n.getStart(sf),n.end,'tr.locale');}
     else {
      const text=ts.isTemplateExpression(n)?n.head.text+n.templateSpans.map((x,i)=>`{${i}}`+x.literal.text).join(''):n.text;
      if(human(text)&&(/\s/.test(text)||/^[A-Z][a-z]/.test(text))){used.add(normalized(text));wrap(n);}
     }
    }
   }
   if(ts.isJsxOpeningElement(n)&&n.tagName.getText(sf)==='form')edit(n.tagName.getStart(sf),n.tagName.end,'LocalizedForm');
   if(ts.isJsxClosingElement(n)&&n.tagName.getText(sf)==='form')edit(n.tagName.getStart(sf),n.tagName.end,'LocalizedForm');
  }
  ts.forEachChild(n,c=>visit(c,component));
 }
 visit(sf);
 if(count){
  edits.sort((a,b)=>b.start-a.start||b.end-a.end);
  let result=source;for(const e of edits)result=result.slice(0,e.start)+e.value+result.slice(e.end);
  const imports='import { useTranslate, LocalizedForm } from "@/components/localization";\n';
  if(result.startsWith('"use client";'))result=result.replace('"use client";','"use client";\n'+imports);
  else result='"use client";\n'+imports+result;
  await writeFile(file,result);
 }
}
await writeFile('scripts/localization/used-static.json',JSON.stringify([...used].sort(),null,2));
console.log('Localized components;',used.size,'static keys');
