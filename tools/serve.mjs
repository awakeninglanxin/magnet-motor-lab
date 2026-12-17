#!/usr/bin/env node
/**
 * Zero-dependency local preview for magnet-motor-lab.
 * Usage: node tools/serve.mjs [--port 4173] [--host 127.0.0.1] [--no-open]
 * The page is a self-contained single file; this server is only a convenient
 * loopback origin for localhost testing alongside the GitHub Pages URL.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const TOOLS = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(TOOLS);
const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback; };
const host = arg('host', '127.0.0.1');
const port = Number(arg('port', process.env.PORT || 4173));
const noOpen = process.argv.includes('--no-open');
const mime = { '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.md': 'text/markdown; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.gif': 'image/gif', '.pdf': 'application/pdf', '.sha256': 'text/plain; charset=utf-8' };
const server = http.createServer((req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); res.end('Method Not Allowed'); return; }
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    let target = path.resolve(ROOT, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (target !== ROOT && !target.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end('Forbidden'); return; }
    const rel = path.relative(ROOT, target).split(path.sep);
    if (rel[0] === '_scratch' || rel.some((part) => part.startsWith('.'))) { res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Forbidden local-only path'); return; }
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Not found: ' + pathname); return; }
    const type = mime[path.extname(target).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': fs.statSync(target).size, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(target).pipe(res);
  } catch (e) { res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Bad request: ' + e.message); }
});
server.listen(port, host, () => {
  const url = `http://${host}:${port}/`;
  console.log('magnet-motor-lab local preview: ' + url);
  console.log('GitHub Pages: https://awakeninglanxin.github.io/magnet-motor-lab/');
  console.log('Serving: ' + ROOT + ' (loopback only by default). Press Ctrl+C to stop.');
  if (!noOpen) {
    try {
      if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore', windowsHide: true, detached: true }).unref();
      else if (process.platform === 'darwin') spawn('open', [url], { stdio: 'ignore', detached: true }).unref();
      else spawn('xdg-open', [url], { stdio: 'ignore', detached: true }).unref();
    } catch (_) { /* opening the browser is optional */ }
  }
});
server.on('error', (e) => { console.error('Local preview failed: ' + e.message); process.exitCode = 1; });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => server.close(() => process.exit(0)));
