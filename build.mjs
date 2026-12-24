import {inPage} from './inpage.ts';
import {readFileSync,writeFileSync} from 'node:fs';
const html=readFileSync(new URL('demo.template.html',import.meta.url),'utf8');
const source=inPage('T.snap({mode:"diff",reader:"release-demo"})');
if (/<\/script/i.test(source)) throw Error('Unexpected script boundary');
writeFileSync(new URL('demo.html',import.meta.url),html.replace('/*SNAP*/',()=>JSON.stringify(source).slice(1,-1).replaceAll("`","\\u0060").replaceAll("$","\\u0024")));
