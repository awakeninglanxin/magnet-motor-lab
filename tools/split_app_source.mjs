#!/usr/bin/env node
/**
 * Split src/app.js into ordered closure fragments without changing build semantics.
 * Dry-run by default; use --apply once. Re-running after the split is a no-op.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENTRY = path.join(ROOT, 'src', 'app.js');
const PART_DIR = path.join(ROOT, 'src', 'app');
const BACKUP = path.join(ROOT, '_scratch', 'source-split-backup', 'app-v329-presplit.js');
const APPLY = process.argv.includes('--apply');
const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const directives = (names, nl) => names.map((name) => `/*__APP_PART:app/${name}__*/`).join(nl) + nl;
const expand = (entry, inMemory = null) => entry.replace(/\/\*__APP_PART:([a-z0-9_./-]+)__\*\/\r?\n/gi, (_, rel) => {
  if (rel.includes('..') || !rel.startsWith('app/')) throw new Error('Unsafe app part: ' + rel);
  if (inMemory) {
    if (!inMemory.has(rel)) throw new Error('Missing in-memory app part: ' + rel);
    return inMemory.get(rel);
  }
  return fs.readFileSync(path.join(ROOT, 'src', rel), 'utf8');
});

const original = fs.readFileSync(ENTRY, 'utf8');
if (original.includes('/*__APP_PART:')) {
  const merged = expand(original);
  console.log(JSON.stringify({ ok: true, alreadySplit: true, entryBytes: Buffer.byteLength(original), mergedBytes: Buffer.byteLength(merged), mergedSha256: sha(merged) }, null, 2));
  process.exit(0);
}

const nl = original.includes('\r\n') ? '\r\n' : '\n';
const marks = {
  geometry: '  /* ───────────────────────────── constants / geometries ───────────────────────────── */',
  physics: '  /* ───────────────────────────── magnetic physics ───────────────────────────── */',
  controls: '  /* ───────────────────────────── camera / orbit ───────────────────────────── */',
  fields: '  /* ───────────────────── 2D |B| cloud map + 3D field glyphs ───────────────────── */',
  audit: '  /* ═══════════════════════════════════════════════════════════════════════════' + nl + '     v3.28 OC AUDIT TOOLKIT',
  workbench: '/*__WORKBENCH__*/',
  analysis: '  /* ───────────── azimuthal Fourier decomposition of the actual dipole field ───────────── */',
  tuner: '  /* ───────────────────── one-click ideal sustained-rotation tuner ───────────────────── */',
  boot: '  /* ───────────────────────────── boot ───────────────────────────── */'
};
const at = {};
for (const [key, mark] of Object.entries(marks)) {
  const i = original.indexOf(mark);
  if (i < 0 || original.indexOf(mark, i + 1) >= 0) throw new Error('Missing or duplicate split marker: ' + key);
  at[key] = i;
}
const afterWorkbench = at.workbench + marks.workbench.length + nl.length;
const ranges = [
  ['00-core.js', 0, at.geometry],
  ['10-geometry.js', at.geometry, at.physics],
  ['20-physics.js', at.physics, at.controls],
  ['30-controls.js', at.controls, at.fields],
  ['40-field-lines.js', at.fields, at.audit],
  ['50-oc-audit.js', at.audit, at.workbench],
  ['60-visual-extras.js', afterWorkbench, at.analysis],
  ['70-field-analysis.js', at.analysis, at.tuner],
  ['80-tuner-loop.js', at.tuner, at.boot],
  ['90-boot-api.js', at.boot, original.length]
];
for (let i = 1; i < ranges.length; i++) {
  if (ranges[i][1] < ranges[i - 1][1]) throw new Error('Non-monotonic split at ' + ranges[i][0]);
}
const before = ranges.slice(0, 6).map((r) => r[0]);
const after = ranges.slice(6).map((r) => r[0]);
const entry = directives(before, nl) + marks.workbench + nl + directives(after, nl);
const parts = new Map(ranges.map(([name, start, end]) => ['app/' + name, original.slice(start, end)]));
const merged = expand(entry, parts);
const plan = ranges.map(([name, start, end]) => ({ file: 'src/app/' + name, bytes: Buffer.byteLength(original.slice(start, end), 'utf8'), start, end }));
if (merged !== original) {
  let i = 0; while (i < merged.length && merged[i] === original[i]) i++;
  throw new Error('Lossless reconstruction failed at character ' + i);
}
console.log(JSON.stringify({ ok: true, apply: APPLY, sourceBytes: Buffer.byteLength(original, 'utf8'), sourceSha256: sha(original), entryBytes: Buffer.byteLength(entry, 'utf8'), parts: plan }, null, 2));
if (!APPLY) process.exit(0);

fs.mkdirSync(PART_DIR, { recursive: true });
fs.mkdirSync(path.dirname(BACKUP), { recursive: true });
fs.writeFileSync(BACKUP, original, 'utf8');
if (!fs.existsSync(BACKUP) || fs.readFileSync(BACKUP, 'utf8') !== original) throw new Error('Backup verification failed');
for (const [name, start, end] of ranges) fs.writeFileSync(path.join(PART_DIR, name), original.slice(start, end), 'utf8');
fs.writeFileSync(ENTRY, entry, 'utf8');
if (expand(fs.readFileSync(ENTRY, 'utf8')) !== original) throw new Error('Post-write reconstruction failed');
console.log('APPLIED | backup=' + path.relative(ROOT, BACKUP) + ' | merged SHA-256=' + sha(original));
