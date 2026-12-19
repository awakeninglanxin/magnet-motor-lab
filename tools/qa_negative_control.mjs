#!/usr/bin/env node
/** Runtime negative controls: known-bad OC-EF sign mutations must fail the real QA predicates. */
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, '_check', 'repro', 'oc-negative-controls-v329.json');
const TMP = path.join(ROOT, '_scratch', 'negative-controls');
fs.mkdirSync(TMP, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const argChrome = process.argv.indexOf('--chrome');
const CHROME = argChrome >= 0 ? process.argv[argChrome + 1] : (process.env.CHROME_PATH || ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => fs.existsSync(p)));
if (!CHROME) throw new Error('Chrome not found; set CHROME_PATH');
const original = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const mutations = [
  { id: 'tauCoil-reversed', file: 'tauCoil-reversed.html', before: 'tauCoil = (I * dFluxMotion) / oldW;', after: 'tauCoil = -(I * dFluxMotion) / oldW;' },
  { id: 'W-env-sign-broken', file: 'W-env-sign-broken.html', before: 'sim.efEnvWork += (physics.ocEarthDipoleEnvPower(sim.theta, sim.ocAngles, sim.t) - I * dFluxExp) * h;', after: 'sim.efEnvWork -= (physics.ocEarthDipoleEnvPower(sim.theta, sim.ocAngles, sim.t) - I * dFluxExp) * h;' }
];
const pages = [{ id: 'original', file: path.join(ROOT, 'index.html') }];
for (const m of mutations) {
  const count = original.split(m.before).length - 1;
  if (count !== 1) throw new Error('Mutation anchor count for ' + m.id + ': ' + count);
  const target = path.join(TMP, m.file);
  fs.writeFileSync(target, original.replace(m.before, m.after), 'utf8');
  if (fs.readFileSync(target, 'utf8') === original) throw new Error('Mutation did not change ' + m.id);
  pages.push({ id: m.id, file: target });
}

const port = await new Promise((resolve, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'magnet-motor-lab-negative-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-sync', '--disable-extensions', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
let ws;
try {
  let target;
  for (let i = 0; i < 80 && !target; i++) {
    try { const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = list.find((x) => x.type === 'page'); } catch (_) {}
    if (!target) await sleep(200);
  }
  if (!target) throw new Error('No Chrome page target');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
  let seq = 0; const pending = new Map(); const pageErrors = [];
  ws.addEventListener('message', async (ev) => {
    let raw = ev.data; if (typeof raw !== 'string') raw = raw instanceof Blob ? await raw.text() : Buffer.from(raw).toString('utf8');
    const msg = JSON.parse(raw);
    if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); if (msg.error) p.reject(new Error(msg.error.message)); else p.resolve(msg.result); }
    else if (msg.method === 'Runtime.exceptionThrown') pageErrors.push(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text || 'exception');
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
  const evalJS = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  await send('Page.enable'); await send('Runtime.enable');
  const rows = [];
  for (const page of pages) {
    const errorStart = pageErrors.length;
    await send('Page.navigate', { url: pathToFileURL(page.file).href });
    const t0 = Date.now(); let ready = false;
    while (Date.now() - t0 < 30000) { try { ready = await evalJS("!!window.__rotorLab && document.body.classList.contains('ready')"); } catch (_) {} if (ready) break; await sleep(150); }
    if (!ready) throw new Error('Boot failed: ' + page.id);
    const result = await evalJS(`(()=>{
      const L=window.__rotorLab,A=L.ocAudit,W=L.workbench;
      W.applyPreset('ef-load');L.sim.playing=false;
      const cmp=A.efCompare({steps:180,phases:[0],h:.001});
      W.applyPreset('ef-load');L.sim.playing=false;L.params.ocEfDistUT=5;L.params.ocEfDistHz=2;L.params.ocEfCoilMode='load';L.resetSim();
      for(let i=0;i<2000;i++)L.stepPhysics(.0005);
      const t=L.getTelemetry();
      return{tau:{bSlower:cmp.bSlower,workBalanced:cmp.workBalanced,ratioWorkB:cmp.ratioWorkB,dRpmBA:cmp.dRpmBA},env:{work_mJ:t.efEnvWork_mJ,residual_uJ:t.residual_uJ,guard:t.guard}};
    })()`);
    const tauPass = result.tau.bSlower && result.tau.workBalanced;
    const envPass = result.env.work_mJ > 0 && Math.abs(result.env.residual_uJ) < .2 && !result.env.guard;
    rows.push({ id: page.id, ...result, tauPass, envPass, pass: tauPass && envPass, errors: pageErrors.slice(errorStart) });
  }
  const originalRow = rows.find((r) => r.id === 'original');
  const badRows = rows.filter((r) => r.id !== 'original');
  const pass = !!originalRow?.pass && badRows.every((r) => !r.pass && r.errors.length === 0) && !originalRow.errors.length;
  const report = { schema: 'magnet-motor-lab/negative-controls/v1', version: '3.29.0', pass, criterion: 'original must pass; tauCoil reversal and W_env sign corruption must each fail the same runtime predicates', rows, generatedAt: new Date().toISOString() };
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify(report, null, 2));
  if (!pass) process.exitCode = 1;
} finally {
  try { ws?.close(); } catch (_) {}
  try { if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore' }); else chrome.kill('SIGKILL'); } catch (_) {}
  await sleep(500);
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); } catch (_) {}
}
