#!/usr/bin/env node
/**
 * qa.mjs — real headless-Chrome QA for the Dual-Rotor Dipole Lab.
 * Captures desktop + mobile screenshots, checks layout/runtime/interaction/physics.
 * Usage: node tools/qa.mjs [--chrome path]
 */
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runOcV329Regression } from './qa_oc_v329.mjs';

const TOOLS = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(TOOLS);
const SHOTS = path.join(ROOT, 'screenshots');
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
// A fresh OS-temp profile avoids reusing a live browser and never bulk-deletes an old profile at startup.
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'magnet-motor-lab-qa-'));
const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', '--no-first-run',
  '--no-default-browser-check', '--disable-background-networking', '--disable-component-update',
  '--disable-sync', '--disable-extensions', '--disable-default-apps',
  '--force-device-scale-factor=1', '--window-size=1440,1000',
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'
], { stdio: 'ignore', windowsHide: true });

let ws;
let chromeExit = null;
chrome.once('exit', (code, signal) => { chromeExit = { code, signal }; });
try {
  let target = null;
  for (let i = 0; i < 300 && !target; i++) {
    if (chromeExit) throw new Error('Chrome exited before CDP target: ' + JSON.stringify(chromeExit));
    try { const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = list.find((x) => x.type === 'page'); } catch (_) {}
    if (!target) await sleep(200);
  }
  if (!target) throw new Error('No Chrome page target after 60s');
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
  const report = { url, startedAt: new Date().toISOString(), desktop: {}, mobile: {}, interactions: {}, screenshots: {} };

  /* ── desktop 1440×1000 ── */
  await setViewport(1440, 1000, false, 1);
  await send('Page.navigate', { url });
  await waitFor("!!window.__rotorLab && document.body.classList.contains('ready')", 30000).catch(async (e) => { report.bootError = String(e); });
  await sleep(2300);
  report.desktop = await evalJS(`(() => {
    const L = window.__rotorLab, r = (sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return {x:+b.x.toFixed(1),y:+b.y.toFixed(1),w:+b.width.toFixed(1),h:+b.height.toFixed(1),bottom:+b.bottom.toFixed(1),right:+b.right.toFixed(1)}; };
    const de = document.documentElement;
    const canvas = document.getElementById('scene');
    return {
      inner:[innerWidth,innerHeight], doc:[de.scrollWidth,de.scrollHeight], overflowX: de.scrollWidth > innerWidth + 1, overflowY: de.scrollHeight > innerHeight + 1,
      htmlScrollbars: document.body.scrollWidth > innerWidth + 1,
      webgl: !!L && document.body.dataset.webgl, revision: window.__rotorLab?.threeRevision,
      renderer: (()=>{ try { const gl=canvas.getContext('webgl2')||canvas.getContext('webgl'); const ext=gl.getExtension('WEBGL_debug_renderer_info'); return ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER); } catch(e){ return String(e); } })(),
      rects: {brand:r('.brand'), hud:r('.hud'), panel:r('#panel'), toggle:r('#panelToggle'), fieldDock:r('#fieldDock')},
      panel: {clientHeight: document.querySelector('.panel-body').clientHeight, scrollHeight: document.querySelector('.panel-body').scrollHeight, canScroll: document.querySelector('.panel-body').scrollHeight > document.querySelector('.panel-body').clientHeight + 2},
      panelState: {open:document.getElementById('panel').classList.contains('open'), inert:document.getElementById('panel').inert, toggleText:document.getElementById('panelToggleText').textContent, dockDisplay:getComputedStyle(document.getElementById('fieldDock')).display, dockInsideBrandRight:r('#fieldDock').x > r('.brand').right},
      hudText: document.querySelector('.hud').innerText.replace(/\\s+/g,' ').slice(0,600),
      telemetry: L?.getTelemetry(), params: L?JSON.parse(JSON.stringify(L.params)):null,
      field: L?JSON.parse(JSON.stringify(L.fieldViz.fieldStats)):null,
      fieldLines: L?JSON.parse(JSON.stringify(L.fieldViz.fieldLineStats)):null,
      lineMeshes: L?L.fieldViz.fieldLineGroup.children.length:null,
      lineVisible: L?L.fieldViz.fieldLineGroup.visible:null,
      fieldShells: L?JSON.parse(JSON.stringify(L.fieldViz.fieldShellStats)):null,
      shellMeshes: L?L.fieldViz.fieldShellGroup.children.length:null,
      shellVisible: L?L.fieldViz.fieldShellGroup.visible:null,
      fieldCanvas: (()=>{ const c=document.getElementById('fieldCanvas'), b=c.getBoundingClientRect(); return {x:+b.x.toFixed(1),y:+b.y.toFixed(1),w:+b.width.toFixed(1),h:+b.height.toFixed(1),pxW:c.width,pxH:c.height}; })(),
      gapControl: (()=>{const g=document.getElementById('gap');return{value:g.value,min:g.min,max:g.max,step:g.step,output:document.getElementById('gapOut').textContent};})(),
      engineCardText: document.getElementById('fieldEngineReadout').textContent,
      layerControls: ['showFieldContours','showFieldRotorProjection','showFieldStatorProjection','showLocalLines','showGlobalLines','showFieldProbes','fieldLineDensity','fieldProbeSpeed'].map(id=>{const e=document.getElementById(id);return{id,value:e.value,checked:!!e.checked,visible:!!e.checkVisibility()};}),
      objects: L?{
        statorLayers:L.statorLayers.length,
        statorMagnets:L.statorLayers.map(l=>l.magnets.children.length),
        rotorMagnets:L.rotorVisual.magnets.children.length,
        arrows:L.statorLayers.map(l=>l.arrows.children.length).concat([L.rotorVisual.arrows.children.length]),
        arrowsVisible:[...L.statorLayers.map(l=>l.arrows.visible), L.rotorVisual.arrows.visible],
        ringMeshes:L.statorShell.children.length,
        layerX:L.statorLayers.map(l=>+l.position.x.toFixed(3)),
        rotorX:+L.rotorVisual.pivot.position.x.toFixed(3),
        pairRotationX:L.statorLayers.map(l=>+l.magnets.children[0].rotation.x.toFixed(4)),
        pairRotationDeltaDeg:(()=>{let d=(L.statorLayers[1].magnets.children[0].rotation.x-L.statorLayers[0].magnets.children[0].rotation.x)*180/Math.PI;d=((d+180)%360+360)%360-180;return +d.toFixed(2);})()
      }:null,
      errors: window.__errors || []
    };
  })()`);
  report.screenshots.desktop = await shot('desktop-1440.png');
  report.fieldPixels = await evalJS(`(() => {
    const c=document.getElementById('fieldCanvas'), g=c.getContext('2d'), w=c.width, h=c.height, d=g.getImageData(0,0,w,h).data;
    const set=new Set(); let bright=0,n=0;
    for(let y=0;y<h;y+=4) for(let x=0;x<w;x+=4){const i=(y*w+x)*4; set.add(((d[i]>>3)<<10)|((d[i+1]>>3)<<5)|(d[i+2]>>3)); if(d[i]+d[i+1]+d[i+2]>60)bright++; n++;}
    return {w,h,uniqueQuantized:set.size,nonDarkRatio:+(bright/n).toFixed(3)};
  })()`);
  await sleep(1100);
  report.shellVisual = await evalJS(`(()=>{const L=window.__rotorLab; return {param:L.params.showFieldShells,visible:L.fieldViz.fieldShellGroup.visible,stats:JSON.parse(JSON.stringify(L.fieldViz.fieldShellStats)),triangles:L.getTelemetry().triangles,fps:L.getTelemetry().fps};})()`);
  report.screenshots.desktopEnvelopes = await shot('desktop-1440-envelopes.png');
  // v2.8 four-panel Δx comparison source frames; the right field-card readout is live.
  report.gapCompare = {};
  for (const gmm of [10, 28, 60, 160]) {
    await evalJS(`(()=>{const g=document.getElementById('gap');g.value='${gmm}';g.dispatchEvent(new Event('input',{bubbles:true}));const L=window.__rotorLab;if(L.sim.playing)document.getElementById('btnPlay').click();})()`);
    await sleep(650);
    report.gapCompare[gmm] = await evalJS(`(()=>{const L=window.__rotorLab,t=L.getTelemetry(),d=document.getElementById('fieldDock').getBoundingClientRect(),rr=document.getElementById('fieldEngineReadout').getBoundingClientRect();return{gap:L.params.gapMm,G:+t.hypG.toFixed(5),P_mW:+t.hypPower_mW.toFixed(3),idleRpm:+t.hypIdleRpm.toFixed(3),cardReadout:document.getElementById('fieldEngineReadout').textContent,cardVisible:document.getElementById('fieldCard').checkVisibility(),dock:d.toJSON(),readoutBox:{x:+(rr.x-d.x).toFixed(1),y:+(rr.y-d.y).toFixed(1),w:+rr.width.toFixed(1),h:+rr.height.toFixed(1)}};})()`);
    report.screenshots['gapCompare' + gmm] = await shot(`gap-compare-${gmm}.png`);
  }
  await evalJS("(()=>{const g=document.getElementById('gap');g.value='28';g.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('btnPlay').click();})()");
  await sleep(500);
  // v3.0: clickable embedded Δx comparison thumbnail opens in-page dialog
  await evalJS("document.getElementById('btnGapCompare').click()");
  await sleep(450);
  report.gapDialog = await evalJS(`(()=>{const d=document.getElementById('gapCompareDialog'),im=document.getElementById('gapDialogImage'),th=document.getElementById('gapThumbImage');return{open:d.open,thumbData:th.src.slice(0,22),thumbNatural:[th.naturalWidth,th.naturalHeight],dialogNatural:[im.naturalWidth,im.naturalHeight],dialogSrcSame:im.src===th.src,dialogRect:d.getBoundingClientRect().toJSON(),closeVisible:document.getElementById('closeGapDialog').checkVisibility()};})()`);
  report.screenshots.gapDialog = await shot('desktop-1440-gap-dialog.png');
  await evalJS("document.getElementById('closeGapDialog').click()");
  await sleep(200);
  report.gapDialogAfterClose = await evalJS("document.getElementById('gapCompareDialog').open");
  // v3.0: optional torus-knot / Möbius reference layer, shown with integrated field layers off for clarity
  await evalJS(`(()=>{const set=(id,val)=>{const e=document.getElementById(id);e.checked=val;e.dispatchEvent(new Event('change',{bubbles:true}));};set('showTorusRef',true);set('showFieldShells',false);set('showLocalLines',false);set('showGlobalLines',false);set('showFieldProbes',false);})()`);
  await sleep(650);
  report.torusVisual = await evalJS(`(()=>{const L=window.__rotorLab,s=L.torusRef.stats;return{visible:L.torusRef.group.visible,stats:JSON.parse(JSON.stringify(s)),children:L.torusRef.group.children.map(m=>m.name),verifyText:document.getElementById('torusVerifyReadout').textContent,fieldLinesVisible:L.fieldViz.fieldLineGroup.visible,shellsVisible:L.fieldViz.fieldShellGroup.visible};})()`);
  const torusP0 = await evalJS(`(()=>{const m=window.__rotorLab.torusRef.particles,a=m.instanceMatrix.array;return{count:m.count,p:[a[12],a[13],a[14]]};})()`);
  await sleep(360);
  const torusP1 = await evalJS(`(()=>{const m=window.__rotorLab.torusRef.particles,a=m.instanceMatrix.array;return{count:m.count,p:[a[12],a[13],a[14]]};})()`);
  report.torusParticlesMotion = { before: torusP0, after: torusP1, moved: Math.hypot(torusP1.p[0]-torusP0.p[0], torusP1.p[1]-torusP0.p[1], torusP1.p[2]-torusP0.p[2]) };
  report.screenshots.torus = await shot('desktop-1440-torus-mobius.png');
  // v3.11: mirror-pair Möbius geometry reference (two separate yellow ribbons, one on each side of x=0).
  const mirrorSnap=()=>evalJS(`(()=>{const L=window.__rotorLab,s=L.torusRef.stats;const mesh=L.torusRef.group.children.find(m=>m.name==='mirror-pair-mobius-yellow-ribbons');let symmetryError=null,bounds=null,color=null;if(mesh&&s.topology==='mirror'){const a=mesh.geometry.attributes.position.array,N=a.length/3,half=N/2;symmetryError=0;let minRX=Infinity,maxRX=-Infinity,minLX=Infinity,maxLX=-Infinity,minR=Infinity,maxR=-Infinity;for(let i=0;i<half;i++){symmetryError=Math.max(symmetryError,Math.abs(a[i*3]+a[(half+i)*3]),Math.abs(a[i*3+1]-a[(half+i)*3+1]),Math.abs(a[i*3+2]-a[(half+i)*3+2]));minRX=Math.min(minRX,a[i*3]);maxRX=Math.max(maxRX,a[i*3]);minLX=Math.min(minLX,a[(half+i)*3]);maxLX=Math.max(maxLX,a[(half+i)*3]);const rr=Math.hypot(a[i*3+1],a[i*3+2]);minR=Math.min(minR,rr);maxR=Math.max(maxR,rr);}bounds={rightMinX:+minRX.toFixed(5),rightMaxX:+maxRX.toFixed(5),leftMinX:+minLX.toFixed(5),leftMaxX:+maxLX.toFixed(5),minR:+minR.toFixed(5),maxR:+maxR.toFixed(5)};color=mesh.material.color.getHexString();}return{params:{topology:L.params.torusTopology,twist:L.params.torusTwist,width:L.params.torusWidth,separation:L.params.torusSeparation,gapMm:L.params.gapMm},stats:JSON.parse(JSON.stringify(s)),children:L.torusRef.group.children.map(m=>({name:m.name,visible:m.visible})),symmetryError,bounds,color,verifyText:document.getElementById('torusVerifyReadout').textContent,knotSelectDisplay:getComputedStyle(document.getElementById('torusKnotNK').parentElement).display,particleCount:L.torusRef.particles.count,uiD:{value:document.getElementById('torusSeparation').value,out:document.getElementById('torusSeparationOut').textContent,disabled:document.getElementById('torusSeparation').disabled,gapValue:document.getElementById('gap').value}};})()`);
  await evalJS("(()=>{const e=document.getElementById('torusTopology');e.value='mirror';e.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await sleep(550);
  report.torusMirror = await mirrorSnap();
  const torusPanelScroll = await evalJS("(()=>{const pb=document.querySelector('.panel-body'),old=pb.scrollTop;document.getElementById('torusVerifyReadout').scrollIntoView({block:'center'});return old;})()");
  await sleep(250);
  report.screenshots.torusMirror = await shot('desktop-1440-torus-mirror-mobius.png');
  await evalJS(`document.querySelector('.panel-body').scrollTop=${torusPanelScroll}`);
  await sleep(200);
  const mirrorP0=await evalJS("(()=>{const a=window.__rotorLab.torusRef.particles.instanceMatrix.array;return{p0:[a[12],a[13],a[14]],p1:[a[28],a[29],a[30]]};})()");
  await sleep(320);
  const mirrorP1=await evalJS("(()=>{const a=window.__rotorLab.torusRef.particles.instanceMatrix.array;return{p0:[a[12],a[13],a[14]],p1:[a[28],a[29],a[30]]};})()");
  report.torusMirrorParticleMotion={before:mirrorP0,after:mirrorP1,moved0:Math.hypot(mirrorP1.p0[0]-mirrorP0.p0[0],mirrorP1.p0[1]-mirrorP0.p0[1],mirrorP1.p0[2]-mirrorP0.p0[2]),moved1:Math.hypot(mirrorP1.p1[0]-mirrorP0.p1[0],mirrorP1.p1[1]-mirrorP0.p1[1],mirrorP1.p1[2]-mirrorP0.p1[2])};
  report.torusMirrorManualD = await evalJS("(()=>{const w=document.getElementById('torusWidth');w.value='0.30';w.dispatchEvent(new Event('input',{bubbles:true}));const d=document.getElementById('torusSeparation'),before=d.value;d.value='0.40';d.dispatchEvent(new Event('input',{bubbles:true}));return{attempt:'0.40',before,after:d.value,param:window.__rotorLab.params.torusSeparation};})()");
  await sleep(250);
  report.torusMirrorWide = await mirrorSnap();
  report.torusMirrorAuto = {};
  for (const gmm of [60, 160, 10, 28]) {
    await evalJS(`(()=>{const g=document.getElementById('gap');g.value='${gmm}';g.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await sleep(350);
    report.torusMirrorAuto[gmm] = await mirrorSnap();
  }
  await evalJS("(()=>{const e=document.getElementById('torusTwist');e.value='2';e.dispatchEvent(new Event('input',{bubbles:true}));})()");
  await sleep(250);
  report.torusMirrorEvenTwist = await mirrorSnap();
  const centerOfBounds = (b) => ({ right: (b.rightMinX + b.rightMaxX) / 2, left: (b.leftMinX + b.leftMaxX) / 2 });
  const tm=report.torusMirror,tmc=centerOfBounds(tm.bounds);
  if (tm.params.topology !== 'mirror' || tm.stats.ribbonCount !== 2 || !tm.stats.mirrored || !tm.stats.mobius || tm.stats.ribbonBoundaryLoops !== 2 || tm.stats.ribbonBoundaryLoopsPerRibbon !== 1 || tm.stats.badBoundaryVertices !== 0 || tm.symmetryError > 1e-8 || tm.stats.ribbonWidth !== 0.24 || tm.stats.separation !== 0.28 || tm.stats.halfSeparation !== 0.14 || tm.params.separation !== 0.28 || tm.params.gapMm !== 28 || tm.stats.gapMm !== 28 || tm.stats.separationAuto !== true || !tm.stats.separationSource.includes('gapMm/100') || tm.uiD.disabled !== true || Math.abs(Number(tm.uiD.value)-0.28)>1e-12 || tm.uiD.out !== '0.280' || tm.uiD.gapValue !== '28' || tm.color !== 'ffd447' || Math.abs(tmc.right-0.14)>1e-4 || Math.abs(tmc.left+0.14)>1e-4 || tm.knotSelectDisplay !== 'none' || !tm.verifyText.includes('每带边界环数=1 ✓ Möbius单边界') || !tm.verifyText.includes('左右中心距 d=0.280world') || !tm.verifyText.includes('自动跟随外层间距Δx=28mm') || report.torusMirrorParticleMotion.moved0 <= 0 || report.torusMirrorParticleMotion.moved1 <= 0) throw new Error('mirror Möbius assertion failed: ' + JSON.stringify({base:report.torusMirror,centers:tmc,motion:report.torusMirrorParticleMotion}));
  if (report.torusMirrorWide.stats.ribbonWidth !== 0.30 || report.torusMirrorWide.stats.separation !== 0.28 || report.torusMirrorWide.params.separation !== 0.28 || report.torusMirrorWide.stats.halfSeparation !== 0.14 || report.torusMirrorManualD.attempt !== '0.40' || report.torusMirrorManualD.after !== '0.28' || report.torusMirrorManualD.param !== 0.28 || report.torusMirrorEvenTwist.stats.mobius !== false || report.torusMirrorEvenTwist.stats.ribbonBoundaryLoopsPerRibbon !== 2 || report.torusMirrorEvenTwist.stats.ribbonBoundaryLoops !== 4 || !report.torusMirrorEvenTwist.verifyText.includes('不是Möbius')) throw new Error('mirror Möbius parameter assertion failed: ' + JSON.stringify({wide:report.torusMirrorWide,manualD:report.torusMirrorManualD,even:report.torusMirrorEvenTwist}));
  for (const gmm of [60,160,10,28]) { const z=report.torusMirrorAuto[gmm], dWorld=gmm/100, c=centerOfBounds(z.bounds); if(z.params.gapMm!==gmm||z.uiD.gapValue!==String(gmm)||Math.abs(z.stats.separation-dWorld)>1e-12||Math.abs(z.stats.halfSeparation-dWorld/2)>1e-12||Math.abs(z.params.separation-dWorld)>1e-12||Math.abs(Number(z.uiD.value)-dWorld)>1e-12||z.uiD.out!==dWorld.toFixed(3)||z.uiD.disabled!==true||Math.abs(c.right-dWorld/2)>1e-4||Math.abs(c.left+dWorld/2)>1e-4||!z.verifyText.includes('d='+dWorld.toFixed(3)+'world')||!z.verifyText.includes('Δx='+gmm+'mm')) throw new Error('mirror d auto-follow Δx failed at '+gmm+'mm: '+JSON.stringify({z,centers:c,particleCount:z.particleCount})); }
  await evalJS("(()=>{const e=document.getElementById('torusTopology');e.value='single';e.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await sleep(250);
  await evalJS(`(()=>{const set=(id,val)=>{const e=document.getElementById(id);e.checked=val;e.dispatchEvent(new Event('change',{bubbles:true}));};set('showTorusRef',false);set('showFieldShells',true);set('showLocalLines',true);set('showGlobalLines',true);set('showFieldProbes',true);})()`);
  await sleep(500);
  const realClick = async (pt) => {
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
  };
  // v3.27 parameter console must be OPEN on desktop at initial boot; mobile remains collapsed.
  report.panelDefaultOpen = await evalJS(`(()=>{const p=document.getElementById('panel'),b=p.getBoundingClientRect(),d=document.getElementById('fieldDock').getBoundingClientRect();return{open:p.classList.contains('open'),inert:p.inert,x:b.x,y:b.y,w:b.width,h:b.height,right:b.right,toggleText:document.getElementById('panelToggleText').textContent,aria:document.getElementById('panelToggle').getAttribute('aria-expanded'),dock:{x:d.x,w:d.width}};})()`);
  if(!report.panelDefaultOpen.open||report.panelDefaultOpen.inert||report.panelDefaultOpen.dock.x+report.panelDefaultOpen.dock.w>report.panelDefaultOpen.x+1) throw new Error('Desktop boot panel default-open assertion failed: '+JSON.stringify(report.panelDefaultOpen));
  const tg = await evalJS(`(()=>{const b=document.getElementById('panelToggle').getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2};})()`);
  if(!report.panelDefaultOpen.open){await realClick(tg);await sleep(420);}
  report.panelOpen = await evalJS(`(()=>{const p=document.getElementById('panel'),b=p.getBoundingClientRect(),d=document.getElementById('fieldDock').getBoundingClientRect();return{open:p.classList.contains('open'),inert:p.inert,x:b.x,y:b.y,w:b.width,h:b.height,right:b.right,toggleText:document.getElementById('panelToggleText').textContent,aria:document.getElementById('panelToggle').getAttribute('aria-expanded'),dock:{x:d.x,w:d.width},scrim:getComputedStyle(document.getElementById('scrim')).opacity};})()`);
  report.screenshots.desktopPanelOpen = await shot('desktop-1440-panel-open.png');
  await evalJS("(()=>{const pb=document.querySelector('.panel-body'),hc=document.getElementById('hypControl');pb.scrollTop=Math.max(0,pb.scrollTop+hc.getBoundingClientRect().top-pb.getBoundingClientRect().top-8);})()");
  await sleep(220);
  report.screenshots.desktopHypControl = await shot('desktop-1440-hypothesis-control.png');
  await evalJS("(()=>{const pb=document.querySelector('.panel-body'),lab=document.getElementById('showArrows').closest('label');pb.scrollTop+=lab.getBoundingClientRect().top-pb.getBoundingClientRect().top-130;})()");
  await sleep(220);
  const arrowPt = await evalJS(`(()=>{const b=document.getElementById('showArrows').closest('label').getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2};})()`);
  await realClick(arrowPt);
  await sleep(320);
  report.arrowSwitchClick = await evalJS(`(()=>{const L=window.__rotorLab,p=document.getElementById('panel').getBoundingClientRect(),pb=document.querySelector('.panel-body').getBoundingClientRect();return{checked:document.getElementById('showArrows').checked,param:L.params.showArrows,arrowsVisible:L.rotorVisual.arrows.visible,panelOpen:document.getElementById('panel').classList.contains('open'),panelRect:{x:p.x,y:p.y,w:p.width,h:p.height},panelBody:{x:+pb.x.toFixed(1),y:+pb.y.toFixed(1),w:+pb.width.toFixed(1),h:+pb.height.toFixed(1)},panelScrollTop:document.querySelector('.panel-body').scrollTop,panelTextLen:document.getElementById('panel').innerText.length,panelVisible:document.getElementById('panel').checkVisibility()};})()`);
  const arrowPt2 = await evalJS(`(()=>{const b=document.getElementById('showArrows').closest('label').getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2};})()`);
  await realClick(arrowPt2);
  await sleep(180);
  report.arrowSwitchClick.checkedAfterSecondClick = await evalJS("document.getElementById('showArrows').checked");
  await evalJS("document.querySelector('.panel-body').scrollTop=0");
  // return to the default collapsed layout before deterministic physics checks
  await evalJS("document.getElementById('closePanel').click()");
  await sleep(360);
  report.panelClosedAgain = await evalJS(`(()=>{const p=document.getElementById('panel');return{open:p.classList.contains('open'),inert:p.inert,toggleText:document.getElementById('panelToggleText').textContent,aria:document.getElementById('panelToggle').getAttribute('aria-expanded')};})()`);
  // open panel for programmatic control tests (a real user opens it to access the controls)
  await evalJS("document.getElementById('panelToggle').click()");
  await sleep(360);

  /* ── desktop interactions / physics ── */
  report.interactions = await evalJS(`(() => {
    const L = window.__rotorLab; const out = {};
    // pause the live loop so deterministic stepping is controlled by the test
    L.sim.playing = false;
    // v2.7 default-on hypothesis engine: structure-coupled regularised constant-power source
    out.hypothesisInitial = {uiOn:document.getElementById('hypothesisMode').checked, params:JSON.parse(JSON.stringify(L.params)), telemetry:L.getTelemetry(), hypWorkText:document.getElementById('hypWorkVal').textContent, status:document.getElementById('statusBadge').textContent};
    L.resetSim();
    const hm=L.hypModel,refW=hm.speedRefRpm*Math.PI*2/60;
    out.hypothesisSpeedLaw={refRpm:hm.speedRefRpm,S0:hm.speedFactor(0),Sref:hm.speedFactor(refW),S2ref:hm.speedFactor(2*refW),S10ref:hm.speedFactor(10*refW),SnegRef:hm.speedFactor(-refW),Sinf:hm.speedFactor(1e12)};
    const hRest=L.getTelemetry();
    out.hypothesisRest={rpm:hRest.rpm,hypG:hRest.hypG,hypPowerBase_mW:hRest.hypPowerBase_mW,hypP0Effective_mW:hRest.hypP0Effective_mW,hypPowerAtRefSpeed_mW:hRest.hypPowerAtRefSpeed_mW,hypPower_mW:hRest.hypPower_mW,hypSpeedFactor:hRest.hypSpeedFactor,hypIdleRpm:hRest.hypIdleRpm,readout:document.getElementById('hypReadout').textContent};
    let hPrev=L.sim.theta,hTotal=0,hMinW=Infinity,hMaxW=-Infinity;
    for(let i=0;i<60000;i++){L.stepPhysics(0.0005);const w=L.sim.w;if(w<hMinW)hMinW=w;if(w>hMaxW)hMaxW=w;hTotal+=L.sim.theta-hPrev;hPrev=L.sim.theta;}
    L.hypModel.refreshReadout(); const hEnd=L.getTelemetry();
    out.hypothesisRun30s={steps:60000,time_s:30,guard:hEnd.guard,minRpm:hMinW/(Math.PI*2/60),maxRpm:hMaxW/(Math.PI*2/60),finalRpm:hEnd.rpm,hypIdleRpm:hEnd.hypIdleRpm,hypG:hEnd.hypG,hypRms_T:hEnd.hypRms_T,hypPowerBase_mW:hEnd.hypPowerBase_mW,hypPower_mW:hEnd.hypPower_mW,hypP0Effective_mW:hEnd.hypP0Effective_mW,hypPowerAtRefSpeed_mW:hEnd.hypPowerAtRefSpeed_mW,hypSpeedFactor:hEnd.hypSpeedFactor,revolutions:hTotal/(Math.PI*2),E_mJ:hEnd.E_mJ,heat_mJ:hEnd.heat_mJ,hypWork_mJ:hEnd.hypWork_mJ,work_mJ:hEnd.work_mJ,initialE_mJ:hEnd.initialE_mJ,residual_uJ:hEnd.residual_uJ,readout:document.getElementById('hypReadout').textContent};
    // nudge (+22 rpm) then 60 s: it must decelerate back to the geometry-defined idle, not run away
    L.kick(); L.sim.playing=false; const kickTel=L.getTelemetry(),kickStartRpm=kickTel.rpm;
    for(let i=0;i<120000;i++)L.stepPhysics(0.0005);
    const hKick=L.getTelemetry();
    out.hypothesisKickReturn={nudgedToRpm:kickStartRpm,powerAtKick_mW:kickTel.hypPower_mW,p0effAtKick_mW:kickTel.hypP0Effective_mW,speedFactorAtKick:kickTel.hypSpeedFactor,finalRpm:hKick.rpm,finalPower_mW:hKick.hypPower_mW,finalSpeedFactor:hKick.hypSpeedFactor,idleRpm:hKick.hypIdleRpm,guard:hKick.guard,residual_uJ:hKick.residual_uJ,work_mJ:hKick.work_mJ};
    // Δx must change the 3D magnetic energy metric → P implicit → idle speed
    const gapTune=document.getElementById('gap'); const couplingByGap={};
    for(const gmm of [10,28,60,90,120,160]){gapTune.value=String(gmm);gapTune.dispatchEvent(new Event('input',{bubbles:true}));const gt=L.getTelemetry();couplingByGap[gmm]={G:+gt.hypG.toFixed(5),P_mW:+gt.hypPower_mW.toFixed(3),P_at_ref_speed_mW:+gt.hypPowerAtRefSpeed_mW.toFixed(3),P0eff_mW:+gt.hypP0Effective_mW.toFixed(3),speedFactor:+gt.hypSpeedFactor.toFixed(4),idleRpm:+gt.hypIdleRpm.toFixed(3)};}
    out.hypothesisCouplingByGap=couplingByGap;
    gapTune.value='28';gapTune.dispatchEvent(new Event('input',{bubbles:true}));
    const hc=document.getElementById('hypothesisMode'); hc.checked=false; hc.dispatchEvent(new Event('change',{bubbles:true}));
    out.hypothesisOff={param:L.params.hypothesisMode,uiOn:document.getElementById('hypothesisMode').checked};
    L.resetSim(); L.sim.playing=false;
    const torqueStats = () => { let maxQ=0, at=0; for(let i=0;i<720;i++){const th=Math.PI*2*i/720,q=Math.abs(L.physics.torque(th));if(q>maxQ){maxQ=q;at=th*180/Math.PI;}} return {max_mNm:maxQ*1000,atDeg:at,atInitial_mNm:L.physics.torque(22.5*Math.PI/180)*1000}; };
    // default v2.2: every facing pair across the two stator layers is 180° anti-phase
    out.anti = {
      globalPhaseDeg:L.params.globalPhaseDeg, phases:L.params.pairPhasesDeg.slice(),
      initialE_mJ:L.getTelemetry().initialE_mJ, torque:torqueStats(),
      pairOpposite:L.physics.stator.slice(0,L.physics.Ns).every((a,j)=>{const b=L.physics.stator[j+L.physics.Ns];return Math.abs(a.uy+b.uy)<1e-12 && Math.abs(a.uz+b.uz)<1e-12;})
    };
    // ── field-map / 3D-vector visualization checks ──
    const fStats=()=>JSON.parse(JSON.stringify(L.fieldViz.fieldStats));
    out.fieldDefault = {field:fStats(), show3D:L.params.showField3D, arrowVisible:L.fieldViz.fieldArrowMesh.visible, arrowCount:L.fieldViz.fieldArrowMesh.count};
    const bSample=L.physics.fieldAt(0.06,0.117,0,0.392699,0.014);
    out.fieldAt = {T:bSample.map(v=>+v.toExponential(4)),mT:+(Math.hypot(bSample[0],bSample[1],bSample[2])*1000).toFixed(3)};
    const fs=document.getElementById('fieldSlice'); fs.value='mid'; fs.dispatchEvent(new Event('change',{bubbles:true}));
    out.fieldMid = {slice:L.params.fieldSlice, sliceXWorld:L.fieldViz.fieldStats.sliceXWorld, maxSlice_mT:+L.fieldViz.fieldStats.maxSlice_mT.toFixed(3), badge:document.getElementById('fieldBadge').textContent};
    fs.value='right'; fs.dispatchEvent(new Event('change',{bubbles:true}));
    // v2.8 independent 2D map layers: contours / rotor projection / stator projection
    const mapDigest=()=>{const c=document.getElementById('fieldCanvas'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let s=0;for(let i=0;i<d.length;i+=173)s=(Math.imul(s,33)+d[i])>>>0;return s;};
    out.mapLayers={default:{contours:L.params.showFieldContours,rotor:L.params.showFieldRotorProjection,stator:L.params.showFieldStatorProjection,stats:fStats(),digest:mapDigest()}};
    for(const [id,key] of [['showFieldContours','showFieldContours'],['showFieldRotorProjection','showFieldRotorProjection'],['showFieldStatorProjection','showFieldStatorProjection']]){
      const el=document.getElementById(id); el.checked=false; el.dispatchEvent(new Event('change',{bubbles:true}));
      out.mapLayers[key+'Off']={param:L.params[key],legendChecked:el.checked,digest:mapDigest(),stats:fStats(),contours:L.fieldViz.fieldStats.contours};
      el.checked=true; el.dispatchEvent(new Event('change',{bubbles:true}));
    }
    out.mapLayers.restored={digest:mapDigest(),stats:fStats()};
    const sw3=document.getElementById('showField3D');
    out.field3dDefault = {param:L.params.showField3D, visible:L.fieldViz.fieldArrowMesh.visible, arrows:L.fieldViz.fieldStats.arrows};
    sw3.checked=true; sw3.dispatchEvent(new Event('change',{bubbles:true}));
    out.field3dOn = {param:L.params.showField3D, visible:L.fieldViz.fieldArrowMesh.visible, arrows:L.fieldViz.fieldStats.arrows, samples:L.fieldViz.fieldStats.arrowSamples, arrowMax_mT:+L.fieldViz.fieldStats.arrowMax_mT.toFixed(3)};
    sw3.checked=false; sw3.dispatchEvent(new Event('change',{bubbles:true}));
    out.field3dOff = {param:L.params.showField3D, visible:L.fieldViz.fieldArrowMesh.visible, arrows:L.fieldViz.fieldStats.arrows};
    // v2.8 independent 3D line layers + probes + density / probe speed
    const lineSnap=()=>{const f=L.fieldViz,s=f.fieldLineStats, ch=f.fieldLineGroup.children.filter(m=>m.visible);return{group:f.fieldLineGroup.visible,shown:s.lines,local:s.shownLocalLines,global:s.shownGlobalLines,drawMeshes:ch.length,children:f.fieldLineGroup.children.length,names:ch.map(m=>m.name),probesVisible:f.fieldParticleMesh.visible,particles:f.fieldParticleMesh.count,stats:JSON.parse(JSON.stringify(s))};};
    out.fieldLinesDefault={...lineSnap(),hint:document.getElementById('fieldDensityHint').textContent,hintHigh:document.getElementById('fieldDensityHint').classList.contains('is-high'),sliderMax:document.getElementById('fieldLineDensity').max,telemetry:document.getElementById('fieldLineMeshTelemetry').textContent,baseline:JSON.parse(JSON.stringify(L.fieldViz.fieldLineBaseline))};
    let swl=document.getElementById('showLocalLines'); swl.checked=false; swl.dispatchEvent(new Event('change',{bubbles:true}));
    out.localLinesOff=lineSnap(); swl.checked=true; swl.dispatchEvent(new Event('change',{bubbles:true}));
    swl=document.getElementById('showGlobalLines'); swl.checked=false; swl.dispatchEvent(new Event('change',{bubbles:true}));
    out.globalLinesOff=lineSnap(); swl.checked=true; swl.dispatchEvent(new Event('change',{bubbles:true}));
    swl=document.getElementById('showFieldProbes'); swl.checked=false; swl.dispatchEvent(new Event('change',{bubbles:true}));
    out.probesOff=lineSnap(); swl.checked=true; swl.dispatchEvent(new Event('change',{bubbles:true}));
    const den=document.getElementById('fieldLineDensity'); den.value='1.5'; den.dispatchEvent(new Event('input',{bubbles:true}));
    out.density15={param:L.params.fieldLineDensity,out:document.getElementById('fieldLineDensityOut').textContent,hint:document.getElementById('fieldDensityHint').textContent,hintHigh:document.getElementById('fieldDensityHint').classList.contains('is-high'),...lineSnap()};
    den.value='4'; den.dispatchEvent(new Event('input',{bubbles:true}));
    out.density4={param:L.params.fieldLineDensity,out:document.getElementById('fieldLineDensityOut').textContent,sliderMax:den.max,hint:document.getElementById('fieldDensityHint').textContent,...lineSnap()};
    den.value='8'; den.dispatchEvent(new Event('input',{bubbles:true}));
    out.density8={param:L.params.fieldLineDensity,out:document.getElementById('fieldLineDensityOut').textContent,sliderMax:den.max,hint:document.getElementById('fieldDensityHint').textContent,...lineSnap()};
    den.value='0.5'; den.dispatchEvent(new Event('input',{bubbles:true}));
    out.density05={param:L.params.fieldLineDensity,out:document.getElementById('fieldLineDensityOut').textContent,...lineSnap()};
    den.value='2.5'; den.dispatchEvent(new Event('input',{bubbles:true}));
    const psp=document.getElementById('fieldProbeSpeed'); psp.value='2'; psp.dispatchEvent(new Event('input',{bubbles:true}));
    out.probeSpeed2={param:L.params.fieldProbeSpeed,out:document.getElementById('fieldProbeSpeedOut').textContent,stats:JSON.parse(JSON.stringify(L.fieldViz.fieldLineStats))};
    psp.value='1'; psp.dispatchEvent(new Event('input',{bubbles:true}));
    out.fieldLinesRestored={param:{local:L.params.showLocalLines,global:L.params.showGlobalLines,probes:L.params.showFieldProbes,density:L.params.fieldLineDensity,speed:L.params.fieldProbeSpeed},...lineSnap()};
    out.fieldShellsDefault={param:L.params.showFieldShells,visible:L.fieldViz.fieldShellGroup.visible,children:L.fieldViz.fieldShellGroup.children.length,stats:JSON.parse(JSON.stringify(L.fieldViz.fieldShellStats))};
    const swsh=document.getElementById('showFieldShells'); swsh.checked=false; swsh.dispatchEvent(new Event('change',{bubbles:true}));
    out.fieldShellsOff={param:L.params.showFieldShells,visible:L.fieldViz.fieldShellGroup.visible};
    swsh.checked=true; swsh.dispatchEvent(new Event('change',{bubbles:true}));
    out.fieldShellsOn={param:L.params.showFieldShells,visible:L.fieldViz.fieldShellGroup.visible,children:L.fieldViz.fieldShellGroup.children.length,stats:JSON.parse(JSON.stringify(L.fieldViz.fieldShellStats))};
    // v3.1 independent torus-knot reference layer: selections, multi half-twist parity, boundary loops, particles
    const torusSnap=()=>({params:{show:L.params.showTorusRef,nk:L.params.torusKnotNK,twist:L.params.torusTwist,mobius:L.torusRef.stats.mobius},visible:L.torusRef.group.visible,children:L.torusRef.group.children.length,stats:JSON.parse(JSON.stringify(L.torusRef.stats)),readout:document.getElementById('torusVerifyReadout').textContent,particleCount:L.torusRef.particles.count});
    out.torusDefault=torusSnap();
    let tor=document.getElementById('showTorusRef'); tor.checked=true; tor.dispatchEvent(new Event('change',{bubbles:true}));
    out.torusOn23=torusSnap();
    const twistEl=document.getElementById('torusTwist'); out.torusTwists={};
    for(const h of [0,1,2,3,4,5]){twistEl.value=String(h);twistEl.dispatchEvent(new Event('input',{bubbles:true}));out.torusTwists[h]=torusSnap();}
    twistEl.value='1'; twistEl.dispatchEvent(new Event('input',{bubbles:true}));
    const nk=document.getElementById('torusKnotNK'); nk.value='2,5'; nk.dispatchEvent(new Event('change',{bubbles:true}));
    out.torusOn25=torusSnap();
    nk.value='3,4'; nk.dispatchEvent(new Event('change',{bubbles:true}));
    out.torusOn34=torusSnap();
    nk.value='2,3'; nk.dispatchEvent(new Event('change',{bubbles:true}));
    out.torusRestored=torusSnap();
    tor.checked=false; tor.dispatchEvent(new Event('change',{bubbles:true}));
    out.torusOff=torusSnap();
    // v3.1 manual Fourier refresh + m=0 Poincaré statistics (lines omitted from JSON)
    const fms0=performance.now(); document.getElementById('btnFourier').click(); const fms=performance.now()-fms0;
    let pc=L.fieldAnalysis.lastPoincare();
    out.fourierDefault={elapsed_ms:+fms.toFixed(1),result:JSON.parse(JSON.stringify(L.fieldAnalysis.last())),readout:document.getElementById('fourierReadout').textContent,poincare:{significant:pc.significant,maxPol_T:pc.maxPol_T,maxTor_T:pc.maxTor_T,toroidalRatio:pc.toroidalRatio,seeds:pc.seeds,traced:pc.traced,closedLoops:pc.closedLoops,closedSeedHits:pc.closedSeedHits,boundaryStops:pc.boundaryStops,maxStops:pc.maxStops,fluxExtrema:pc.flux.fluxExtrema,iota:pc.flux.iota,bestRational:pc.flux.bestRational,nearRational:pc.flux.nearRational,readout:document.getElementById('poincareReadout').textContent}};
    // v3.1 batch ZIP data package: inspect every CSV, manifest and intercepted download
    const files=L.dataPackage.files(); const fmap=Object.fromEntries(files.map(f=>[f.name,f.data]));
    const toLines=(s)=>s.replace(String.fromCharCode(0xfeff),'').split(String.fromCharCode(10)).map(x=>x.replace(String.fromCharCode(13),'')).filter(Boolean);
    out.dataPackage={names:files.map(f=>f.name),manifest:JSON.parse(fmap['manifest.json']),currentLines:toLines(fmap['current-parameters.csv']),gapLines:toLines(fmap['gap-sweep-4points.csv']),eggLines:toLines(fmap['golden-egg-phases.csv']),fourierLines:toLines(fmap['fourier-components.csv']),modeCount:toLines(fmap['fourier-mode-energies.csv']).length-1,modeHead:toLines(fmap['fourier-mode-energies.csv']).slice(0,4).concat(toLines(fmap['fourier-mode-energies.csv']).filter(x=>x.indexOf('8,')===0||x.indexOf('4,')===0).slice(0,2)),poincareLines:toLines(fmap['m0-poincare-summary.csv']),spiralLines:toLines(fmap['egg-spiral-layers.csv']),historyLines:toLines(fmap['fourier-auto-history.csv'])};
    let zipBlob=null,zipName=null; const oldCreate=URL.createObjectURL,oldClick=HTMLAnchorElement.prototype.click,oldRevoke=URL.revokeObjectURL;
    URL.createObjectURL=(b)=>{zipBlob=b;return 'blob:qa-zip';}; URL.revokeObjectURL=()=>{};
    HTMLAnchorElement.prototype.click=function(){if(this.download)zipName=this.download;};
    document.getElementById('btnExportGapCsv').click();
    HTMLAnchorElement.prototype.click=oldClick; URL.createObjectURL=oldCreate; URL.revokeObjectURL=oldRevoke;
    out.dataPackage.zip={name:zipName,type:zipBlob?.type,size:zipBlob?.size};
    window.__qaZipBlob=zipBlob;
    // adjustable one-time initial speed: kinetic energy must be part of E(0), not external work
    const ir=document.getElementById('initialRpm'); ir.value='22'; ir.dispatchEvent(new Event('input',{bubbles:true}));
    const it=L.getTelemetry();
    out.initialRpm22 = {param:L.params.initialRpm, rpm:+it.rpm.toFixed(3), initialE_mJ:+it.initialE_mJ.toFixed(4), K_mJ:+it.K_mJ.toFixed(4), work_mJ:it.work_mJ, heat_mJ:it.heat_mJ, theta:+it.theta.toFixed(4)};
    ir.value='0'; ir.dispatchEvent(new Event('input',{bubbles:true}));
    out.initialRpmReset = {param:L.params.initialRpm, rpm:+L.getTelemetry().rpm.toFixed(6), initialE_mJ:L.getTelemetry().initialE_mJ};
    // unified global phase: set ALL pairs to 0° same-phase (control case)
    const gp = document.getElementById('globalPhase'); gp.value = '0'; gp.dispatchEvent(new Event('input',{bubbles:true}));
    out.sameMode = {globalPhaseDeg:L.params.globalPhaseDeg, phases:L.params.pairPhasesDeg.slice(), initialE_mJ:L.getTelemetry().initialE_mJ, torque:torqueStats()};
    // structural controls: stator count per layer 8 -> 9 (odd allowed) -> restore 8
    const sc = document.getElementById('statorCount'); sc.value = '9'; sc.dispatchEvent(new Event('input', {bubbles:true}));
    out.count9 = {param:L.params.statorCount, perLayer:L.statorLayers.map(l=>l.magnets.children.length), particles:L.getTelemetry().particles, pairs:L.getTelemetry().pairs, phaseLen:L.params.pairPhasesDeg.length, pairOptions:document.getElementById('pairIndex').options.length};
    sc.value = '8'; sc.dispatchEvent(new Event('input', {bubbles:true}));
    // central rotor count 8 -> 9 (odd allowed) -> restore
    const rc = document.getElementById('rotorCount'); rc.value = '9'; rc.dispatchEvent(new Event('input', {bubbles:true}));
    out.rotorCount9 = {param:L.params.rotorCount, rotor:L.rotorVisual.magnets.children.length, particles:L.getTelemetry().particles, pairs:L.getTelemetry().pairs};
    rc.value = '8'; rc.dispatchEvent(new Event('input', {bubbles:true}));
    // pattern switch & restore
    const pat = document.getElementById('pattern'); pat.value = 'alt-tangential'; pat.dispatchEvent(new Event('change',{bubbles:true}));
    out.pattern = {param:L.params.pattern, config:L.physics.pattern};
    pat.value = 'alt-radial'; pat.dispatchEvent(new Event('change',{bubbles:true}));
    // phase 0 => initialE ≈ 0
    const ph = document.getElementById('phase'); ph.value = '0'; ph.dispatchEvent(new Event('input',{bubbles:true}));
    out.phase0 = {param:L.params.phaseDeg, initialE_mJ:L.getTelemetry().initialE_mJ, theta:L.sim.theta};
    ph.value = '22.5'; ph.dispatchEvent(new Event('input',{bubbles:true}));
    // damping=0, drive=0, kick and step 1000 ms => energy conservation
    const dmp = document.getElementById('damping'); dmp.value = '0'; dmp.dispatchEvent(new Event('input',{bubbles:true}));
    L.resetSim(); L.kick(); L.sim.playing = false;
    const e0 = L.getTelemetry(); const before = {E:e0.E_mJ, heat:e0.heat_mJ};
    for (let i=0;i<2000;i++) L.stepPhysics(0.0005);
    const e1 = L.getTelemetry();
    out.energyConserve = {E0:e0.E_mJ, E1:e1.E_mJ, heat:e1.heat_mJ, residual_uJ:e1.residual_uJ, driftPct:Math.abs(e1.E_mJ-e0.E_mJ)/Math.max(1e-9,e0.E_mJ)*100};
    // default damping: free decay until rest
    dmp.value = '12'; dmp.dispatchEvent(new Event('input',{bubbles:true}));
    L.resetSim();
    const f0 = L.getTelemetry();
    for (let i=0;i<60000;i++) L.stepPhysics(0.0005);
    const f1 = L.getTelemetry();
    out.freeDecay = {initialE_mJ:f0.initialE_mJ, afterE_mJ:f1.E_mJ, heat_mJ:f1.heat_mJ, rpm:f1.rpm, residual_uJ:f1.residual_uJ, t:f1.t};
    // external drive: input work, heat, energy ledger
    const drv = document.getElementById('drive'); drv.value = '300'; drv.dispatchEvent(new Event('input',{bubbles:true}));
    L.resetSim();
    for (let i=0;i<16000;i++) L.stepPhysics(0.0005);
    const d1 = L.getTelemetry();
    out.drive = {drive_mNm:L.params.drive*1000, E_mJ:d1.E_mJ, work_mJ:d1.work_mJ, heat_mJ:d1.heat_mJ, rpm:d1.rpm, residual_uJ:d1.residual_uJ};
    drv.value = '0'; drv.dispatchEvent(new Event('input',{bubbles:true}));
    // back to all pairs 180° anti-phase, then test single-pair override
    dmp.value = '12'; dmp.dispatchEvent(new Event('input',{bubbles:true}));
    gp.value = '180'; gp.dispatchEvent(new Event('input',{bubbles:true}));
    out.global180 = {globalPhaseDeg:L.params.globalPhaseDeg, phases:L.params.pairPhasesDeg.slice(), initialE_mJ:L.getTelemetry().initialE_mJ};
    const pi = document.getElementById('pairIndex'); pi.value = '2'; pi.dispatchEvent(new Event('change',{bubbles:true}));
    const pp = document.getElementById('pairPhase'); pp.value = '0'; pp.dispatchEvent(new Event('input',{bubbles:true}));
    const rotDeltaAt = (i) => { let d=(L.statorLayers[1].magnets.children[i].rotation.x-L.statorLayers[0].magnets.children[i].rotation.x)*180/Math.PI; d=((d+180)%360+360)%360-180; return +d.toFixed(2); };
    out.singlePair = {
      pairIndex:L.params.pairIndex, phases:L.params.pairPhasesDeg.slice(),
      rotDeltaSelected:rotDeltaAt(2), rotDeltaOther:rotDeltaAt(1), initialE_mJ:L.getTelemetry().initialE_mJ
    };
    document.getElementById('syncPhaseBtn').click();
    out.syncPhase = {phases:L.params.pairPhasesDeg.slice(), initialE_mJ:L.getTelemetry().initialE_mJ};
    pi.value = '0'; pi.dispatchEvent(new Event('change',{bubbles:true}));
    // default all-180° anti-phase: only viscous decay of a manual kick
    L.resetSim(); L.sim.playing = false; L.kick(); L.sim.playing = false;
    const ak0 = L.getTelemetry();
    for (let i=0;i<30000;i++) L.stepPhysics(0.0005);
    const ak1 = L.getTelemetry();
    out.antiKickDecay = {initialAfterKick_mJ:ak0.E_mJ, afterE_mJ:ak1.E_mJ, rpm:ak1.rpm, heat_mJ:ak1.heat_mJ, work_mJ:ak1.work_mJ, residual_uJ:ak1.residual_uJ, t:ak1.t};
    // restore default initial state, resume live loop
    L.resetSim(); L.sim.playing = true;
    // arrows toggle
    const arrows = document.getElementById('showArrows'); arrows.checked = true; arrows.dispatchEvent(new Event('change',{bubbles:true}));
    out.arrowsVisible = {
      layers:L.statorLayers.map(l=>l.arrows.visible), rotor:L.rotorVisual.arrows.visible,
      counts:L.statorLayers.map(l=>l.arrows.children.length).concat([L.rotorVisual.arrows.children.length])
    };
    // orbit input model test (synthetic pointer events)
    const yaw0 = L.orbit.yaw, z0 = L.orbit.zoom;
    const c = document.getElementById('scene');
    c.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:77,button:0,clientX:500,clientY:500}));
    c.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerId:77,clientX:620,clientY:460}));
    c.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:77,clientX:620,clientY:460}));
    out.dragged = {yawChanged: Math.abs(L.orbit.yaw-yaw0)>0.1, pitch:L.orbit.pitch};
    c.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:240}));
    out.wheel = {zoomBefore:z0, zoomAfter:L.orbit.zoom, changed:Math.abs(L.orbit.zoom-z0)>0.01};
    document.getElementById('btnCameraReset').click();
    out.cameraReset = {yaw:L.orbit.yaw, zoom:L.orbit.zoom};
    // real button wiring: play/pause, kick impulse, reset state
    const playBtn = document.getElementById('btnPlay');
    const playingBefore = L.sim.playing;
    playBtn.click(); out.playButton = {before:playingBefore, after:L.sim.playing, label:document.getElementById('btnPlayText').textContent};
    playBtn.click(); out.resumeButton = {after:L.sim.playing, label:document.getElementById('btnPlayText').textContent};
    const wBeforeKick = L.sim.w, workBeforeKick = L.sim.work;
    document.getElementById('btnKick').click();
    out.kickButton = {dOmega:L.sim.w - wBeforeKick, dWork:L.sim.work - workBeforeKick, playing:L.sim.playing};
    document.getElementById('btnReset').click();
    out.resetButton = {t:L.sim.t, w:L.sim.w, theta:L.sim.theta, playing:L.sim.playing};
    // newly requested lower bound: Δx = 10 mm must be valid (outer magnets 9.5 mm thick → 0.5 mm clear)
    const gapEl = document.getElementById('gap'); gapEl.value = '10'; gapEl.dispatchEvent(new Event('input',{bubbles:true}));
    out.gap10 = {
      param:L.params.gapMm, layerX:L.statorLayers.map(l=>+l.position.x.toFixed(4)),
      layerSpanWorld:+(L.statorLayers[1].position.x-L.statorLayers[0].position.x).toFixed(4),
      ringX:+(new THREE.Box3().setFromObject(L.statorShell).getSize(new THREE.Vector3()).x).toFixed(4),
      rotorX:+L.rotorVisual.pivot.position.x.toFixed(4), initialE_mJ:L.getTelemetry().initialE_mJ
    };
    gapEl.value = '28'; gapEl.dispatchEvent(new Event('input',{bubbles:true}));
    out.gapRestored = {param:L.params.gapMm, layerX:L.statorLayers.map(l=>+l.position.x.toFixed(3))};
    return out;
  })()`);
  // v3.1: write the intercepted ZIP produced by the real export button so Python zipfile can cross-check it
  const zipDump = await evalJS(`(async()=>{const b=window.__qaZipBlob;if(!b)return null;const u=new Uint8Array(await b.arrayBuffer());let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));window.__qaZipBlob=null;return{size:b.size,type:b.type,b64:btoa(s),first4:Array.from(u.slice(0,4))};})()`);
  if (zipDump) {
    fs.writeFileSync(path.join(ROOT, '_check', 'qa-package-test.zip'), Buffer.from(zipDump.b64, 'base64'));
    report.dataPackageZip = { size: zipDump.size, type: zipDump.type, first4: zipDump.first4, file: '_check/qa-package-test.zip' };
  } else report.dataPackageZip = { error: 'no intercepted Blob' };
  await evalJS("document.getElementById('closePanel').click()");
  await sleep(420);
  await sleep(500);
  // v3.3: measure actual direct-rAF rates at 1.0× (reference), 2.5× (default), 4× and 8×
  const gifPerfProbe = () => evalJS(`new Promise((resolve)=>{let n=0;const t0=performance.now();function tick(t){n++;if(t-t0>=1400){const L=window.__rotorLab,tel=L.getTelemetry(),s=L.fieldViz.fieldLineStats;resolve({frames:n,ms:+(t-t0).toFixed(1),fps:+(n*1000/(t-t0)).toFixed(2),telemetryFps:tel.fps,triangles:tel.triangles,lines:s.lines,local:s.shownLocalLines,global:s.shownGlobalLines,probes:s.particles,density:L.params.fieldLineDensity,vertices:s.mergedVertices,drawMeshes:s.drawMeshes});}else requestAnimationFrame(tick);}requestAnimationFrame(tick);})`);
  const setDensity = async (v) => { await evalJS(`(()=>{const d=document.getElementById('fieldLineDensity');d.value='${v}';d.dispatchEvent(new Event('input',{bubbles:true}));})()`); await sleep(460); };
  report.densityDefaultPerf = await gifPerfProbe();
  await setDensity(1); report.density1Perf = await gifPerfProbe();
  await setDensity(4); report.density4Perf = await gifPerfProbe();
  report.screenshots.desktopDensity4 = await shot('desktop-1440-density4.png');
  await setDensity(8); report.density8Perf = await gifPerfProbe();
  report.screenshots.desktopDensity8 = await shot('desktop-1440-density8.png');
  await setDensity(2.5);
  // v3.3 GIF sticker: click the real button (styled near the circled HUD/dock gap), capture download + bytes
  await evalJS(`(()=>{window.__gifQA={};const oc=URL.createObjectURL,orr=URL.revokeObjectURL,ock=HTMLAnchorElement.prototype.click;URL.createObjectURL=(b)=>{window.__gifQA.blob=b;return 'blob:qa-gif';};URL.revokeObjectURL=()=>{};HTMLAnchorElement.prototype.click=function(){if(this.download)window.__gifQA.name=this.download;};window.__gifQARestore=()=>{URL.createObjectURL=oc;URL.revokeObjectURL=orr;HTMLAnchorElement.prototype.click=ock;};document.getElementById('btnExportGif').click();})()`);
  await waitFor("!!(window.__rotorLab.gif.last()&&(window.__rotorLab.gif.last().blob||window.__rotorLab.gif.last().error))",60000);
  const gifDump = await evalJS(`(async()=>{const L=window.__rotorLab,r=L.gif.last(),b=window.__gifQA.blob||r.blob;const q=window.__gifQA;window.__gifQARestore();if(!b)return{error:r.error||'no blob'};const u=new Uint8Array(await b.arrayBuffer());let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));const btn=document.getElementById('btnExportGif');return{size:r.size,width:r.width,height:r.height,frames:r.frames,delayMs:r.delayMs,loopMs:r.loopMs,periodMs:r.periodMs,mode:r.mode,modeLabel:r.modeLabel,overlayMode:r.overlayMode,overlayLabel:r.overlayLabel,phaseMarker:r.phaseMarker,fieldDigests:r.frameInfo.map(x=>x.fieldDigest),fieldDigestUnique:new Set(r.frameInfo.map(x=>x.fieldDigest)).size,rawMapDigests:r.frameInfo.map(x=>x.rawMapDigest),rawMapDigestUnique:new Set(r.frameInfo.map(x=>x.rawMapDigest)).size,rpmUsed:r.rpmUsed,rpmSigned:r.rpmSigned,direction:r.direction,cruiseRpm:r.cruiseRpm,angularStepDeg:r.angularStepDeg,frameInfo:r.frameInfo,thetaSequence:r.frameInfo.map(x=>x.thetaDeg),bottomDigests:r.frameInfo.map(x=>x.bottomDigest),bottomUnique:new Set(r.frameInfo.map(x=>x.bottomDigest)).size,paletteBytes:r.paletteBytes,encodeMs:r.encodeMs,name:q.name,buttonText:btn.innerText.replace(/[\\r\\n]+/g,' '),buttonDisabled:btn.disabled,downloadBlobSame:r.blob===b,first6:Array.from(u.slice(0,6)),b64:btoa(s)};})()`);
  const gifLoopToleranceMs = 18 * 5 + 1;
  if (gifDump.error || gifDump.mode !== 'cruise' || gifDump.frames !== 18 || gifDump.overlayMode !== 'abs' || gifDump.bottomUnique !== 9 || gifDump.fieldDigestUnique !== 9 || Math.abs(gifDump.loopMs - gifDump.periodMs) > gifLoopToleranceMs || gifDump.thetaSequence.length !== 18 || gifDump.thetaSequence[0] === gifDump.thetaSequence[1]) throw new Error('GIF synchronization assertion failed: ' + JSON.stringify({ error: gifDump.error, mode: gifDump.mode, frames: gifDump.frames, bottomUnique: gifDump.bottomUnique, loopMs: gifDump.loopMs, periodMs: gifDump.periodMs }));
  if (gifDump.b64) { fs.writeFileSync(path.join(ROOT, '_check', 'qa-sticker-test.gif'), Buffer.from(gifDump.b64, 'base64')); delete gifDump.b64; }
  report.gifExport = gifDump;
  // v3.7 second GIF rotation law: hold a known current speed (negative to test direction) and click the real button.
  const gifActualPrior = await evalJS(`(()=>{const L=window.__rotorLab;return{w:L.sim.w,theta:L.sim.theta,playing:L.sim.playing,mode:document.getElementById('gifMode').value};})()`);
  report.gifActualZeroGuard = await evalJS(`(async()=>{const L=window.__rotorLab,oldW=L.sim.w;L.sim.w=0;let rejected=false,message='';try{await L.gif.make(false,'actual');}catch(e){rejected=true;message=e.message;}L.sim.w=oldW;return{rejected,message,buttonDisabled:document.getElementById('btnExportGif').disabled};})()`);
  if (!report.gifActualZeroGuard.rejected || report.gifActualZeroGuard.buttonDisabled) throw new Error('Actual-rpm GIF zero-speed guard failed: ' + JSON.stringify(report.gifActualZeroGuard));
  await evalJS(`(()=>{const L=window.__rotorLab;window.__gifActualQA={};const oc=URL.createObjectURL,orr=URL.revokeObjectURL,ock=HTMLAnchorElement.prototype.click;URL.createObjectURL=(b)=>{window.__gifActualQA.blob=b;return 'blob:qa-gif-actual';};URL.revokeObjectURL=()=>{};HTMLAnchorElement.prototype.click=function(){if(this.download)window.__gifActualQA.name=this.download;};window.__gifActualQARestore=()=>{URL.createObjectURL=oc;URL.revokeObjectURL=orr;HTMLAnchorElement.prototype.click=ock;};L.sim.playing=false;L.sim.w=-15*(Math.PI*2/60);L.sim.theta=Math.PI/6;const gm=document.getElementById('gifMode');gm.value='actual';gm.dispatchEvent(new Event('change',{bubbles:true}));document.getElementById('btnExportGif').click();})()`);
  await waitFor("!!(window.__rotorLab.gif.last()&&window.__rotorLab.gif.last().mode==='actual'&&(window.__rotorLab.gif.last().blob||window.__rotorLab.gif.last().error))",60000);
  const gifActualDump = await evalJS(`(async()=>{const L=window.__rotorLab,r=L.gif.last(),b=window.__gifActualQA.blob||r.blob,q=window.__gifActualQA;window.__gifActualQARestore();if(!b)return{error:r.error||'no blob'};const u=new Uint8Array(await b.arrayBuffer());let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));const btn=document.getElementById('btnExportGif');return{size:r.size,width:r.width,height:r.height,frames:r.frames,delayMs:r.delayMs,loopMs:r.loopMs,periodMs:r.periodMs,mode:r.mode,modeLabel:r.modeLabel,overlayMode:r.overlayMode,overlayLabel:r.overlayLabel,phaseMarker:r.phaseMarker,fieldDigests:r.frameInfo.map(x=>x.fieldDigest),fieldDigestUnique:new Set(r.frameInfo.map(x=>x.fieldDigest)).size,rawMapDigests:r.frameInfo.map(x=>x.rawMapDigest),rawMapDigestUnique:new Set(r.frameInfo.map(x=>x.rawMapDigest)).size,rpmUsed:r.rpmUsed,rpmSigned:r.rpmSigned,direction:r.direction,cruiseRpm:r.cruiseRpm,angularStepDeg:r.angularStepDeg,frameInfo:r.frameInfo,thetaSequence:r.frameInfo.map(x=>x.thetaDeg),bottomDigests:r.frameInfo.map(x=>x.bottomDigest),bottomUnique:new Set(r.frameInfo.map(x=>x.bottomDigest)).size,encodeMs:r.encodeMs,name:q.name,buttonText:btn.innerText.replace(/[\\r\\n]+/g,' '),buttonDisabled:btn.disabled,downloadBlobSame:r.blob===b,first6:Array.from(u.slice(0,6)),b64:btoa(s)};})()`);
  if (gifActualDump.error || gifActualDump.mode !== 'actual' || gifActualDump.frames !== 18 || gifActualDump.overlayMode !== 'abs' || gifActualDump.bottomUnique !== 9 || gifActualDump.fieldDigestUnique !== 9 || gifActualDump.rpmUsed !== 15 || gifActualDump.rpmSigned !== -15 || gifActualDump.direction !== -1 || gifActualDump.angularStepDeg !== -20 || Math.abs(gifActualDump.loopMs - gifActualDump.periodMs) > gifLoopToleranceMs || gifActualDump.thetaSequence[0] === gifActualDump.thetaSequence[1]) throw new Error('Actual-rpm GIF assertion failed: ' + JSON.stringify({ error: gifActualDump.error, mode: gifActualDump.mode, rpmUsed: gifActualDump.rpmUsed, rpmSigned: gifActualDump.rpmSigned, direction: gifActualDump.direction, step: gifActualDump.angularStepDeg, bottomUnique: gifActualDump.bottomUnique, loopMs: gifActualDump.loopMs, periodMs: gifActualDump.periodMs }));
  if (gifActualDump.b64) { fs.writeFileSync(path.join(ROOT, '_check', 'qa-sticker-actual-rpm-test.gif'), Buffer.from(gifActualDump.b64, 'base64')); delete gifActualDump.b64; }
  report.gifExportActual = gifActualDump;
  await evalJS(`(()=>{const L=window.__rotorLab;L.sim.w=${JSON.stringify(gifActualPrior.w)};L.sim.theta=${JSON.stringify(gifActualPrior.theta)};L.sim.playing=${gifActualPrior.playing};L.hypModel.refreshInstantaneous();const gm=document.getElementById('gifMode');gm.value=${JSON.stringify(gifActualPrior.mode)};gm.dispatchEvent(new Event('change',{bubbles:true}));return{mode:gm.value,playing:L.sim.playing};})()`);
  // v3.8 GIF variants: adjustable frame count + signed-Bx / vector overlays. Phase tick should break 180° picture repetition.
  report.gifExportVariants = {};
  const gcd = (a, b) => b ? gcd(b, a % b) : a;
  for (const spec of [{ frames: 24, overlay: 'signed', file: 'qa-sticker-signed-24f-test.gif' }, { frames: 12, overlay: 'vector', file: 'qa-sticker-vector-12f-test.gif' }]) {
    await evalJS(`(()=>{const L=window.__rotorLab;const fs=document.getElementById('gifFrames'),ov=document.getElementById('gifOverlay'),gm=document.getElementById('gifMode');fs.value='${spec.frames}';fs.dispatchEvent(new Event('change',{bubbles:true}));ov.value='${spec.overlay}';ov.dispatchEvent(new Event('change',{bubbles:true}));gm.value='cruise';gm.dispatchEvent(new Event('change',{bubbles:true}));window.__gifVariantQA={};const oc=URL.createObjectURL,orr=URL.revokeObjectURL,ock=HTMLAnchorElement.prototype.click;URL.createObjectURL=(b)=>{window.__gifVariantQA.blob=b;return 'blob:qa-gif-variant';};URL.revokeObjectURL=()=>{};HTMLAnchorElement.prototype.click=function(){if(this.download)window.__gifVariantQA.name=this.download;};window.__gifVariantQARestore=()=>{URL.createObjectURL=oc;URL.revokeObjectURL=orr;HTMLAnchorElement.prototype.click=ock;};document.getElementById('btnExportGif').click();})()`);
    await waitFor(`!!(window.__rotorLab.gif.last()&&window.__rotorLab.gif.last().overlayMode==='${spec.overlay}'&&window.__rotorLab.gif.last().frames===${spec.frames}&&(window.__rotorLab.gif.last().blob||window.__rotorLab.gif.last().error))`,90000);
    const vd = await evalJS(`(async()=>{const L=window.__rotorLab,r=L.gif.last(),b=window.__gifVariantQA.blob||r.blob,q=window.__gifVariantQA;window.__gifVariantQARestore();if(!b)return{error:r.error||'no blob'};const u=new Uint8Array(await b.arrayBuffer());let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));const btn=document.getElementById('btnExportGif');return{size:r.size,width:r.width,height:r.height,frames:r.frames,delayMs:r.delayMs,loopMs:r.loopMs,periodMs:r.periodMs,mode:r.mode,modeLabel:r.modeLabel,overlayMode:r.overlayMode,overlayLabel:r.overlayLabel,phaseMarker:r.phaseMarker,rpmUsed:r.rpmUsed,rpmSigned:r.rpmSigned,direction:r.direction,angularStepDeg:r.angularStepDeg,fieldDigests:r.frameInfo.map(x=>x.fieldDigest),fieldDigestUnique:new Set(r.frameInfo.map(x=>x.fieldDigest)).size,rawMapDigests:r.frameInfo.map(x=>x.rawMapDigest),rawMapDigestUnique:new Set(r.frameInfo.map(x=>x.rawMapDigest)).size,thetaSequence:r.frameInfo.map(x=>x.thetaDeg),bottomDigests:r.frameInfo.map(x=>x.bottomDigest),bottomUnique:new Set(r.frameInfo.map(x=>x.bottomDigest)).size,encodeMs:r.encodeMs,name:q.name,buttonText:btn.innerText.replace(/[\\r\\n]+/g,' '),buttonDisabled:btn.disabled,downloadBlobSame:r.blob===b,first6:Array.from(u.slice(0,6)),b64:btoa(s)};})()`);
    if (vd.error || vd.frames !== spec.frames || vd.overlayMode !== spec.overlay || !vd.phaseMarker || vd.bottomUnique !== spec.frames || vd.fieldDigestUnique !== spec.frames / gcd(spec.frames, 4) || Math.abs(vd.loopMs - vd.periodMs) > spec.frames * 5 + 1 || !vd.downloadBlobSame || !vd.name.includes(spec.overlay)) throw new Error('GIF variant assertion failed: ' + JSON.stringify({ spec, error: vd.error, frames: vd.frames, overlay: vd.overlayMode, marker: vd.phaseMarker, bottomUnique: vd.bottomUnique, fieldUnique: vd.fieldDigestUnique, expectedFieldUnique: spec.frames / gcd(spec.frames, 4), loopMs: vd.loopMs, periodMs: vd.periodMs, name: vd.name }));
    if (vd.b64) { fs.writeFileSync(path.join(ROOT, '_check', spec.file), Buffer.from(vd.b64, 'base64')); delete vd.b64; }
    report.gifExportVariants[spec.overlay] = vd;
  }
  await evalJS("(()=>{const f=document.getElementById('gifFrames'),o=document.getElementById('gifOverlay'),g=document.getElementById('gifMode');f.value='18';f.dispatchEvent(new Event('change',{bubbles:true}));o.value='abs';o.dispatchEvent(new Event('change',{bubbles:true}));g.value='cruise';g.dispatchEvent(new Event('change',{bubbles:true}));})()");
  report.screenshots.desktopArrows = await shot('desktop-1440-arrows.png');
  await evalJS("(()=>{const a=document.getElementById('showArrows');a.checked=false;a.dispatchEvent(new Event('change',{bubbles:true}));})()");
  report.screenshots.desktopReset = await shot('desktop-1440-reset.png');
  await evalJS("(()=>{const g=document.getElementById('gap');g.value='10';g.dispatchEvent(new Event('input',{bubbles:true}));})()");
  await sleep(650);
  report.screenshots.desktopGap10 = await shot('desktop-1440-gap10.png');
  await evalJS("(()=>{const g=document.getElementById('gap');g.value='28';g.dispatchEvent(new Event('input',{bubbles:true}));})()");
  await evalJS("(()=>{const pi=document.getElementById('pairIndex');pi.value='2';pi.dispatchEvent(new Event('change',{bubbles:true}));const pp=document.getElementById('pairPhase');pp.value='0';pp.dispatchEvent(new Event('input',{bubbles:true}));})()");
  await sleep(500);
  report.screenshots.desktopPhaseMixed = await shot('desktop-1440-phase-mixed.png');
  await evalJS("document.getElementById('syncPhaseBtn').click()");
  await evalJS("document.getElementById('panelToggle').click()");
  await sleep(380);
  /* ── v2.5: four one-click plans, all locked to 8+8 magnets and eight facing 180° pairs ── */
  await evalJS(`window.__planQA=function(id,steps){
    const L=window.__rotorLab; const btn=document.querySelector('.plan-btn[data-plan="'+id+'"]'); btn.click();
    L.sim.playing=false;
    const p=JSON.parse(JSON.stringify(L.params));
    let umin=Infinity,umax=-Infinity,qmax=0;
    for(let k=0;k<72;k++){const th=k*Math.PI*2/72,v=L.physics.potential(th),q=Math.abs(L.physics.torque(th));if(v<umin)umin=v;if(v>umax)umax=v;if(q>qmax)qmax=q;}
    L.resetSim(); const e0=L.getTelemetry();
    let prev=L.sim.theta,total=0,minW=Infinity,maxW=-Infinity,guardHit=false;
    for(let i=0;i<steps;i++){L.stepPhysics(0.0005);if(L.sim.guard){guardHit=true;break;}const w=L.sim.w;if(w<minW)minW=w;if(w>maxW)maxW=w;total+=L.sim.theta-prev;prev=L.sim.theta;}
    const e1=L.getTelemetry(); L.sim.playing=true;
    return {id,active:btn.classList.contains('is-active'),params:p,tuneText:document.getElementById('tuneStatus').textContent,tuneTitle:document.getElementById('tuneStatus').title,tuneClass:document.getElementById('tuneStatus').className,
      measurement:{range_mJ:(umax-umin)*1000,qPeak_mNm:qmax*1000,theta0_deg:p.phaseDeg,globalPhaseDeg:p.globalPhaseDeg,pairPhasesDeg:p.pairPhasesDeg,initialRpm:p.initialRpm,damping:p.damping,drive:p.drive},
      run:{steps,time_s:steps*0.0005,guardHit,minRpm:minW/(Math.PI*2/60),maxRpm:maxW/(Math.PI*2/60),revolutions:total/(Math.PI*2),E0_mJ:e0.E_mJ,E1_mJ:e1.E_mJ,initialE_mJ:e1.initialE_mJ,heat_mJ:e1.heat_mJ,work_mJ:e1.work_mJ,residual_uJ:e1.residual_uJ,finalRpm:e1.rpm}};
  }`);
  report.plans = {};
  report.plans.ideal = await evalJS(`window.__planQA('ideal',120000)`);
  await evalJS("document.getElementById('closePanel').click()");
  await sleep(450);
  report.screenshots.desktopTuned = await shot('desktop-1440-tuned.png');
  await evalJS("document.getElementById('panelToggle').click()");
  await sleep(360);
  report.plans.driven = await evalJS(`window.__planQA('driven',120000)`);
  await evalJS("document.getElementById('closePanel').click()");
  await sleep(450);
  report.screenshots.desktopDriven = await shot('desktop-1440-driven.png');
  await evalJS("document.getElementById('panelToggle').click()");
  await sleep(360);
  report.plans.minimum = await evalJS(`window.__planQA('minimum',60000)`);
  report.plans.glide = await evalJS(`window.__planQA('glide',240000)`);
  // reload to baseline for the short/mobile screenshots
  await send('Page.navigate', { url });
  await waitFor("!!window.__rotorLab && document.body.classList.contains('ready')", 30000);
  await sleep(700);
  // v2.8 golden-limit egg phase preset + reference outline
  await evalJS("document.getElementById('btnEggPhase').click()");
  await sleep(700);
  report.eggPreset = await evalJS(`(()=>{const L=window.__rotorLab,t=L.getTelemetry(),c=document.getElementById('fieldCanvas'),g=c.getContext('2d'),d=g.getImageData(0,0,c.width,c.height).data;let digest=0;for(let i=0;i<d.length;i+=173)digest=(Math.imul(digest,33)+d[i])>>>0;return{phasesDeg:L.params.pairPhasesDeg.slice(),goldenPhases:L.eggGolden.phasesDeg.slice(),expectedRms:L.eggGolden.rmsRel,B0_mT:L.eggGolden.B0_T*1000,spiralMode:L.params.eggSpiralMode,spiralN:L.params.eggSpiralN,spiralTotalDeg:L.params.eggSpiralTotalDeg,theta0_deg:L.params.phaseDeg,theta_deg:t.theta*180/Math.PI,slice:L.params.fieldSlice,sliceXWorld:L.fieldViz.fieldStats.sliceXWorld,playing:L.sim.playing,outline:L.params.showEggOutline,outlineStats:L.fieldViz.fieldStats.eggOutline,readout:document.getElementById('eggFitReadout').textContent,tuneText:document.getElementById('tuneStatus').textContent,mapDigest:digest,phasesInfo:document.getElementById('phaseSummary').textContent};})()`);
  const closureSnap=()=>evalJS(`(()=>{const L=window.__rotorLab,s=L.fieldViz.fieldLineStats,e=document.getElementById('fieldLineFar');return{checkbox:e.checked,param:L.params.fieldLineFar,farMode:s.farMode,maxSteps:s.maxSteps,extentWorld:s.extentWorld,lines:s.lines,local:s.localLines,global:s.globalLines,points:s.points,mergedVertices:s.mergedVertices,ms:s.ms,termination:JSON.parse(JSON.stringify(s.termination)),terminationTypes:s.terminationTypes?JSON.parse(JSON.stringify(s.terminationTypes)):null,autoFrame:s.autoFrame?JSON.parse(JSON.stringify(s.autoFrame)):null,zoom:L.orbit.zoom,target:L.orbit.target.toArray(),colorMode:L.params.fieldLineColorMode,telemetry:document.getElementById('fieldLineMeshTelemetry').textContent};})()`);
  // v3.12: far-field extension is the DEFAULT ON state. Also test that unchecking restores the compact mode and rechecking restores far mode.
  report.farFieldClosure = { defaultOn: await closureSnap() };
  await evalJS("(()=>{const e=document.getElementById('fieldLineFar');e.checked=false;e.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await sleep(450);
  report.farFieldClosure.compactOff = await closureSnap();
  await evalJS("(()=>{const e=document.getElementById('fieldLineFar');e.checked=true;e.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await sleep(450);
  report.farFieldClosure.restoredOn = await closureSnap();
  const fc=report.farFieldClosure,on=fc.defaultOn,off=fc.compactOff;
  if (on.checkbox !== true || on.param !== true || on.farMode !== true || on.maxSteps !== 3000 || on.extentWorld.x !== 12 || on.extentWorld.y !== 12 || on.extentWorld.z !== 12 || on.termination.localUnresolved !== 0 || on.termination.localClosedThroughPole <= 0 || !on.telemetry.includes('极区闭合') || on.points <= off.points || on.termination.globalLines.poleClosedBoth < off.termination.globalLines.poleClosedBoth || off.checkbox !== false || off.param !== false || off.farMode !== false || off.maxSteps !== 150 || off.extentWorld.x !== 1.72 || off.termination.localUnresolved !== 0 || fc.restoredOn.checkbox !== true || fc.restoredOn.farMode !== true || fc.restoredOn.points !== on.points) throw new Error('Far-field default-ON closure assertion failed: ' + JSON.stringify(fc));
  // v3.13: re-enabling far mode now auto-frames the huge return lines; verify actual projected NDC stays inside the canvas.
  report.fieldAutoFrameOnToggle = fc.restoredOn.autoFrame;
  const afMaxOnToggle = report.fieldAutoFrameOnToggle ? Math.max(Math.abs(report.fieldAutoFrameOnToggle.ndc.minX), Math.abs(report.fieldAutoFrameOnToggle.ndc.maxX), Math.abs(report.fieldAutoFrameOnToggle.ndc.minY), Math.abs(report.fieldAutoFrameOnToggle.ndc.maxY)) : 99;
  if (!report.fieldAutoFrameOnToggle || !report.fieldAutoFrameOnToggle.framed || report.fieldAutoFrameOnToggle.zoom <= 1.85 || report.fieldAutoFrameOnToggle.zoom > 8 || afMaxOnToggle > 1 || fc.restoredOn.zoom !== report.fieldAutoFrameOnToggle.zoom) throw new Error('auto-frame on far toggle failed: ' + JSON.stringify({frame:report.fieldAutoFrameOnToggle,zoom:fc.restoredOn.zoom}));
  report.screenshots.fieldAutoFrame = await shot('desktop-1440-fieldlines-autoframed.png');
  const lineColorSnap=()=>evalJS(`(()=>{const L=window.__rotorLab,s=L.fieldViz.fieldLineStats,meshes=L.fieldViz.fieldLineGroup.children.filter(m=>m.visible),cols=new Set();for(const m of meshes){const a=m.geometry.attributes.color.array;for(let i=0;i<a.length;i+=3)cols.add([a[i],a[i+1],a[i+2]].map(v=>v.toFixed(4)).join(','));}return{mode:L.params.fieldLineColorMode,uniqueColorCount:cols.size,colors:[...cols].slice(0,10),legend:{title:document.getElementById('fieldLineLegend').querySelector('.termination-title').textContent,closed:document.getElementById('fieldLegendClosed').textContent,far:document.getElementById('fieldLegendFar').textContent,max:document.getElementById('fieldLegendMax').textContent,other:document.getElementById('fieldLegendOther').textContent},types:JSON.parse(JSON.stringify(s.terminationTypes)),shown:s.terminationTypes.shown,points:s.points};})()`);
  report.fieldColorsTermination = await lineColorSnap();
  await evalJS("(()=>{const e=document.getElementById('fieldLineColorMode');e.value='magnitude';e.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await sleep(250);
  report.fieldColorsMagnitude = await lineColorSnap();
  await evalJS("(()=>{const e=document.getElementById('fieldLineColorMode');e.value='termination';e.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await sleep(250);
  report.fieldColorsRestored = await lineColorSnap();
  if (report.fieldColorsTermination.mode !== 'termination' || report.fieldColorsTermination.uniqueColorCount !== 2 || report.fieldColorsTermination.legend.closed !== '214' || report.fieldColorsTermination.legend.far !== '2' || report.fieldColorsTermination.legend.max !== '0' || report.fieldColorsTermination.shown.poleClosed !== 214 || report.fieldColorsTermination.shown.farBoundary !== 2 || report.fieldColorsMagnitude.mode !== 'magnitude' || report.fieldColorsMagnitude.uniqueColorCount <= 2 || report.fieldColorsRestored.mode !== 'termination' || report.fieldColorsRestored.uniqueColorCount !== 2) throw new Error('field-line termination color/legend assertion failed: ' + JSON.stringify({term:report.fieldColorsTermination,mag:report.fieldColorsMagnitude,back:report.fieldColorsRestored}));
  // v3.13: actual button click downloads the per-line termination CSV; capture Blob text, save sample under _check and audit columns.
  report.fieldLineCsvDownload = await evalJS(`(async()=>{let blob=null,name='';const oc=URL.createObjectURL,ock=HTMLAnchorElement.prototype.click;URL.createObjectURL=(b)=>{blob=b;return 'blob:qa-field-lines';};URL.revokeObjectURL=()=>{};HTMLAnchorElement.prototype.click=function(){if(/\\.csv$/.test(this.download))name=this.download;};document.getElementById('btnExportFieldLinesCsv').click();URL.createObjectURL=oc;HTMLAnchorElement.prototype.click=ock;return{name,size:blob?blob.size:null,type:blob?blob.type:null,text:blob?await blob.text():''};})()`);
  const fieldCsvText='\ufeff'+report.fieldLineCsvDownload.text; delete report.fieldLineCsvDownload.text;
  fs.writeFileSync(path.join(ROOT,'_check','magnet-motor-lab-field-line-terminations.csv'),fieldCsvText,'utf8');
  const fieldCsvLines=fieldCsvText.replace(/^\ufeff/,'').trim().split(/\r?\n/), fieldHeader=fieldCsvLines[0].split(','), fieldRows=fieldCsvLines.slice(1).map(l=>l.split(','));
  const termCounts={}, scopeCounts={}; let allFinitePositive=true; for(const r of fieldRows){const o=Object.fromEntries(fieldHeader.map((h,i)=>[h,r[i]]));const tp=o.termination_type;termCounts[tp]=(termCounts[tp]||0)+1;scopeCounts[o.scope]=(scopeCounts[o.scope]||0)+1;if(!(Number(o.path_length_world)>0&&Number(o.max_radius_world)>0&&Number.isFinite(+o.seed_x_world)&&+o.trace_limit_steps===3000&&o.far_mode==='true'&&+o.stator_count===8&&+o.rotor_count===8&&+o.field_line_density===2.5))allFinitePositive=false;}
  const farRow=fieldRows.find(r=>r[fieldHeader.indexOf('termination_type')]==='farBoundary');
  report.fieldLineCsv={file:'_check/magnet-motor-lab-field-line-terminations.csv',name:report.fieldLineCsvDownload.name,bytes:Buffer.byteLength(fieldCsvText),rows:fieldRows.length,columns:fieldHeader.length,header:fieldHeader,terminationCounts:termCounts,scopeCounts,allFinitePositive,sampleLocal:Object.fromEntries(fieldHeader.map((h,i)=>[h,fieldRows[0][i]])),sampleFar:farRow?Object.fromEntries(fieldHeader.map((h,i)=>[h,farRow[i]])):null,downloadSizeMatches:report.fieldLineCsvDownload.size===Buffer.byteLength(fieldCsvText)};
  if (report.fieldLineCsvDownload.name !== 'magnet-motor-lab-field-line-terminations.csv' || report.fieldLineCsv.rows !== 216 || report.fieldLineCsv.columns !== 24 || !report.fieldLineCsv.downloadSizeMatches || !report.fieldLineCsv.allFinitePositive || termCounts.poleClosed !== 214 || termCounts.farBoundary !== 2 || scopeCounts.local !== 176 || scopeCounts.global !== 40) throw new Error('field-line CSV assertion failed: ' + JSON.stringify(report.fieldLineCsv));
  // Actual auto-frame button: reset to default orbit, click, verify zoom expands beyond old 1.85 limit and every projected vertex stays in NDC [-1,1].
  report.fieldAutoFrameBefore = await evalJS("(()=>{const L=window.__rotorLab;L.resetOrbit();L.fieldViz.updateFieldLines(true);return{zoom:L.orbit.zoom,target:L.orbit.target.toArray(),auto:L.fieldViz.fieldLineStats.autoFrame||null};})()");
  await sleep(150);
  report.fieldAutoFrameButton = await evalJS("(()=>{document.getElementById('btnAutoFrameFieldLines').click();const L=window.__rotorLab;return L.fieldViz.fieldLineStats.autoFrame;})()");
  const af=report.fieldAutoFrameButton, afWorst=af?Math.max(Math.abs(af.ndc.minX),Math.abs(af.ndc.maxX),Math.abs(af.ndc.minY),Math.abs(af.ndc.maxY)):99;
  if (!af||!af.framed||af.zoom<=1.85||af.zoom>8||afWorst>1||report.fieldAutoFrameBefore.zoom!==1) throw new Error('auto-frame button fitting failed: ' + JSON.stringify({af,before:report.fieldAutoFrameBefore}));
  report.fieldAutoFrameRestore = await evalJS("(()=>{const L=window.__rotorLab;L.resetOrbit();L.fieldViz.updateFieldLines(true);return{zoom:L.orbit.zoom,target:L.orbit.target.toArray()};})()");
  // v3.13: real flux audit through the radial gap cylinder and an outer return cylinder; also check grid convergence and parameter response.
  await evalJS("document.getElementById('btnFluxAudit').click()");
  await sleep(250);
  report.fluxAudit = await evalJS("(()=>{const L=window.__rotorLab;return{result:L.fieldViz.lastFluxAudit(),text:document.getElementById('fluxAuditReadout').textContent,params:{targetR:L.params.fluxTargetRadius,outerR:L.params.fluxOuterRadius},thetaDeg:L.sim.theta*180/Math.PI};})()");
  report.fluxAuditFine = await evalJS("window.__rotorLab.fieldViz.fluxAudit({nX:48,nPhi:384,nRad:32})");
  const fl=report.fluxAudit.result, fh=report.fluxAuditFine;
  const relFlux=(a,b)=>Math.abs(a-b)/Math.max(Math.abs(a),Math.abs(b),1e-30);
  report.fluxAuditConvergence={targetPositiveRel:relFlux(fl.targetPositive_mWb,fh.targetPositive_mWb),targetInwardRel:relFlux(fl.targetInwardReturn_mWb,fh.targetInwardReturn_mWb),outerReturnRel:relFlux(fl.outerReturnInward_mWb,fh.outerReturnInward_mWb),outerEscapeRel:relFlux(fl.outerEscapeOutward_mWb,fh.outerEscapeOutward_mWb)};
  const coar=fl.targetR===0.925&&fl.outerR===1.5&&Math.abs(fl.halfHeightWorld-0.34)<1e-12&&fl.quadrature.nX===32&&fl.quadrature.nPhi===256&&fl.quadrature.nRad===24;
  const fluxBaseOk=coar&&fl.soft_m===0&&fl.targetPositive_mWb>0&&fl.targetInwardReturn_mWb>0&&fl.outerReturnInward_mWb>0&&fl.outerEscapeOutward_mWb>0&&fl.target.gaussResidualRel<1e-4&&fl.outer.gaussResidualRel<1e-4&&Math.abs(fl.target.absWb-(fl.target.positiveWb+fl.target.inwardWb))<1e-12&&Math.abs(fl.outerReturnCoverage-fl.outer.inwardWb/fl.target.positiveWb)<1e-12&&Math.abs(fl.innerReturnLeakageProxy-1+fl.outerReturnCoverage)<1e-12;
  const fluxTextOk=report.fluxAudit.text.includes('目标气隙面：正向出流')&&report.fluxAudit.text.includes('外部返回面：向心返流')&&report.fluxAudit.text.includes('高斯闭合校验')&&report.fluxAudit.text.includes('不是材料磁导/能量效率');
  if (!fluxBaseOk||!fluxTextOk||Object.values(report.fluxAuditConvergence).some(v=>v>2e-3)||fh.quadrature.nX!==48||fh.quadrature.nPhi!==384||fh.quadrature.nRad!==32) throw new Error('flux audit assertion failed: ' + JSON.stringify({fl,conv:report.fluxAuditConvergence,textOk:fluxTextOk}));
  await evalJS("(()=>{const t=document.getElementById('fluxTargetRadius');t.value='0.985';t.dispatchEvent(new Event('input',{bubbles:true}));const o=document.getElementById('fluxOuterRadius');o.value='1.60';o.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('btnFluxAudit').click();})()");
  await sleep(250);
  report.fluxAuditChanged=await evalJS("(()=>{const L=window.__rotorLab;return{result:L.fieldViz.lastFluxAudit(),text:document.getElementById('fluxAuditReadout').textContent};})()");
  const changed=report.fluxAuditChanged.result;
  if (changed.targetR!==0.985||changed.outerR!==1.6||Math.abs(changed.targetPositive_mWb-fl.targetPositive_mWb)<1e-8||changed.target.gaussResidualRel>=1e-4||changed.outer.gaussResidualRel>=1e-4||!report.fluxAuditChanged.text.includes('R_t=0.985world')) throw new Error('flux audit parameter response assertion failed: ' + JSON.stringify(changed));
  const fluxPanelScroll=await evalJS("(()=>{const d=document.getElementById('analysisNotes');if(!d.open){d.open=true;}const pb=document.querySelector('.panel-body'),tb=document.getElementById('fluxAuditReadout').closest('.analysis-block'),old=pb.scrollTop;pb.scrollTop+=tb.getBoundingClientRect().top-pb.getBoundingClientRect().top-52;return old;})()");
  await sleep(800);
  report.screenshots.fluxAudit=await shot('desktop-1440-flux-audit.png');
  await evalJS(`document.querySelector('.panel-body').scrollTop=${fluxPanelScroll};(()=>{const t=document.getElementById('fluxTargetRadius');t.value='0.925';t.dispatchEvent(new Event('input',{bubbles:true}));const o=document.getElementById('fluxOuterRadius');o.value='1.50';o.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('btnFluxAudit').click();const d=document.getElementById('analysisNotes');if(d.open){d.open=false;}})()`);
  await sleep(250);
  // v3.14: independent Koilon kinematic hypothesis layer (non-B, separate colour, parameterised rho_e/knife/M1).
  const koilonSnap=()=>evalJS(`(()=>{const L=window.__rotorLab,s=JSON.parse(JSON.stringify(L.koilonFlow.stats)),g=L.koilonFlow.group;let h=2166136261>>>0;for(const c of g.children){if(!c.name.startsWith('koilon-hypothesis-streamline-'))continue;const a=c.geometry.attributes.position.array;for(let i=0;i<a.length;i+=7){h=(Math.imul(h,16777619)^(Math.round(a[i]*1000)|0))>>>0;} }return{visible:g.visible,children:g.children.length,lines:g.children.filter(c=>c.name.startsWith('koilon-hypothesis-streamline-')).length,envelope:!!g.children.find(c=>c.name==='koilon-eta1-envelope-wire'),stats:s,digest:h,readout:document.getElementById('koilonReadout').textContent,color:g.children.find(c=>c.name.startsWith('koilon-hypothesis-streamline-')).material.color.getHexString(),shellColor:g.children.find(c=>c.name==='koilon-eta1-envelope-wire').material.color.getHexString(),bFieldPoints:L.fieldViz.fieldLineStats.points,bFieldTerm:L.fieldViz.fieldLineStats.terminationTypes.shown,params:{R:L.params.koilonR,Z:L.params.koilonZ,skew:L.params.koilonSkew,kN:L.params.koilonKnifeN,kEps:L.params.koilonKnifeEps,M1:L.params.koilonM1,swirl:L.params.koilonSwirl,phase:L.params.koilonPhase}};})()`);
  report.koilonBefore=await evalJS("(()=>{const L=window.__rotorLab;return{param:L.params.showKoilonFlow,visible:L.koilonFlow.group.visible,lines:L.koilonFlow.stats.lines,bFieldPoints:L.fieldViz.fieldLineStats.points};})()");
  await evalJS("(()=>{const e=document.getElementById('showKoilonFlow');e.checked=true;e.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await sleep(500);
  report.koilonDefault=await koilonSnap();
  report.screenshots.koilonHypothesis=await shot('desktop-1440-koilon-hypothesis.png');
  report.koilonMath=await evalJS(`(()=>{const L=window.__rotorLab;const div=(p,h=1e-5)=>{const v=L.koilonFlow.velocityWorld,dx=(v([p[0]+h,p[1],p[2]])[0]-v([p[0]-h,p[1],p[2]])[0])/(2*h),dy=(v([p[0],p[1]+h,p[2]])[1]-v([p[0],p[1]-h,p[2]])[1])/(2*h),dz=(v([p[0],p[1],p[2]+h])[2]-v([p[0],p[1],p[2]-h])[2])/(2*h);return dx+dy+dz;};return{rhoE0:L.koilonFlow.rhoE(0),rhoEhalf:L.koilonFlow.rhoE(L.params.koilonZ*.5),psi0:L.koilonFlow.psiBase(.5,.2),div:[div([.1,.4,0]),div([-.4,.5,.2]),div([.2,-.3,.4])],velocityAtSeed:L.koilonFlow.velocityWorld([.2,.5,.1])};})()`);
  await evalJS("(()=>{for(const [id,v] of [['koilonR','1.25'],['koilonSkew','-0.20'],['koilonKnifeN','5'],['koilonKnifeEps','0.20'],['koilonM1','0.20'],['koilonSwirl','1.0'],['koilonPhase','1.00']]){const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}})()");
  await sleep(500);
  report.koilonChanged=await koilonSnap();
  report.koilonChangedRhoE=await evalJS("(()=>{const L=window.__rotorLab;return{rhoE0:L.koilonFlow.rhoE(0),rhoEhalf:L.koilonFlow.rhoE(L.params.koilonZ*.5)};})()");
  await evalJS("(()=>{const e=document.getElementById('koilonR');e.value='1.30';e.dispatchEvent(new Event('input',{bubbles:true}));})()");
  await sleep(250);
  report.koilonRWithSkew=await koilonSnap();
  await evalJS("(()=>{const e=document.getElementById('koilonSkew');e.value='0';e.dispatchEvent(new Event('input',{bubbles:true}));})()");
  await sleep(350);
  report.koilonSphereAgain=await koilonSnap();
  await evalJS("(()=>{const e=document.getElementById('koilonZ');e.value='1.40';e.dispatchEvent(new Event('input',{bubbles:true}));})()");
  await sleep(350);
  report.koilonZLinked=await koilonSnap();
  if(report.koilonRWithSkew.params.R!==1.3||report.koilonRWithSkew.params.Z!==1.25||report.koilonRWithSkew.stats.sphere!==false||report.koilonSphereAgain.params.R!==1.3||report.koilonSphereAgain.params.Z!==1.3||report.koilonSphereAgain.params.skew!==0||report.koilonSphereAgain.stats.sphere!==true||report.koilonSphereAgain.stats.shellMaxRadiusWorld!==1.3||report.koilonZLinked.params.R!==1.40||report.koilonZLinked.params.Z!==1.40||report.koilonZLinked.stats.sphere!==true||report.koilonZLinked.readout.indexOf('未包住')<0) throw new Error('Koilon sphere linkage assertion failed: '+JSON.stringify({rSkew:report.koilonRWithSkew.params,again:report.koilonSphereAgain.params,againStats:report.koilonSphereAgain.stats,z:report.koilonZLinked.params,read:report.koilonZLinked.readout}));
  if(report.koilonBefore.param!==false||report.koilonBefore.visible!==false||report.koilonBefore.lines!==0||!report.koilonDefault.visible||report.koilonDefault.lines<12||report.koilonDefault.stats.points<1000||report.koilonDefault.color!=='f45cff'||report.koilonDefault.shellColor!=='8a6cff'||report.koilonDefault.params.R!==1.5||report.koilonDefault.params.Z!==1.5||report.koilonDefault.params.skew!==0||report.koilonDefault.stats.sphere!==true||report.koilonDefault.stats.shellMaxRadiusWorld!==1.5||!(report.koilonDefault.stats.streamMaxRadiusWorld>1.42)||!(report.koilonDefault.stats.streamMaxAbsXWorld>1.44)||report.koilonDefault.readout.indexOf('球形半径1.50world')<0||report.koilonDefault.readout.indexOf('包住定子层外半径1.42')<0||report.koilonDefault.params.kN!==3||report.koilonDefault.readout.indexOf('非B场')<0||report.koilonDefault.bFieldPoints!==8125||report.koilonDefault.bFieldTerm.poleClosed!==214||report.koilonMath.rhoE0!==1.5||Math.abs(report.koilonMath.div.reduce((a,b)=>a+Math.max(Math.abs(b),0),0))>1e-5||report.koilonChanged.stats.lines!==report.koilonDefault.stats.lines||report.koilonChanged.digest===report.koilonDefault.digest||report.koilonChanged.params.R!==1.25||report.koilonChanged.params.Z!==1.25||report.koilonChanged.params.skew!==-0.2||report.koilonChanged.stats.sphere!==false||report.koilonChanged.params.kN!==5||report.koilonChanged.params.kEps!==0.2||report.koilonChanged.params.M1!==0.2||report.koilonChangedRhoE.rhoE0!==1.25) throw new Error('Koilon hypothesis layer assertion failed: ' + JSON.stringify({before:report.koilonBefore,def:report.koilonDefault,math:report.koilonMath,changed:report.koilonChanged,rho:report.koilonChangedRhoE}));
  await evalJS("(()=>{const e=document.getElementById('showKoilonFlow');e.checked=false;e.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await sleep(150);
  // v3.14: closed torque integral / R_T null audit over multiple geometries; actual buttons and CSV capture.
  report.energyBeforeTorque=await evalJS("(()=>{const L=window.__rotorLab,t=L.getTelemetry();return{theta:t.theta,U:t.U_mJ,points:L.fieldViz.fieldLineStats.points,playing:t.playing};})()");
  await evalJS("document.getElementById('btnTorqueAudit').click()"); await waitFor("!!window.__rotorLab.torqueLedger.last() && document.getElementById('torqueAuditReadout').textContent.indexOf('闭合转矩积分审计')===0",30000);
  report.torqueLedger=await evalJS("(()=>{const L=window.__rotorLab,r=L.torqueLedger.last();return{configs:r.configs,rows:r.rows,allPassZero:r.allPassZero,controlAllDetected:r.controlAllDetected,maxAbsR_T_mJ:r.maxAbsR_T_mJ,maxAbsR_T_over_Wabs:r.maxAbsR_T_over_Wabs,meaningfulTorqueConfigs:r.meaningfulTorqueConfigs,samples:r.samples,bootstrap:r.bootstrap,bootstrapBlock:r.bootstrapBlock,biasTorque_Nm:r.biasTorque_Nm,elapsedMs:r.elapsedMs,text:document.getElementById('torqueAuditReadout').textContent,hypothesis:r.hypothesis};})()");
  report.energyAfterTorque=await evalJS("(()=>{const L=window.__rotorLab,t=L.getTelemetry();return{theta:t.theta,U:t.U_mJ,points:L.fieldViz.fieldLineStats.points,playing:t.playing};})()");
  if(report.torqueLedger.configs!==20||report.torqueLedger.rows.length!==20||report.torqueLedger.samples!==512||report.torqueLedger.bootstrap!==400||report.torqueLedger.biasTorque_Nm!==0.25||!report.torqueLedger.allPassZero||!report.torqueLedger.controlAllDetected||report.torqueLedger.maxAbsR_T_mJ>1e-5||report.torqueLedger.maxAbsR_T_over_Wabs>1e-8||report.torqueLedger.meaningfulTorqueConfigs!==3||!report.torqueLedger.text.includes('全部闭合残差在数值噪声内=true')||!report.torqueLedger.text.includes('对照全部检出=true')||Math.abs(report.energyAfterTorque.U-report.energyBeforeTorque.U)>1e-9||Math.abs(report.energyAfterTorque.theta-report.energyBeforeTorque.theta)>1e-12||report.energyAfterTorque.points!==report.energyBeforeTorque.points) throw new Error('torque-ledger assertion failed: ' + JSON.stringify({ledger:{...report.torqueLedger,rows:report.torqueLedger.rows.map(r=>({id:r.id,R_T:r.R_T_mJ,ci:[r.ci95Low_mJ,r.ci95High_mJ],pass:r.passZero,ctrl:r.controlDetected}))},before:report.energyBeforeTorque,after:report.energyAfterTorque}));
  for(const r of report.torqueLedger.rows){const ctrl=r.R_T_mJ+2*Math.PI*report.torqueLedger.biasTorque_Nm*1000;if(Math.abs(ctrl-r.controlR_T_mJ)>1e-6||!r.controlDetected||!(r.ci95Low_mJ<=r.R_T_mJ&&r.R_T_mJ<=r.ci95High_mJ))throw new Error('torque-ledger row/control interval assertion failed: '+JSON.stringify(r));}
  report.torqueLedgerCsv=await evalJS(`(async()=>{let blob=null,name='';const oc=URL.createObjectURL,ock=HTMLAnchorElement.prototype.click;URL.createObjectURL=(b)=>{blob=b;return 'blob:qa-torque';};URL.revokeObjectURL=()=>{};HTMLAnchorElement.prototype.click=function(){if(/\\.csv$/.test(this.download))name=this.download;};document.getElementById('btnExportTorqueCsv').click();URL.createObjectURL=oc;HTMLAnchorElement.prototype.click=ock;return{name,size:blob?blob.size:null,text:blob?await blob.text():''};})()`);
  const torqueText='\ufeff'+report.torqueLedgerCsv.text; delete report.torqueLedgerCsv.text; fs.writeFileSync(path.join(ROOT,'_check','magnet-motor-lab-torque-ledger-audit.csv'),torqueText,'utf8');
  const torqueLines=torqueText.trim().split(/\r?\n/); report.torqueLedgerCsv.bytes=Buffer.byteLength(torqueText); report.torqueLedgerCsv.rows=torqueLines.length-1; report.torqueLedgerCsv.columns=torqueLines[0].split(',').length; report.torqueLedgerCsv.file='_check/magnet-motor-lab-torque-ledger-audit.csv'; report.torqueLedgerCsv.header=torqueLines[0].replace(/^\ufeff/,'').split(','); report.torqueLedgerCsv.downloadSizeMatches=report.torqueLedgerCsv.size===report.torqueLedgerCsv.bytes; report.torqueLedgerCsv.sampleRow=torqueLines[18];
  if(report.torqueLedgerCsv.name!=='magnet-motor-lab-torque-ledger-audit.csv'||report.torqueLedgerCsv.rows!==20||report.torqueLedgerCsv.columns!==33||!report.torqueLedgerCsv.downloadSizeMatches)throw new Error('torque-ledger CSV assertion failed: '+JSON.stringify(report.torqueLedgerCsv));
  report.screenshots.desktopEgg = await shot('desktop-1440-golden-egg.png');
  report.eggSpiral = await evalJS(`(()=>{const L=window.__rotorLab,mode=document.getElementById('eggSpiralMode'),nn=document.getElementById('eggSpiralN'),tt=document.getElementById('eggSpiralTotal'),ek=document.getElementById('eggK'),eb=document.getElementById('eggB');const snap=()=>{const s=L.eggSpiral.get();return{mode:s.mode,N:s.N,totalDeg:s.totalDeg,layerCount:s.layers.length,manual:s.manual||null,first:s.meta[0],second:s.meta[1],last:s.meta[s.meta.length-1],rotationAtLast:s.meta[s.meta.length-1].worldRotationDeg,paramsKB:[L.params.eggK,L.params.eggB],readout:document.getElementById('eggFitReadout').textContent,ui:[mode.value,nn.value,tt.value,ek.value,eb.value,document.getElementById('eggSpiralNOut').textContent,document.getElementById('eggSpiralTotalOut').textContent,document.getElementById('eggKOut').textContent,document.getElementById('eggBOut').textContent]}};const out={default:snap()};mode.value='fixed';mode.dispatchEvent(new Event('change',{bubbles:true}));out.fixed=snap();nn.value='8';nn.dispatchEvent(new Event('input',{bubbles:true}));tt.value='1080';tt.dispatchEvent(new Event('input',{bubbles:true}));out.fixed8_1080=snap();mode.value='fibonacci';mode.dispatchEvent(new Event('change',{bubbles:true}));out.fibonacci8_1080=snap();ek.value='0.3';ek.dispatchEvent(new Event('input',{bubbles:true}));out.manualK03=snap();eb.value='1.8';eb.dispatchEvent(new Event('input',{bubbles:true}));out.manualK03B18=snap();eb.value='1.1';eb.dispatchEvent(new Event('input',{bubbles:true}));out.manualB11ClampsK=snap();ek.value='1.2';ek.dispatchEvent(new Event('input',{bubbles:true}));out.manualK12Clamped=snap();eb.value='1.618';eb.dispatchEvent(new Event('input',{bubbles:true}));ek.value='0.618';ek.dispatchEvent(new Event('input',{bubbles:true}));out.manualRestoredGolden=snap();mode.value='fibonacci';mode.dispatchEvent(new Event('change',{bubbles:true}));nn.value='14';nn.dispatchEvent(new Event('input',{bubbles:true}));tt.value='540';tt.dispatchEvent(new Event('input',{bubbles:true}));out.restored=snap();return out;})()`);
  report.eggAngleLaw = await evalJS(`(()=>{const L=window.__rotorLab,al=document.getElementById('eggAngleLaw'),nn=document.getElementById('eggSpiralN'),tt=document.getElementById('eggSpiralTotal');const snap=()=>{const s=L.eggSpiral.get(),m=s.meta;return{angleLaw:s.angleLaw,N:s.N,totalSlider:s.totalDeg,totalUsedDeg:s.totalUsedDeg,goldenLimitDeg:s.goldenLimitDeg,steps:m.map(x=>+x.spiralDeg.toFixed(9)),rotationDeg:m.map(x=>+x.rotationDeg.toFixed(4)),lastActualStep:+(m[m.length-2]||m[0]).spiralDeg,firstWorld:m[0].worldRotationDeg,lastWorld:m[m.length-1].worldRotationDeg,outText:document.getElementById('eggAngleLawOut').textContent,readout:document.getElementById('eggFitReadout').textContent,ui:[al.value,document.getElementById('eggSpiralTotal').disabled,document.getElementById('eggSpiralTotalOut').textContent]}};const out={uniformDefault:snap()};al.value='golden';al.dispatchEvent(new Event('change',{bubbles:true}));out.golden14=snap();nn.value='8';nn.dispatchEvent(new Event('input',{bubbles:true}));out.golden8=snap();tt.value='1080';tt.dispatchEvent(new Event('input',{bubbles:true}));out.golden8SliderMoved=snap();al.value='uniform';al.dispatchEvent(new Event('change',{bubbles:true}));out.uniform8_1080=snap();nn.value='14';nn.dispatchEvent(new Event('input',{bubbles:true}));tt.value='540';tt.dispatchEvent(new Event('input',{bubbles:true}));out.restored=snap();return out;})()`);
  report.eggFourier = await evalJS(`(()=>{const L=window.__rotorLab,t0=performance.now();document.getElementById('btnFourier').click();return{elapsed_ms:+(performance.now()-t0).toFixed(1),result:JSON.parse(JSON.stringify(L.fieldAnalysis.last())),readout:document.getElementById('fourierReadout').textContent};})()`);
  report.eggFourier.poincare = await evalJS(`(()=>{const p=window.__rotorLab.fieldAnalysis.lastPoincare(),cs=p.flux.contours||[];return{significant:p.significant,maxPol_T:p.maxPol_T,maxTor_T:p.maxTor_T,toroidalRatio:p.toroidalRatio,seeds:p.seeds,traced:p.traced,closedLoops:p.closedLoops,closedSeedHits:p.closedSeedHits,boundaryStops:p.boundaryStops,maxStops:p.maxStops,fluxExtrema:p.flux.fluxExtrema,iota:p.flux.iota,iotaMedian:p.flux.iotaMedian,iotaMean:p.flux.iotaMean,iotaMin:p.flux.iotaMin,iotaMax:p.flux.iotaMax,fluxIds:p.flux.fluxIds,contours:cs.map(c=>({fluxId:c.fluxId,fluxLabel:c.fluxLabel,areaR2:c.areaR2,iota:c.iota,iotaSigned:c.iotaSigned,closed:c.closed,rational:c.rational,rationalDistance:c.rationalDistance})),allClosedLabeled:cs.every(c=>c.closed&&Number.isFinite(c.iota)&&Number.isFinite(c.fluxId)),rationalAudit:p.flux.rationalAudit,bestRational:p.flux.bestRational,nearRational:p.flux.nearRational,readout:document.getElementById('poincareReadout').textContent};})()`);
  const poincarePngDataUrl = await evalJS("document.getElementById('poincareCanvas').toDataURL('image/png')");
  report.poincareDrawDiagnostics = await evalJS(`(()=>{const L=window.__rotorLab,p=L.fieldAnalysis.lastPoincare(),cv=document.getElementById('poincareCanvas'),d=cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data;let gold=0,cyan=0,bright=0;for(let i=0;i<d.length;i+=4){if(d[i]>150&&d[i+1]>90)gold++;if(d[i+2]>150&&d[i+2]>d[i])bright++;if(d[i+1]>100&&d[i+2]>150)cyan++;}return{ptsLengths:p.flux.contours.map(c=>c.pts&&c.pts.length),firstPoints:p.flux.contours[0]&&p.flux.contours[0].pts&&p.flux.contours[0].pts.slice(0,2),lineCounts:p.lines.map(l=>l.pts.length).slice(0,10),goldPixels:gold,cyanOrBluePixels:cyan,brightPixels:bright,canvas:[cv.width,cv.height]};})()`);
  if (!(report.poincareDrawDiagnostics.goldPixels > 0) || !report.poincareDrawDiagnostics.ptsLengths.every(n => n >= 4)) throw new Error('Poincare canvas visible-curve assertion failed: ' + JSON.stringify(report.poincareDrawDiagnostics));
  fs.writeFileSync(path.join(ROOT, '_check', 'm0-poincare-egg-labeled.png'), Buffer.from(poincarePngDataUrl.split(',')[1], 'base64'));
  report.poincareCanvasExport = { file: '_check/m0-poincare-egg-labeled.png', width: 860, height: 360, bytes: Buffer.from(poincarePngDataUrl.split(',')[1], 'base64').length, labels: report.eggFourier.poincare.fluxIds };
  // v3.1 automatic Fourier/m0 Poincaré updates while details is open and the rotor moves
  report.fourierAuto = await evalJS(`(()=>{const L=window.__rotorLab,d=document.getElementById('analysisNotes');d.open=true;d.dispatchEvent(new Event('toggle'));const sp=document.getElementById('simSpeed');sp.value='3';sp.dispatchEvent(new Event('input',{bubbles:true}));L.sim.playing=true;const t=document.getElementById('fourierReadout').textContent;return{initialThetaDeg:L.sim.theta*180/Math.PI,initialReadout:t,open:d.open};})()`);
  await sleep(1600);
  report.fourierAuto.after = await evalJS(`(()=>{const L=window.__rotorLab,t=document.getElementById('fourierReadout').textContent;return{thetaDeg:L.sim.theta*180/Math.PI,readout:t,firstLine:t.split(String.fromCharCode(10))[0],lastResultTheta:L.fieldAnalysis.last()?.thetaDeg,closedLoops:L.fieldAnalysis.lastPoincare()?.closedLoops};})()`);
  report.fourierAuto.changed = report.fourierAuto.after.readout !== report.fourierAuto.initialReadout;
  report.fourierAuto.history = await evalJS(`(()=>{const h=window.__rotorLab.fieldAnalysis.history(),t={};h.forEach(x=>{t[x.trigger]=(t[x.trigger]||0)+1});return{count:h.length,triggers:t,last:h[h.length-1]};})()`);
  report.fourierAuto.iotaInvariant = await evalJS(`(()=>{const h=window.__rotorLab.fieldAnalysis.history(),closed=h.filter(x=>x.m0_closedLoops>0),zero=h.filter(x=>x.m0_closedLoops===0);return{closedEntries:closed.length,closedWithFiniteIota:closed.filter(x=>Number.isFinite(x.m0_iotaMedian)&&Number.isFinite(x.m0_iotaMin)&&Number.isFinite(x.m0_iotaMax)).length,zeroEntries:zero.length,zeroWithIota:zero.filter(x=>x.m0_iotaMedian!=null||x.m0_iotaMin!=null||x.m0_iotaMax!=null).length,sample:closed.slice(0,3).map(x=>({theta:x.thetaDeg,trigger:x.trigger,closed:x.m0_closedLoops,ids:x.m0_fluxIds,iotaMedian:x.m0_iotaMedian,iotaMin:x.m0_iotaMin,iotaMax:x.m0_iotaMax,phase:x.phaseSignature}))};})()`);
  report.fourierAuto.packageHistory = await evalJS(`(()=>{const L=window.__rotorLab,files=L.dataPackage.files(),s=files.find(x=>x.name==='fourier-auto-history.csv').data.replace(String.fromCharCode(0xfeff),''),rows=s.split(String.fromCharCode(10)).map(x=>x.replace(String.fromCharCode(13),'')).filter(Boolean);const trig={};rows.slice(1).forEach(x=>{const k=x.split(',')[5];trig[k]=(trig[k]||0)+1});return{rows:rows.length-1,header:rows[0],triggers:trig,last:rows[rows.length-1]};})()`);
  await evalJS("window.__rotorLab.sim.playing=false");
  await sleep(120);
  const m0GridBeforeTheta = await evalJS("window.__rotorLab.sim.theta");
  await evalJS("document.getElementById('btnScanM0').click()");
  await waitFor("!!(window.__rotorLab.fieldAnalysis.gridLast() && document.getElementById('m0ScanReadout').textContent.indexOf('参数网格扫描：627状态')===0)", 120000);
  report.m0Scan = await evalJS(`(()=>{const L=window.__rotorLab,r=L.fieldAnalysis.gridLast(),cv=document.getElementById('m0HeatmapCanvas'),c=cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data;let digest=2166136261>>>0,nonzero=0;for(let i=0;i<c.length;i+=97){digest=(Math.imul(digest,16777619)^c[i])>>>0;if(c[i]>30)nonzero++;}return{states:r.states,axes:r.axes,closedCount:r.closedCount,nearRationalCount:r.nearRationalCount,closedByPhase:r.closedByPhase,perPhase:r.perPhase,targetAudit:r.targetAudit,iotaMin:r.iotaMin,iotaMax:r.iotaMax,iotaMedianMin:r.iotaMedianMin,iotaMedianMax:r.iotaMedianMax,minRationalDistance:r.minRationalDistance,closed:r.closed.slice(0,3),near:r.near.slice(0,3),exampleRows:['all180','egg','half-egg'].map(ph=>r.rows.find(x=>x.phase===ph&&x.closedContours>0)||r.rows.find(x=>x.phase===ph)),elapsedMs:r.elapsedMs,thetaAtEnd:L.sim.theta,heatmapPhase:r.heatmapPhase,heatmapDigest:digest,heatmapBrightSamples:nonzero,formatted:document.getElementById('m0ScanReadout').textContent,heatmapReadout:document.getElementById('m0HeatmapReadout').textContent};})()`);
  report.m0Scan.thetaRestored = Math.abs(report.m0Scan.thetaAtEnd - m0GridBeforeTheta) < 1e-12;
  const m0CsvText = await evalJS("window.__rotorLab.fieldAnalysis.gridCsv()");
  const m0HeatmapEggDataUrl = await evalJS("document.getElementById('m0HeatmapCanvas').toDataURL('image/png')");
  fs.writeFileSync(path.join(ROOT, '_check', 'm0-iota-grid.csv'), m0CsvText, 'utf8');
  fs.writeFileSync(path.join(ROOT, '_check', 'm0-iota-heatmap-egg.png'), Buffer.from(m0HeatmapEggDataUrl.split(',')[1], 'base64'));
  report.m0GridFiles = { csv: '_check/m0-iota-grid.csv', csvBytes: Buffer.byteLength(m0CsvText), heatmap: '_check/m0-iota-heatmap-egg.png', pngBytes: Buffer.from(m0HeatmapEggDataUrl.split(',')[1], 'base64').length };
  report.m0HeatmapPhases = await evalJS(`(()=>{const L=window.__rotorLab,cv=document.getElementById('m0HeatmapCanvas'),ph=document.getElementById('m0HeatmapPhase'),g=cv.getContext('2d');const digest=()=>{const d=g.getImageData(0,0,cv.width,cv.height).data;let h=2166136261>>>0;for(let i=0;i<d.length;i+=97)h=(Math.imul(h,16777619)^d[i])>>>0;return h;};const set=(v)=>{ph.value=v;ph.dispatchEvent(new Event('change',{bubbles:true}));return{phase:v,digest:digest(),readout:document.getElementById('m0HeatmapReadout').textContent,stored:L.fieldAnalysis.gridLast().heatmapPhase};};const egg=set('egg'),half=set('half-egg'),all180=set('all180'),restored=set('egg');return{egg,half,all180,restored};})()`);
  report.m0GridDownloads = await evalJS(`(()=>{let csvName='',pngName='',pngPrefix='',blob=null;const oc=URL.createObjectURL,ock=HTMLAnchorElement.prototype.click;URL.createObjectURL=(b)=>{blob=b;return 'blob:qa-m0-grid';};URL.revokeObjectURL=()=>{};HTMLAnchorElement.prototype.click=function(){if(/\\.csv$/.test(this.download))csvName=this.download;if(/\\.png$/.test(this.download)){pngName=this.download;pngPrefix=String(this.href).slice(0,22);}};document.getElementById('btnExportM0GridCsv').click();document.getElementById('btnExportM0HeatmapPng').click();URL.createObjectURL=oc;HTMLAnchorElement.prototype.click=ock;return{csvName,pngName,pngPrefix,csvSize:blob?blob.size:null,csvType:blob?blob.type:null};})()`);
  if (!report.m0Scan.thetaRestored || report.m0GridDownloads.csvSize !== report.m0GridFiles.csvBytes || !report.m0GridDownloads.pngPrefix.startsWith('data:image/png')) throw new Error('m0 grid export assertion failed: ' + JSON.stringify({thetaRestored:report.m0Scan.thetaRestored,csvSize:report.m0GridDownloads.csvSize,csvBytes:report.m0GridFiles.csvBytes,pngPrefix:report.m0GridDownloads.pngPrefix}));
  report.m0Tracking = await evalJS(`(()=>{const L=window.__rotorLab,g=L.fieldAnalysis.gridLast(),rr=g.rows.filter(x=>x.closedContours>0),all=rr.flatMap(x=>x.fluxTrackIds||[]),sample=g.rows.filter(x=>x.phase==='egg'&&x.thetaDeg===30&&[10,18,28,40,70,90,110,130,145,160].includes(x.gapMm)).map(x=>({gap:x.gapMm,closed:x.closedContours,local:x.fluxIds,tracks:x.fluxTrackIds.join(';'),map:x.fluxTrackMap}));return{summary:g.tracking,allAssigned:rr.every(x=>(x.fluxTrackIds||[]).length===x.closedContours),closedRows:rr.length,instances:all.length,closedContoursTotal:rr.reduce((s,x)=>s+x.closedContours,0),uniqueTrackIds:new Set(all).size,sample};})()`);
  if (!report.m0Tracking.allAssigned || report.m0Tracking.instances !== report.m0Tracking.closedContoursTotal || report.m0Tracking.summary.nextTrackId <= 1 || report.m0Tracking.summary.missedOnSameCount !== 0) throw new Error('m0 persistent flux-track assertion failed: ' + JSON.stringify({allAssigned:report.m0Tracking.allAssigned,instances:report.m0Tracking.instances,total:report.m0Tracking.closedContoursTotal,summary:report.m0Tracking.summary}));
  // v3.8 extended grid: Br × phase interpolation t × θ × Δx.
  await evalJS("document.getElementById('btnScanM0Extended').click()");
  await waitFor("!!(window.__rotorLab.fieldAnalysis.extendedLast() && document.getElementById('m0ExtScanReadout').textContent.indexOf('扩展维度扫描：')===0)", 180000);
  report.m0Extended = await evalJS(`(()=>{const L=window.__rotorLab,r=L.fieldAnalysis.extendedLast(),cv=document.getElementById('m0ExtHeatmapCanvas'),g=cv.getContext('2d'),d=g.getImageData(0,0,cv.width,cv.height).data;let digest=2166136261>>>0,nonzero=0;for(let i=0;i<d.length;i+=97){digest=(Math.imul(digest,16777619)^d[i])>>>0;if(d[i]>30)nonzero++;}return{states:r.states,axes:r.axes,closedCount:r.closedCount,iotaMin:r.iotaMin,iotaMax:r.iotaMax,iotaMedianMin:r.iotaMedianMin,iotaMedianMax:r.iotaMedianMax,targetAudit:r.targetAudit,brInvariance:r.brInvariance,byPhaseT:r.byPhaseT,elapsedMs:r.elapsedMs,formatted:document.getElementById('m0ExtScanReadout').textContent,heatmapDigest:digest,heatmapBrightSamples:nonzero,heatmapReadout:document.getElementById('m0ExtHeatmapReadout').textContent};})()`);
  report.m0Extended.thetaRestored = await evalJS(`Math.abs(window.__rotorLab.sim.theta-(${JSON.stringify(m0GridBeforeTheta)}))<1e-12`);
  const m0ExtCsvText = await evalJS("window.__rotorLab.fieldAnalysis.extendedCsv()");
  const m0ExtHeatPng = await evalJS("document.getElementById('m0ExtHeatmapCanvas').toDataURL('image/png')");
  fs.writeFileSync(path.join(ROOT, '_check', 'm0-extended-br-phase-grid.csv'), m0ExtCsvText, 'utf8');
  fs.writeFileSync(path.join(ROOT, '_check', 'm0-heatmap-br-phase.png'), Buffer.from(m0ExtHeatPng.split(',')[1], 'base64'));
  report.m0ExtendedFiles = { csv: '_check/m0-extended-br-phase-grid.csv', csvBytes: Buffer.byteLength(m0ExtCsvText), heatmap: '_check/m0-heatmap-br-phase.png', pngBytes: Buffer.from(m0ExtHeatPng.split(',')[1], 'base64').length };
  report.m0ExtendedDownloads = await evalJS(`(()=>{let csvName='',pngName='',pngPrefix='',blob=null;const oc=URL.createObjectURL,ock=HTMLAnchorElement.prototype.click;URL.createObjectURL=(b)=>{blob=b;return 'blob:qa-m0-ext';};URL.revokeObjectURL=()=>{};HTMLAnchorElement.prototype.click=function(){if(/\\.csv$/.test(this.download))csvName=this.download;if(/\\.png$/.test(this.download)){pngName=this.download;pngPrefix=String(this.href).slice(0,22);}};document.getElementById('btnExportM0ExtendedGridCsv').click();document.getElementById('btnExportM0ExtendedHeatmapPng').click();URL.createObjectURL=oc;HTMLAnchorElement.prototype.click=ock;return{csvName,pngName,pngPrefix,csvSize:blob?blob.size:null,csvType:blob?blob.type:null};})()`);
  if (!report.m0Extended.thetaRestored || report.m0Extended.states !== 1125 || report.m0ExtendedDownloads.csvSize !== report.m0ExtendedFiles.csvBytes || !report.m0ExtendedDownloads.pngPrefix.startsWith('data:image/png')) throw new Error('m0 extended-grid assertion failed: ' + JSON.stringify({thetaRestored:report.m0Extended.thetaRestored,states:report.m0Extended.states,files:report.m0ExtendedFiles,downloads:report.m0ExtendedDownloads}));
  // v3.8 local refinement of 5..9 contour-change cells + persistent T-ID correspondence.
  await evalJS("document.getElementById('btnScanM0Boundary').click()");
  await waitFor("!!(window.__rotorLab.fieldAnalysis.boundaryLast() && document.getElementById('m0BoundaryReadout').textContent.indexOf('分岔边界局部加密：')===0)", 240000);
  report.m0Boundary = await evalJS(`(()=>{const L=window.__rotorLab,r=L.fieldAnalysis.boundaryLast();return{coarseEdges:r.coarseEdges,coarseIdentityEdges:r.coarseIdentityEdges,coarseUnionEdges:r.coarseUnionEdges,coarseThetaInvariant:r.coarseThetaInvariant,bracketsByPhase:r.bracketsByPhase,fineThetaRefs:r.fineThetaRefs,fineEvaluations:r.fineEvaluations,bisectionEvaluations:r.bisectionEvaluations,nextTrackId:r.nextTrackId,boundaries:r.boundaries,eventTypes:r.boundaries.reduce((o,b)=>(o[b.eventType]=(o[b.eventType]||0)+1,o),{}),elapsedMs:r.elapsedMs,formatted:L.fieldAnalysis.formatBoundary(r),allBracketWidthsAtMost002:r.boundaries.every(b=>b.bracketWidthMm<=0.002001),allMapsMatchCounts:r.boundaries.every(b=>b.fromMap.split('|').length===b.closedBefore&&b.toMap.split('|').length===b.closedAfter&&b.survivingTracks.length+b.terminatedTracks.length===b.closedBefore&&b.survivingTracks.length+b.bornTracks.length===b.closedAfter),unresolvedCount:r.boundaries.filter(b=>b.unresolvedMultipleTransition).length};})()`);
  const m0BoundaryText = await evalJS("window.__rotorLab.fieldAnalysis.boundaryCsv()");
  fs.writeFileSync(path.join(ROOT, '_check', 'm0-bifurcation-boundary.csv'), m0BoundaryText, 'utf8');
  report.m0BoundaryFile = { file: '_check/m0-bifurcation-boundary.csv', bytes: Buffer.byteLength(m0BoundaryText), rows: report.m0Boundary.boundaries.length };
  report.m0BoundaryDownloads = await evalJS(`(()=>{let name='',blob=null;const oc=URL.createObjectURL,ock=HTMLAnchorElement.prototype.click;URL.createObjectURL=(b)=>{blob=b;return 'blob:qa-boundary';};URL.revokeObjectURL=()=>{};HTMLAnchorElement.prototype.click=function(){name=this.download;};document.getElementById('btnExportM0BoundaryCsv').click();URL.createObjectURL=oc;HTMLAnchorElement.prototype.click=ock;return{name,size:blob?blob.size:null};})()`);
  report.m0Boundary.thetaRestored = await evalJS(`Math.abs(window.__rotorLab.sim.theta-(${JSON.stringify(m0GridBeforeTheta)}))<1e-12`);
  if (!report.m0Boundary.thetaRestored || report.m0Boundary.coarseEdges !== 266 || report.m0Boundary.coarseIdentityEdges !== 0 || report.m0Boundary.coarseUnionEdges !== 266 || !report.m0Boundary.coarseThetaInvariant || !report.m0Boundary.allBracketWidthsAtMost002 || !report.m0Boundary.allMapsMatchCounts || report.m0Boundary.unresolvedCount !== 0 || report.m0BoundaryDownloads.size !== report.m0BoundaryFile.bytes || report.m0Boundary.boundaries.length === 0) throw new Error('m0 boundary-refinement assertion failed: ' + JSON.stringify({thetaRestored:report.m0Boundary.thetaRestored,coarseEdges:report.m0Boundary.coarseEdges,coarseIdentityEdges:report.m0Boundary.coarseIdentityEdges,coarseUnionEdges:report.m0Boundary.coarseUnionEdges,coarseThetaInvariant:report.m0Boundary.coarseThetaInvariant,allWidths:report.m0Boundary.allBracketWidthsAtMost002,allMaps:report.m0Boundary.allMapsMatchCounts,unresolved:report.m0Boundary.unresolvedCount,download:report.m0BoundaryDownloads,file:report.m0BoundaryFile}));
  report.m0Synthetic = await evalJS(`(()=>{const L=window.__rotorLab,nx=16,nr=24,xs=Array.from({length:nx},(_,i)=>-.85+1.7*i/(nx-1)),rs=Array.from({length:nr},(_,j)=>.22+1.46*j/(nr-1)),x0=xs[7],r0=rs[12];const Bx=new Float32Array(nx*nr),BR=new Float32Array(nx*nr),Bphi=new Float32Array(nx*nr);for(let i=0;i<nx;i++)for(let j=0;j<nr;j++){const x=xs[i],r=rs[j],dx=x-x0,dr=r-r0,bp=Math.hypot(dx,dr/r);Bx[i*nr+j]=dr/r;BR[i*nr+j]=-dx;Bphi[i*nr+j]=.5085*r*bp;}const field={Bx,BR,Bphi,nx,nr,xmin:-.85,xmax:.85,rmin:.22,rmax:1.68};const p=L.fieldAnalysis.poincare(field);const iotas=p.flux.contours.map(c=>c.iota);return{significant:p.significant,closedLoops:p.closedLoops,fluxExtrema:p.flux.fluxExtrema,iotaMin:iotas.length?Math.min(...iotas):null,iotaMax:iotas.length?Math.max(...iotas):null,bestRational:p.flux.bestRational,nearRational:p.flux.nearRational,contoursWithIota:p.flux.contours.filter(c=>c.iota>0).length,sampleContours:p.flux.contours.slice(0,3).map(c=>({iota:c.iota,rational:c.rational,distance:c.rationalDistance,points:c.pts.length}))};})()`);
  await evalJS("document.getElementById('fieldDock').scrollTop=document.getElementById('fieldDock').scrollHeight");
  await sleep(120);
  report.screenshots.eggAnalysis = await shot('desktop-1440-golden-egg-analysis.png');
  report.topologyBifurcation = await evalJS(`(()=>{const L=window.__rotorLab,h0=L.fieldAnalysis.history().length;L.sim.playing=false;document.getElementById('syncPhaseBtn').click();L.fieldAnalysis.run('manual');const ha=L.fieldAnalysis.history().slice(-1)[0],pa=L.fieldAnalysis.lastPoincare(),ra=document.getElementById('poincareReadout').textContent;document.getElementById('btnEggPhase').click();L.fieldAnalysis.run('manual');const hb=L.fieldAnalysis.history().slice(-1)[0],pb=L.fieldAnalysis.lastPoincare(),rb=document.getElementById('poincareReadout').textContent,hh=L.fieldAnalysis.history(),zz=hh.filter(x=>x.m0_closedLoops===0);return{historyBefore:h0,all180:{closedLoops:ha.m0_closedLoops,iotaMedian:ha.m0_iotaMedian,iotaMin:ha.m0_iotaMin,iotaMax:ha.m0_iotaMax,fluxIds:ha.m0_fluxIds,historyIotaMedian:ha.m0_iotaMedian,poincareIotaMedian:pa.flux.iotaMedian,fluxLabels:pa.flux.contours.map(c=>c.fluxLabel),readout:ra},eggRestored:{closedLoops:hb.m0_closedLoops,iotaMedian:hb.m0_iotaMedian,iotaMin:hb.m0_iotaMin,iotaMax:hb.m0_iotaMax,fluxIds:hb.m0_fluxIds,historyIotaMedian:hb.m0_iotaMedian,poincareIotaMedian:pb.flux.iotaMedian,labels:pb.flux.contours.map(c=>c.fluxLabel),areas:pb.flux.contours.map(c=>+c.areaR2.toFixed(8)),readout:rb},phaseChanged:ha.phaseSignature!==hb.phaseSignature,historyCountAfter:hh.length,postBifurcationIotaInvariant:{closedEntries:hh.filter(x=>x.m0_closedLoops>0).length,closedWithFiniteIota:hh.filter(x=>x.m0_closedLoops>0&&Number.isFinite(x.m0_iotaMedian)).length,zeroEntries:zz.length,zeroWithIota:zz.filter(x=>x.m0_iotaMedian!=null||x.m0_iotaMin!=null||x.m0_iotaMax!=null).length}};})()`);
  if (report.topologyBifurcation.all180.closedLoops !== 0 || report.topologyBifurcation.all180.historyIotaMedian != null || report.topologyBifurcation.all180.iotaMin != null || report.topologyBifurcation.all180.iotaMax != null || report.topologyBifurcation.eggRestored.closedLoops !== 8 || !Number.isFinite(report.topologyBifurcation.eggRestored.historyIotaMedian) || report.topologyBifurcation.eggRestored.labels.join(' ') !== 'F1 F2 F3 F4 F5 F6 F7 F8' || !report.topologyBifurcation.eggRestored.readout.includes('通量面编号 F1 F2 F3 F4 F5 F6 F7 F8') || report.topologyBifurcation.postBifurcationIotaInvariant.zeroEntries < 1 || report.topologyBifurcation.postBifurcationIotaInvariant.zeroWithIota !== 0) throw new Error('Topology/bifurcation history assertion failed: ' + JSON.stringify(report.topologyBifurcation));
  report.eggOutlineToggle = await evalJS(`(()=>{const L=window.__rotorLab,c=document.getElementById('fieldCanvas'),g=c.getContext('2d'),d=c.width*c.height,get=()=>{const a=g.getImageData(0,0,c.width,c.height).data;let s=0;for(let i=0;i<a.length;i+=173)s=(Math.imul(s,33)+a[i])>>>0;return s;};const el=document.getElementById('showEggOutline');const before=get();el.checked=false;el.dispatchEvent(new Event('change',{bubbles:true}));const off=get();el.checked=true;el.dispatchEvent(new Event('change',{bubbles:true}));return{before,off,on:get(),param:L.params.showEggOutline,stats:L.fieldViz.fieldStats.eggOutline};})()`);
  // v3.10: real click on "套用蛋形调相" while current UI is 10 stator/layer + 12 rotor. It must solve for 10/12 and never reset to 8/8.
  await evalJS(`(()=>{const set=(id,v,ev='input')=>{const e=document.getElementById(id);e.value=String(v);e.dispatchEvent(new Event(ev,{bubbles:true}));};set('statorCount',10);set('rotorCount',12);})()`);
  await sleep(700);
  report.adaptiveEggBefore = await evalJS(`(()=>{const L=window.__rotorLab,p=L.params;return{counts:[p.statorCount,p.rotorCount],pattern:p.pattern,br:p.br,gap:p.gapMm,theta0:p.phaseDeg,phases:p.pairPhasesDeg.slice(),priorFitKey:L.lastEggFit()&&L.lastEggFit().key,readout:document.getElementById('eggFitReadout').textContent,objects:L.getTelemetry()};})()`);
  await evalJS("document.getElementById('btnEggPhase').click()");
  await sleep(250);
  report.adaptiveEggBusy = await evalJS(`(()=>{const b=document.getElementById('btnEggPhase');return{disabled:b.disabled,text:b.textContent,status:document.getElementById('tuneStatus').textContent,readout:document.getElementById('eggFitReadout').textContent};})()`);
  await waitFor("!!window.__rotorLab.lastEggFit() && window.__rotorLab.lastEggFit().key.startsWith('10|12|') && !document.getElementById('btnEggPhase').disabled", 180000);
  await sleep(600);
  report.adaptiveEgg = await evalJS(`(()=>{const L=window.__rotorLab,p=L.params,f=L.lastEggFit(),tel=L.getTelemetry();return{counts:[p.statorCount,p.rotorCount],pattern:p.pattern,br:p.br,gap:p.gapMm,theta0:p.phaseDeg,phases:p.pairPhasesDeg.slice(),phaseCount:p.pairPhasesDeg.length,fit:f,rmsPercent:+(f.rmsRel*100).toFixed(4),maxPercent:+(f.maxAbsRel*100).toFixed(4),thetaDeg:L.sim.theta*180/Math.PI,playing:L.sim.playing,slice:p.fieldSlice,sliceXWorld:L.fieldViz.fieldStats.sliceXWorld,outline:p.showEggOutline,outlineStats:L.fieldViz.fieldStats.eggOutline,readout:document.getElementById('eggFitReadout').textContent,status:document.getElementById('tuneStatus').textContent,buttonText:document.getElementById('btnEggPhase').textContent,buttonDisabled:document.getElementById('btnEggPhase').disabled,objects:{statorMagnets:tel.statorMagnets,rotorMagnets:tel.rotorMagnets,statorLayers:tel.statorLayers,pairs:tel.pairs}};})()`);
  report.adaptiveEggPackage = await evalJS(`(()=>{const files=window.__rotorLab.dataPackage.files();const egg=files.find(f=>f.name==='golden-egg-phases.csv').data.split(/\\r?\\n/).filter(Boolean);const man=JSON.parse(files.find(f=>f.name==='manifest.json').data);return{eggRows:egg.length-1,eggHeader:egg[0].replace(/^\\ufeff/,''),lastRow:egg[egg.length-1],manifestEgg:man.eggPhaseSolution};})()`);
  if (report.adaptiveEggPackage.eggRows !== 10 || report.adaptiveEggPackage.manifestEgg.statorCount !== 10 || report.adaptiveEggPackage.manifestEgg.rotorCount !== 12 || report.adaptiveEggPackage.manifestEgg.phases_deg.length !== 10 || Math.abs(report.adaptiveEggPackage.manifestEgg.rms_rel - report.adaptiveEgg.fit.rmsRel) > 1e-12) throw new Error('adaptive egg package assertion failed: ' + JSON.stringify(report.adaptiveEggPackage));
  if (report.adaptiveEggBefore.counts.join(',') !== '10,12' || !report.adaptiveEggBusy.disabled || report.adaptiveEgg.counts.join(',') !== '10,12' || report.adaptiveEgg.pattern !== report.adaptiveEggBefore.pattern || report.adaptiveEgg.br !== report.adaptiveEggBefore.br || report.adaptiveEgg.gap !== report.adaptiveEggBefore.gap || report.adaptiveEgg.theta0 !== report.adaptiveEggBefore.theta0 || report.adaptiveEgg.phaseCount !== 10 || report.adaptiveEgg.fit.statorCount !== 10 || report.adaptiveEgg.fit.rotorCount !== 12 || Math.abs(report.adaptiveEgg.rmsPercent - (+(report.adaptiveEgg.fit.rmsRel * 100).toFixed(4))) > 1e-9 || !(report.adaptiveEgg.fit.rmsRel < 0.02) || report.adaptiveEgg.slice !== 'mid' || Math.abs(report.adaptiveEgg.sliceXWorld) > 1e-12 || report.adaptiveEgg.playing !== false || !report.adaptiveEgg.outline || report.adaptiveEgg.objects.statorMagnets !== 20 || report.adaptiveEgg.objects.rotorMagnets !== 12 || !report.adaptiveEgg.readout.includes('10/12反演') || !report.adaptiveEgg.readout.includes('RMS 1.66%') || !report.adaptiveEgg.status.includes('定子每层 10 枚、转子 12 枚') || !report.adaptiveEgg.status.includes('全部保留')) throw new Error('adaptive egg-fit assertion failed: ' + JSON.stringify({before:report.adaptiveEggBefore,busy:report.adaptiveEggBusy,after:report.adaptiveEgg}));
  await evalJS("document.getElementById('fieldDock').scrollTop=0;document.querySelector('.panel-body').scrollTop=0;");
  await sleep(300);
  report.screenshots.eggAdaptive10x12 = await shot('desktop-1440-egg-adaptive-10-12.png');
  // v3.15: switchable OC MPMM layout (blueprint-based). Horizontal rotor at midplane; 3 radially magnetised rings on a 13-slot circle at individually adjustable heights; free secondary rotations.
  report.ocBefore = await evalJS("(()=>{const L=window.__rotorLab,p=L.params;return{layout:p.layoutMode,statorCount:p.statorCount,rotorCount:p.rotorCount,initialRpm:p.initialRpm,damping:p.damping,hypothesisMode:p.hypothesisMode,phaseDeg:p.phaseDeg,playing:L.sim.playing,rigRot:L.rig.rotation.z,telemetry:L.getTelemetry()};})()");
  await evalJS("(()=>{const e=document.getElementById('layoutMode');e.value='oc';e.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await sleep(650);
  const ocSnap=()=>evalJS(`(()=>{const L=window.__rotorLab,B=L.ocLayout,p=L.params,v=L.ocLayout.visual,ph=L.physics,t=L.getTelemetry();L.scene.updateMatrixWorld(true);const ss=ph.ocSlots.slice().sort((a,b)=>a-b);return{layout:p.layoutMode,param:{initialRpm:p.initialRpm,damping:p.damping,hypothesisMode:p.hypothesisMode,drive:p.drive,phaseDeg:p.phaseDeg,br:p.br,ocSlotA:p.ocSlotA,ocSlotB:p.ocSlotB,ocSlotC:p.ocSlotC,ocHeightA:p.ocHeightA,ocHeightB:p.ocHeightB,ocHeightC:p.ocHeightC,ocStatorHeightA:p.ocStatorHeightA,ocStatorHeightB:p.ocStatorHeightB,ocStatorHeightC:p.ocStatorHeightC,ocStatorDampingA:p.ocStatorDampingA,ocStatorDampingB:p.ocStatorDampingB,ocStatorDampingC:p.ocStatorDampingC,ocStatorInitialRpmA:p.ocStatorInitialRpmA,ocStatorInitialRpmB:p.ocStatorInitialRpmB,ocStatorInitialRpmC:p.ocStatorInitialRpmC,ocStatorPhaseA:p.ocStatorPhaseA,ocStatorPhaseB:p.ocStatorPhaseB,ocStatorPhaseC:p.ocStatorPhaseC,ocRotorSides:p.ocRotorSides,ocStatorCountFixed:3,ocRotorInitialRpm:p.ocRotorInitialRpm,ocRotorDamping:p.ocRotorDamping,ocRotorDrive:p.ocRotorDrive,ocRotorPhaseDeg:p.ocRotorPhaseDeg,labInitialRpm:p.initialRpm,labDamping:p.damping,labDrive:p.drive,labPhaseDeg:p.phaseDeg,labHypothesisMode:p.hypothesisMode},bodyLayout:document.body.dataset.layout,uiPanel:{ocControls:getComputedStyle(document.getElementById('ocControls')).display,tuner:getComputedStyle(document.getElementById('tunerBox')).display,labGeometry:getComputedStyle(document.getElementById('labGeometrySection')).display,labCoupling:getComputedStyle(document.getElementById('labCouplingSection')).display,labDynamics:getComputedStyle(document.getElementById('labDynamicsSection')).display,rotorSidesValue:document.getElementById('ocRotorSides').value,rotorSidesOut:document.getElementById('ocRotorSidesOut').textContent,rotorSidesDisabled:document.getElementById('ocRotorSides').disabled,statorFixedValue:document.getElementById('ocStatorCountFixed').value,statorFixedOut:document.getElementById('ocStatorCountFixedOut').textContent,statorFixedDisabled:document.getElementById('ocStatorCountFixed').disabled,ocRotorInitialRpm:document.getElementById('ocRotorInitialRpm').value,ocRotorInitialRpmOut:document.getElementById('ocRotorInitialRpmOut').textContent,ocRotorDamping:document.getElementById('ocRotorDamping').value,ocRotorDampingOut:document.getElementById('ocRotorDampingOut').textContent,ocRotorDrive:document.getElementById('ocRotorDrive').value,ocRotorDriveOut:document.getElementById('ocRotorDriveOut').textContent,ocRotorPhaseDeg:document.getElementById('ocRotorPhaseDeg').value,ocRotorPhaseDegOut:document.getElementById('ocRotorPhaseDegOut').textContent,labArrowDisplay:getComputedStyle(document.getElementById('showArrows').closest('.switch-row')).display,labNotesDisplay:getComputedStyle(document.querySelector('details.model-notes.lab-only-section')).display,tuneStatusDisplay:getComputedStyle(document.getElementById('tuneStatus')).display,tuneBtnDisplay:getComputedStyle(document.getElementById('btnTune')).display,ocNotesDisplay:getComputedStyle(document.querySelector('details.oc-model-notes')).display,metaFoldOpen:document.querySelector('details.panel-head-meta-fold').open,metaSummary:document.querySelector('details.panel-head-meta-fold > summary').textContent},physics:{layout:ph.layout,Ns:ph.Ns,Nr:ph.Nr,Irotor:ph.Irotor,Isecondary:B.constants.Isecondary,maxOmega:ph.maxOmega,mo:ph.mo,mr:ph.mr,slots:ph.ocSlots,heightM:ph.ocHeightM,rotorOrbitM:B.constants.rotorOrbitM,statorOrbitM:B.constants.statorOrbitM,rotorVolumeM3:B.constants.rotorVolumeM3,statorVolumeM3:B.constants.statorVolumeM3,pattern:ph.pattern,rotorMagnetization:B.constants.rotorMagnetization,rotorMomentPattern:B.constants.rotorMomentPattern,rotorPart:B.constants.rotorPart,rotorMagRWorld:B.constants.rotorMagRWorld,rotorMagThickWorld:B.constants.rotorMagThickWorld,statorBoreRWorld:B.constants.statorBoreRWorld,statorInnerRWorld:B.constants.statorInnerRWorld,statorScrewRWorld:B.constants.statorScrewRWorld,statorRadialClearanceWorld:B.constants.statorRadialClearanceWorld,statorHolder:B.constants.statorHolder,statorMagnetization:B.constants.statorMagnetization,angles:ph.ocAngles,angleGapDeg:[ss[1]-ss[0],ss[2]-ss[1],13+ss[0]-ss[2]].map(d=>d*360/13)},rigRot:L.rig.rotation.z,labHidden:B.labBenchObjects.every(o=>o.visible===false),labCount:B.labBenchObjects.length,ocGroupVisible:L.ocLayout.group.visible,benchVisible:L.ocLayout.bench.visible,pose:{groupLocalX:L.ocLayout.group.position.x,groupWorld:L.ocLayout.group.getWorldPosition(L.ocLayout.group.position.clone()).toArray(),rotorWorld:v.rotorPivot.getWorldPosition(v.rotorPivot.position.clone()).toArray(),tableTopYWorld:B.constants.tableTopYWorld,rotorPlaneYWorld:B.constants.rotorPlaneYWorld,rotorBottomGapWorld:B.constants.rotorBottomGapWorld,rotorDiscThickWorld:B.constants.rotorDiscThickWorld,statorThickWorld:B.constants.statorThickWorld,statorOuterRWorld:B.constants.statorOuterRWorld,statorInnerRWorld:B.constants.statorInnerRWorld,posts:B.posts.children.map(c=>({type:c.geometry.type,height:c.geometry.parameters.height,radius:c.geometry.parameters.radiusTop,y:c.position.y,worldY:c.getWorldPosition(c.position.clone()).y})),rotorPack:v.rotorMagnets.children.map(g=>{const red=g.children[0],blue=g.children[1];red.geometry.computeBoundingBox();blue.geometry.computeBoundingBox();const rb=red.geometry.boundingBox,bb=blue.geometry.boundingBox;return{name:g.name,u:g.userData.dipole,rotX:g.rotation.x,children:g.children.map(c=>c.name),redMin:rb.min.toArray(),redMax:rb.max.toArray(),blueMin:bb.min.toArray(),blueMax:bb.max.toArray(),center:g.position.toArray()};})},rotorMagnets:v.rotorMagnets.children.length,statorPivots:v.statorPivots.map(g=>({pos:g.position.toArray(),world:g.getWorldPosition(g.position.clone()).toArray(),rot:g.rotation.x,slot:g.userData.slot,heightMm:g.userData.heightMm,names:g.children.map(c=>c.name)})),table:{w:B.bench.children[0].geometry.parameters.width,d:B.bench.children[0].geometry.parameters.depth,y:B.bench.children[0].position.y},fieldHidden:!L.fieldViz.fieldLineGroup.visible&&!L.fieldViz.fieldArrowMesh.visible&&!L.fieldViz.fieldParticleMesh.visible&&!L.fieldViz.fieldShellGroup.visible,tel:t,readout:document.getElementById('ocReadout').textContent,controlsDisabled:['ocSlotA','ocSlotB','ocSlotC','ocStatorHeightA','ocStatorHeightB','ocStatorHeightC','ocStatorDampingA','ocStatorDampingB','ocStatorDampingC','ocStatorInitialRpmA','ocStatorInitialRpmB','ocStatorInitialRpmC','ocStatorPhaseA','ocStatorPhaseB','ocStatorPhaseC'].some(id=>document.getElementById(id).disabled),legend:document.getElementById('ocSummary').textContent};})()`);
  report.ocDefault=await ocSnap();
  report.screenshots.ocMpmm=await shot('desktop-1440-oc-mpmm.png');
  await evalJS("(()=>{const set=(id,v)=>{const e=document.getElementById(id);e.value=String(v);e.dispatchEvent(new Event('input',{bubbles:true}));};set('ocStatorHeightA',8);set('ocStatorHeightB',40);set('ocStatorHeightC',96);set('ocSlotB',5);})()");
  await sleep(350);
  report.ocChanged=await ocSnap();
  await evalJS("(()=>{const set=(id,v)=>{const e=document.getElementById(id);e.value=String(v);e.dispatchEvent(new Event('input',{bubbles:true}));};set('ocStatorHeightA',6);set('ocStatorHeightB',12);set('ocStatorHeightC',18);set('ocSlotB',4);})()");
  await sleep(180); await evalJS("document.getElementById('ocPresetCoast').click()"); await sleep(180);
  report.ocDynamics=await evalJS(`(()=>{const L=window.__rotorLab;L.sim.playing=false;L.resetSim();const initial={theta:L.sim.theta,rpm:L.sim.w*60/(2*Math.PI),ocRpm:L.sim.ocOmega.map(x=>x*60/(2*Math.PI)),angles:L.sim.ocAngles.slice(),Ksecondary_mJ:L.getTelemetry().Ksecondary_mJ,E_mJ:L.sim.initialE*1000,t:L.sim.t};const rows=[];for(let i=0;i<8;i++){for(let k=0;k<240;k++)L.stepPhysics(0.0005);const e=L.physics.mechEnergy(L.sim.theta,L.sim.w),res=(e.total-(L.sim.initialE+L.sim.work+L.sim.hypWork-L.sim.heat))*1e6;rows.push({t:+L.sim.t.toFixed(4),thetaDeg:+(L.sim.theta*180/Math.PI).toFixed(4),rpm:+(L.sim.w*60/(2*Math.PI)).toFixed(4),ocRpm:L.sim.ocOmega.map(x=>+(x*60/(2*Math.PI)).toFixed(3)),angles:L.sim.ocAngles.map(x=>+(x*180/Math.PI).toFixed(4)),Ksecondary_mJ:+(e.Ksecondary*1000).toFixed(6),E_mJ:+(e.total*1000).toFixed(6),heat_mJ:+(L.sim.heat*1000).toFixed(6),res_uJ:+res.toFixed(6),guard:L.sim.guard});}return{initial,rows,tel:L.getTelemetry()};})()`);
  await sleep(180);
  report.ocDynamicsVisual=await evalJS("(()=>{const L=window.__rotorLab,v=L.ocLayout.visual;return{rotorMatches:Math.abs(v.rotorPivot.rotation.x-L.sim.theta)<1e-12,statorsMatch:v.statorPivots.map((p,j)=>Math.abs(p.rotation.x-L.sim.ocAngles[j])<1e-12),rotorDegrees:v.rotorPivot.rotation.x*180/Math.PI};})()");
  report.ocLongTerm=await evalJS(`(()=>{const L=window.__rotorLab,rows=[];for(let i=1;i<=21;i++){for(let k=0;k<480;k++)L.stepPhysics(0.0005);const e=L.physics.mechEnergy(L.sim.theta,L.sim.w),res=(e.total-(L.sim.initialE+L.sim.work+L.sim.hypWork-L.sim.heat))*1e6;rows.push({t:+L.sim.t.toFixed(3),rpm:+(L.sim.w*60/(2*Math.PI)).toFixed(4),ocRpm:L.sim.ocOmega.map(x=>+(x*60/(2*Math.PI)).toFixed(3)),res_uJ:+res.toFixed(6),heat_mJ:+(L.sim.heat*1000).toFixed(6),E_mJ:+(e.total*1000).toFixed(6),guard:L.sim.guard});if(L.sim.guard)break;}return rows;})()`);
  // v3.20: dedicated OC parameter UI must replace (not merely dim) the sandwich-lab controls, and rotor sides must really rebuild physics+visuals.
  report.ocCountTests={};
  const dui=report.ocDefault.uiPanel;
  if(dui.ocControls==='none'||dui.tuner!=='none'||dui.labGeometry!=='none'||dui.labCoupling!=='none'||dui.labDynamics!=='none'||dui.rotorSidesValue!=='8'||dui.rotorSidesOut!=='8 枚 / 8 边'||dui.rotorSidesDisabled!==false||dui.statorFixedValue!=='3'||!dui.statorFixedOut.includes('3 枚')||!dui.statorFixedOut.includes('13点位')||dui.statorFixedDisabled!==true) throw new Error('OC dedicated parameter UI assertion failed: '+JSON.stringify(dui));
  for(const n of [9,10,8]){await evalJS(`(()=>{const e=document.getElementById('ocRotorSides');e.value='${n}';e.dispatchEvent(new Event('input',{bubbles:true}));})()`);await sleep(320);const z=await ocSnap();report.ocCountTests[n]=z;const rp2=z.pose.rotorPack;let ok=rp2.length===n&&z.rotorMagnets===n&&z.physics.Nr===n&&z.param.ocRotorSides===n&&z.uiPanel.rotorSidesValue===String(n)&&z.uiPanel.rotorSidesOut===n+' 枚 / '+n+' 边';for(let l=0;l<rp2.length&&ok;l++){const r=rp2[l],b=2*Math.PI*l/n,u=r.u,dotRad=u[1]*Math.cos(b)+u[2]*Math.sin(b),dotTan=u[1]*(-Math.sin(b))+u[2]*Math.cos(b),want=l%2===0?1:-1;if(Math.abs(dotRad)>1e-9||Math.abs(dotTan-want)>1e-9||r.children.join(',')!=='oc-d48-red-N-end,oc-d48-blue-S-end'||Math.abs(r.rotX-Math.atan2(-u[1],u[2]))>1e-9)ok=false;}if(!ok||z.uiPanel.tuner!=='none'||z.uiPanel.labGeometry!=='none'||z.uiPanel.labCoupling!=='none'||z.uiPanel.labDynamics!=='none')throw new Error('OC rotor sides '+n+' rebuild assertion failed: '+JSON.stringify({Nr:z.physics.Nr,count:z.rotorMagnets,param:z.param.ocRotorSides,ui:z.uiPanel}));}
  // v3.21: OC-native dynamics sliders must write ocRotor* state, reset only OC initial state, leave lab dynamics untouched, and enter work/heat ledger.
  const ocDui=report.ocDefault.uiPanel;
  if(ocDui.ocRotorInitialRpm!=='80'||ocDui.ocRotorInitialRpmOut!=='80 rpm'||ocDui.ocRotorDamping!=='0.6'||ocDui.ocRotorDampingOut!=='0.60 mN·m·s/rad'||ocDui.ocRotorDrive!=='50'||ocDui.ocRotorDriveOut!=='50.0 mN·m'||ocDui.ocRotorPhaseDeg!=='0'||ocDui.ocRotorPhaseDegOut!=='0.0°'||ocDui.labArrowDisplay!=='none'||ocDui.labNotesDisplay!=='none'||ocDui.tuneStatusDisplay!=='none'||ocDui.tuneBtnDisplay!=='none'||ocDui.ocNotesDisplay==='none'||ocDui.metaFoldOpen!==false||!ocDui.metaSummary.includes('自动收起')) throw new Error('OC-native dynamics controls visibility/default failed: '+JSON.stringify(ocDui));
  await evalJS("(()=>{for(const [id,v] of [['ocRotorInitialRpm','135'],['ocRotorDamping','5.5'],['ocRotorDrive','12'],['ocRotorPhaseDeg','18']]){const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}})()");
  await sleep(250);
  const ocNativeSnap=await ocSnap();
  report.ocNativeDynamics=await evalJS(`(()=>{const L=window.__rotorLab;L.sim.playing=false;L.resetSim();const before={wRpm:L.sim.w*60/(2*Math.PI),thetaDeg:L.sim.theta*180/Math.PI,ocOmega:L.sim.ocOmega.slice(),E0_mJ:L.sim.initialE*1000};for(let i=0;i<480;i++)L.stepPhysics(.0005);const e=L.physics.mechEnergy(L.sim.theta,L.sim.w),res=(e.total-(L.sim.initialE+L.sim.work+L.sim.hypWork-L.sim.heat))*1e6;return{before,after:{t:L.sim.t,wRpm:L.sim.w*60/(2*Math.PI),thetaDeg:L.sim.theta*180/Math.PI,ocRpm:L.sim.ocOmega.map(x=>x*60/(2*Math.PI)),work_mJ:L.sim.work*1000,hypWork_mJ:L.sim.hypWork*1000,heat_mJ:L.sim.heat*1000,E_mJ:e.total*1000,res_uJ:res,guard:L.sim.guard},lab:{initialRpm:L.params.initialRpm,damping:L.params.damping,drive:L.params.drive,phaseDeg:L.params.phaseDeg,hypothesisMode:L.params.hypothesisMode},ui:{rpm:document.getElementById('ocRotorInitialRpmOut').textContent,damp:document.getElementById('ocRotorDampingOut').textContent,drive:document.getElementById('ocRotorDriveOut').textContent,phase:document.getElementById('ocRotorPhaseDegOut').textContent}};})()`);
  report.ocNativeParams={...ocNativeSnap.param,ui:undefined};
  const nd=report.ocNativeDynamics,np=ocNativeSnap.param;
  if(np.ocRotorInitialRpm!==135||np.ocRotorDamping!==.0055||np.ocRotorDrive!==.012||np.ocRotorPhaseDeg!==18||np.labInitialRpm!==0||np.labDamping!==.012||np.labDrive!==0||np.labPhaseDeg!==22.5||np.labHypothesisMode!==true||Math.abs(nd.before.wRpm-135)>1e-8||Math.abs(nd.before.thetaDeg-18)>1e-8||nd.before.ocOmega.some(v=>v!==0)||!(nd.after.work_mJ>0)||!(nd.after.heat_mJ>0)||Math.abs(nd.after.hypWork_mJ)>0||nd.after.guard||Math.abs(nd.after.res_uJ)>.001*nd.before.E0_mJ*1000||nd.ui.rpm!=='135 rpm'||nd.ui.damp!=='5.50 mN·m·s/rad'||nd.ui.drive!=='12.0 mN·m'||nd.ui.phase!=='18.0°'||Math.abs(nd.after.t-.24)>1e-9) throw new Error('OC-native dynamics slider/ledger assertion failed: '+JSON.stringify({native:nd,param:np,outs:ocNativeSnap.uiPanel}));
  await evalJS("(()=>{for(const [id,v] of [['ocRotorInitialRpm','80'],['ocRotorDamping','0.6'],['ocRotorDrive','50'],['ocRotorPhaseDeg','0']]){const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}})()");
  await sleep(220); report.ocNativeRestored=await ocSnap();
  if(report.ocNativeRestored.param.ocRotorInitialRpm!==80||report.ocNativeRestored.param.ocRotorDamping!==.0006||report.ocNativeRestored.param.ocRotorDrive!==.05||report.ocNativeRestored.param.ocRotorPhaseDeg!==0) throw new Error('OC-native dynamics default restore failed');
  // v3.22: each stator ring has its own damping, initial speed and initial angular offset; OC presets and scan stay inside oc* state.
  await evalJS("(()=>{for(const [id,v] of [['ocStatorDampingA','0.1'],['ocStatorDampingB','0.02'],['ocStatorDampingC','0.2'],['ocStatorInitialRpmA','45'],['ocStatorInitialRpmB','-30'],['ocStatorInitialRpmC','90'],['ocStatorPhaseA','10'],['ocStatorPhaseB','20'],['ocStatorPhaseC','35']]){const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}})()");
  await sleep(260);
  const os=await ocSnap(); report.ocStatorIndependent=await evalJS("(()=>{const L=window.__rotorLab,p=L.params,RPM=2*Math.PI/60;L.sim.playing=false;L.resetSim();const initAngles=L.sim.ocAngles.map(x=>x*180/Math.PI),omega=L.sim.ocOmega.slice(),cs=[p.ocStatorDampingA,p.ocStatorDampingB,p.ocStatorDampingC],h=1e-7,rate=cs.reduce((s,c,j)=>s+c*omega[j]*omega[j],0)+p.ocRotorDamping*L.sim.w*L.sim.w;L.stepPhysics(h);return{initAngles,omegaRpm:omega.map(x=>x/RPM),initialThetaDeg:L.sim.theta*180/Math.PI,heatRateMeasured:L.sim.heat/h,heatRateExpected:rate,heatRel:Math.abs(L.sim.heat/h-rate)/rate};})()");
  report.ocStatorIndependentParams=os.param;
  const oi=report.ocStatorIndependent,oip=os.param;
  if(oip.ocStatorDampingA!==.0001||oip.ocStatorDampingB!==.00002||oip.ocStatorDampingC!==.0002||oip.ocStatorInitialRpmA!==45||oip.ocStatorInitialRpmB!==-30||oip.ocStatorInitialRpmC!==90||oip.ocStatorPhaseA!==10||oip.ocStatorPhaseB!==20||oip.ocStatorPhaseC!==35||Math.abs(oi.omegaRpm[0]-45)>1e-12||Math.abs(oi.omegaRpm[1]+30)>1e-12||Math.abs(oi.omegaRpm[2]-90)>1e-12||Math.abs(oi.initAngles[0]-10)>1e-9||Math.abs(oi.initAngles[1]-130.76923076923077)>1e-8||Math.abs(oi.initAngles[2]-256.53846153846155)>1e-8||oi.heatRel>1e-4||oip.labInitialRpm!==0||oip.labDamping!==.012||oip.labDrive!==0||oip.labPhaseDeg!==22.5||oip.labHypothesisMode!==true||os.uiPanel.ocRotorInitialRpm!=='80') throw new Error('OC per-stator independent damping/initial-state assertion failed: '+JSON.stringify({state:oi,param:oip}));
  await evalJS("(()=>{for(const [id,v] of [['ocStatorDampingA','0.04'],['ocStatorDampingB','0.04'],['ocStatorDampingC','0.04'],['ocStatorInitialRpmA','0'],['ocStatorInitialRpmB','0'],['ocStatorInitialRpmC','0'],['ocStatorPhaseA','0'],['ocStatorPhaseB','0'],['ocStatorPhaseC','0']]){const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}})()");
  await sleep(220); report.ocStatorRestored=await ocSnap();
  if(report.ocStatorRestored.param.ocStatorDampingA!==.00004||report.ocStatorRestored.param.ocStatorInitialRpmC!==0||report.ocStatorRestored.param.ocStatorPhaseB!==0) throw new Error('OC per-stator defaults restore failed');
  // v3.24: three OC slots are always distinct; targeting an occupied slot swaps the occupant into my previous slot.
  report.ocSlotCollision={};
  for(const [label,id,val] of [['AtoB','ocSlotA',4],['CtoA','ocSlotC',4]]){await evalJS(`(()=>{const e=document.getElementById('${id}');e.value='${val}';e.dispatchEvent(new Event('input',{bubbles:true}));})()`);await sleep(220);const z=await ocSnap();report.ocSlotCollision[label]={slots:[z.param.ocSlotA,z.param.ocSlotB,z.param.ocSlotC],physicsSlots:z.physics.slots,pivots:z.statorPivots.map(g=>g.slot)};}
  for(const [id,val] of [['ocSlotA',0],['ocSlotB',4],['ocSlotC',8]]){await evalJS(`(()=>{const e=document.getElementById('${id}');e.value='${val}';e.dispatchEvent(new Event('input',{bubbles:true}));})()`);await sleep(150);} report.ocSlotRestored=await ocSnap();
  if(report.ocSlotCollision.AtoB.slots.join(',')!=='4,0,8'||report.ocSlotCollision.AtoB.physicsSlots.join(',')!=='4,0,8'||report.ocSlotCollision.CtoA.slots.join(',')!=='8,0,4'||report.ocSlotCollision.CtoA.physicsSlots.join(',')!=='8,0,4'||report.ocSlotRestored.param.ocSlotA!==0||report.ocSlotRestored.param.ocSlotB!==4||report.ocSlotRestored.param.ocSlotC!==8) throw new Error('OC slot uniqueness/swap failed: '+JSON.stringify(report.ocSlotCollision));
  // Koilon equator must coincide with the OC rotor mid-plane (world y=-.70), not y=0.
  await evalJS("(()=>{const t=document.getElementById('showKoilonFlow');if(!t.checked){t.checked=true;t.dispatchEvent(new Event('change',{bubbles:true}));}})()"); await sleep(220);
  report.ocKoilonAlignment=await evalJS("(()=>{const L=window.__rotorLab;L.scene.updateMatrixWorld(true);const s=L.koilonFlow.stats,g=L.koilonFlow.group,rot=L.ocLayout.visual.rotorPivot;return{visible:g.visible,localX:g.position.x,world:g.getWorldPosition(g.position.clone()).toArray(),rotorWorld:rot.getWorldPosition(rot.position.clone()).toArray(),equatorWorldY:s.equatorWorldY,rotorPlaneWorldY:s.rotorPlaneWorldY,R:s.params.R,Z:s.params.Z,sphere:s.sphere};})()");
  if(!report.ocKoilonAlignment.visible||Math.abs(report.ocKoilonAlignment.localX+.70)>1e-9||Math.abs(report.ocKoilonAlignment.world[1]-(-.70))>1e-7||Math.abs(report.ocKoilonAlignment.world[1]-report.ocKoilonAlignment.rotorWorld[1])>1e-7||report.ocKoilonAlignment.equatorWorldY!==-.70||!report.ocKoilonAlignment.sphere) throw new Error('OC Koilon equator alignment failed: '+JSON.stringify(report.ocKoilonAlignment));
  await evalJS("(()=>{const t=document.getElementById('showKoilonFlow');t.checked=false;t.dispatchEvent(new Event('change',{bubbles:true}));})()");
  // v3.25: in OC the mirrored reference ribbons are ABOVE/BELOW, centred on the D48 rotor mid-plane.
  await evalJS("(()=>{const tp=document.getElementById('torusTopology');tp.value='mirror';tp.dispatchEvent(new Event('change',{bubbles:true}));const t=document.getElementById('showTorusRef');t.checked=true;t.dispatchEvent(new Event('change',{bubbles:true}));})()"); await sleep(320);
  report.ocTorusVertical=await evalJS("(()=>{const L=window.__rotorLab;L.scene.updateMatrixWorld(true);const g=L.torusRef.group,s=L.torusRef.stats,m=g.children.find(x=>x.name==='mirror-pair-mobius-yellow-ribbons'),a=m.geometry.attributes.position.array,N=a.length/3,half=N/2,v={x:0,y:0,z:0},v2={x:0,y:0,z:0};let hi={min:Infinity,max:-Infinity},lo={min:Infinity,max:-Infinity};const p=new m.position.constructor();for(let i=0;i<half;i++){for(const side of [0,1]){p.set(a[(i+side*half)*3],a[(i+side*half)*3+1],a[(i+side*half)*3+2]).applyMatrix4(m.matrixWorld);if(side===0){hi.min=Math.min(hi.min,p.y);hi.max=Math.max(hi.max,p.y);}else{lo.min=Math.min(lo.min,p.y);lo.max=Math.max(lo.max,p.y);}}}return{groupLocalX:g.position.x,groupWorldY:g.getWorldPosition(g.position.clone()).y,hi,lo,hiCenter:(hi.min+hi.max)/2,loCenter:(lo.min+lo.max)/2,separation:s.separation,halfSeparation:s.halfSeparation,label:document.getElementById('torusSeparationLabel').textContent,note:document.getElementById('torusModeNote').textContent,readout:document.getElementById('torusVerifyReadout').textContent};})()");
  report.ocTorusVerticalBrief={groupWorldY:report.ocTorusVertical.groupWorldY,hiCenter:report.ocTorusVertical.hiCenter,loCenter:report.ocTorusVertical.loCenter,label:report.ocTorusVertical.label,separation:report.ocTorusVertical.separation};
  const tv=report.ocTorusVertical; if(Math.abs(tv.groupLocalX+.70)>1e-9||Math.abs(tv.groupWorldY+.70)>1e-7||Math.abs(tv.hiCenter-(tv.groupWorldY+tv.halfSeparation))>1e-4||Math.abs(tv.loCenter-(tv.groupWorldY-tv.halfSeparation))>1e-4||Math.abs(tv.halfSeparation-.14)>1e-12||!tv.label.includes('上下中心间距 d')||tv.label.includes('左右中心距')||!tv.note.includes('上中心y=转子面+d/2')||!tv.readout.includes('双镜像黄带（OC上下对照）')||!tv.readout.includes('上下中心间距 d=0.280world')||!tv.readout.includes('中心平面=OC转子磁铁水平中间面world y=-0.700world')) throw new Error('OC torus vertical/rotor-midplane alignment failed: '+JSON.stringify(tv)); await evalJS("(()=>{const t=document.getElementById('showTorusRef');t.checked=false;t.dispatchEvent(new Event('change',{bubbles:true}));})()");
  // v3.26: OC 2D slice choices are upper/middle/lower stator-ring equator planes (C/B/A by actual height), not lab left/right layers.
  report.ocSlice=await evalJS("(()=>{const L=window.__rotorLab,sel=document.getElementById('fieldSlice'),out=[];const read=()=>({value:sel.value,options:Array.from(sel.options).map(o=>o.textContent),xWorld:L.fieldViz.sliceXWorld(),xM:L.fieldViz.sliceXWorld()*.1,statsXWorld:L.fieldViz.fieldStats.sliceXWorld,paramsX:L.params.fieldSliceOc,heights:[L.params.ocHeightA,L.params.ocHeightB,L.params.ocHeightC]});out.push(read());for(const v of ['ocC','ocA','ocB']){sel.value=v;sel.dispatchEvent(new Event('change',{bubbles:true}));out.push(read());}return out;})()"); await sleep(180);
  const sl=report.ocSlice; if(sl[0].value!=='ocB'||sl[0].options.length!==3||!sl[0].options[0].startsWith('上 · 定子C')||!sl[0].options[1].startsWith('中 · 定子B')||!sl[0].options[2].startsWith('下 · 定子A')||!sl[0].options[0].includes('+18mm')||!sl[0].options[1].includes('+12mm')||!sl[0].options[2].includes('+6mm')||Math.abs(sl[0].xWorld+.04)>1e-12||Math.abs(sl[0].xM+.004)>1e-12||Math.abs(sl[1].xWorld-.02)>1e-12||Math.abs(sl[2].xWorld+.10)>1e-12||Math.abs(sl[3].xWorld+.04)>1e-12||sl[1].paramsX!=='ocC'||sl[2].paramsX!=='ocA'||sl[3].paramsX!=='ocB') throw new Error('OC 2D stator-equator slice mapping failed: '+JSON.stringify(sl));
  // v3.24: desktop with console open must keep 3D left / |B| map middle / console right, without overlap.
  await evalJS("(()=>{const p=document.querySelector('.panel');if(!p.classList.contains('open'))document.getElementById('panelToggle').click();})()"); await sleep(420);
  report.ocThreeColumn=await evalJS("(()=>{const r=e=>{const b=e.getBoundingClientRect();return{x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.width),h:Math.round(b.height),right:Math.round(b.right)}};const p=document.querySelector('.panel'),f=document.querySelector('.field-dock'),scene=document.getElementById('scene'),hud=document.getElementById('hud');return{inner:[innerWidth,innerHeight],panel:r(p),field:r(f),hud:r(hud),panelOpen:p.classList.contains('open'),fieldDisplay:getComputedStyle(f).display,ocBtnDisplay:getComputedStyle(document.getElementById('ocCompareBtn')).display,gapBtnDisplay:getComputedStyle(document.getElementById('btnGapCompare')).display,thumbBytes:document.getElementById('ocCompareThumb').toDataURL().length,largeBytes:document.getElementById('ocCompareLarge').toDataURL().length};})()");
  await evalJS("document.getElementById('ocCompareBtn').click()"); await sleep(180); report.ocCompareDialog=await evalJS("(()=>{const d=document.getElementById('ocCompareDialog'),c=document.getElementById('ocCompareLarge'),g=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let nonbg=0;for(let i=0;i<g.length;i+=16)if(g[i]+g[i+1]+g[i+2]>100)nonbg++;return{open:d.open,title:d.querySelector('.gap-dialog-head span').textContent,width:c.width,height:c.height,nonbg};})()"); await evalJS("document.getElementById('closeOcDialog').click()"); await sleep(150);
  const tc=report.ocThreeColumn;
  if(!tc.panelOpen||tc.fieldDisplay==='none'||tc.panel.right>tc.inner[0]||tc.field.right>tc.panel.x-4||tc.field.x<450||tc.ocBtnDisplay==='none'||tc.gapBtnDisplay!=='none'||tc.thumbBytes<1000||!report.ocCompareDialog.open||!report.ocCompareDialog.title.includes('边数 8 / 9 / 10 / 12')||report.ocCompareDialog.nonbg<20) throw new Error('OC three-column layout/specialised comparison failed: '+JSON.stringify({layout:tc,dialog:report.ocCompareDialog}));
  await evalJS("document.getElementById('panelToggle').click()"); await sleep(320);
  report.ocPresets={};
  for(const kind of ['drive','kick','coast']){await evalJS(`document.getElementById('ocPreset${kind[0].toUpperCase()+kind.slice(1)}').click()`);await sleep(120);report.ocPresets[kind]=await evalJS("(()=>{const L=window.__rotorLab,p=L.params;return{drive:p.ocRotorDrive,rotorDamp:p.ocRotorDamping,rpm:p.ocRotorInitialRpm,ringDamp:[p.ocStatorDampingA,p.ocStatorDampingB,p.ocStatorDampingC],labDrive:p.drive,labDamp:p.damping,labRpm:p.initialRpm,labPhase:p.phaseDeg,labHyp:p.hypothesisMode,playing:L.sim.playing};})()");}
  if(report.ocPresets.drive.drive!==.05||report.ocPresets.drive.rotorDamp!==.0006||report.ocPresets.drive.ringDamp.some(v=>v!==.00004)||report.ocPresets.drive.labDrive!==0||report.ocPresets.kick.rotorDamp!==0||report.ocPresets.kick.ringDamp.some(v=>v!==0)||report.ocPresets.kick.drive!==0||report.ocPresets.coast.rotorDamp!==.0006||report.ocPresets.coast.ringDamp.some(v=>v!==.00004)||report.ocPresets.coast.labDamp!==.012||report.ocPresets.coast.labHyp!==true) throw new Error('OC-native presets isolation failed: '+JSON.stringify(report.ocPresets));
  report.ocNativeScan=await evalJS("(()=>{const L=window.__rotorLab,p=L.params,scan=L.ocNative.runScan(),csv=L.ocNative.csv(),lines=csv.trim().split('\\n');return{rows:scan.rows,context:scan.context,steps:scan.steps,h:scan.h,csvBytes:csv.length,csvLines:lines.length-1,header:lines[0],after:{rpm:p.ocRotorInitialRpm,damp:p.ocRotorDamping,drive:p.ocRotorDrive,labDamp:p.damping,labRpm:p.initialRpm}};})()");
  const ns=report.ocNativeScan,nsrows=ns.rows,nsMax=Math.max(...nsrows.map(r=>Math.abs(r.res_uJ)));
  report.ocNativeScanSummary={n:nsrows.length,steps:ns.steps,h:ns.h,maxAbsRes_uJ:nsMax,guards:nsrows.filter(r=>r.guard).length,positiveWorkRows:nsrows.filter(r=>r.work_mJ>0).length,csvBytes:ns.csvBytes,csvLines:ns.csvLines,reference:nsrows.find(r=>r.rpm===80&&r.drive_mNm===0&&r.damping_mNm===.6),after:ns.after};
  if(nsrows.length!==27||ns.csvLines!==27||!ns.header.includes('externalWork_mJ')||!ns.header.includes('residual_uJ')||nsrows.some(r=>r.guard||Math.abs(r.hypWork_mJ)>1e-12||Math.abs(r.res_uJ)>200)||!nsrows.some(r=>r.drive_mNm>0&&r.work_mJ>0)||!nsrows.some(r=>r.drive_mNm<0&&r.work_mJ<0)||ns.after.rpm!==80||ns.after.damp!==.0006||ns.after.drive!==0||ns.after.labDamp!==.012||ns.after.labRpm!==0) throw new Error('OC native drive scan/CSV assertion failed: '+JSON.stringify(report.ocNativeScanSummary));
  await evalJS("(()=>{const e=document.getElementById('layoutMode');e.value='lab';e.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await sleep(450);
  report.ocAfterLab=await evalJS("(()=>{const L=window.__rotorLab,p=L.params,t=L.getTelemetry();return{layout:p.layoutMode,bodyLayout:document.body.dataset.layout,statorCount:p.statorCount,rotorCount:p.rotorCount,initialRpm:p.initialRpm,damping:p.damping,hypothesisMode:p.hypothesisMode,phaseDeg:p.phaseDeg,rigRot:L.rig.rotation.z,labAllVisible:L.ocLayout.labBenchObjects.every(o=>o.visible===true),ocGroupVisible:L.ocLayout.group.visible,benchVisible:L.ocLayout.bench.visible,fieldVisible:L.fieldViz.fieldLineGroup.visible,physics:{layout:L.physics.layout,Ns:L.physics.Ns,Nr:L.physics.Nr},telemetry:t};})()");
  const od=report.ocDefault,oc=report.ocChanged,dy=report.ocDynamics,fin=dy.rows[dy.rows.length-1],ob=report.ocBefore,oa=report.ocAfterLab;
  if(ob.layout!=='lab'||od.layout!=='oc'||od.bodyLayout!=='oc'||od.physics.layout!=='oc'||od.physics.Ns!==3||od.physics.Nr!==8||od.physics.slots.join(',')!=='0,4,8'||Math.abs(od.rigRot-Math.PI/2)>1e-12||!od.labHidden||!od.ocGroupVisible||!od.benchVisible||od.rotorMagnets!==8||od.statorPivots.length!==3||od.statorPivots.some(g=>g.names[0]!=='oc-ring-red-north-half'||g.names[1]!=='oc-ring-blue-south-half')||od.controlsDisabled||!od.fieldHidden||od.param.ocRotorInitialRpm!==80||od.param.ocRotorDamping!==.0006||od.param.ocRotorDrive!==.05||od.param.ocRotorPhaseDeg!==0||od.param.labInitialRpm!==0||od.param.labDamping!==.012||od.param.labDrive!==0||od.param.labPhaseDeg!==22.5||od.param.labHypothesisMode!==true||od.tel.statorMagnets!==3||od.tel.rotorMagnets!==8||od.tel.pairs!==24||od.readout.indexOf('点偶极模型')<0||od.legend.indexOf('水平转子8枚')<0) throw new Error('OC initial layout assertion failed: '+JSON.stringify(od));
  if(od.param.ocSlotA!==0||od.param.ocSlotB!==4||od.param.ocSlotC!==8||od.param.ocStatorHeightA!==6||od.param.ocStatorHeightB!==12||od.param.ocStatorHeightC!==18||od.param.ocHeightA!==-10||od.param.ocHeightB!==-4||od.param.ocHeightC!==2||Math.abs(od.physics.angleGapDeg[0]-110.76923076923077)>1e-6||Math.abs(od.physics.angleGapDeg[1]-110.76923076923077)>1e-6||Math.abs(od.physics.angleGapDeg[2]-138.46153846153845)>1e-6) throw new Error('OC defaults invalid: '+JSON.stringify(od.physics.angleGapDeg));
  if(od.table.w!==8.5*0.254||od.table.d!==7.75*0.254||Math.abs(od.physics.rotorOrbitM-.060325)>1e-12||Math.abs(od.physics.statorOrbitM-.085725)>1e-12||od.physics.Ns!==3||od.physics.Nr!==8) throw new Error('OC blueprint dimensions invalid');
  const heights=od.params||od.param;
  if(Math.abs(od.statorPivots[0].pos[0]-(-.10))>1e-12||Math.abs(od.statorPivots[1].pos[0]-(-.04))>1e-12||Math.abs(od.statorPivots[2].pos[0]-.02)>1e-12||Math.abs(od.statorPivots[0].world[1]-(-.80))>1e-7||Math.abs(od.statorPivots[1].world[1]-(-.74))>1e-7||Math.abs(od.statorPivots[2].world[1]-(-.68))>1e-7) throw new Error('OC height gradient/world orientation failed: '+JSON.stringify(od.statorPivots));
  const op=od.pose,ringTube=(op.statorOuterRWorld-op.statorInnerRWorld)/2,rotorBottomY=op.rotorWorld[1]-op.rotorDiscThickWorld/2,lowestStatorBottomY=od.statorPivots[0].world[1]-ringTube;
  report.ocGroundPose={groupLocalX:op.groupLocalX,groupWorld:op.groupWorld,rotorWorld:op.rotorWorld,tableTopYWorld:op.tableTopYWorld,rotorPlaneYWorld:op.rotorPlaneYWorld,rotorBottomWorldY:rotorBottomY,rotorBottomClearanceWorld:rotorBottomY-op.tableTopYWorld,rotorPlaneClearanceWorld:op.rotorPlaneYWorld-op.tableTopYWorld,statorWorldY:od.statorPivots.map(g=>g.world[1]),ringTubeHalfWorld:ringTube,lowestStatorBottomWorldY:lowestStatorBottomY,lowestStatorBottomClearanceWorld:lowestStatorBottomY-op.tableTopYWorld,posts:op.posts};
  if(Math.abs(op.groupLocalX-(-.70))>1e-12||Math.abs(op.groupWorld[1]-(-.70))>1e-7||Math.abs(op.rotorWorld[1]-(-.70))>1e-7||op.tableTopYWorld!==-.86||op.rotorPlaneYWorld!==-.70||Math.abs(op.rotorBottomGapWorld-(rotorBottomY-op.tableTopYWorld))>1e-12||!(report.ocGroundPose.rotorPlaneClearanceWorld>.159&&report.ocGroundPose.rotorPlaneClearanceWorld<.161)||!(report.ocGroundPose.rotorBottomClearanceWorld>.064&&report.ocGroundPose.rotorBottomClearanceWorld<.066)||!(report.ocGroundPose.lowestStatorBottomClearanceWorld>.0398&&report.ocGroundPose.lowestStatorBottomClearanceWorld<.0404)||op.posts.length!==8||op.posts.filter(p=>p.type==='CylinderGeometry'&&p.radius===.019).map(p=>p.height).sort((a,b)=>a-b).map(v=>v.toFixed(4)).join(',')!=='0.0600,0.1200,0.1800') throw new Error('OC near-ground pose assertion failed: '+JSON.stringify(report.ocGroundPose));
  // v3.19: the 8 rotor magnets must be AXIAL D48 cylinders lying flat in the octagon-side slots, alternating tangential N ends. Stators are radial/diametric annuli with real hole clearance.
  const rp=od.pose.rotorPack; let axialOk=rp.length===8,rotList=[];
  for(let l=0;l<rp.length;l++){const r=rp[l],b=Math.PI/4*l,rad=[Math.cos(b),Math.sin(b)],tan=[-Math.sin(b),Math.cos(b)],u=r.u,dotRad=u[1]*rad[0]+u[2]*rad[1],dotTan=u[1]*tan[0]+u[2]*tan[1],wantTan=l%2===0?1:-1,rotWant=Math.atan2(-u[1],u[2]),redLen=r.redMax[2]-r.redMin[2],blueLen=r.blueMax[2]-r.blueMin[2],diam=Math.max(r.redMax[0]-r.redMin[0],r.redMax[1]-r.redMin[1]);if(!r.name.startsWith('oc-d48-axial-rotor-')||r.children.join(',')!=='oc-d48-red-N-end,oc-d48-blue-S-end'||Math.abs(r.u[0])>1e-12||Math.abs(dotRad)>1e-9||Math.abs(dotTan-wantTan)>1e-9||Math.abs(r.rotX-rotWant)>1e-9||Math.abs(r.redMin[2])>1e-8||Math.abs(r.redMax[2]-.0635)>1e-5||Math.abs(r.blueMax[2])>1e-8||Math.abs(r.blueMin[2]+.0635)>1e-5||Math.abs(redLen-.0635)>1e-5||Math.abs(blueLen-.0635)>1e-5||Math.abs(diam-.0635)>1e-5||Math.hypot(r.center[1],r.center[2])<.60324||Math.hypot(r.center[1],r.center[2])>.60326)axialOk=false;rotList.push({l,name:r.name,dotRad,dotTan,wantTan,rotX:r.rotX,rotWant,redLen,blueLen,diam,center:r.center,u});}
  report.ocRotorMagnets={magnetization:od.physics.rotorMagnetization,pattern:od.physics.rotorMomentPattern,part:od.physics.rotorPart,mode:od.physics.pattern,items:rotList};
  if(!axialOk||od.physics.pattern!=='alt-tangential'||od.physics.rotorMagnetization!=='axial'||od.physics.rotorMomentPattern!=='alt-tangential'||od.physics.rotorPart!=='K&J D48 axial cylinder (NOT D48DIA)'||od.physics.rotorMagRWorld!==.03175||od.physics.rotorMagThickWorld!==.127) throw new Error('OC rotor axial/tangential D48 assertion failed: '+JSON.stringify(report.ocRotorMagnets));
  report.ocStatorRings={magnetization:od.physics.statorMagnetization,holder:od.physics.statorHolder,boreR:od.physics.statorBoreRWorld,innerR:od.physics.statorInnerRWorld,screwR:od.physics.statorScrewRWorld,radialClearanceWorld:od.physics.statorRadialClearanceWorld,axles:od.statorPivots.map(g=>g.names[2]),note:'rotation DOF integrated with viscous damping; radial slide/tilt in loose clearance not integrated'};
  if(!od.physics.statorMagnetization.includes('diametric/radial')||!od.physics.statorHolder.includes('no bearing')||od.physics.statorBoreRWorld!==.0238125||od.physics.statorScrewRWorld!==.014||Math.abs(od.physics.statorBoreRWorld-od.physics.statorScrewRWorld-.0098125)>1e-12||od.physics.statorRadialClearanceWorld<=0||od.pose.rotorPack.length!==8||od.statorPivots.some(g=>g.names[2]!=='oc-ring-clearance-screw')) throw new Error('OC stator radial ring/hole clearance assertion failed: '+JSON.stringify(report.ocStatorRings));
  if(oc.physics.slots.join(',')!=='0,5,8'||oc.physics.heightM.join(',')!=='-0.008,0.024,0.08'||oc.statorPivots.map(g=>g.slot).join(',')!=='0,5,8'||oc.statorPivots.map(g=>g.heightMm).join(',')!=='-8,24,80'||Math.abs(oc.statorPivots[0].pos[0]+.08)>1e-12||Math.abs(oc.statorPivots[1].pos[0]-.24)>1e-12||Math.abs(oc.statorPivots[2].pos[0]-.80)>1e-12||Math.abs(oc.statorPivots[0].world[1]-(-.78))>1e-7||Math.abs(oc.statorPivots[1].world[1]-(-.46))>1e-7||Math.abs(oc.statorPivots[2].world[1]-(.10))>1e-7||Math.abs(oc.pose.rotorWorld[1]-(-.70))>1e-7) throw new Error('OC individual height/slot adjustment failed: '+JSON.stringify({slots:oc.physics.slots,heights:oc.physics.heightM,pivots:oc.statorPivots}));
  if(Math.abs(dy.initial.rpm-80)>1e-9||dy.initial.ocRpm.some(v=>v!==0)||dy.rows.length!==8||Math.abs(fin.t-.96)>1e-9||fin.guard||!(fin.rpm<dy.initial.rpm*.5)||!(fin.rpm>1)||!fin.ocRpm.some(v=>Math.abs(v)>30)||fin.ocRpm.filter(v=>v<0).length<2||!(fin.Ksecondary_mJ>.01)||!(fin.heat_mJ>0)||!(fin.E_mJ<dy.initial.E_mJ)||Math.abs(dy.initial.theta)>1e-12||fin.ocRpm.some((v,j)=>Math.abs(fin.angles[j]-dy.initial.angles[j])<1e-3)||!dy.rows.every(r=>Math.abs(r.res_uJ)<12)||!report.ocDynamicsVisual.rotorMatches||report.ocDynamicsVisual.statorsMatch.some(v=>!v)) throw new Error('OC free-secondary dynamics/ledger assertion failed: '+JSON.stringify({initial:dy.initial,rows:dy.rows,visual:report.ocDynamicsVisual}));
  const lt=report.ocLongTerm, lf=lt[lt.length-1]; report.ocLongTermSummary={t:lf.t,rpm:lf.rpm,ocRpm:lf.ocRpm,res_uJ:lf.res_uJ,heat_mJ:lf.heat_mJ,E_mJ:lf.E_mJ,sustainedNonzero:lt.slice(-8).some(r=>Math.abs(r.rpm)>1||r.ocRpm.some(v=>Math.abs(v)>5)),maxAbsRes_uJ:Math.max(...lt.map(r=>Math.abs(r.res_uJ))),guard:lt.some(r=>r.guard)}; if(lt.length!==21||Math.abs(lf.t-6)>1e-9||lf.guard||Math.abs(lf.rpm)>1||!lf.ocRpm.every(v=>Math.abs(v)<5)||report.ocLongTermSummary.sustainedNonzero||report.ocLongTermSummary.maxAbsRes_uJ>10) throw new Error('OC long-term decay assertion failed: '+JSON.stringify(report.ocLongTermSummary));
  if(oa.layout!=='lab'||oa.bodyLayout!=='lab'||oa.rigRot!==0||!oa.labAllVisible||oa.ocGroupVisible||oa.benchVisible||oa.physics.layout!=='lab'||oa.physics.Ns!==ob.statorCount||oa.physics.Nr!==ob.rotorCount||oa.statorCount!==ob.statorCount||oa.rotorCount!==ob.rotorCount||oa.initialRpm!==ob.initialRpm||oa.damping!==ob.damping||oa.hypothesisMode!==ob.hypothesisMode||oa.phaseDeg!==ob.phaseDeg||!oa.fieldVisible||oa.telemetry.statorMagnets!==ob.telemetry.statorMagnets||oa.telemetry.rotorMagnets!==ob.telemetry.rotorMagnets) throw new Error('OC switch-back restoration assertion failed: '+JSON.stringify({before:ob,after:oa}));
  await send('Page.navigate', { url });
  await waitFor("!!window.__rotorLab && document.body.classList.contains('ready')", 30000);
  await sleep(700);

  /* ── short laptop 1280×720 ── */
  await setViewport(1280, 720, false, 1);
  await sleep(700);
  report.short = await evalJS(`(() => { const de=document.documentElement; const b=document.querySelector('.brand').getBoundingClientRect(), h=document.querySelector('.hud').getBoundingClientRect(); return {inner:[innerWidth,innerHeight],overflowX:de.scrollWidth>innerWidth+1, brand:{x:b.x,y:b.y,w:b.width,h:b.height},hud:{x:h.x,y:h.y,w:h.width,h:h.height,bottom:h.bottom},panelBody:{client:document.querySelector('.panel-body').clientHeight,scroll:document.querySelector('.panel-body').scrollHeight},telemetry:window.__rotorLab?.getTelemetry(),params:JSON.parse(JSON.stringify(window.__rotorLab.params))}; })()`);
  report.screenshots.short = await shot('desktop-1280x720.png');

  /* ── mobile 390×844 ── */
  await setViewport(390, 844, true, 2);
  await send('Page.navigate', { url });
  await waitFor("!!window.__rotorLab && document.body.classList.contains('ready')", 20000);
  await sleep(900);
  report.mobile.closed = await evalJS(`(() => { const de=document.documentElement, L=window.__rotorLab; const r=(s)=>{const b=document.querySelector(s).getBoundingClientRect();return {x:+b.x.toFixed(1),y:+b.y.toFixed(1),w:+b.width.toFixed(1),h:+b.height.toFixed(1),bottom:+b.bottom.toFixed(1),right:+b.right.toFixed(1)}};
    return {inner:[innerWidth,innerHeight], dpr:devicePixelRatio, doc:[de.scrollWidth,de.scrollHeight], overflowX:de.scrollWidth>innerWidth+1, rects:{brand:r('.brand'),hud:r('.hud'),toggle:r('#panelToggle'),panel:r('#panel')}, panelInert:document.getElementById('panel').inert, panelOpen:document.getElementById('panel').classList.contains('open'), toggleDisplay:getComputedStyle(document.getElementById('panelToggle')).display, telemetry:L.getTelemetry(), params:JSON.parse(JSON.stringify(L.params))}; })()`);
  report.screenshots.mobileClosed = await shot('mobile-390.png');
  await evalJS("document.getElementById('panelToggle').click()");
  await sleep(450);
  report.mobile.open = await evalJS(`(() => { const p=document.getElementById('panel'), b=p.getBoundingClientRect(); return {x:b.x,y:b.y,w:b.width,h:b.height,right:b.right,bottom:b.bottom, inert:p.inert, open:p.classList.contains('open'), expanded:document.getElementById('panelToggle').getAttribute('aria-expanded'), bodyClass:document.body.className, scrollHeight:p.querySelector('.panel-body').scrollHeight, clientHeight:p.querySelector('.panel-body').clientHeight}; })()`);
  report.screenshots.mobileOpen = await shot('mobile-390-panel-open.png');
  await evalJS("document.getElementById('closePanel').click()");
  await sleep(250);

  /* ── mobile: wheel drag via chrome pointer events not required; check layout after panel close ── */
  /* ── wide desktop 1920×1000: 3D | field map | parameter console side by side ── */
  await setViewport(1920, 1000, false, 1);
  await send('Page.navigate', { url });
  await waitFor("!!window.__rotorLab && document.body.classList.contains('ready')", 30000);
  await sleep(2300);
  report.wide = await evalJS(`(()=>{const L=window.__rotorLab; const r=(s)=>{const b=document.querySelector(s).getBoundingClientRect();return{x:+b.x.toFixed(1),y:+b.y.toFixed(1),w:+b.width.toFixed(1),h:+b.height.toFixed(1),right:+b.right.toFixed(1),bottom:+b.bottom.toFixed(1)}}; const d=document.documentElement; const dock=r('#fieldDock'),panel=r('#panel'),hud=r('.hud'),brand=r('.brand');return{inner:[innerWidth,innerHeight],overflowX:d.scrollWidth>innerWidth+1,rects:{brand,hud,toggle:r('#panelToggle'),fieldDock:dock,panel},panelOpen:document.getElementById('panel').classList.contains('open'),panelInert:document.getElementById('panel').inert,toggleText:document.getElementById('panelToggleText').textContent,fieldCardVisible:document.getElementById('fieldCard').checkVisibility(),parametersVisible:document.getElementById('hypothesisMode').closest('.hyp-control').checkVisibility(),hudClearOfDock:hud.right<dock.x,dockClearOfPanel:dock.right<panel.x,brandClearOfDock:brand.right<dock.x,cameraReserve:L.view.P,visibleThreeDSpan:innerWidth-L.view.P,panelWidth:panel.w};})()`);
  report.screenshots.wideThreeColumn = await shot('desktop-1920-three-column.png');
  await evalJS("document.getElementById('panelToggle').click()");
  await sleep(400);
  report.wideCollapsed = await evalJS(`(()=>{const r=(s)=>{const b=document.querySelector(s).getBoundingClientRect();return{x:+b.x.toFixed(1),w:+b.width.toFixed(1),right:+b.right.toFixed(1)}};return{panelOpen:document.getElementById('panel').classList.contains('open'),panelInert:document.getElementById('panel').inert,fieldDock:r('#fieldDock'),toggleText:document.getElementById('panelToggleText').textContent,cameraReserve:window.__rotorLab.view.P};})()`);
  await evalJS("document.getElementById('panelToggle').click()");
  await sleep(350);
  report.wideReopened = await evalJS("({panelOpen:document.getElementById('panel').classList.contains('open'),toggleText:document.getElementById('panelToggleText').textContent,panelInert:document.getElementById('panel').inert})");

  // v3.28 physics golden + v3.29 status/presets/experiments/snapshots/mobile workbench.
  report.ocV329 = await runOcV329Regression({ evalJS, send, waitFor, sleep, shot, url });

  report.console = { pageErrors, consoleErrors, logErrors };
  report.finishedAt = new Date().toISOString();
  // publishable report: never embed the local checkout path or absolute screenshot paths
  report.url = 'index.html';
  for (const key of Object.keys(report.screenshots)) report.screenshots[key] = path.basename(report.screenshots[key]);
  const safeReport = JSON.stringify(report, null, 2).split(ROOT).join('.').split(ROOT.replace(/\\/g, '/')).join('.');
  fs.writeFileSync(path.join(SHOTS, 'qa-report.json'), safeReport);
  console.log(safeReport);
} finally {
  try { ws?.close(); } catch (_) {}
  try { if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore' }); else chrome.kill('SIGKILL'); } catch (_) {}
  await sleep(600);
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); } catch (_) {}
}
