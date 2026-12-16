#!/usr/bin/env node
/** build.mjs — inline three.js (r160 global build), CSS and app JS into index.html. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const template = read('src/template.html');
const css = read('src/styles.css');
const app = read('src/app.js');
const three = read('vendor/three.min.js');
for (const [name, text] of [['template', template], ['css', css], ['app', app], ['three', three]]) {
  if (!text.trim()) throw new Error(name + ' is empty');
}
if (three.includes('</script')) throw new Error('three.min.js contains </script — cannot inline safely');
let html = template;
for (const ph of ['/*__CSS__*/', '/*__THREE__*/', '/*__APP__*/']) {
  if (!template.includes(ph)) throw new Error('template missing ' + ph);
}
html = html.replace('/*__CSS__*/', () => css)
  .replace('/*__THREE__*/', () => three)
  .replace('/*__APP__*/', () => app);
if (/\/\*__(?:CSS|THREE|APP)__\*\//.test(html)) throw new Error('placeholder remains');
fs.writeFileSync(path.join(ROOT, 'index.html'), html, 'utf8');
const sha = crypto.createHash('sha256').update(html, 'utf8').digest('hex');
fs.writeFileSync(path.join(ROOT, 'index.sha256'), sha + '  index.html\n', 'utf8');
console.log(`Built index.html bytes=${Buffer.byteLength(html, 'utf8')} sha256=${sha}`);
console.log(`app.js bytes=${app.length} css bytes=${css.length} three bytes=${three.length}`);
