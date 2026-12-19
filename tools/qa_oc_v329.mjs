/** v3.28 golden + v3.29 workbench regression, executed inside the main QA browser. */
import path from 'node:path';

const GOLDEN = {
  rpm: -0.008739008650656022,
  ringRpm: [0.06071671346172447, 0.024996596242195173, 0.042907177821807044],
  heat_mJ: 43.37897431332772,
  E_mJ: -2.9790246486703924,
  residual_uJ: 0.03272717753006679,
  zeroKeep: 0.1195580767563161,
  zeroResidual_uJ: 2.0288868226425034,
  finiteRelRms: 0.0835136939935759,
  casimirF_N: 0.0013001257724477532,
  efRatio: 1.0000296941610456,
  efClosePct: 0.022490700046662405,
  disturbanceWork_mJ: 0.007391795000786999,
  disturbanceResidual_uJ: 0.03444988981885985
};
const near = (a, b, tolerance) => Number.isFinite(a) && Math.abs(a - b) <= tolerance;
function assert(condition, label, details) {
  if (!condition) throw new Error('ocV329 ' + label + ': ' + JSON.stringify(details));
}

export async function runOcV329Regression({ evalJS, send, waitFor, sleep, shot, url }) {
  const out = { pass: false, goldenVersion: '3.28.0', appVersion: '3.29.0' };
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false, screenWidth: 1440, screenHeight: 1000 });
  await send('Page.navigate', { url });
  await waitFor("!!window.__rotorLab && document.body.classList.contains('ready')", 30000);
  await sleep(500);

  const core = await evalJS(`(async()=>{
    const L=window.__rotorLab,A=L.ocAudit,W=L.workbench,res={version:L.version};
    const briefStatus=s=>({tone:s.tone,badge:s.badge,guard:s.guard,externalPower_W:s.externalPower_W,envWork_uJ:s.envWork_uJ});
    res.labStatus=briefStatus(W.status());
    document.getElementById('btnOpenWorkbench').click();
    res.openButton=document.getElementById('panel').classList.contains('open');

    W.applyPreset('coast');L.sim.playing=false;
    res.coastStatus=briefStatus(W.status());
    for(let i=0;i<12000&&!L.sim.guard;i++)L.stepPhysics(.0005);
    const t0=L.getTelemetry();
    res.baseline={rpm:t0.rpm,ringRpm:t0.ocRpm,heat_mJ:t0.heat_mJ,E_mJ:t0.E_mJ,residual_uJ:t0.residual_uJ,guard:t0.guard,t:t0.t};

    L.params.ocRotorCoulomb=.0002;L.params.ocRotorEddy=.00005;L.resetSim();
    for(let i=0;i<1000;i++)L.stepPhysics(.0005);
    const tl=L.getTelemetry();
    res.losses={heatVisc_mJ:tl.heatVisc_mJ,heatCoulomb_mJ:tl.heatCoulomb_mJ,heatEddy_mJ:tl.heatEddy_mJ,heat_mJ:tl.heat_mJ,residual_uJ:tl.residual_uJ,guard:tl.guard};

    W.applyPreset('coast');L.sim.playing=false;
    const z=A.zeroDrive();
    res.zero={rows:z.rows.length,anyAccel:z.anyAccel,maxKeepRatio:z.maxKeepRatio,maxAbsResidual_uJ:z.maxAbsResidual_uJ,guard:z.guard,verdict:z.verdict};
    const f=A.finite();res.finite={nseg:f.nseg,samples:f.samples,relRms:f.relRms,cycleWorkPoint_J:f.cycleWorkPoint_J,cycleWorkFinite_J:f.cycleWorkFinite_J};
    const c=A.casimir();res.casimir={F_N:c.F_N,U_J:c.U_J,ratio:c.ratio_U_to_KE80};

    W.applyPreset('ef-load');L.sim.playing=false;
    res.staticStatus=briefStatus(W.status());
    const e=A.efCompare();
    res.ef={rows:e.rows.length,rpmA:e.rpmA,rpmB:e.rpmB,rpmC:e.rpmC,ratioWorkB:e.ratioWorkB,workBalanced:e.workBalanced,closePct:e.closePct,bSlower:e.bSlower,guard:e.guard,maxAbsResidual_uJ:Math.max(...e.rows.map(r=>Math.abs(r.res_uJ)))};

    L.params.ocEfDistUT=5;L.params.ocEfDistHz=2;L.params.ocEfCoilMode='load';L.resetSim();
    res.envStatus=briefStatus(W.status());
    for(let i=0;i<2000;i++)L.stepPhysics(.0005);
    const te=L.getTelemetry();res.disturbance={envWork_mJ:te.efEnvWork_mJ,residual_uJ:te.residual_uJ,heatCoil_mJ:te.heatCoil_mJ,guard:te.guard};

    W.applyPreset('baseline');L.sim.playing=false;res.driveStatus=briefStatus(W.status());
    L.sim.guard=true;res.guardStatus=briefStatus(W.status());L.sim.guard=false;

    W.applyPreset('coast');L.sim.playing=false;W.clear();
    const wz=await W.run('zero',{steps:120,phases:[0,90],h:.001});
    res.workbenchZero={runs:wz.result.rows.length,anyAccel:wz.result.anyAccel,paramsDrive:wz.record.params.ocRotorDrive,storedRows:wz.record.result.rows.length,verdict:wz.result.verdict};
    W.applyPreset('ef-load');L.sim.playing=false;
    const we=await W.run('ef',{steps:180,phases:[0,90],h:.001});
    res.workbenchEf={rows:we.result.rows.length,bSlower:we.result.bSlower,workBalanced:we.result.workBalanced,paramsMode:we.record.params.ocEfCoilMode,readout:document.getElementById('ocEfCompareReadout').textContent.slice(0,180)};
    const wf=await W.run('finite');const wc=await W.run('casimir');
    W.applyPreset('losses');L.sim.playing=false;const current=W.capture();
    const cmp=W.compare(wz.record.id,current.id),report=JSON.parse(W.reportText());
    res.workbench={runs:W.runs().map(r=>({id:r.id,kind:r.kind,version:r.version})),finiteNseg:wf.result.nseg,casimirF_N:wc.result.F_N,currentId:current.id,compare:{ok:cmp.ok,paramDiffCount:cmp.parameterDiffs.length,metricDiffCount:cmp.metricDiffs.length,hasCoulomb:cmp.parameterDiffs.some(d=>d.key==='ocRotorCoulomb')},report:{schema:report.schema,version:report.version,runs:report.runs.length,note:report.note}};
    res.dom={hub:document.getElementById('experimentHub').checkVisibility(),cards:document.querySelectorAll('[data-oc-experiment]').length,status:document.getElementById('experimentStatus').checkVisibility(),runCount:document.getElementById('runCount').textContent};
    document.getElementById('experimentHub').scrollIntoView({block:'start'});
    return res;
  })()`);
  out.version = core.version;
  out.v328 = { baseline: core.baseline, losses: core.losses, zero: core.zero, finite: core.finite, casimir: core.casimir, ef: core.ef, disturbance: core.disturbance };
  out.workbench = { labStatus: core.labStatus, coastStatus: core.coastStatus, staticStatus: core.staticStatus, envStatus: core.envStatus, driveStatus: core.driveStatus, guardStatus: core.guardStatus, openButton: core.openButton, zero: core.workbenchZero, ef: core.workbenchEf, ...core.workbench, dom: core.dom };

  const b = core.baseline;
  assert(core.version === '3.29.0', 'version', core.version);
  assert(near(b.rpm, GOLDEN.rpm, 1e-9) && b.ringRpm.every((v, i) => near(v, GOLDEN.ringRpm[i], 1e-9)) && near(b.heat_mJ, GOLDEN.heat_mJ, 1e-8) && near(b.E_mJ, GOLDEN.E_mJ, 1e-8) && near(b.residual_uJ, GOLDEN.residual_uJ, 1e-6) && near(b.t, 6, 1e-9) && !b.guard, 'coast golden', b);
  const loss = core.losses;
  assert(near(loss.heatVisc_mJ + loss.heatCoulomb_mJ + loss.heatEddy_mJ, loss.heat_mJ, 1e-8) && loss.heatCoulomb_mJ > 0 && loss.heatEddy_mJ > 0 && Math.abs(loss.residual_uJ) < 5 && !loss.guard, 'loss channels', loss);
  assert(core.zero.rows === 16 && !core.zero.anyAccel && near(core.zero.maxKeepRatio, GOLDEN.zeroKeep, 1e-10) && near(core.zero.maxAbsResidual_uJ, GOLDEN.zeroResidual_uJ, 1e-6) && core.zero.maxKeepRatio < 1.02 && !core.zero.guard && core.zero.verdict.includes('全部 16 组'), 'zero-drive golden', core.zero);
  assert(core.finite.nseg === 4 && core.finite.samples === 361 && near(core.finite.relRms, GOLDEN.finiteRelRms, 1e-12) && Math.abs(core.finite.cycleWorkPoint_J) < 1e-9 && Math.abs(core.finite.cycleWorkFinite_J) < 1e-9, 'finite golden', core.finite);
  assert(near(core.casimir.F_N, GOLDEN.casimirF_N, 1e-12) && core.casimir.U_J > 0 && core.casimir.ratio > 0, 'Casimir golden', core.casimir);
  assert(core.ef.rows === 12 && core.ef.bSlower && core.ef.workBalanced && near(core.ef.ratioWorkB, GOLDEN.efRatio, 1e-9) && near(core.ef.closePct, GOLDEN.efClosePct, 1e-8) && core.ef.closePct < .1 && core.ef.maxAbsResidual_uJ < 5 && !core.ef.guard, 'OC-EF golden', core.ef);
  assert(near(core.disturbance.envWork_mJ, GOLDEN.disturbanceWork_mJ, 1e-9) && near(core.disturbance.residual_uJ, GOLDEN.disturbanceResidual_uJ, 1e-6) && core.disturbance.envWork_mJ > 0 && !core.disturbance.guard, 'W_env golden', core.disturbance);

  assert(core.labStatus.tone === 'input' && core.coastStatus.tone === 'zero' && core.staticStatus.badge.includes('闭路线圈') && core.envStatus.tone === 'input' && core.envStatus.badge === '环境时变输入' && core.driveStatus.badge === '外部驱动输入' && core.guardStatus.tone === 'guard' && core.guardStatus.guard && core.openButton, 'status semantics', out.workbench);
  const wz = core.workbenchZero, we = core.workbenchEf, wb = core.workbench;
  assert(wz.runs === 4 && !wz.anyAccel && wz.paramsDrive === 0 && wz.storedRows === 4 && wz.verdict.includes('全部 4 组') && !wz.verdict.includes('全部 16 组'), 'workbench zero', wz);
  assert(we.rows === 6 && we.bSlower && we.workBalanced && we.paramsMode === 'load' && we.readout.includes('× 2 初相位') && !we.readout.includes('× 4 初相位'), 'workbench EF', we);
  assert(wb.runs.length === 5 && wb.finiteNseg === 4 && wb.casimirF_N > 0 && wb.compare.ok && wb.compare.hasCoulomb && wb.compare.paramDiffCount >= 1 && wb.compare.metricDiffCount >= 1 && wb.report.schema === 'magnet-motor-lab/run-report/v1' && wb.report.version === '3.29.0' && wb.report.runs === 5 && wb.report.note.includes('不是装置实测'), 'snapshots/compare/report', wb);
  assert(core.dom.hub && core.dom.status && core.dom.cards === 4, 'desktop workbench DOM', core.dom);

  await sleep(250);
  out.screenshots = { desktop: path.basename(await shot('v329-qa-workbench-desktop.png')) };
  out.desktop = await evalJS(`(()=>{const r=id=>{const b=document.getElementById(id).getBoundingClientRect();return{x:b.x,y:b.y,w:b.width,h:b.height,bottom:b.bottom,right:b.right}};return{inner:[innerWidth,innerHeight],overflowX:document.documentElement.scrollWidth>innerWidth+1,status:r('experimentStatus'),hud:r('hud'),panel:r('panel'),hub:r('experimentHub')};})()`);
  assert(!out.desktop.overflowX && out.desktop.status.x >= out.desktop.hud.x && out.desktop.status.right <= out.desktop.hud.right + 1 && out.desktop.hub.right <= out.desktop.panel.right + 1, 'desktop geometry', out.desktop);

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenWidth: 390, screenHeight: 844 });
  await send('Page.navigate', { url });
  await waitFor("!!window.__rotorLab && document.body.classList.contains('ready')", 30000);
  await sleep(500);
  await evalJS("document.getElementById('panelToggle').click();document.getElementById('layoutMode').value='oc';document.getElementById('layoutMode').dispatchEvent(new Event('change',{bubbles:true}));document.getElementById('experimentHub').scrollIntoView({block:'start'});");
  await sleep(300);
  out.mobile = await evalJS(`(()=>{const r=id=>{const b=document.getElementById(id).getBoundingClientRect();return{x:b.x,y:b.y,w:b.width,h:b.height,bottom:b.bottom,right:b.right}};return{inner:[innerWidth,innerHeight],overflowX:document.documentElement.scrollWidth>innerWidth+1,statusVisible:document.getElementById('experimentStatus').checkVisibility(),hubVisible:document.getElementById('experimentHub').checkVisibility(),panelOpen:document.getElementById('panel').classList.contains('open'),panel:r('panel'),hub:r('experimentHub'),cards:document.querySelectorAll('[data-oc-experiment]').length,scrollable:document.querySelector('.panel-body').scrollHeight>document.querySelector('.panel-body').clientHeight};})()`);
  out.screenshots.mobile = path.basename(await shot('v329-qa-workbench-mobile.png'));
  assert(!out.mobile.overflowX && out.mobile.statusVisible && out.mobile.hubVisible && out.mobile.panelOpen && out.mobile.cards === 4 && out.mobile.panel.x >= 0 && out.mobile.panel.right <= 391 && out.mobile.hub.right <= out.mobile.panel.right && out.mobile.scrollable, 'mobile geometry', out.mobile);
  out.pass = true;
  return out;
}

