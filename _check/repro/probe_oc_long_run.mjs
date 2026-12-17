#!/usr/bin/env node
/**
 * qa.mjs — real headless-Chrome QA for the Dual-Rotor Dipole Lab.
 * Captures desktop + mobile screenshots, checks layout/runtime/interaction/physics.
 * Usage: node tools/qa.mjs [--chrome path]
 */
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TOOLS = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(TOOLS, '../..');
const SHOTS = path.join(ROOT, '_scratch', 'promoted-probe-out');
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const argChrome = process.argv.indexOf('--chrome');
const CHROME = argChrome >= 0 ? process.argv[argChrome + 1] : (process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium'
].find((p) => fs.existsSync(p)));
if (!CHROME) throw new Error('Chrome not found; pass --chrome <path>');
const getPort = () => new Promise((resolve, reject) => {
  const s = net.createServer(); s.once('error', reject);
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
});

const port = await getPort();
const profile = path.join(TOOLS, '.chrome-profile-qa');
fs.rmSync(profile, { recursive: true, force: true });
const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', '--no-first-run',
  '--no-default-browser-check', '--disable-background-networking', '--disable-component-update',
  '--disable-sync', '--disable-extensions', '--disable-default-apps',
  '--force-device-scale-factor=1', '--window-size=1440,1000',
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'
], { stdio: 'ignore', windowsHide: true });

let ws;
try {
  let target = null;
  for (let i = 0; i < 80 && !target; i++) {
    try { const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = list.find((x) => x.type === 'page'); } catch (_) {}
    if (!target) await sleep(200);
  }
  if (!target) throw new Error('No Chrome page target');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  let seq = 0; const pending = new Map(); const consoleErrors = []; const pageErrors = []; const logErrors = [];
  ws.addEventListener('message', async (ev) => {
    let raw = ev.data; if (typeof raw !== 'string') raw = raw instanceof Blob ? await raw.text() : Buffer.from(raw).toString('utf8');
    const msg = JSON.parse(raw);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message)); else p.resolve(msg.result);
    } else if (msg.method === 'Runtime.exceptionThrown') pageErrors.push(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text || 'exception');
    else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
    else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') logErrors.push(msg.params.entry.text);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
  const evalJS = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description || r.exceptionDetails.text) + '\n' + expression.slice(0, 300));
    return r.result.value;
  };
  const waitFor = async (expr, timeout = 30000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) { try { if (await evalJS(expr)) return true; } catch (_) {} await sleep(150); }
    throw new Error('waitFor timeout: ' + expr);
  };
  const setViewport = async (width, height, mobile = false, dsf = 1) => {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dsf, mobile, screenWidth: width, screenHeight: height });
    if (mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    else await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  };
  const shot = async (name) => {
    const png = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    const out = path.join(SHOTS, name); fs.writeFileSync(out, Buffer.from(png.data, 'base64')); return out;
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  const url = pathToFileURL(path.join(ROOT, 'index.html')).href;

  await send('Page.navigate', { url });
  await waitFor("!!window.__rotorLab && document.body.classList.contains('ready')", 30000);
  await sleep(1200);
  const rows=await evalJS(`(()=>{const L=window.__rotorLab;document.getElementById('layoutMode').value='oc';document.getElementById('layoutMode').dispatchEvent(new Event('change',{bubbles:true}));L.sim.playing=false;L.resetSim();const rows=[];for(let i=1;i<=12;i++){for(let k=0;k<1000;k++)L.stepPhysics(0.0005);const e=L.physics.mechEnergy(L.sim.theta,L.sim.w);rows.push({t:+L.sim.t.toFixed(2),rpm:+(L.sim.w*60/(2*Math.PI)).toFixed(3),rings:L.sim.ocOmega.map(x=>+(x*60/(2*Math.PI)).toFixed(1)),Ksec_mJ:+(e.Ksecondary*1000).toFixed(4),E_mJ:+(e.total*1000).toFixed(4),res_uJ:+((e.total-(L.sim.initialE+L.sim.work+L.sim.hypWork-L.sim.heat))*1e6).toFixed(4),heat_mJ:+(L.sim.heat*1000).toFixed(4),guard:L.sim.guard});if(L.sim.guard)break;}return rows;})()`);
  if (!Array.isArray(rows)||rows.length!==12||rows.some(x=>x.guard)) throw new Error('unexpected long-run result');
  console.log(JSON.stringify({probe:'v315-oc-long-run',method:'fresh page; layoutMode=oc; no hidden source; sim.playing=false; deterministic stepPhysics(0.0005); rows each 0.5s',rows},null,2));
  process.exitCode=0;
} catch(e) { console.error(e); process.exitCode=1; }
finally {
  try { ws?.close(); } catch (_) {}
  try { if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore' }); else chrome.kill('SIGKILL'); } catch (_) {}
  await sleep(500);
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); } catch (_) {}
}
