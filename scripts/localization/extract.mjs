import ts from 'typescript';
import {readFile,writeFile} from 'node:fs/promises';
export const human = text => /[a-zA-Z]/.test(text) && !/^(?:https?:|\/|\.\/|@|#)/.test(text) && !/^[\w.-]+\/[\w./*-]+$/.test(text) && !/^[a-z\d]+(?:-[a-z\d]+)+$/.test(text) && !/^(?:[A-Z\d_]+|en-GB|en-IE|Europe\/Chisinau)$/.test(text);
export const normalized = text => text.replace(/\s+/g,' ').trim();
export const files=['src/components/admin.tsx','src/components/catalog.tsx','src/components/customer.tsx','src/components/information.tsx','src/components/shell.tsx','src/app/error.tsx','src/app/not-found.tsx'];
const keys=new Set();
for(const file of [...files,'src/components/store-provider.tsx','src/app/[[...slug]]/page.tsx','src/lib/commerce.ts','src/lib/upload.ts','src/lib/auth.ts','src/lib/validation.ts','src/app/api/store/[...path]/route.ts','prisma/seed.ts']) {
 const sf=ts.createSourceFile(file,await readFile(file,'utf8'),ts.ScriptTarget.Latest,true,file.endsWith('tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
 function visit(node){
  if(ts.isJsxText(node)){const text=normalized(node.text);if(/[A-Za-z]/.test(text))keys.add(text);}
  else if(ts.isStringLiteral(node)||ts.isNoSubstitutionTemplateLiteral(node)){const text=normalized(node.text);if(human(text)&&(/\s/.test(text)||/^[A-Z][a-z]/.test(text)))keys.add(text);}
  else if(ts.isTemplateExpression(node)){const value=node.head.text+node.templateSpans.map((x,i)=>`{${i}}`+x.literal.text).join('');if(human(value))keys.add(normalized(value));}
  ts.forEachChild(node,visit);
 }
 visit(sf);
}
await writeFile('scripts/localization/strings.json',JSON.stringify([...keys].sort(),null,2));
console.log(keys.size,'candidate strings');
