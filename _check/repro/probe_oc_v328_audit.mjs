#!/usr/bin/env node
/**
 * probe_oc_v328_audit.mjs — portable headless-Chrome probe for the v3.28 OC audit toolkit.
 * Run from project root:  node _check/repro/probe_oc_v328_audit.mjs > _check/repro/oc-audit-v328.json
 * Read-only on index.html (page API only); no third-party dependencies; cleans its own profile.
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
const profile = path.join(TOOLS, '.chrome-profile-qa-v328');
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
  let seq = 0; const pending = new Map(); const consoleErrors = []; const pageErrors = [];
  ws.addEventListener('message', async (ev) => {
    let raw = ev.data; if (typeof raw !== 'string') raw = raw instanceof Blob ? await raw.text() : Buffer.from(raw).toString('utf8');
    const msg = JSON.parse(raw);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message)); else p.resolve(msg.result);
    } else if (msg.method === 'Runtime.exceptionThrown') pageErrors.push(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text || 'exception');
    else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
    else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') consoleErrors.push(msg.params.entry.text);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
  const evalJS = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description || r.exceptionDetails.text) + '\n' + expression.slice(0, 400));
    return r.result.value;
  };
  const waitFor = async (expr, timeout = 30000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) { try { if (await evalJS(expr)) return true; } catch (_) {} await sleep(150); }
    throw new Error('waitFor timeout: ' + expr);
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  const url = pathToFileURL(path.join(ROOT, 'index.html')).href;
  await send('Page.navigate', { url });
  await waitFor("!!window.__rotorLab && document.body.classList.contains('ready')", 30000);
  await sleep(800);

  const out = await evalJS(`(() => {
    const L = window.__rotorLab, A = L.ocAudit, res = { version: L.version, steps: [] };
    document.getElementById('layoutMode').value = 'oc';
    document.getElementById('layoutMode').dispatchEvent(new Event('change', { bubbles: true }));
    L.sim.playing = false; L.resetSim();
    res.steps.push({ id: 'oc-entered', layout: L.params.layoutMode, Nr: L.physics.Nr, ocSlots: L.physics.ocSlots.slice() });

    // 1) baseline: default (OC-EF off, coulomb 0, eddy 0) must be bit-identical to the pre-3.28 coast baseline
    L.params.ocRotorDrive = 0; L.params.ocRotorInitialRpm = 80; L.params.ocRotorPhaseDeg = 0; L.params.ocRotorDamping = 0.0006; L.params.ocRotorCoulomb = 0; L.params.ocRotorEddy = 0;
    for (const k of ['A','B','C']) { L.params['ocStatorDamping' + k] = 0.00004; L.params['ocStatorInitialRpm' + k] = 0; L.params['ocStatorPhase' + k] = 0; }
    L.physics.configure(L.params); L.resetSim();
    for (let i = 0; i < 12000 && !L.sim.guard; i++) L.stepPhysics(0.0005);
    const tel0 = L.getTelemetry(), led0 = A.ledger();
    res.baselineCoast6s = { rpm: tel0.rpm, ringRpm: tel0.ocRpm, heat_mJ: tel0.heat_mJ, E_mJ: tel0.E_mJ, residual_uJ: tel0.residual_uJ, guard: tel0.guard };

    // 2) ledger channel check with coulomb + eddy enabled (0.5s, no drive)
    L.params.ocRotorCoulomb = 0.0002; L.params.ocRotorEddy = 0.00005; L.params.ocRotorDamping = 0.0006; L.params.ocRotorInitialRpm = 80; L.params.ocRotorDrive = 0; L.resetSim();
    for (let i = 0; i < 1000; i++) L.stepPhysics(0.0005);
    const ledC = A.ledger(), telC = L.getTelemetry();
    res.lossChannels = { t: L.sim.t, rpm: telC.rpm, heatVisc_mJ: telC.heatVisc_mJ, heatCoulomb_mJ: telC.heatCoulomb_mJ, heatEddy_mJ: telC.heatEddy_mJ, heat_mJ: telC.heat_mJ, residual_uJ: ledC.residual_uJ };
    L.params.ocRotorCoulomb = 0; L.params.ocRotorEddy = 0;

    // 3) Experiment A: zero-drive closed loop
    const tA0 = performance.now(); const zd = A.zeroDrive(); res.zeroDrive = { elapsedMs: +(performance.now() - tA0).toFixed(1), tSpan: zd.tSpan, anyAccel: zd.anyAccel, maxKeepRatio: zd.maxKeepRatio, maxAbsResidual_uJ: zd.maxAbsResidual_uJ, guard: zd.guard, verdict: zd.verdict, sample: zd.rows.filter(r => r.phaseDeg === 0), rowsCount: zd.rows.length };

    // 4) Experiment C: finite-size comparison
    const tF0 = performance.now(); const fin = A.finite();
    res.finite = { elapsedMs: +(performance.now() - tF0).toFixed(1), nseg: fin.nseg, maxAbsPoint_mNm: fin.maxAbsPoint_Nm * 1000, maxAbsFinite_mNm: fin.maxAbsFinite_Nm * 1000, rmsDiff_mNm: fin.rmsDiff_Nm * 1000, relRms: fin.relRms, cycleWorkPoint_J: fin.cycleWorkPoint_J, cycleWorkFinite_J: fin.cycleWorkFinite_J };

    // 5) Casimir audit
    const cas = A.casimir();
    res.casimir = { F_N: cas.F_N, F_mN: cas.F_N * 1000, U_J: cas.U_J, U_pJ: cas.U_J * 1e12, KE80_mJ: cas.rotorKE_80rpm_J * 1000, ratio: cas.ratio_U_to_KE80 };

    // 6) OC-EF derived (static estimate from the video recipe): 50 uT, 1 cm2, 10 Hz reference
    L.params.ocEfOn = true; L.params.ocEfTurns = 1000; L.params.ocEfAreaCm2 = 1; L.params.ocEfRcoil = 10; L.params.ocEfLcoilMh = 10; L.params.ocEfRload = 10; L.params.ocEfShield = false; L.params.ocEfBearthUT = 50; L.params.ocEfInclDeg = 60; L.params.ocEfCoilMode = 'open'; L.params.ocEfDistUT = 0;
    L.params.ocRotorInitialRpm = 80; L.params.ocRotorDrive = 0; L.physics.configure(L.params); L.resetSim();
    const d0 = A.efDerived();
    res.efStatic = { f: d0.f, phiMax: d0.phiMax, emfPeak: d0.emfPeak, emfRms: d0.emfRms, Z: 0, Irms: d0.Irms, Pload: d0.Pload, tauBack: d0.tauBack, earthField_uT: L.physics.ocEarthField(0).map(v => v * 1e6), tauCeil_mNm: L.physics.Nr * L.physics.mr * 50e-6 * 1000 };

    // 7) OC-EF three-group test
    const tE0 = performance.now(); const cmp = A.efCompare();
    res.efCompare = { elapsedMs: +(performance.now() - tE0).toFixed(1), rpmA: cmp.rpmA, rpmB: cmp.rpmB, rpmC: cmp.rpmC, loadB_J: cmp.loadB_J, loadC_J: cmp.loadC_J, coilJouleB_J: cmp.coilJouleB_J, eCoilEndB_J: cmp.eCoilEndB_J, circuitEnergyB_J: cmp.circuitEnergyB_J, coilWorkB_J: cmp.coilWorkB_J, ratioWorkB: cmp.ratioWorkB, workBalanced: cmp.workBalanced, dEmechBA_J: cmp.dEmechBA_J, maxIB_A: cmp.maxIB_A, maxIC_A: cmp.maxIC_A, dRpmBA: cmp.dRpmBA, dRpmCB: cmp.dRpmCB, dErawCB_J: cmp.dErawCB_J, dUeNetB_J: cmp.dUeNetB_J, dHeatCB_J: cmp.dHeatCB_J, dCloseCB_J: cmp.dCloseCB_J, closePct: cmp.closePct, Ue0B_J: cmp.Ue0B_J, UeEndB_J: cmp.UeEndB_J, bSlower: cmp.bSlower, note: cmp.note, cNote: cmp.cNote, guard: cmp.guard, sample: cmp.rows.filter(r => r.phaseDeg === 0) };

    // 8) time-varying disturbance: external input booked (W_env), not free
    L.params.ocEfOn = true; L.params.ocEfShield = false; L.params.ocEfDistUT = 5; L.params.ocEfDistHz = 2; L.params.ocEfCoilMode = 'load'; L.params.ocRotorInitialRpm = 80; L.params.ocRotorDrive = 0; L.resetSim();
    for (let i = 0; i < 2000; i++) L.stepPhysics(0.0005);
    const ledE = A.ledger(), telE = L.getTelemetry();
    res.efDisturbance = { t: L.sim.t, envWork_mJ: telE.efEnvWork_mJ, heatCoil_mJ: telE.heatCoil_mJ, loadJoule_uJ: telE.efLoadJoule_uJ, efCurrent_A: telE.efCurrent_A, residual_uJ: telE.residual_uJ, Ue_mJ: telE.efUe_mJ };

    // 8b) disturbance residual scaling: Ad = 0 / 1 / 5 uT at 2 Hz (same run, sampled every 0.25 s)
    res.distScaling = [];
    for (const Ad of [0, 1, 5]) {
      L.params.ocEfOn = true; L.params.ocEfShield = false; L.params.ocEfDistUT = Ad; L.params.ocEfDistHz = 2; L.params.ocEfCoilMode = 'load'; L.params.ocRotorInitialRpm = 80; L.params.ocRotorDrive = 0; L.resetSim();
      const pts = [];
      for (let i = 0; i < 2000; i++) { L.stepPhysics(0.0005); if ((i + 1) % 500 === 0) { const t = L.getTelemetry(); pts.push({ t: +t.t.toFixed(3), res_uJ: +t.residual_uJ.toFixed(3), env_uJ: +(t.efEnvWork_mJ * 1000).toFixed(3), Ue_uJ: +(t.efUe_mJ * 1000).toFixed(3) }); } }
      res.distScaling.push({ Ad, pts });
    }

    // 9) restore defaults and confirm lab layout untouched
    L.params.ocEfOn = false; L.params.ocEfDistUT = 0; L.params.ocEfCoilMode = 'open';
    document.getElementById('layoutMode').value = 'lab'; document.getElementById('layoutMode').dispatchEvent(new Event('change', { bubbles: true }));
    res.labAfter = { layout: L.params.layoutMode, statorCount: L.params.statorCount, rotorCount: L.params.rotorCount, damping: L.params.damping, drive: L.params.drive, hypothesisMode: L.params.hypothesisMode };
    res.texts = { ef: A.efText().slice(0, 900), ledger: A.ledgerText().slice(0, 400) };
    res.errors = { pageErrors: ${JSON.stringify(pageErrors)}, consoleErrors: ${JSON.stringify(consoleErrors)} };
    return res;
  })()`);
  out.generatedAt = new Date().toISOString();
  out.consoleErrorsLate = consoleErrors; out.pageErrorsLate = pageErrors;
  console.log(JSON.stringify(out, null, 2));
  process.exitCode = 0;
} catch (e) { console.error(e); process.exitCode = 1; }
finally {
  try { ws?.close(); } catch (_) {}
  try { if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore' }); else chrome.kill('SIGKILL'); } catch (_) {}
  await sleep(500);
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); } catch (_) {}
}
