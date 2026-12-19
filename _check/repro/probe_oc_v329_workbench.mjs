#!/usr/bin/env node
/** v3.29 workbench/UI regression probe. Run from project root; no third-party packages. */
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
const TOOLS = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(TOOLS, '../..');
const SHOTS = path.join(ROOT, '_scratch', 'promoted-probe-out');
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROME = process.env.CHROME_PATH || ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe','C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','/usr/bin/google-chrome','/usr/bin/chromium'].find((p) => fs.existsSync(p));
if (!CHROME) throw new Error('Chrome not found');
const port = await new Promise((resolve, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'magnet-motor-lab-v329-probe-'));
const chrome = spawn(CHROME, ['--headless=new','--disable-gpu','--no-sandbox','--hide-scrollbars','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-component-update','--disable-sync','--disable-extensions','--disable-default-apps','--force-device-scale-factor=1','--window-size=1440,1000',`--remote-debugging-port=${port}`,`--user-data-dir=${profile}`,'about:blank'], { stdio: 'ignore', windowsHide: true });
let ws;
try {
  let target = null;
  for (let i = 0; i < 80 && !target; i++) { try { const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = list.find((x) => x.type === 'page'); } catch (_) {} if (!target) await sleep(200); }
  if (!target) throw new Error('No Chrome page target');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  let seq = 0; const pending = new Map(); const consoleErrors = [], pageErrors = [];
  ws.addEventListener('message', async (ev) => {
    let raw = ev.data; if (typeof raw !== 'string') raw = raw instanceof Blob ? await raw.text() : Buffer.from(raw).toString('utf8');
    const msg = JSON.parse(raw);
    if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); if (msg.error) p.reject(new Error(msg.error.message)); else p.resolve(msg.result); }
    else if (msg.method === 'Runtime.exceptionThrown') pageErrors.push(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text || 'exception');
    else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
    else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') consoleErrors.push(msg.params.entry.text);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
  const evalJS = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description || r.exceptionDetails.text) + '\n' + expression.slice(0,400)); return r.result.value; };
  const waitFor = async (expr, timeout = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await evalJS(expr)) return true; } catch (_) {} await sleep(150); } throw new Error('waitFor timeout: ' + expr); };
  const shot = async (name) => { const png = await send('Page.captureScreenshot', { format: 'png', fromSurface: true }); fs.writeFileSync(path.join(SHOTS,name),Buffer.from(png.data,'base64')); return { name, bytes: Buffer.from(png.data,'base64').length }; };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  const url = pathToFileURL(path.join(ROOT,'index.html')).href;
  await send('Page.navigate',{url}); await waitFor("!!window.__rotorLab && document.body.classList.contains('ready')"); await sleep(700);
  const out = await evalJS(`(async()=>{
    const L=window.__rotorLab,W=L.workbench,res={version:L.version};
    res.labStatus=W.status();
    document.getElementById('btnOpenWorkbench').click();
    res.labOpenPanel=document.getElementById('panel').classList.contains('open');
    document.getElementById('layoutMode').value='oc';document.getElementById('layoutMode').dispatchEvent(new Event('change',{bubbles:true}));
    W.applyPreset('coast');L.sim.playing=false;
    res.coastStatus=W.status();
    const z=await W.run('zero',{steps:120,phases:[0,90],h:.001});
    res.zero={id:z.record.id,runs:z.result.rows.length,anyAccel:z.result.anyAccel,maxKeepRatio:z.result.maxKeepRatio,maxRes:z.result.maxAbsResidual_uJ,paramsDrive:z.record.params.ocRotorDrive,resultStored:z.record.result.rows.length};
    W.applyPreset('ef-load');L.sim.playing=false;
    const e=await W.run('ef',{steps:180,phases:[0,90],h:.001});
    res.ef={id:e.record.id,rows:e.result.rows.length,bSlower:e.result.bSlower,workBalanced:e.result.workBalanced,ratioWorkB:e.result.ratioWorkB,closePct:e.result.closePct,paramsMode:e.record.params.ocEfCoilMode};
    const f=await W.run('finite');res.finite={id:f.record.id,nseg:f.result.nseg,relRms:f.result.relRms};
    const c=await W.run('casimir');res.casimir={id:c.record.id,F_N:c.result.F_N,U_J:c.result.U_J};
    W.applyPreset('losses');L.sim.playing=false;const cur=W.capture();
    const cmp=W.compare(z.record.id,cur.id);
    res.compare={A:cmp.A,B:cmp.B,ok:cmp.ok,paramDiffCount:cmp.parameterDiffs.length,metricDiffCount:cmp.metricDiffs.length,hasCoulomb:cmp.parameterDiffs.some(d=>d.key==='ocRotorCoulomb'),text:cmp.text.slice(0,900)};
    res.runs=W.runs().map(r=>({id:r.id,kind:r.kind,version:r.version,metricKeys:Object.keys(r.metrics)}));
    res.report=JSON.parse(W.reportText());
    res.dom={hub:document.getElementById('experimentHub').checkVisibility(),cards:document.querySelectorAll('[data-oc-experiment]').length,status:document.getElementById('experimentStatus').checkVisibility(),runCount:document.getElementById('runCount').textContent,progress:document.getElementById('experimentProgressText').textContent,result:document.getElementById('experimentResult').textContent.slice(0,240)};
    document.getElementById('experimentHub').scrollIntoView({block:'start'});
    return res;
  })()`);
  await sleep(250);
  out.screenshots={desktop:await shot('v329-workbench-desktop.png')};
  out.desktopLayout=await evalJS(`(()=>{const r=id=>{const b=document.getElementById(id).getBoundingClientRect();return{x:b.x,y:b.y,w:b.width,h:b.height,bottom:b.bottom,right:b.right}};return{inner:[innerWidth,innerHeight],overflowX:document.documentElement.scrollWidth>innerWidth+1,status:r('experimentStatus'),hud:r('hud'),panel:r('panel'),hub:r('experimentHub')};})()`);
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true,screenWidth:390,screenHeight:844});
  await send('Page.navigate',{url}); await waitFor("!!window.__rotorLab && document.body.classList.contains('ready')"); await sleep(650);
  await evalJS("document.getElementById('panelToggle').click();document.getElementById('layoutMode').value='oc';document.getElementById('layoutMode').dispatchEvent(new Event('change',{bubbles:true}));document.getElementById('experimentHub').scrollIntoView({block:'start'});"); await sleep(350);
  out.mobile=await evalJS(`(()=>{const L=window.__rotorLab,r=id=>{const b=document.getElementById(id).getBoundingClientRect();return{x:b.x,y:b.y,w:b.width,h:b.height,bottom:b.bottom,right:b.right}};return{inner:[innerWidth,innerHeight],overflowX:document.documentElement.scrollWidth>innerWidth+1,statusVisible:document.getElementById('experimentStatus').checkVisibility(),hubVisible:document.getElementById('experimentHub').checkVisibility(),panelOpen:document.getElementById('panel').classList.contains('open'),panel:r('panel'),hub:r('experimentHub'),cards:document.querySelectorAll('[data-oc-experiment]').length,version:L.version};})()`);
  out.screenshots.mobile=await shot('v329-workbench-mobile.png');
  out.errors={pageErrors,consoleErrors};
  const failures=[];
  if(out.version!=='3.29.0'||out.labStatus.tone!=='input'||out.coastStatus.tone!=='zero'||!out.labOpenPanel)failures.push('status/preset');
  if(out.zero.runs!==4||out.zero.anyAccel||out.zero.resultStored!==4||out.zero.paramsDrive!==0)failures.push('zero');
  if(out.ef.rows!==6||!out.ef.bSlower||!out.ef.workBalanced||out.ef.paramsMode!=='load')failures.push('ef');
  if(out.finite.nseg!==4||out.casimir.F_N<=0||out.runs.length!==5)failures.push('finite/casimir/runs');
  if(!out.compare.ok||!out.compare.hasCoulomb||out.compare.paramDiffCount<1||out.report.runs.length!==5)failures.push('compare/report');
  if(!out.dom.hub||!out.dom.status||out.dom.cards!==4||out.desktopLayout.overflowX||!out.mobile.hubVisible||!out.mobile.statusVisible||out.mobile.overflowX||out.mobile.cards!==4)failures.push('layout');
  if(pageErrors.length||consoleErrors.length)failures.push('console');
  out.failures=failures;out.pass=failures.length===0;out.generatedAt=new Date().toISOString();
  console.log(JSON.stringify(out,null,2));
  if(failures.length)process.exitCode=1;
} finally {
  try{ws?.close();}catch(_){}
  try{if(process.platform==='win32')spawnSync('taskkill',['/PID',String(chrome.pid),'/T','/F'],{stdio:'ignore'});else chrome.kill('SIGKILL');}catch(_){}
  await sleep(500);try{fs.rmSync(profile,{recursive:true,force:true,maxRetries:8,retryDelay:250});}catch(_){}
}
