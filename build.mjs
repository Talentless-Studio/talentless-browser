import { inPage } from './inpage.ts';
import { readFileSync, writeFileSync } from 'node:fs';

const html = readFileSync(new URL('demo.template.html', import.meta.url), 'utf8');
if (html.split('/*SNAP*/').length !== 2) throw Error('Expected exactly one snapshot slot');
// A second reader can show every reference without consuming the diff reader's baseline.
const source = inPage('({read:()=>T.snap({mode:"diff",reader:"release-demo"}),full:()=>T.snap({reader:"map"}),find:T.find})');
if (/<\/script/i.test(source)) throw Error('Unexpected script boundary');
const body = JSON.stringify(source).slice(1, -1).replaceAll("`", "\\u0060").replaceAll("$", "\\u0024");
writeFileSync(new URL('demo.html', import.meta.url), html.replace('/*SNAP*/', () => body));
