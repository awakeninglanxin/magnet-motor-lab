#!/usr/bin/env node
/** build.mjs — inline three.js (r160 global build), CSS and app JS into index.html. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
// Normalize checkout CRLF to LF so a Windows working copy builds byte-identical to the committed/Pages artifact.
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const template = read('src/template.html');
const css = read('src/styles.css');
const appEntry = read('src/app.js');
const appParts = [];
const app = appEntry.replace(/\/\*__APP_PART:([a-z0-9_./-]+)__\*\/\n/gi, (_, rel) => {
  if (rel.includes('..') || !rel.startsWith('app/')) throw new Error('unsafe app part: ' + rel);
  appParts.push(rel);
  return read('src/' + rel);
});
if (appParts.length === 0 || /\/\*__APP_PART:/i.test(app)) throw new Error('app source include expansion failed');
const workbench = read('src/workbench.js');
const three = read('vendor/three.min.js');
const gifenc = read('vendor/gifenc.global.js');
const gapPng = fs.readFileSync(path.join(ROOT, 'screenshots/gap-compare-4panel.png'));
for (const [name, text] of [['template', template], ['css', css], ['app', app], ['workbench', workbench], ['three', three], ['gifenc', gifenc]]) {
  if (!text.trim()) throw new Error(name + ' is empty');
}
if (!app.includes('/*__WORKBENCH__*/')) throw new Error('app missing /*__WORKBENCH__*/');
if (three.includes('</script')) throw new Error('three.min.js contains </script — cannot inline safely');
if (gifenc.includes('</script')) throw new Error('gifenc.global.js contains </script — cannot inline safely');
let html = template;
for (const ph of ['/*__CSS__*/', '/*__THREE__*/', '/*__GIFENC__*/', '/*__APP__*/', '/*__GAP_IMG__*/']) {
  if (!template.includes(ph)) throw new Error('template missing ' + ph);
}
const appCombined = app.replace('/*__WORKBENCH__*/', () => workbench);
if (appCombined.includes('/*__WORKBENCH__*/')) throw new Error('app workbench include failed');
html = html.replace('/*__CSS__*/', () => css)
  .replace('/*__THREE__*/', () => three)
  .replace('/*__GIFENC__*/', () => gifenc)
  .replace('/*__APP__*/', () => appCombined)
  .replace('/*__GAP_IMG__*/', () => 'data:image/png;base64,' + gapPng.toString('base64'));
if (/\/\*__(?:CSS|THREE|GIFENC|APP|WORKBENCH|GAP_IMG)__\*\/|\/\*__APP_PART:/i.test(html)) throw new Error('placeholder remains');
fs.writeFileSync(path.join(ROOT, 'index.html'), html, 'utf8');
const sha = crypto.createHash('sha256').update(html, 'utf8').digest('hex');
fs.writeFileSync(path.join(ROOT, 'index.sha256'), sha + '  index.html\n', 'utf8');
console.log(`Built index.html bytes=${Buffer.byteLength(html, 'utf8')} sha256=${sha}`);
console.log(`app parts=${appParts.length} [${appParts.join(', ')}]`);
console.log(`app merged bytes=${Buffer.byteLength(app, 'utf8')} workbench bytes=${Buffer.byteLength(workbench, 'utf8')} combined app bytes=${Buffer.byteLength(appCombined, 'utf8')} css bytes=${Buffer.byteLength(css, 'utf8')} three bytes=${Buffer.byteLength(three, 'utf8')} gifenc bytes=${Buffer.byteLength(gifenc, 'utf8')}`);
