import {readFile,writeFile} from 'node:fs/promises';
const ro={},ru={};
for(const row of (await readFile('scripts/localization/translations.tsv','utf8')).split('\n')){
 if(!row.trim())continue;const [key,a,b,...extra]=row.split('|').map(x=>x.trim());
 if(!key||!a||!b||extra.length)throw Error('Invalid translation row: '+row);
 if(ro[key])throw Error('Duplicate key: '+key);
 ro[key]=a;ru[key]=b;
}
for(const [locale,data]of Object.entries({ro,ru}))await writeFile(`src/lib/locales/${locale}.json`,JSON.stringify(data,null,2)+'\n');
console.log(Object.keys(ro).length,'complete translation pairs');
