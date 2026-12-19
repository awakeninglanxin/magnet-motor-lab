  /* ───────────────────────────── camera / orbit ───────────────────────────── */
  const mqMobile = window.matchMedia('(max-width: 1180px)');
  const mqWide = window.matchMedia('(min-width: 1181px)'); // v3.27: desktop boots with the parameter console already open
  const view = { W: 1, H: 1, P: 0, B: 0, fullW: 1, fullH: 1, fit: 12 };
  const orbit = { yaw: -0.26, pitch: 0.12, zoom: 1, target: new THREE.Vector3(0, -0.02, 0) };
  const DEFAULT_ORBIT = { yaw: -0.26, pitch: 0.12, zoom: 1 };
  const OC_ORBIT = { yaw: -0.42, pitch: 0.62, zoom: 1.08 };

  function updateProjection() {
    const W = window.innerWidth, H = window.innerHeight;
    const dock = $('#fieldDock'), dockRect = dock.getBoundingClientRect();
    const dockVisible = !mqMobile.matches && getComputedStyle(dock).display !== 'none' && dockRect.width > 10;
    const P = dockVisible ? clamp(Math.round(W - dockRect.left + 16), 0, Math.round(W * 0.70)) : 0;
    // HUD and camera reserve exactly the real left edge of the visible right-hand column(s).
    if (dockVisible) document.documentElement.style.setProperty('--reserve-right', P + 'px');
    else document.documentElement.style.removeProperty('--reserve-right');
    const hudRect = $('#hud').getBoundingClientRect();
    const B = clamp(Math.round(H - hudRect.top + 10), 0, Math.round(H * 0.45));
    view.W = W; view.H = H; view.P = P; view.B = B;
    view.fullW = W + P; view.fullH = H + B;
    camera.aspect = view.fullW / view.fullH;
    camera.setViewOffset(view.fullW, view.fullH, P, B, W, H);
    camera.updateProjectionMatrix();
    const visW = Math.max(120, W - P), visH = Math.max(120, H - B);
    const tan = Math.tan(camera.fov * RAD * 0.5);
    const halfW = 2.66, halfH = 1.62, margin = 0.90;
    view.fit = Math.max(halfW * view.fullH / (tan * margin * visW), halfH * view.fullH / (tan * margin * visH), 1);
  }

  function updateCamera() {
    const d = view.fit * orbit.zoom;
    const cp = Math.cos(orbit.pitch), sp = Math.sin(orbit.pitch);
    camera.position.set(
      orbit.target.x + Math.sin(orbit.yaw) * cp * d,
      orbit.target.y + sp * d,
      orbit.target.z + Math.cos(orbit.yaw) * cp * d
    );
    camera.lookAt(orbit.target);
  }

  function resetOrbit() {
    const d = params.layoutMode === 'oc' ? OC_ORBIT : DEFAULT_ORBIT;
    orbit.yaw = d.yaw; orbit.pitch = d.pitch; orbit.zoom = d.zoom;
    orbit.target.set(0, params.layoutMode === 'oc' ? OC_CONST.tableCenterYWorld + 0.28 : -0.02, 0);
    updateCamera();
  }

  const drag = { active: false, id: null, x: 0, y: 0 };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    drag.active = true; drag.id = e.pointerId; drag.x = e.clientX; drag.y = e.clientY;
    canvas.classList.add('is-dragging');
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    canvas.focus({ preventScroll: true });
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag.active || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    orbit.yaw -= dx * 0.0062;
    orbit.pitch = clamp(orbit.pitch + dy * 0.0052, -0.08, 1.22);
    updateCamera();
  });
  const endDrag = (e) => {
    if (!drag.active || (e && e.pointerId !== drag.id)) return;
    drag.active = false; drag.id = null; canvas.classList.remove('is-dragging');
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('lostpointercapture', () => { drag.active = false; drag.id = null; canvas.classList.remove('is-dragging'); });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    orbit.zoom = clamp(orbit.zoom * Math.exp(e.deltaY * 0.0011), 0.04, 8);
    updateCamera();
  }, { passive: false });
  canvas.addEventListener('dblclick', () => resetOrbit());
  canvas.addEventListener('keydown', (e) => {
    let used = true;
    if (e.key === 'ArrowLeft') orbit.yaw -= 0.08;
    else if (e.key === 'ArrowRight') orbit.yaw += 0.08;
    else if (e.key === 'ArrowUp') orbit.pitch = clamp(orbit.pitch + 0.06, -0.08, 1.22);
    else if (e.key === 'ArrowDown') orbit.pitch = clamp(orbit.pitch - 0.06, -0.08, 1.22);
    else if (e.key === '+' || e.key === '=') orbit.zoom = clamp(orbit.zoom * 0.94, 0.04, 8);
    else if (e.key === '-' || e.key === '_') orbit.zoom = clamp(orbit.zoom / 0.94, 0.04, 8);
    else if (e.key === 'Home' || e.key === '0') resetOrbit();
    else used = false;
    if (used) { e.preventDefault(); updateCamera(); }
  });

  /* ───────────────────────────── UI bindings / panel ───────────────────────────── */
  const ui = {
    brandTitle: $('#brandTitle'), brandSubline: $('#brandSubline'), brandDesc: $('#brandDesc'),
    layoutMode: $('#layoutMode'), ocSummary: $('#ocSummary'), ocReadout: $('#ocReadout'), ocRotorSides: $('#ocRotorSides'), ocRotorSidesOut: $('#ocRotorSidesOut'), ocRotorInitialRpm: $('#ocRotorInitialRpm'), ocRotorInitialRpmOut: $('#ocRotorInitialRpmOut'), ocRotorDamping: $('#ocRotorDamping'), ocRotorDampingOut: $('#ocRotorDampingOut'), ocRotorDrive: $('#ocRotorDrive'), ocRotorDriveOut: $('#ocRotorDriveOut'), ocRotorPhaseDeg: $('#ocRotorPhaseDeg'), ocRotorPhaseDegOut: $('#ocRotorPhaseDegOut'), ocSlotA: $('#ocSlotA'), ocSlotB: $('#ocSlotB'), ocSlotC: $('#ocSlotC'), ocStatorHeightA: $('#ocStatorHeightA'), ocStatorHeightB: $('#ocStatorHeightB'), ocStatorHeightC: $('#ocStatorHeightC'), ocPresetCoast: $('#ocPresetCoast'), ocPresetDrive: $('#ocPresetDrive'), ocPresetKick: $('#ocPresetKick'), btnOcScan: $('#btnOcScan'), btnOcScanCsv: $('#btnOcScanCsv'), ocScanReadout: $('#ocScanReadout'),
    statorCount: $('#statorCount'), rotorCount: $('#rotorCount'), pattern: $('#pattern'),
    globalPhase: $('#globalPhase'), pairIndex: $('#pairIndex'), pairPhase: $('#pairPhase'), syncPhaseBtn: $('#syncPhaseBtn'), phase: $('#phase'),
    br: $('#br'), gap: $('#gap'), damping: $('#damping'), initialRpm: $('#initialRpm'), drive: $('#drive'), simSpeed: $('#simSpeed'),
    showArrows: $('#showArrows'), panel: $('#panel'), scrim: $('#scrim'), panelToggle: $('#panelToggle'), panelToggleText: $('#panelToggleText'),
    closePanel: $('#closePanel'), btnPlay: $('#btnPlay'), btnPlayText: $('#btnPlayText'), btnKick: $('#btnKick'),
    btnReset: $('#btnReset'), btnCameraReset: $('#btnCameraReset'), hud: $('#hud'), status: $('#statusBadge'),
    rpmRotor: $('#rpmRotor'), rotorAngle: $('#rotorAngle'), kineticEnergy: $('#kineticEnergy'), mechEnergy: $('#mechEnergy'),
    closureErr: $('#closureErr'), simClock: $('#simClock'), fpsVal: $('#fpsVal'), triVal: $('#triVal'),
    energyChart: $('#energyChart'), driveNote: $('#driveNote'), phaseHint: $('#phaseHint'),
    statorCountOut: $('#statorCountOut'), rotorCountOut: $('#rotorCountOut'), patternOut: $('#patternOut'),
    globalPhaseOut: $('#globalPhaseOut'), pairPhaseOut: $('#pairPhaseOut'), phaseSummary: $('#phaseSummary'),
    fieldCanvas: $('#fieldCanvas'), fieldBadge: $('#fieldBadge'), fieldMin: $('#fieldMin'), fieldMax: $('#fieldMax'),
    fieldSlice: $('#fieldSlice'), showField3D: $('#showField3D'), showFieldShells: $('#showFieldShells'),
    showFieldContours: $('#showFieldContours'), showFieldRotorProjection: $('#showFieldRotorProjection'), showFieldStatorProjection: $('#showFieldStatorProjection'),
    showLocalLines: $('#showLocalLines'), showGlobalLines: $('#showGlobalLines'), showFieldProbes: $('#showFieldProbes'), fieldLineFar: $('#fieldLineFar'), fieldLineColorMode: $('#fieldLineColorMode'), fieldLineLegend: $('#fieldLineLegend'), fieldLegendClosed: $('#fieldLegendClosed'), fieldLegendFar: $('#fieldLegendFar'), fieldLegendMax: $('#fieldLegendMax'), fieldLegendOther: $('#fieldLegendOther'), btnAutoFrameFieldLines: $('#btnAutoFrameFieldLines'), btnExportFieldLinesCsv: $('#btnExportFieldLinesCsv'), btnFluxAudit: $('#btnFluxAudit'), fluxTargetRadius: $('#fluxTargetRadius'), fluxTargetRadiusOut: $('#fluxTargetRadiusOut'), fluxOuterRadius: $('#fluxOuterRadius'), fluxOuterRadiusOut: $('#fluxOuterRadiusOut'), fluxAuditReadout: $('#fluxAuditReadout'),
    fieldLineDensity: $('#fieldLineDensity'), fieldLineDensityOut: $('#fieldLineDensityOut'), fieldDensityHint: $('#fieldDensityHint'), fieldProbeSpeed: $('#fieldProbeSpeed'), fieldProbeSpeedOut: $('#fieldProbeSpeedOut'),
    fieldLineMeshTelemetry: $('#fieldLineMeshTelemetry'), eggSpiralMode: $('#eggSpiralMode'), eggSpiralN: $('#eggSpiralN'), eggSpiralNOut: $('#eggSpiralNOut'), eggSpiralTotal: $('#eggSpiralTotal'), eggSpiralTotalOut: $('#eggSpiralTotalOut'), eggAngleLaw: $('#eggAngleLaw'), eggAngleLawOut: $('#eggAngleLawOut'), eggK: $('#eggK'), eggKOut: $('#eggKOut'), eggB: $('#eggB'), eggBOut: $('#eggBOut'),
    fieldEngineReadout: $('#fieldEngineReadout'),
    showEggOutline: $('#showEggOutline'), btnEggPhase: $('#btnEggPhase'), eggFitReadout: $('#eggFitReadout'),
    showTorusRef: $('#showTorusRef'), torusKnotNK: $('#torusKnotNK'), torusTwist: $('#torusTwist'), torusTwistOut: $('#torusTwistOut'), torusTopology: $('#torusTopology'), torusWidth: $('#torusWidth'), torusWidthOut: $('#torusWidthOut'), torusSeparation: $('#torusSeparation'), torusSeparationOut: $('#torusSeparationOut'), torusVerifyReadout: $('#torusVerifyReadout'), showKoilonFlow: $('#showKoilonFlow'), koilonReadout: $('#koilonReadout'), btnTorqueAudit: $('#btnTorqueAudit'), btnExportTorqueCsv: $('#btnExportTorqueCsv'), torqueAuditReadout: $('#torqueAuditReadout'),
    btnFourier: $('#btnFourier'), fourierReadout: $('#fourierReadout'), analysisNotes: $('#analysisNotes'), poincareCanvas: $('#poincareCanvas'), poincareReadout: $('#poincareReadout'), btnScanM0: $('#btnScanM0'), m0ScanReadout: $('#m0ScanReadout'), m0HeatmapCanvas: $('#m0HeatmapCanvas'), m0HeatmapReadout: $('#m0HeatmapReadout'), m0HeatmapPhase: $('#m0HeatmapPhase'), btnExportM0GridCsv: $('#btnExportM0GridCsv'), btnExportM0HeatmapPng: $('#btnExportM0HeatmapPng'), btnScanM0Extended: $('#btnScanM0Extended'), btnExportM0ExtendedGridCsv: $('#btnExportM0ExtendedGridCsv'), btnExportM0ExtendedHeatmapPng: $('#btnExportM0ExtendedHeatmapPng'), m0ExtHeatmapCanvas: $('#m0ExtHeatmapCanvas'), m0ExtHeatmapReadout: $('#m0ExtHeatmapReadout'), m0ExtScanReadout: $('#m0ExtScanReadout'), btnScanM0Boundary: $('#btnScanM0Boundary'), btnExportM0BoundaryCsv: $('#btnExportM0BoundaryCsv'), m0BoundaryReadout: $('#m0BoundaryReadout'),
    btnGapCompare: $('#btnGapCompare'), gapCompareDialog: $('#gapCompareDialog'), gapThumbImage: $('#gapThumbImage'), gapDialogImage: $('#gapDialogImage'), closeGapDialog: $('#closeGapDialog'), btnExportGapCsv: $('#btnExportGapCsv'), btnExportGif: $('#btnExportGif'), gifMode: $('#gifMode'), gifFrames: $('#gifFrames'), gifOverlay: $('#gifOverlay'),
    hypothesisMode: $('#hypothesisMode'), hypPower: $('#hypPower'), hypPowerOut: $('#hypPowerOut'), hypReadout: $('#hypReadout'), hypWorkVal: $('#hypWorkVal'),
    phaseOut: $('#phaseOut'), brOut: $('#brOut'), gapOut: $('#gapOut'), dampingOut: $('#dampingOut'),
    driveOut: $('#driveOut'), initialRpmOut: $('#initialRpmOut'), simSpeedOut: $('#simSpeedOut'),
    btnTune: $('#btnTune'), tuneStatus: $('#tuneStatus'), planBtns: $$('.plan-btn')
  };

  const PATTERN_LABEL = { 'alt-radial': '交替径向', 'alt-tangential': '交替切向', 'halbach': 'Halbach 型' };

  function paintRange(el) {
    if (!el || el.type !== 'range') return;
    const min = Number(el.min), max = Number(el.max), val = Number(el.value);
    el.style.setProperty('--p', (((val - min) / (max - min)) * 100).toFixed(2) + '%');
  }

  function setSignedText(el, value, decimals, unit) {
    const s = Number(value).toFixed(decimals);
    el.textContent = (value > 0 ? '+' : value < 0 ? '−' : '') + Math.abs(value).toFixed(decimals) + (unit || '');
  }

  function syncControlUI(resetLinked) {
    if (ui.brandTitle) {
      const isOc = params.layoutMode === 'oc';
      ui.brandTitle.textContent = isOc ? 'OC MPMM 磁轮' : '夹心磁转子';
      ui.brandSubline.textContent = isOc ? 'OC MPMM REPLICA · 水平转子 / 自由径向环' : 'SANDWICH ROTOR · 交互仿真台';
      ui.brandDesc.innerHTML = isOc ? '依据公开<b>OC MPMM复刻图纸</b>：转子躺平为<b>水平转盘'+physics.Nr+'枚D48轴向充磁圆柱</b>，圆柱横卧在正'+physics.Nr+'边形各边中点（默认8枚↔八卦盘）；红色端=N极、蓝色端=S极，N端沿切向交替。周缘13等分槽中固定3枚<b>带孔R834DIA径向/直径充磁环</b>，套在螺杆上靠孔间隙活动（无轴承），高度独立可调。这是<b>点偶极动力学类比</b>，不是原视频永续输出证明。' : '按原视频侧视图校准：<b>一只透明圆环定子</b>内嵌两层外圈磁体，<b>中间夹一枚转子</b>。同一组点偶极场既驱动力学，也画成 3D 场矢量与右侧 2D |B| 云图。';
    }
    if (ui.layoutMode) ui.layoutMode.value = params.layoutMode;
    for (const k of ['ocSlotA', 'ocSlotB', 'ocSlotC']) { const el = ui[k], out = $('#' + k + 'Out'); if (el) el.value = String(params[k]); if (out) out.textContent = '#' + String(params[k]); }
    for (const j of ['A', 'B', 'C']) { const ka = 'ocStatorHeight' + j, kr = 'ocHeight' + j; params[kr] = params[ka] - OC_CONST.rotorPlaneHeightAboveTableMm; const el = ui[ka], out = $('#' + ka + 'Out'); if (el) el.value = String(params[ka]); if (out) out.textContent = (params[ka] > 0 ? '+' : '') + params[ka] + ' mm'; }
    if (ui.ocRotorSides) { ui.ocRotorSides.value = String(params.ocRotorSides); ui.ocRotorSides.disabled = params.layoutMode !== 'oc'; ui.ocRotorSidesOut.textContent = params.ocRotorSides + ' 枚 / ' + params.ocRotorSides + ' 边'; }
    if (ui.ocRotorInitialRpm) {
      const ocDis = params.layoutMode !== 'oc';
      ui.ocRotorInitialRpm.value = String(params.ocRotorInitialRpm); ui.ocRotorInitialRpm.disabled = ocDis; ui.ocRotorInitialRpmOut.textContent = Number(params.ocRotorInitialRpm).toFixed(0) + ' rpm';
      ui.ocRotorDamping.value = String(params.ocRotorDamping * 1000); ui.ocRotorDamping.disabled = ocDis; ui.ocRotorDampingOut.textContent = (params.ocRotorDamping * 1000).toFixed(2) + ' mN·m·s/rad';
      ui.ocRotorDrive.value = String(params.ocRotorDrive * 1000); ui.ocRotorDrive.disabled = ocDis; ui.ocRotorDriveOut.textContent = (params.ocRotorDrive * 1000).toFixed(1) + ' mN·m';
      ui.ocRotorPhaseDeg.value = String(params.ocRotorPhaseDeg); ui.ocRotorPhaseDeg.disabled = ocDis; ui.ocRotorPhaseDegOut.textContent = Number(params.ocRotorPhaseDeg).toFixed(1) + '°';
    }
    for (const j of ['A', 'B', 'C']) {
      const kd = 'ocStatorDamping' + j, kr = 'ocStatorInitialRpm' + j, kp = 'ocStatorPhase' + j, ocDis = params.layoutMode !== 'oc';
      const ed = $('#' + kd), od = $('#' + kd + 'Out'); if (ed) { ed.value = String(params[kd] * 1000); ed.disabled = ocDis; od.textContent = (params[kd] * 1000).toFixed(3) + ' mN·m·s/rad'; }
      const er = $('#' + kr), or = $('#' + kr + 'Out'); if (er) { er.value = String(params[kr]); er.disabled = ocDis; or.textContent = (params[kr] > 0 ? '+' : '') + Number(params[kr]).toFixed(0) + ' rpm'; }
      const ep = $('#' + kp), op = $('#' + kp + 'Out'); if (ep) { ep.value = String(params[kp]); ep.disabled = ocDis; op.textContent = Number(params[kp]).toFixed(0) + '°'; }
    }
    for (const k of ['ocSlotA', 'ocSlotB', 'ocSlotC', 'ocStatorHeightA', 'ocStatorHeightB', 'ocStatorHeightC']) { const el = ui[k]; if (el) el.disabled = params.layoutMode !== 'oc'; }
    if (ui.ocSummary) ui.ocSummary.textContent = params.layoutMode === 'oc' ? '当前 OC MPMM：水平转子' + physics.Nr + '枚D48轴向圆柱横卧在正' + physics.Nr + '边形各边槽中点（N端交替切向）；13均分槽位中每层3枚R834DIA径向环靠螺杆孔间隙滑动/转动；离台面高度 A/B/C=' + [params.ocStatorHeightA, params.ocStatorHeightB, params.ocStatorHeightC].join('/') + ' mm（初始默认12/22/32，可调6–120）。' : '当前：单圆环定子两层·中央夹心转子（v3.14原布局）。';
    const phases = params.pairPhasesDeg;
    if (ui.pairIndex.options.length !== params.statorCount) {
      ui.pairIndex.innerHTML = Array.from({ length: params.statorCount }, (_, i) => `<option value="${i}">第 ${i + 1} 对</option>`).join('');
    }
    if (params.pairIndex >= params.statorCount) params.pairIndex = 0;
    ui.pairIndex.value = String(params.pairIndex);
    const curPhase = phases[params.pairIndex] ?? 180;
    const uniform = phases.every((v) => Math.abs(v - phases[0]) < 1e-6);
    let summaryText;
    if (uniform) {
      const label = Math.abs(phases[0] - 180) < 1e-6 ? '反相' : (Math.abs(phases[0]) < 1e-6 || Math.abs(phases[0] - 360) < 1e-6) ? '同相' : '斜相';
      summaryText = `当前：${params.statorCount} 对全部 ${phases[0]}° ${label}。`;
    } else {
      const counts = new Map();
      for (const v of phases) counts.set(v, (counts.get(v) || 0) + 1);
      summaryText = '当前混合：' + [...counts.entries()].map(([v, n]) => `${n} 对 ${v}°`).join(' · ') + '。';
    }
    ui.phaseSummary.textContent = summaryText;
    ui.statorCountOut.textContent = params.statorCount + ' 枚';
    ui.rotorCountOut.textContent = params.rotorCount + ' 枚';
    ui.patternOut.textContent = PATTERN_LABEL[params.pattern] || params.pattern;
    ui.globalPhaseOut.textContent = params.globalPhaseDeg.toFixed(0) + '° · ' + (uniform ? '全部一致' : '已单独调整');
    ui.pairPhaseOut.textContent = curPhase.toFixed(0) + '°';
    ui.pairPhase.value = curPhase;
    ui.phaseOut.textContent = params.phaseDeg.toFixed(1) + '°';
    ui.brOut.textContent = params.br.toFixed(2) + ' T';
    ui.gapOut.textContent = params.gapMm + ' mm';
    ui.dampingOut.textContent = (params.damping * 1000).toFixed(1) + ' mN·m·s/rad';
    ui.initialRpmOut.textContent = params.initialRpm.toFixed(1) + ' rpm';
    ui.hypPowerOut.textContent = (params.hypPower * 1000).toFixed(0) + ' mW';
    ui.driveOut.textContent = (params.drive * 1000 >= 0 ? '+' : '−') + Math.abs(params.drive * 1000).toFixed(0) + ' mN·m';
    ui.simSpeedOut.textContent = '×' + params.simSpeed.toFixed(2);
    ui.phaseHint.textContent = '相对两层外圈的零相位。半齿距参考 = 180°/N转子 = ' + (180 / params.rotorCount).toFixed(1) + '°；不是视频实测值。';
    if (resetLinked) {
      ui.statorCount.value = params.statorCount; ui.rotorCount.value = params.rotorCount; ui.pattern.value = params.pattern;
      ui.globalPhase.value = params.globalPhaseDeg;
      ui.phase.value = params.phaseDeg; ui.br.value = params.br; ui.gap.value = params.gapMm;
      ui.damping.value = params.damping * 1000; ui.initialRpm.value = params.initialRpm; ui.drive.value = params.drive * 1000; ui.simSpeed.value = params.simSpeed;
      ui.hypPower.value = params.hypPower * 1000; ui.hypothesisMode.checked = params.hypothesisMode;
    }
    for (const el of [ui.statorCount, ui.rotorCount, ui.phase, ui.br, ui.gap, ui.damping, ui.initialRpm, ui.drive, ui.simSpeed, ui.globalPhase, ui.pairPhase, ui.hypPower, ui.fieldLineDensity, ui.fieldProbeSpeed, ui.fluxTargetRadius, ui.fluxOuterRadius]) paintRange(el);
    ui.showArrows.checked = params.showArrows;
    ui.fieldSlice.value = params.fieldSlice;
    ui.showField3D.checked = params.showField3D;
    ui.showFieldShells.checked = params.showFieldShells;
    ui.showFieldContours.checked = params.showFieldContours;
    ui.showFieldRotorProjection.checked = params.showFieldRotorProjection;
    ui.showFieldStatorProjection.checked = params.showFieldStatorProjection;
    ui.showLocalLines.checked = params.showLocalLines;
    ui.showGlobalLines.checked = params.showGlobalLines; ui.fieldLineFar.checked = params.fieldLineFar;
    ui.showFieldProbes.checked = params.showFieldProbes;
    ui.fieldLineColorMode.value = params.fieldLineColorMode;
    ui.fluxTargetRadius.value = String(params.fluxTargetRadius); ui.fluxTargetRadiusOut.textContent = Number(params.fluxTargetRadius).toFixed(3);
    ui.fluxOuterRadius.value = String(params.fluxOuterRadius); ui.fluxOuterRadiusOut.textContent = Number(params.fluxOuterRadius).toFixed(2);
    ui.fieldLineDensity.value = params.fieldLineDensity;
    ui.fieldLineDensityOut.textContent = Number(params.fieldLineDensity).toFixed(2) + '×';
    const highDensity = params.fieldLineDensity > 1.5;
    ui.fieldDensityHint.classList.toggle('is-high', highDensity);
    ui.fieldDensityHint.textContent = highDensity
      ? '高密度模式：' + Number(params.fieldLineDensity).toFixed(2) + '×（>1.5×），探针自动封顶64；低性能设备可直接关闭“磁探针”。'
      : '常规模式：' + Number(params.fieldLineDensity).toFixed(2) + '×，探针随密度线性增加（≤60）；>1.5×自动进入省流封顶。';
    ui.fieldProbeSpeed.value = params.fieldProbeSpeed;
    ui.fieldProbeSpeedOut.textContent = Number(params.fieldProbeSpeed).toFixed(1) + '×';
    ui.showEggOutline.checked = params.showEggOutline;
    ui.eggSpiralMode.value = params.eggSpiralMode;
    ui.eggSpiralN.value = params.eggSpiralN; ui.eggSpiralNOut.textContent = String(params.eggSpiralN);
    ui.eggSpiralTotal.value = params.eggSpiralTotalDeg; ui.eggSpiralTotalOut.textContent = String(params.eggSpiralTotalDeg) + '°';
    ui.eggAngleLaw.value = params.eggAngleLaw;
    ui.eggK.value = params.eggK; ui.eggKOut.textContent = Number(params.eggK).toFixed(3);
    ui.eggB.value = params.eggB; ui.eggBOut.textContent = Number(params.eggB).toFixed(3);
    const esNow = getEggSpiral();
    ui.eggSpiralTotal.disabled = esNow.angleLaw === 'golden';
    ui.eggSpiralTotalOut.textContent = esNow.angleLaw === 'golden' ? 'Σ' + esNow.totalUsedDeg.toFixed(1) + '°' : params.eggSpiralTotalDeg + '°';
    if (esNow.angleLaw === 'golden') {
      const lastStep = esNow.meta[Math.max(0, esNow.N - 2)].spiralDeg;
      ui.eggAngleLawOut.textContent = '转角律：Fibonacci黄金角数列 d_n=360°·F_n/F_{n+2} → d1=' + esNow.meta[0].spiralDeg.toFixed(1) + '° … d' + Math.max(1, esNow.N - 1) + '=' + lastStep.toFixed(3) + '° → 极限 ' + EGG_GOLDEN_ANGLE_DEG.toFixed(3) + '°；累计 ' + esNow.totalUsedDeg.toFixed(1) + '°';
    } else ui.eggAngleLawOut.textContent = '转角律：均匀总转角，每层步长 ' + (esNow.N > 1 ? params.eggSpiralTotalDeg / (esNow.N - 1) : 0).toFixed(3) + '°（总' + params.eggSpiralTotalDeg + '°）';
    const fitNow = currentEggFitInfo();
    ui.eggFitReadout.textContent = (fitNow ? (fitNow.statorCount === 8 && fitNow.rotorCount === 8 ? '' : '[' + fitNow.statorCount + '/' + fitNow.rotorCount + '反演] ') + 'θ0 ' + params.phaseDeg + '° · B₀1.0mT · RMS ' + (fitNow.rmsRel * 100).toFixed(2) + '% · ' : 'θ0 ' + params.phaseDeg + '° · B₀1.0mT · 当前相位尚未按此结构反演 · ') + eggSpiralModeLabel(params.eggSpiralMode) + (esNow.manual ? ' k=' + esNow.manual.k.toFixed(3) + ' b=' + esNow.manual.b.toFixed(3) : '') + ' ' + params.eggSpiralN + '层/' + (esNow.angleLaw === 'golden' ? 'Σ' + esNow.totalUsedDeg.toFixed(1) + '°' : params.eggSpiralTotalDeg + '°') + (esNow.angleLaw === 'golden' ? ' 黄金角数列' : '') + (esNow.manual && esNow.manual.clamped ? ' · k已夹到' + esNow.manual.k.toFixed(3) : '');
    ui.showTorusRef.checked = params.showTorusRef;
    ui.torusKnotNK.value = params.torusKnotNK; ui.torusKnotNK.disabled = params.torusTopology === 'mirror'; ui.torusKnotNK.parentElement.style.display = params.torusTopology === 'mirror' ? 'none' : '';
    ui.torusTopology.value = params.torusTopology; ui.torusWidth.value = String(params.torusWidth); ui.torusWidthOut.textContent = Number(params.torusWidth).toFixed(2);
    ui.torusTwist.value = params.torusTwist; ui.torusTwistOut.textContent = String(params.torusTwist);
    ui.showKoilonFlow.checked = params.showKoilonFlow;
    for (const k of ['koilonR', 'koilonZ', 'koilonSkew', 'koilonKnifeEps', 'koilonKnifeN', 'koilonM1', 'koilonSwirl', 'koilonPhase']) { const el = $('#' + k), out = $('#' + k + 'Out'); if (el) el.value = String(params[k]); if (out) out.textContent = k === 'koilonKnifeN' ? String(Math.round(params[k])) : Number(params[k]).toFixed(2); }
    // v3.17: d is not a free parameter. It is the center-to-center distance of the two outer magnet layers, Δx/100 world.
    params.torusSeparation = params.gapMm / 100;
    ui.torusSeparation.value = String(params.torusSeparation); ui.torusSeparationOut.textContent = Number(params.torusSeparation).toFixed(3);
    const ocTorusLabel = params.layoutMode === 'oc';
    if ($('#torusSeparationLabel')) $('#torusSeparationLabel').textContent = ocTorusLabel ? '上下中心间距 d（自动=Δx）' : '左右中心距 d（自动=Δx）';
    if ($('#torusModeNote')) $('#torusModeNote').textContent = ocTorusLabel ? 'OC双镜像：上/下各一条绕轴圆环带，关于转子磁铁水平中间面镜像；h奇数=每条Möbius。d由Δx自动计算，上中心y=转子面+d/2、下中心y=转子面−d/2。' : '双镜像：左右各一条绕轴圆环带；h奇数=每条Möbius，镜像手性相反。d不是独立滑杆：由Δx自动计算，左中心x=−d/2、右x=+d/2。';
    syncFieldSliceControl();
    syncOcAuditUI();
    updateDriveNote();
    updateHypReadout();
  }

  function updateDriveNote() {
    let text, warn = false;
    const allAnti = params.pairPhasesDeg.every((v) => Math.abs(v - 180) < 1e-6);
    const allSame = params.pairPhasesDeg.every((v) => Math.abs(v) < 1e-6 || Math.abs(v - 360) < 1e-6);
    const hypActive = params.hypothesisMode && sim.hypPowerW > 1e-9;
    if (hypActive) {
      text = '<b>假说自激 ON · 结构/速度耦合动态基准模型</b>：P₀*= ' + (params.hypPower * 1000).toFixed(0) + ' mW（ω_ref=22.240186rpm标定）→ G结构 ' + sim.hypG.toFixed(3) + ' × S速度 ' + sim.hypSpeedFactor.toFixed(3) + ' → P₀,eff=P隐=' + (sim.hypPowerW * 1000).toFixed(1) + ' mW（人为假设）。S速度=(1+3(ω/ω_ref)²)/(2(1+(ω/ω_ref)²))，值域½–3/2；τ隐=P隐(ω+0.1)/((ω+0.1)²+0.1²)。这不是已验证的多维物理，也不从 Kryon 文本推导。其功单独记 W隐；关掉后回标准守恒模型。';
      warn = true;
    } else if (params.drive === 0 && params.damping === 0) {
      text = '<b>无耗散 c=0、无外驱 τ=0</b>：机械能守恒。初始拨动动能超过全部磁势垒时可持续转动（速度随势能起伏）；它靠理想零摩擦与一次性初动能，不会对外输出净能量。';
    } else if (params.drive === 0) {
      if (allAnti) text = '<b>全部配对 180° 反相（原视频）</b>：成对磁体磁矩反向，严格对称的点偶极在中面逐项相消，净磁力矩 ≈ 0。无外能不拨动就静止；拨动后只按粘滞阻尼衰减。';
      else if (allSame) text = '<b>全部配对 0° 同相（对照）</b>：有齿槽势能井（峰值约 126.7 mN·m）；初始势能最终变成热，中心转子停在井底。不会永动。';
      else text = '<b>配对相位已改动</b>：不再是全 180° 的对称抵消。磁势能面、净转矩与势能井会随统一/单对相位改变；完整能量账本仍守恒，无外能只会把初始势能变为热。';
    } else if (params.damping === 0) {
      text = '<b>阻尼 = 0 且驱动 ≠ 0</b>：外功持续注入，能量无界增长；触达数值保护限速会停机。这不是永动。';
      warn = true;
    } else {
      text = '<b>外部驱动 ' + (params.drive * 1000 > 0 ? '+' : '−') + Math.abs(params.drive * 1000).toFixed(0) + ' mN·m</b>：能量来自外部输入；驱动功变为热耗与动能，输出不会超过输入。';
      if (allAnti) text += ' 当前全部 180° 反相下净磁力矩 ≈ 0，外驱只用来克服阻尼。';
    }
    ui.driveNote.innerHTML = text;
    ui.driveNote.classList.toggle('is-warn', warn);
  }

  function syncPlayButton() {
    if (sim.playing) {
      ui.btnPlayText.textContent = '暂停'; ui.btnPlay.querySelector('.ico').textContent = 'Ⅱ'; ui.btnPlay.classList.remove('is-paused');
    } else {
      ui.btnPlayText.textContent = sim.guard ? '已限速' : '继续'; ui.btnPlay.querySelector('.ico').textContent = sim.guard ? '!' : '▶'; ui.btnPlay.classList.toggle('is-paused', !sim.guard);
    }
    ui.btnPlay.setAttribute('aria-pressed', String(!sim.playing));
  }

  // Structural / initial-condition changes reset the initial state.
  function configurePhysicsAndReset() {
    const wasGuard = sim.guard;
    physics.configure(params);
    resetSim();
    if (wasGuard) sim.playing = true;
    syncPlayButton();
  }

  // v3.10: inverse-design target. Boundary is the |B|=1.0mT contour at the midplane.
  // The original 8/8/alt-radial, Br1.3T, gap28mm, theta0=22.5deg solution stays the documented fast path.
  // Other current geometries are solved in-place for their independent pair phases; counts/Br/gap/theta0 are never overwritten.
  const EGG_FIT = (() => {
    const pts = EGG_GOLDEN.outlineZY;
    let A2 = 0, cx = 0, cy = 0;
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], cr = a[0] * b[1] - b[0] * a[1]; A2 += cr; cx += (a[0] + b[0]) * cr; cy += (a[1] + b[1]) * cr; }
    cx /= 3 * A2; cy /= 3 * A2;
    const goldR = (beta) => {
      const dx = Math.cos(beta), dy = Math.sin(beta); let best = Infinity;
      for (let i = 0; i < pts.length; i++) {
        const ax = pts[i][0] - cx, ay = pts[i][1] - cy, bx = pts[(i + 1) % pts.length][0] - cx, by = pts[(i + 1) % pts.length][1] - cy, ex = bx - ax, ey = by - ay, den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-14) continue; const tt = (ax * ey - ay * ex) / den, ss = (ax * dy - ay * dx) / den;
        if (tt > 0 && ss >= -1e-10 && ss <= 1 + 1e-10 && tt < best) best = tt;
      }
      return best;
    };
    const MT = 1440, RT = new Float64Array(MT);
    for (let i = 0; i < MT; i++) RT[i] = goldR(i * TAU / MT);
    const rg = (beta) => { let a = ((beta % TAU) + TAU) % TAU; const x = a * MT / TAU, i0 = Math.floor(x) % MT, f = x - Math.floor(x); return RT[i0] * (1 - f) + RT[(i0 + 1) % MT] * f; };
    const N = 120, BET = new Float64Array(N), CB = new Float64Array(N), SB = new Float64Array(N);
    for (let k = 0; k < N; k++) { BET[k] = k * TAU / N; CB[k] = Math.cos(BET[k]); SB[k] = Math.sin(BET[k]); }
    return { N, BET, CB, SB, rg, centroid: [cx, cy] };
  })();

  // Fast standalone evaluator for phase candidates. It copies the current geometry once and never mutates UI/shared physics while optimizing.
  function makeEggFitEvaluator(base) {
    const ns = base.statorCount, zero = Object.assign({}, base, { pairPhasesDeg: new Array(ns).fill(0) });
    let PX, PY, PZ, LMY, LMZ, RMY, RMZ, RY, RZ, RMMY, RMMZ, nr;
    try {
      physics.configure(zero, true); const theta = base.phaseDeg * RAD; physics.prepareField(theta);
      const st = physics.stator, rot = physics._fieldRotor;
      PX = new Float64Array(2 * ns); PY = new Float64Array(2 * ns); PZ = new Float64Array(2 * ns); LMY = new Float64Array(ns); LMZ = new Float64Array(ns); RMY = new Float64Array(ns); RMZ = new Float64Array(ns);
      for (let j = 0; j < ns; j++) { const a = st[j], b = st[ns + j]; PX[j] = a.x; PY[j] = a.y; PZ[j] = a.z; LMY[j] = a.my; LMZ[j] = a.mz; PX[ns + j] = b.x; PY[ns + j] = b.y; PZ[ns + j] = b.z; RMY[j] = b.my; RMZ[j] = b.mz; }
      nr = base.rotorCount; RY = new Float64Array(nr); RZ = new Float64Array(nr); RMMY = new Float64Array(nr); RMMZ = new Float64Array(nr);
      for (let i = 0; i < nr; i++) { RY[i] = rot[i].y; RZ[i] = rot[i].z; RMMY[i] = rot[i].my; RMMZ[i] = rot[i].mz; }
    } finally { physics.configure(params, true); physics.prepareField(sim.theta); }
    const soft2 = 0.014 * 0.014, K = 1e-7, X0 = 0;
    function makeMag(phases) {
      const RYc = new Float64Array(ns), RZc = new Float64Array(ns);
      for (let j = 0; j < ns; j++) { const a = phases[j] * RAD, cp = Math.cos(a), sp = Math.sin(a); RYc[j] = RMY[j] * cp - RMZ[j] * sp; RZc[j] = RMY[j] * sp + RMZ[j] * cp; }
      return function (y, z) {
        let bx = 0, by = 0, bz = 0;
        for (let i = 0; i < 2 * ns; i++) {
          const rx = X0 - PX[i], ry = y - PY[i], rz = z - PZ[i], r2 = rx * rx + ry * ry + rz * rz + soft2, invr = 1 / Math.sqrt(r2), invr3 = invr / r2, j = i >= ns ? i - ns : i, my = i >= ns ? RYc[j] : LMY[j], mz = i >= ns ? RZc[j] : LMZ[j], mr = my * ry + mz * rz, f = K * invr3;
          bx += f * (3 * mr * rx / r2); by += f * (3 * mr * ry / r2 - my); bz += f * (3 * mr * rz / r2 - mz);
        }
        for (let i = 0; i < nr; i++) {
          const rx = X0, ry = y - RY[i], rz = z - RZ[i], r2 = rx * rx + ry * ry + rz * rz + soft2, invr = 1 / Math.sqrt(r2), invr3 = invr / r2, my = RMMY[i], mz = RMMZ[i], mr = my * ry + mz * rz, f = K * invr3;
          bx += f * (3 * mr * rx / r2); by += f * (3 * mr * ry / r2 - my); bz += f * (3 * mr * rz / r2 - mz);
        }
        return bx * bx + by * by + bz * bz;
      };
    }
    function fitR(r, stride = 1) {
      const N = EGG_FIT.N, n = Math.floor(N / stride), BET = EGG_FIT.BET, rg = EGG_FIT.rg;
      let sr = 0, srr = 0; for (let k = 0; k < n; k++) { sr += r[k]; srr += r[k] * r[k]; }
      const ssg = (g) => { let dot = 0, nn = 0; for (let k = 0; k < n; k++) { const q = rg(BET[k * stride] - g); dot += r[k] * q; nn += q * q; } return srr - dot * dot / nn; };
      let best = Infinity, bg = 0; const step = TAU / 720;
      for (let gi = 0; gi < 720; gi++) { const g = gi * step, w = ssg(g); if (w < best) { best = w; bg = g; } }
      let lo = bg - step, hi = bg + step; const gr = (Math.sqrt(5) - 1) / 2;
      for (let it = 0; it < 28; it++) { const m1 = hi - gr * (hi - lo), m2 = lo + gr * (hi - lo); if (ssg(m1) < ssg(m2)) hi = m2; else lo = m1; }
      const gamma = (lo + hi) / 2; let dot = 0, nn = 0; for (let k = 0; k < n; k++) { const q = rg(BET[k * stride] - gamma); dot += r[k] * q; nn += q * q; }
      const scale = dot / nn, mean = sr / n; let maxAbs = 0, ss = 0; for (let k = 0; k < n; k++) { const e = r[k] - scale * rg(BET[k * stride] - gamma); ss += e * e; maxAbs = Math.max(maxAbs, Math.abs(e)); }
      return { rmsRel: Math.sqrt(ss / n) / mean, maxAbsRel: maxAbs / mean, gammaRad: gamma, gammaDeg: gamma / RAD, scaleWorld: scale, meanR: mean };
    }
    const RMAX = 0.8, NRAD = 32, B02 = 0.001 * 0.001, BIS = 16;
    function evaluate(phases, stride = 1) {
      const N = EGG_FIT.N, n = Math.floor(N / stride), BET = EGG_FIT.BET, CB = EGG_FIT.CB, SB = EGG_FIT.SB, mag2 = makeMag(phases), out = new Float64Array(n);
      let invalid = 0, centerMag = Math.sqrt(mag2(0, 0)) * 1000;
      for (let k = 0; k < n; k++) {
        const cb = CB[k * stride], sb = SB[k * stride]; let prev = mag2(0, 0) - B02, rr = 0, found = false;
        if (!(prev < 0)) { invalid++; continue; }
        for (let i = 1; i <= NRAD; i++) {
          rr = RMAX * i / NRAD; const cur = mag2(rr * cb * 0.1, rr * sb * 0.1) - B02;
          if (cur >= 0) { let lo = RMAX * (i - 1) / NRAD, hi = rr; for (let j = 0; j < BIS; j++) { const mid = 0.5 * (lo + hi); if (mag2(mid * cb * 0.1, mid * sb * 0.1) - B02 < 0) lo = mid; else hi = mid; } out[k] = 0.5 * (lo + hi); found = true; break; }
          prev = cur;
        }
        if (!found) invalid++;
      }
      if (invalid) return { invalid, badRMS: 1 + invalid / n, centerMag };
      return Object.assign({ invalid: 0, r: out, centerMag }, fitR(out, stride));
    }
    return { evaluate };
  }

  function eggFitGuard(p) { return [p.statorCount, p.rotorCount, p.pattern, (+p.br).toFixed(6), (+p.gapMm).toFixed(6), (+p.phaseDeg).toFixed(6)].join('|'); }
  function sameEggPhases(a, b) { return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-6); }
  let lastEggFit = null, eggFitSolving = false, eggFitToken = 0;
  function currentEggFitInfo() { return lastEggFit && lastEggFit.key === eggFitGuard(params) && sameEggPhases(params.pairPhasesDeg, lastEggFit.phasesDeg) ? lastEggFit : null; }
  function eggBaselineMatches(p) { return p.statorCount === 8 && p.rotorCount === 8 && p.pattern === 'alt-radial' && Math.abs(p.br - 1.3) < 1e-9 && Math.abs(p.gapMm - 28) < 1e-9 && Math.abs(p.phaseDeg - 22.5) < 1e-9; }
  function eggMulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function eggInitDE(base, ev, opt = {}) {
    const D = base.statorCount, seed = opt.seed ?? 0xDECAF123, rng = eggMulberry32(seed), NP = opt.pop ?? 64, LO = opt.lo ?? 0, HI = opt.hi ?? 360, stride = opt.stride ?? 2;
    const x = [], score = [], res = [];
    const evalOne = (v) => { const r = ev.evaluate(v, stride); return [r.invalid ? 1 + r.invalid / (EGG_FIT.N / stride) : r.rmsRel, r]; };
    for (let i = 0; i < NP; i++) {
      let v;
      if (i === 0) v = Array(D).fill(180);
      else if (i === 1) v = Array.from({ length: D }, (_, j) => 180 + 25 * Math.sin((j + 1) * 2.399963));
      else v = Array.from({ length: D }, () => LO + (HI - LO) * rng());
      x.push(v); const [z, r] = evalOne(v); score.push(z); res.push(r);
    }
    return { base, D, rng, NP, LO, HI, F: opt.F ?? 0.68, CR: opt.CR ?? 0.9, stride, x, score, res, gen: 0, evals: NP, started: performance.now() };
  }
  function eggDESummary(st) { let bi = 0; for (let i = 1; i < st.NP; i++) if (st.score[i] < st.score[bi]) bi = i; const r = st.res[bi]; return { gen: st.gen, evals: st.evals, ms: Math.round(performance.now() - st.started), best: st.score[bi], x: st.x[bi].slice(), invalid: r.invalid, gammaDeg: r.gammaDeg, scale: r.scaleWorld, meanR: r.meanR }; }
  function eggStepDE(st, gens = 1) {
    for (let gg = 0; gg < gens; gg++) {
      for (let i = 0; i < st.NP; i++) {
        let r1, r2, r3; do { r1 = Math.floor(st.rng() * st.NP); } while (r1 === i); do { r2 = Math.floor(st.rng() * st.NP); } while (r2 === i || r2 === r1); do { r3 = Math.floor(st.rng() * st.NP); } while (r3 === i || r3 === r1 || r3 === r2);
        const jr = Math.floor(st.rng() * st.D), v = new Array(st.D);
        for (let j = 0; j < st.D; j++) { if (st.rng() < st.CR || j === jr) { let z = st.x[r1][j] + st.F * (st.x[r2][j] - st.x[r3][j]); if (z < st.LO) z = st.LO + (st.LO - z); if (z > st.HI) z = st.HI - (z - st.HI); v[j] = Math.max(st.LO, Math.min(st.HI, z)); } else v[j] = st.x[i][j]; }
        const r = st.baseEvaluator.evaluate(v, st.stride); st.evals++; const sc = r.invalid ? 1 + r.invalid / (EGG_FIT.N / st.stride) : r.rmsRel;
        if (sc <= st.score[i]) { st.x[i] = v; st.score[i] = sc; st.res[i] = r; }
      }
      st.gen++;
    }
    return eggDESummary(st);
  }
  async function solveEggPhasesForCurrent(base, ev, progress, cancelled) {
    const st = eggInitDE(base, ev, { pop: 64, seed: 0xDECAF123, stride: 2, lo: 0, hi: 360 }); st.baseEvaluator = ev;
    const yieldUI = () => new Promise((resolve) => setTimeout(resolve, 0));
    let summary = eggDESummary(st), bestSeen = summary.best, lastImproveGen = 0;
    for (let gen = 0; gen < 400; gen++) {
      summary = eggStepDE(st, 1);
      if (summary.best < bestSeen - 1e-9) { bestSeen = summary.best; lastImproveGen = gen + 1; }
      if ((gen + 1) % 10 === 0) progress('差分进化 ' + (gen + 1) + '/400 · 当前最优RMS ' + (summary.best * 100).toFixed(2) + '%');
      if ((gen + 1) % 2 === 0) { await yieldUI(); if (cancelled()) return null; }
      // On the 10/12 basin the useful champion appears well before generation 400; stop once it is decisively found or stagnation is clear.
      if (summary.best < 0.085 || ((gen + 1) >= 100 && (gen + 1) - lastImproveGen >= 120)) break;
    }
    const deBest = eggDESummary(st);
    let best = { x: deBest.x.slice(), score: ev.evaluate(deBest.x, 1).rmsRel };
    // Deterministic coordinate pattern search from the DE champion. stride=3 during search, full 120-ray audit at the end.
    for (const step of [8, 4, 2, 1, 0.5, 0.25, 0.1, 0.04]) {
      for (let sweep = 0; sweep < 200; sweep++) {
        let changed = false;
        for (let j = 0; j < st.D; j++) for (const dir of [-1, 1]) {
          const v = best.x.slice(); v[j] = (v[j] + dir * step + 720) % 360;
          const r = ev.evaluate(v, 3); st.evals++;
          if (r.invalid === 0 && r.rmsRel < best.score - 1e-8) { best.x = v; best.score = r.rmsRel; changed = true; break; }
        }
        if (!changed) break;
        if (sweep % 10 === 9) { await yieldUI(); if (cancelled()) return null; }
      }
      progress('坐标精修 step ' + step + '° · 当前RMS ' + (best.score * 100).toFixed(2) + '%');
      await yieldUI(); if (cancelled()) return null;
    }
    const full = ev.evaluate(best.x, 1); st.evals++;
    if (!full || full.invalid || !Number.isFinite(full.rmsRel)) return null;
    return { phasesDeg: best.x.slice(), rmsRel: full.rmsRel, maxAbsRel: full.maxAbsRel, gammaDeg: full.gammaDeg, scaleWorld: full.scaleWorld, meanR: full.meanR, centerMag_mT: full.centerMag, deBestRms: deBest.best, deBest: deBest.x, generations: st.gen, pop: st.NP, stride: st.stride, seed: '0xDECAF123', evals: st.evals, elapsedMs: +(performance.now() - st.started).toFixed(1) };
  }

  async function applyEggPhasePreset() {
    if (eggFitSolving) { setTuneStatus('当前蛋形反演仍在计算；完成后会保留你设置的磁体数、Δx、Br与θ0。', 'is-warn'); return; }
    // Exact documented 8/8 certificate remains an instant fast path.
    if (eggBaselineMatches(params)) {
      params.globalPhaseDeg = 180; params.pairPhasesDeg = EGG_GOLDEN.phasesDeg.slice(); params.pairIndex = 0;
      params.fieldSlice = 'mid'; params.showEggOutline = true;
      lastEggFit = { key: eggFitGuard(params), statorCount: 8, rotorCount: 8, phasesDeg: EGG_GOLDEN.phasesDeg.slice(), rmsRel: EGG_GOLDEN.rmsRel, maxAbsRel: 0.014, gammaDeg: EGG_GOLDEN.gammaRad / RAD, scaleWorld: EGG_GOLDEN.scaleM * 10, source: 'documented 8/8 golden egg inverse solution (v2.9)' };
      syncControlUI(true); rebuildMagnets(); applyGapPositions();
      physics.configure(params); resetSim(); sim.playing = false; syncPlayButton();
      updateFieldVisuals(true); lastHudDraw = -1e9;
      setTuneStatus('黄金极限蛋调相已应用：8对相位 ' + EGG_GOLDEN.phasesDeg.map((v) => v.toFixed(1) + '°').join(' / ') + '；保持8/8、alt-radial、Br1.30T、Δx28mm、θ0=22.5°、中面切面，已暂停。金色蛋螺旋' + params.eggSpiralN + '层/' + (params.eggAngleLaw === 'golden' ? 'Fibonacci黄金角数列Σ' + getEggSpiral().totalUsedDeg.toFixed(1) + '°' : '总转角' + params.eggSpiralTotalDeg + '°') + '（' + eggSpiralModeLabel(params.eggSpiralMode) + '；RMS径向残差0.535%）。', 'is-good');
      return;
    }
    const guard = eggFitGuard(params), token = ++eggFitToken, btn = ui.btnEggPhase;
    const base = Object.assign({}, params, { pairPhasesDeg: params.pairPhasesDeg.slice() });
    eggFitSolving = true; btn.disabled = true; btn.textContent = '反演中…';
    setTuneStatus('按当前设置反演：定子每层 ' + params.statorCount + ' 枚 × 转子 ' + params.rotorCount + ' 枚，' + params.pattern + '，Br ' + params.br + 'T，Δx ' + params.gapMm + 'mm，θ0 ' + params.phaseDeg + '°。不预设8/8解，不改变这些设置。', '');
    const cancelled = () => token !== eggFitToken || eggFitGuard(params) !== guard;
    try {
      await new Promise((resolve) => setTimeout(resolve, 30));
      if (cancelled()) return;
      const ev = makeEggFitEvaluator(base);
      const progress = (text) => { if (!cancelled()) setTuneStatus('按当前 ' + base.statorCount + '/' + base.rotorCount + ' 反演：' + text + '（保持当前计数/Δx/Br/θ0）', ''); };
      const fit = await solveEggPhasesForCurrent(base, ev, progress, cancelled);
      if (!fit || cancelled()) { if (!cancelled()) setTuneStatus('这次反演未得到有效的闭合1mT边界；相位未改动。可尝试增大Δx或检查相位/结构。', 'is-warn'); return; }
      lastEggFit = Object.assign({ key: guard, statorCount: base.statorCount, rotorCount: base.rotorCount, pattern: base.pattern, br_T: base.br, gapMm: base.gapMm, theta0Deg: base.phaseDeg, source: 'v3.10 in-browser differential evolution + deterministic coordinate pattern search' }, fit);
      params.pairPhasesDeg = fit.phasesDeg.slice(); params.pairIndex = 0; params.fieldSlice = 'mid'; params.showEggOutline = true;
      syncControlUI(true); rebuildMagnets(); applyGapPositions();
      physics.configure(params); resetSim(); sim.playing = false; syncPlayButton();
      updateFieldVisuals(true); lastHudDraw = -1e9;
      setTuneStatus('已按你当前设置求解：定子每层 ' + base.statorCount + ' 枚、转子 ' + base.rotorCount + ' 枚、' + base.pattern + '、Br ' + base.br + 'T、Δx ' + base.gapMm + 'mm、θ0 ' + base.phaseDeg + '°（全部保留）。相位 ' + fit.phasesDeg.map((v) => v.toFixed(1) + '°').join(' / ') + '；120射线RMS径向残差 ' + (fit.rmsRel * 100).toFixed(3) + '%，max ' + (fit.maxAbsRel * 100).toFixed(2) + '%，拟合旋转 γ=' + fit.gammaDeg.toFixed(1) + '°，尺度 s=' + fit.scaleWorld.toFixed(3) + '；' + fit.evals + '次评估/' + fit.elapsedMs.toFixed(0) + 'ms。已切中面、开金色蛋螺旋并暂停。', 'is-good');
    } catch (err) {
      console.error('Egg inverse solve failed', err);
      if (!cancelled()) setTuneStatus('蛋形反演计算失败：' + (err && err.message ? err.message : String(err)) + '；当前相位/结构未改动。', 'is-warn');
    } finally {
      if (token === eggFitToken) { eggFitSolving = false; btn.disabled = false; btn.textContent = '套用蛋形调相'; }
    }
  }

  function csvCell(v) { const s = String(v ?? ''); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function csvTable(rows) { return '\ufeff' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'; }
  function buildGapCsvText() {
    const rows = [
      ['delta_x_mm', 'G_structure', 'P_hyp_mW', 'idle_rpm', 'hypothesis_mode', 'power_base_mW', 'damping_Nm_s_per_rad', 'theta_deg_at_export', 'P0_eff_mW', 'speed_factor', 'speed_ref_rpm'],
      [params.gapMm, sim.hypG.toFixed(6), (sim.hypPowerW * 1000).toFixed(4), sim.hypIdleRpm.toFixed(4), params.hypothesisMode ? 'true' : 'false', (params.hypPower * 1000).toFixed(1), params.damping.toFixed(6), (sim.theta / RAD).toFixed(3), (sim.hypP0EffW * 1000).toFixed(4), sim.hypSpeedFactor.toFixed(6), HYP_SPEED_REF_RPM.toFixed(6)]
    ];
    return csvTable(rows);
  }
  function computeGapSweepReference() {
    const savedUmin = physics.Umin, out = [];
    const base = Object.assign({}, params, {
      statorCount: 8, rotorCount: 8, pattern: 'alt-radial', globalPhaseDeg: 180,
      pairPhasesDeg: new Array(8).fill(180), phaseDeg: 22.5, br: 1.3
    });
    try {
      for (const gmm of [10, 28, 60, 160]) {
        const test = Object.assign({}, base, { gapMm: gmm });
        physics.configure(test, true);
        const raw = measureMagneticCoupling(22.5 * RAD);
        const G = sim.hypRefRms > 0 ? Math.pow(raw / sim.hypRefRms, 2) : 1;
        const Pw = params.hypPower * G, s0 = hypSpeedFactor(0);
        out.push({ gapMm: gmm, rawRmsT: raw, G, P_ref_mW: Pw * 1000, P_mW: Pw * s0 * 1000, speedFactorAtRest: s0, idleRpm: hypotheticalIdleRpm(Pw, params.damping) });
      }
    } finally {
      physics.configure(params); physics.Umin = savedUmin; physics.prepareField(sim.theta);
    }
    return out;
  }
  const DP_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c >>> 0; } return t; })();
  function dpCrc32(bytes) { let c = 0xFFFFFFFF; for (let i = 0; i < bytes.length; i++) c = DP_CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function makeStoreZip(files) {
    const enc = new TextEncoder(), local = [], central = []; let offset = 0, centralSize = 0;
    const le16 = (dv, o, v) => dv.setUint16(o, v, true), le32 = (dv, o, v) => dv.setUint32(o, v, true);
    for (const f of files) {
      const name = enc.encode(f.name), data = enc.encode(String(f.data)), crc = dpCrc32(data);
      const h = new Uint8Array(30 + name.length), hv = new DataView(h.buffer);
      le32(hv, 0, 0x04034b50); le16(hv, 4, 20); le16(hv, 6, 0x0800); le16(hv, 8, 0); le16(hv, 10, 0); le16(hv, 12, 33);
      le32(hv, 14, crc); le32(hv, 18, data.length); le32(hv, 22, data.length); le16(hv, 26, name.length); le16(hv, 28, 0); h.set(name, 30);
      local.push(h, data);
      const c = new Uint8Array(46 + name.length), cv = new DataView(c.buffer);
      le32(cv, 0, 0x02014b50); le16(cv, 4, 20); le16(cv, 6, 20); le16(cv, 8, 0x0800); le16(cv, 10, 0); le16(cv, 12, 0); le16(cv, 14, 33);
      le32(cv, 16, crc); le32(cv, 20, data.length); le32(cv, 24, data.length); le16(cv, 28, name.length); le16(cv, 30, 0); le16(cv, 32, 0); le16(cv, 34, 0); le16(cv, 36, 0); le32(cv, 38, 0); le32(cv, 42, offset);
      c.set(name, 46); central.push(c); centralSize += c.length; offset += h.length + data.length;
    }
    const e = new Uint8Array(22), ev = new DataView(e.buffer);
    le32(ev, 0, 0x06054b50); le16(ev, 4, 0); le16(ev, 6, 0); le16(ev, 8, files.length); le16(ev, 10, files.length); le32(ev, 12, centralSize); le32(ev, 16, offset); le16(ev, 20, 0);
    return new Blob([...local, ...central, e], { type: 'application/zip' });
  }
  function buildDataPackageFiles() {
    // Current snapshot: refresh Fourier + m=0 Poincaré first, then the reference Δx sweep.
    const f = runFourierReadout('export'), pc = lastPoincare, tel = window.__rotorLab.getTelemetry();
    if (!pc) throw new Error('Poincaré analysis missing');
    const gapSweep = computeGapSweepReference();
    const stamp = new Date().toISOString();
    const rows = [['key', 'value', 'unit']];
    const add = (k, v, u) => rows.push([k, v, u || '']);
    add('app_version', window.__rotorLab.version, ''); add('generated_at', stamp, 'ISO-8601'); add('snapshot_note', 'current state; not a saved simulation file', '');
    add('theta_deg', (sim.theta / RAD).toFixed(6), 'deg'); add('rpm', tel.rpm.toFixed(6), 'rpm'); add('sim_time_s', sim.t.toFixed(4), 's'); add('sim_playing', sim.playing, '');
    add('statorCount', params.statorCount, 'magnets/layer'); add('rotorCount', params.rotorCount, 'magnets'); add('pattern', params.pattern, ''); add('globalPhaseDeg', params.globalPhaseDeg, 'deg');
    add('pairPhasesDeg', params.pairPhasesDeg.join(';'), 'deg; pair order'); add('phaseDeg', params.phaseDeg, 'deg'); add('Br_T', params.br, 'T'); add('gapMm', params.gapMm, 'mm');
    add('damping_Nm_s_per_rad', params.damping, 'N·m·s/rad'); add('drive_Nm', params.drive, 'N·m'); add('initialRpm', params.initialRpm, 'rpm'); add('simSpeed', params.simSpeed, '×');
    add('hypothesisMode', params.hypothesisMode, ''); add('hypPowerBase_mW', (params.hypPower * 1000).toFixed(2), 'mW'); add('hypG', sim.hypG.toFixed(8), ''); add('hypPower_mW', (sim.hypPowerW * 1000).toFixed(3), 'mW'); add('hypIdleRpm', sim.hypIdleRpm.toFixed(4), 'rpm'); add('hypRms_T', sim.hypRmsT.toExponential(6), 'T'); add('hypRefRms_T', sim.hypRefRms.toExponential(6), 'T');
    add('hypP0Effective_mW', (sim.hypP0EffW * 1000).toFixed(4), 'mW'); add('hypSpeedFactor', sim.hypSpeedFactor.toFixed(8), ''); add('hypSpeedRefRpm', HYP_SPEED_REF_RPM, 'rpm'); add('hypPowerAtRefSpeed_mW', (params.hypPower * sim.hypG * 1000).toFixed(4), 'mW'); add('hypSpeedLaw', 'S=(1+3u^2)/(2(1+u^2)), u=omega/omega_ref', '');
    add('hypWork_mJ', tel.hypWork_mJ.toFixed(4), 'mJ'); add('heat_mJ', tel.heat_mJ.toFixed(4), 'mJ'); add('work_mJ', tel.work_mJ.toFixed(4), 'mJ'); add('E_mJ', tel.E_mJ.toFixed(4), 'mJ'); add('residual_uJ', tel.residual_uJ.toFixed(4), 'µJ');
    add('showEggOutline', params.showEggOutline, ''); add('showTorusRef', params.showTorusRef, ''); add('torusTopology', params.torusTopology, 'single|mirror'); add('torusKnotNK', params.torusKnotNK, ''); add('torusTwist', params.torusTwist, 'half-turns per ribbon'); add('torusWidth', params.torusWidth, 'world half-width'); add('torusSeparation', params.torusSeparation, 'AUTO world center-to-center d=Δx/100=gapMm/100; left/right x=±d/2; read-only'); add('fieldLineColorMode', params.fieldLineColorMode, 'termination|magnitude'); add('fluxTargetRadius', params.fluxTargetRadius, 'world'); add('fluxOuterRadius', params.fluxOuterRadius, 'world'); add('showKoilonFlow', params.showKoilonFlow, 'non-B kinematic hypothesis layer'); add('koilonR', params.koilonR, 'rho_e equatorial radius'); add('koilonZ', params.koilonZ, 'half-height'); add('koilonSkew', params.koilonSkew, 'egg skew'); add('koilonKnifeN', params.koilonKnifeN, 'knife harmonic order'); add('koilonKnifeEps', params.koilonKnifeEps, 'knife amplitude'); add('koilonM1', params.koilonM1, 'm=1 amplitude'); add('koilonSwirl', params.koilonSwirl, 'azimuthal swirl'); add('koilonPhase', params.koilonPhase, 'rad snapshot'); add('layoutMode', params.layoutMode, 'lab|oc'); add('ocRotorSides', params.ocRotorSides, 'OC rotor D48 count / regular polygon sides; default 8, range 3..16'); add('ocRotorInitialRpm', params.ocRotorInitialRpm, 'OC-only rotor initial speed rpm; separate from lab initialRpm'); add('ocRotorDamping', params.ocRotorDamping, 'OC-only rotor viscous damping N m s/rad; separate from lab damping'); add('ocRotorDrive', params.ocRotorDrive, 'OC-only external rotor torque N m; default 0, separate from lab drive'); add('ocRotorPhaseDeg', params.ocRotorPhaseDeg, 'OC-only rotor initial angle deg; default 0, separate from lab phaseDeg'); add('ocSlotA', params.ocSlotA, '0..12 /13'); add('ocSlotB', params.ocSlotB, '0..12 /13'); add('ocSlotC', params.ocSlotC, '0..12 /13'); add('ocStatorHeightA', params.ocStatorHeightA, 'OC stator A centre height above tabletop mm; adjustable 6..120, initial default12'); add('ocStatorHeightB', params.ocStatorHeightB, 'OC stator B centre height above tabletop mm; initial default22'); add('ocStatorHeightC', params.ocStatorHeightC, 'OC stator C centre height above tabletop mm; initial default32'); add('ocHeightA', params.ocHeightA, 'internal mm vs rotor plane = ocStatorHeightA-16; not a free slider'); add('ocHeightB', params.ocHeightB, 'internal mm vs rotor plane = ocStatorHeightB-16'); add('ocHeightC', params.ocHeightC, 'internal mm vs rotor plane = ocStatorHeightC-16'); for (const j of ['A', 'B', 'C']) { add('ocStatorDamping' + j, params['ocStatorDamping' + j], 'OC-only ring ' + j + ' rotational damping N m s/rad'); add('ocStatorInitialRpm' + j, params['ocStatorInitialRpm' + j], 'OC-only ring ' + j + ' initial angular speed rpm'); add('ocStatorPhase' + j, params['ocStatorPhase' + j], 'OC-only ring ' + j + ' initial angle offset from slot radial deg'); }
    add('fieldLineDensity', params.fieldLineDensity, '×'); add('fieldProbeSpeed', params.fieldProbeSpeed, '×'); add('eggSpiralMode', params.eggSpiralMode, ''); add('eggSpiralN', params.eggSpiralN, 'layers'); add('eggSpiralTotalDeg', params.eggSpiralTotalDeg, 'deg'); add('eggAngleLaw', params.eggAngleLaw, 'uniform|golden'); add('eggK_manual', params.eggK, 'k=tan(alpha)'); add('eggB_manual', params.eggB, 'z0');
    const currentCsv = csvTable(rows);
    const gapRows = [['delta_x_mm', 'raw_rms_T', 'G_structure', 'P_hyp_at_rest_mW', 'idle_rpm', 'power_ref_mW', 'damping_Nm_s_per_rad', 'theta0_deg', 'statorCount', 'rotorCount', 'Br_T', 'pattern', 'phase_rule', 'P_at_ref_speed_mW', 'speed_factor_at_rest', 'speed_ref_rpm']];
    for (const g of gapSweep) gapRows.push([g.gapMm, g.rawRmsT.toExponential(7), g.G.toFixed(6), g.P_mW.toFixed(4), g.idleRpm.toFixed(4), (params.hypPower * 1000).toFixed(2), params.damping.toFixed(6), '22.5', '8', '8', '1.30', 'alt-radial', '8 pairs x180deg', g.P_ref_mW.toFixed(4), g.speedFactorAtRest.toFixed(6), HYP_SPEED_REF_RPM.toFixed(6)]);
    const gapCsv = csvTable(gapRows);
    const eggRows = [['pair_index', 'phase_deg', 'delta_from_180_deg', 'target_name', 'kE_star', 'alpha_deg', 'z0', 'theta0_deg', 'B0_mT', 'rms_rel', 'target_aspect', 'measured_aspect']];
    const fitExport = currentEggFitInfo();
    if (fitExport && !(fitExport.statorCount === 8 && fitExport.rotorCount === 8 && sameEggPhases(fitExport.phasesDeg, EGG_GOLDEN.phasesDeg))) {
      fitExport.phasesDeg.forEach((p, i) => eggRows.push([i + 1, p.toFixed(6), (p - 180).toFixed(6), 'adaptive egg fit ' + fitExport.statorCount + '/' + fitExport.rotorCount + ' ' + params.pattern + ' Br' + params.br + 'T gap' + params.gapMm + 'mm theta0=' + params.phaseDeg + 'deg', '', '', '', params.phaseDeg, '1.0', fitExport.rmsRel.toFixed(8), '', '']));
    } else EGG_GOLDEN.phasesDeg.forEach((p, i) => eggRows.push([i + 1, p.toFixed(6), (p - 180).toFixed(6), 'golden-limit egg', '1.937087243', '31.717474411', '1.618033989', '22.5', '1.0', EGG_GOLDEN.rmsRel.toFixed(8), EGG_GOLDEN.targetAspect.toFixed(6), EGG_GOLDEN.measuredAspect.toFixed(6)]));
    const eggCsv = csvTable(eggRows);
    const fr = [['key', 'value', 'unit']]; const fa = (k, v, u) => fr.push([k, v, u || '']);
    fa('theta_deg', f.thetaDeg.toFixed(4), 'deg'); fa('sample', f.sample.nx + 'x' + f.sample.nr + 'x' + f.sample.nphi, 'nx x nr x nphi'); fa('soft_T', String(f.sample.soft), 'm'); fa('xlim_world', f.sample.xlim, 'world'); fa('Rmin_world', f.sample.rmin, 'world'); fa('Rmax_world', f.sample.rmax, 'world');
    fa('E_pol', f.E_pol.toExponential(8), 'a.u.'); fa('E_tor', f.E_tor.toExponential(8), 'a.u.'); fa('Etor_Epol', f.Etor_Epol.toFixed(8), 'ratio'); fa('toroidalFraction', f.toroidalFraction.toFixed(8), 'fraction'); fa('pol_m0', f.pol_m0.toExponential(8), 'fraction of E_pol'); fa('tor_m0', f.tor_m0.toExponential(8), 'fraction of E_tor'); fa('pol_m8_pair', f.pol_m8_pair.toExponential(8), 'fraction of E_pol'); fa('tor_m8_pair', f.tor_m8_pair.toExponential(8), 'fraction of E_tor');
    fa('m0_totalFraction', f.m0_totalFraction.toExponential(8), 'fraction of total'); fa('m8_totalFraction', f.m8_totalFraction.toExponential(8), 'fraction of total'); fa('dominantPolMode', f.dominantPolMode, '|m|'); fa('dominantTorMode', f.dominantTorMode, '|m|'); fa('dominantPolPairFraction', f.dominantPolPairFraction.toExponential(8), 'fraction of E_pol'); fa('dominantTorPairFraction', f.dominantTorPairFraction.toExponential(8), 'fraction of E_tor'); fa('nearRationalGlobalStreamlines', f.nearRationalGlobalStreamlines, ''); fa('verdict', f.verdict, 'text');
    const fourierCsv = csvTable(fr);
    const modeRows = [['m', 'pol_pair_fraction_of_Epol', 'tor_pair_fraction_of_Etor']];
    for (let m = 0; m < f.modeEnergy.pol.length; m++) modeRows.push([m, f.modeEnergy.pol[m].toExponential(8), f.modeEnergy.tor[m].toExponential(8)]);
    const modeCsv = csvTable(modeRows);
    const pr = [['key', 'value', 'unit']]; const pa = (k, v, u) => pr.push([k, v, u || '']);
    pa('theta_deg', f.thetaDeg.toFixed(4), 'deg'); pa('significant_m0_poloidal', pc.significant, ''); pa('maxPol0_T', pc.maxPol_T.toExponential(8), 'T'); pa('maxTor0_T', pc.maxTor_T.toExponential(8), 'T'); pa('maxTor0_over_maxPol0', pc.toroidalRatio.toExponential(8), 'ratio'); pa('seeds', pc.seeds, ''); pa('traced_2dir', pc.traced, ''); pa('closedFluxSurfaces_sampled', pc.closedLoops, ''); pa('boundaryStops', pc.boundaryStops, ''); pa('unclosedMaxStep', pc.maxStops, ''); pa('interpretation', pc.significant ? 'axisymmetric poloidal streamlines; Bphi0 nearly zero' : 'm=0 field numerically zero; no axisymmetric flux surface', '');
    if (pc.significant && pc.flux && pc.flux.closedContours) { pa('psi_levels', 19, ''); pa('fluxExtrema', pc.flux.fluxExtrema, ''); pa('iota_min', pc.flux.iotaMin.toExponential(8), 'turn per poloidal turn'); pa('iota_max', pc.flux.iotaMax.toExponential(8), 'turn per poloidal turn'); pa('bestLowOrderRational', pc.flux.bestRational.label, 'p/q q<=12'); pa('bestRationalDistance', pc.flux.bestRational.distance.toExponential(8), 'abs'); pa('nearRational_tol1e-3', pc.flux.nearRational, ''); }
    const poincareCsv = csvTable(pr);
    const spiralNow = getEggSpiral();
    const spiralRows = [['mode', 'N', 'total_slider_deg', 'angle_law', 'total_used_deg', 'n', 'k_n', 'b_n', 'amp_n', 'scale_rel_outer', 'rotation_rel_deg', 'rotation_world_deg', 'spiral_deg', 'max_radius_world', 'vertices']];
    for (const layer of spiralNow.meta) spiralRows.push([spiralNow.mode, spiralNow.N, spiralNow.totalDeg, spiralNow.angleLaw, spiralNow.totalUsedDeg.toFixed(6), layer.n, layer.k.toFixed(9), layer.b.toFixed(9), layer.amp !== undefined ? layer.amp.toFixed(6) : Math.sqrt(layer.n).toFixed(6), layer.scale.toFixed(8), layer.rotationDeg.toFixed(4), layer.worldRotationDeg.toFixed(4), layer.spiralDeg.toFixed(8), layer.maxRadius.toFixed(8), layer.vertices]);
    const spiralCsv = csvTable(spiralRows);
    const fHist = fourierAutoHistory.slice();
    const histRows = [['seq', 'time_iso', 'perf_ms', 'sim_time_s', 'theta_deg', 'trigger', 'Etor_Epol', 'toroidalFraction', 'pol_m0', 'tor_m0', 'pol_m8_pair', 'tor_m8_pair', 'dominantPolMode', 'dominantTorMode', 'm0_significant', 'm0_closedLoops', 'nearRationalGlobalStreamlines', 'gap_mm', 'phase_signature', 'm0_fluxExtrema', 'm0_fluxIds', 'm0_iota_first', 'm0_iotaMedian', 'm0_iotaMin', 'm0_iotaMax', 'm0_bestRational', 'm0_bestRationalDistance', 'm0_rangeContains1_12', 'm0_rangeContains1_8', 'm0_near1_12', 'm0_near1_8']];
    const histIota = (v) => v == null ? '' : Number(v).toExponential(8);
    for (const h of fHist) histRows.push([h.seq, h.timeIso, h.perfMs, h.simTime_s, h.thetaDeg.toFixed(4), h.trigger, h.Etor_Epol.toFixed(8), h.toroidalFraction.toFixed(8), h.pol_m0.toExponential(8), h.tor_m0.toExponential(8), h.pol_m8_pair.toExponential(8), h.tor_m8_pair.toExponential(8), h.dominantPolMode, h.dominantTorMode, h.m0_significant, h.m0_closedLoops, h.nearRationalGlobalStreamlines, h.gap_mm, h.phaseSignature, h.m0_fluxExtrema ?? '', h.m0_fluxIds, histIota(h.m0_iota_first), histIota(h.m0_iotaMedian), histIota(h.m0_iotaMin), histIota(h.m0_iotaMax), h.m0_bestRational, h.m0_bestRationalDistance == null ? '' : Number(h.m0_bestRationalDistance).toExponential(8), h.m0_rangeContains1_12, h.m0_rangeContains1_8, h.m0_near1_12, h.m0_near1_8]);
    const fourierHistoryCsv = csvTable(histRows);
    const files = [
      { name: 'current-parameters.csv', data: currentCsv },
      { name: 'gap-sweep-4points.csv', data: gapCsv },
      { name: 'golden-egg-phases.csv', data: eggCsv },
      { name: 'fourier-components.csv', data: fourierCsv },
      { name: 'fourier-mode-energies.csv', data: modeCsv },
      { name: 'm0-poincare-summary.csv', data: poincareCsv },
      { name: 'egg-spiral-layers.csv', data: spiralCsv },
      { name: 'fourier-auto-history.csv', data: fourierHistoryCsv }
    ];
    const manifest = {
      package: 'magnet-motor-lab data package', generatedAt: stamp, appVersion: window.__rotorLab.version,
      description: 'Current parameter/Fourier snapshot plus reference Δx sweep, current egg-phase solution (documented 8-pair certificate or adaptive fit at current stator/rotor counts, Br, gap, theta0 and pattern), current egg-spiral layer parameters, Fourier auto-update history with m=0 iota only for closed ψ contours and stable flux IDs, and m=0 Poincaré summary. CSV files are UTF-8 BOM, CRLF. Separate UI downloads (not in this ZIP): 627-state θ×Δx×phase iota grid CSV/heatmap; 1125-state Br×phase-interpolation extended grid CSV/Br-t heatmap; locally bisected 154-event bifurcation-boundary CSV; persistent T-ID track maps.',
      eggPhaseSolution: fitExport ? { source: fitExport.source || 'documented 8/8 golden egg inverse solution', statorCount: fitExport.statorCount, rotorCount: fitExport.rotorCount, theta0_deg: params.phaseDeg, B0_mT: 1.0, rms_rel: fitExport.rmsRel, max_abs_rel: fitExport.maxAbsRel ?? null, gamma_deg: fitExport.gammaDeg ?? null, scale_world: fitExport.scaleWorld ?? null, center_mT: fitExport.centerMag_mT ?? null, phases_deg: fitExport.phasesDeg } : null,
      gapSweepReference: { statorCount: 8, rotorCount: 8, pattern: 'alt-radial', phases: '8 x 180 deg (all facing pairs anti-phase)', Br_T: 1.3, theta0_deg: 22.5, gaps_mm: [10, 28, 60, 160], powerBaseRef_mW: params.hypPower * 1000, damping_SI: params.damping, G_definition: '(B_rms(theta0,gap)/B_rms_ref)^2; ref=page initial default 8/8 all180 gap28mm', P0eff_definition: 'P0* × G_structure × S(omega); S=(1+3u²)/(2(1+u²)), u=omega/omega_ref', speedRef_rpm: 22.240186030869, gapSweepPconvention: 'P_hyp_at_rest_mW=P0*·G·S(0), S(0)=0.5; P_at_ref_speed_mW=P0*·G; idle_rpm solves S(omega) self-consistently' },
      honesty: 'The structural G(idle) model is an explicit phenomenological hypothesis, not derived from Kryon/Bashar or any validated extra-dimensional coupling. Fourier/m0 data are from the same point-dipole field; they are not evidence of net energy output.',
      m0HistoryFields: 'gap_mm, phase_signature, m0_fluxExtrema, m0_fluxIds, m0_iota_first, m0_iotaMedian, m0_iotaMin, m0_iotaMax, m0_bestRational, m0_bestRationalDistance, m0_rangeContains1_12, m0_rangeContains1_8, m0_near1_12, m0_near1_8. Iota is null when no closed ψ contour exists.',
      files: files.map((x) => x.name)
    };
    files.unshift({ name: 'manifest.json', data: JSON.stringify(manifest, null, 2) + '\n' });
    files.push({ name: 'README.txt', data: 'Magnet motor lab data package\r\nGenerated: ' + stamp + '\r\n\r\nCSV encoding: UTF-8 BOM, CRLF, comma separated; quote rule double-quote.\r\n\r\nFiles:\r\n- manifest.json: this scope and honesty notes\r\n- current-parameters.csv: current live parameters + derived G, P_hyp, idle and energy residuals\r\n- gap-sweep-4points.csv: reference Δx 10/28/60/160 mm sweep using current base power/damping, fixed 8/8 all180° reference geometry\r\n- golden-egg-phases.csv: current solved pair phases + target design parameters/fit metrics (v3.10: dynamic adaptive phase rows for non-8/8 current geometry; manifest eggPhaseSolution carries source/RMS/gamma/scale)\r\n- fourier-components.csv: current θ, E_tor/E_pol, m=0 and m=±8 fractions, dominant modes, verdict\r\n- fourier-mode-energies.csv: paired mode fractions for m=0..32 (FFT size 64)\r\n- m0-poincare-summary.csv: m=0 poloidal flux-surface sampling and Poincaré status\r\n- egg-spiral-layers.csv: current spiral mode/N/total angle, each layer n scale angle k_n/b_n and world radius\r\n- fourier-auto-history.csv: in-session Fourier/m0 auto + manual/export records (θ, trigger, Etor/Epol, m0, m8, closed loops; max 600). v3.7 adds gap_mm, phase_signature, flux IDs/extrema, m0 iota first/median/min/max (closed ψ contours only; blank when no closed contour), best rational and 1/12, 1/8 range/near audits.\r\n- m=0 parameter-grid CSV and heatmap PNG are separate UI downloads (not in this ZIP): 19θ×11Δx×3phases=627 states; v3.8 CSV adds persistent T-ID flux_track_ids/flux_track_map columns alongside local F labels.\r\n- v3.8 extended iota grid CSV + Br×phase-t heatmap: 9θ×5Δx×5Br×5 phase-interpolation t = 1125 states; checks 1/12,1/8 and six more low-order rational targets.\r\n- v3.8 bifurcation-boundary CSV: local 1 mm θ-representative refinement and bisection to <=0.002 mm around 266 coarse count-change edges; 154 fine boundary events (7θ×11 per phase ×2 phases), with F→T maps and terminated/born T IDs aligned to the base-grid tracks.\r\n- GIF overlays (signed Bx / B vector) and adjustable frame counts 12/18/24/30 are UI export options, not data-package CSVs.\r\n\r\nThe G/idle relation is a hypothetical phenomenological model, not an experimentally established free-energy mechanism.\r\n' });
    return files;
  }
  function downloadDataPackage() {
    const files = buildDataPackageFiles(), blob = makeStoreZip(files);
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'magnet-motor-lab-data-package.zip';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1800);
  }
  let lastGifResult = null, gifExportBusy = false, lastGifModeSummary = '';
  async function exportGifSticker(download = true, modeOverride = null) {
    if (gifExportBusy) return null;
    if (!window.GIFGen) throw new Error('GIF 编码器未载入');
    const mode = (modeOverride || (ui.gifMode && ui.gifMode.value) || 'cruise') === 'actual' ? 'actual' : 'cruise';
    const N = +(ui.gifFrames && ui.gifFrames.value) || 18, overlayMode = ['abs', 'signed', 'vector'].includes(ui.gifOverlay && ui.gifOverlay.value) ? ui.gifOverlay.value : 'abs';
    if (!Number.isInteger(N) || N < 8 || N > 36) throw new Error('GIF帧数须为8–36的整数');
    const overlayLabel = overlayMode === 'signed' ? '带符号 Bx（法向）' : overlayMode === 'vector' ? '|B| + B矢量' : '|B|幅值';
    const signedRpm = sim.w / RPM, absActualRpm = Math.abs(signedRpm);
    const cruiseRpm = sim.hypIdleRpm > 0 ? sim.hypIdleRpm : (absActualRpm > 0.01 ? absActualRpm : 22.240186);
    if (mode === 'actual' && !(absActualRpm >= 0.01)) throw new Error('“真机转周期”需要当前转子有非零转速：先点“拨一下”运行，或切回“假说巡航”。');
    const targetRpm = mode === 'actual' ? absActualRpm : cruiseRpm;
    if (!(targetRpm > 0) || !Number.isFinite(targetRpm)) throw new Error('GIF旋转速度无效');
    const direction = mode === 'actual' ? (signedRpm < 0 ? -1 : 1) : 1, angularStepDeg = direction * 360 / N;
    const periodMs = 60000 / targetRpm, delayCs = Math.round(periodMs / N / 10);
    if (!(delayCs >= 2 && delayCs <= 60000)) throw new Error('当前转速超出GIF延迟可编码范围（约0.0056–1667 rpm）');
    const DELAY = delayCs * 10;
    gifExportBusy = true;
    const btn = ui.btnExportGif, originalHtml = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; const b = btn.querySelector('b'), s = btn.querySelector('small'); if (b) b.textContent = '正在生成 ' + overlayLabel + ' GIF…'; if (s) s.textContent = '360×360 · ' + N + '帧 · ' + targetRpm.toFixed(2) + 'rpm'; }
    await new Promise((r) => setTimeout(r, 35));
    const TILE = 120;
    const t0 = performance.now(), W = 360, H = 360, TOP = 240;
    const comp = document.createElement('canvas'); comp.width = W; comp.height = H;
    const ctx = comp.getContext('2d', { willReadFrequently: true });
    const strip = document.createElement('canvas'); strip.width = W; strip.height = H - TOP;
    const sctx = strip.getContext('2d', { willReadFrequently: true });
    const saved = { playing: sim.playing, slice: params.fieldSlice, yaw: orbit.yaw, pitch: orbit.pitch, zoom: orbit.zoom, theta: sim.theta, w: sim.w };
    const frames = [];
    const frameInfo = [], sliceCases = [['left', '−a 左外层'], ['mid', 'x = 0 中面'], ['right', '+a 右外层']];
    const gifFieldHalf = 1.66, gifSliceX = (key) => key === 'left' ? -params.gapMm / 200 : key === 'mid' ? 0 : params.gapMm / 200;
    const fnv = (arr) => { let h = 2166136261 >>> 0; for (let i = 0; i < arr.length; i++) { h ^= arr[i]; h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; };
    function gifFieldDigest(theta) {
      let h = 2166136261 >>> 0, n = 10, count = 0;
      for (const [key] of sliceCases) for (let iy = 0; iy < n; iy++) for (let ix = 0; ix < n; ix++) {
        const zW = gifFieldHalf * (2 * (ix + .5) / n - 1), yW = gifFieldHalf * (1 - 2 * (iy + .5) / n);
        const b = physics.fieldAt(gifSliceX(key) * 0.1, yW * 0.1, zW * 0.1, theta, 0.014);
        for (let k = 0; k < 3; k++) { const q = Math.round(b[k] * 1e7) | 0; h ^= q; h = Math.imul(h, 16777619) >>> 0; count++; }
      }
      return h >>> 0;
    }
    function gifTileTag(xoff, label, extra) {
      const text = label + (extra ? ' · ' + extra : '');
      sctx.font = '600 10px "Microsoft YaHei", sans-serif'; sctx.textAlign = 'left'; sctx.textBaseline = 'alphabetic';
      const tw = sctx.measureText(text).width, bw = Math.min(TILE - 8, Math.max(77, Math.ceil(tw) + 10));
      sctx.fillStyle = 'rgba(5, 15, 31, .82)'; sctx.fillRect(xoff + 4, 5, bw, 17);
      sctx.fillStyle = '#c8efff'; sctx.fillText(text, xoff + 8, 17);
    }
    const signedGrid = document.createElement('canvas'); signedGrid.width = signedGrid.height = 48;
    const signedCtx = signedGrid.getContext('2d');
    function drawSignedGifTile(xoff, key, theta) {
      const n = 48, xM = gifSliceX(key) * 0.1, vals = new Float32Array(n * n); let maxAbs = 0;
      for (let iy = 0; iy < n; iy++) { const yW = gifFieldHalf * (1 - 2 * (iy + .5) / n); for (let ix = 0; ix < n; ix++) { const zW = gifFieldHalf * (2 * (ix + .5) / n - 1), b = physics.fieldAt(xM, yW * 0.1, zW * 0.1, theta, 0.014), v = b[0] * 1000; vals[iy * n + ix] = v; if (Math.abs(v) > maxAbs) maxAbs = Math.abs(v); } }
      if (!(maxAbs > 1e-12)) maxAbs = 1e-12;
      const img = signedCtx.createImageData(n, n), d = img.data, zero = [8, 22, 42], pos = [255, 125, 75], neg = [75, 190, 255];
      for (let i = 0; i < n * n; i++) { const t = Math.pow(Math.min(1, Math.abs(vals[i]) / maxAbs), 0.58), target = vals[i] >= 0 ? pos : neg; for (let k = 0; k < 3; k++) d[i * 4 + k] = Math.round(zero[k] + (target[k] - zero[k]) * t); d[i * 4 + 3] = 255; }
      signedCtx.putImageData(img, 0, 0); sctx.imageSmoothingEnabled = true; sctx.imageSmoothingQuality = 'high'; sctx.drawImage(signedGrid, xoff, 0, TILE, TILE);
      gifTileTag(xoff, labelFor(key), 'signed Bx');
      sctx.fillStyle = 'rgba(5,15,31,.66)'; sctx.fillRect(xoff + 4, TILE - 18, 57, 13); sctx.fillStyle = '#d9efff'; sctx.font = '600 8px "Microsoft YaHei", sans-serif'; sctx.textAlign = 'left'; sctx.textBaseline = 'alphabetic'; sctx.fillText('±' + maxAbs.toFixed(1) + 'mT Bx', xoff + 7, TILE - 8);
      return maxAbs;
    }
    function drawVectorGifOverlay(xoff, key, theta) {
      const n = 9, xM = gifSliceX(key) * 0.1, vec = []; let maxMag = 1e-12;
      for (let iy = 0; iy < n; iy++) for (let ix = 0; ix < n; ix++) { const zW = gifFieldHalf * .90 * (2 * (ix + .5) / n - 1), yW = gifFieldHalf * .90 * (1 - 2 * (iy + .5) / n), b = physics.fieldAt(xM, yW * 0.1, zW * 0.1, theta, 0.014), by = b[1] * 1000, bz = b[2] * 1000, mag = Math.hypot(by, bz); vec.push({ ix, iy, by, bz, mag }); if (mag > maxMag) maxMag = mag; }
      sctx.save(); sctx.fillStyle = 'rgba(2,8,20,.20)'; sctx.fillRect(xoff, 0, TILE, TILE);
      for (const v of vec) { const px = xoff + (v.ix + .5) * TILE / n, py = (v.iy + .5) * TILE / n; if (!(v.mag > maxMag * 0.015)) { sctx.fillStyle = 'rgba(225,242,255,.5)'; sctx.beginPath(); sctx.arc(px, py, .7, 0, TAU); sctx.fill(); continue; } const len = 2.4 + 7.2 * Math.sqrt(v.mag / maxMag), ux = v.bz / v.mag, uy = -v.by / v.mag, ex = px + ux * len, ey = py + uy * len; sctx.strokeStyle = 'rgba(2,8,20,.82)'; sctx.lineWidth = 2.4; sctx.beginPath(); sctx.moveTo(px, py); sctx.lineTo(ex, ey); sctx.stroke(); sctx.strokeStyle = 'rgba(255,233,152,.96)'; sctx.lineWidth = 1.05; sctx.beginPath(); sctx.moveTo(px, py); sctx.lineTo(ex, ey); sctx.stroke(); sctx.fillStyle = 'rgba(255,240,185,.98)'; sctx.beginPath(); sctx.moveTo(ex, ey); sctx.lineTo(ex - ux * 3 - uy * 1.5, ey - uy * 3 + ux * 1.5); sctx.lineTo(ex - ux * 3 + uy * 1.5, ey - uy * 3 - ux * 1.5); sctx.closePath(); sctx.fill(); }
      sctx.restore(); gifTileTag(xoff, labelFor(key), 'B矢量');
      return maxMag;
    }
    function labelFor(key) { return key === 'left' ? '−a 左外层' : key === 'mid' ? 'x = 0 中面' : '+a 右外层'; }
    function drawGifPhaseTick(xoff, theta) {
      const cx = xoff + TILE - 16, cy = TILE - 24, deg = ((theta / DEG % 360) + 360) % 360;
      sctx.save(); sctx.fillStyle = 'rgba(5,15,31,.88)'; sctx.beginPath(); sctx.arc(cx, cy, 10, 0, TAU); sctx.fill(); sctx.strokeStyle = 'rgba(255,216,138,.95)'; sctx.lineWidth = 1.1; sctx.stroke();
      sctx.translate(cx, cy); sctx.rotate(theta); sctx.strokeStyle = '#ffd88a'; sctx.lineWidth = 1.7; sctx.beginPath(); sctx.moveTo(0, 0); sctx.lineTo(0, -6.5); sctx.stroke(); sctx.fillStyle = '#fff0b4'; sctx.beginPath(); sctx.arc(0, -6.5, 1.6, 0, TAU); sctx.fill(); sctx.rotate(-theta);
      sctx.fillStyle = '#ffe8b0'; sctx.font = '700 7px "Microsoft YaHei", sans-serif'; sctx.textAlign = 'center'; sctx.textBaseline = 'alphabetic'; sctx.fillText(Math.round(deg) + '°', 0, TILE - 4 - cy); sctx.restore();
    }
    try {
      sim.playing = false;
      const dprX = renderer.domElement.width / view.W, dprY = renderer.domElement.height / view.H;
      const visW = view.W - view.P, visH = view.H - view.B;
      const cropH = Math.min(visH * 0.94, visW / 1.5 * 0.95), cropW = cropH * 1.5;
      const cropX = Math.max(0, Math.min(view.W - cropW, visW / 2 - cropW / 2)), cropY = Math.max(0, Math.min(view.H - cropH, visH / 2 - cropH / 2));
      // v3.6–3.7: two rotation laws, camera fixed. cruise = predicted idle speed; actual = signed current |rpm|.
      // Every frame rotates the rotor in the chosen direction, recomputes 3D fields and all three slices.
      for (let f = 0; f < N; f++) {
        const theta = saved.theta + direction * TAU * f / N;
        sim.theta = theta; rotorVisual.pivot.rotation.x = theta;
        updateFieldVisuals(true);
        sctx.fillStyle = '#071426'; sctx.fillRect(0, 0, W, H - TOP);
        for (let i = 0; i < sliceCases.length; i++) {
          const [key, label] = sliceCases[i]; params.fieldSlice = key; ui.fieldSlice.value = key;
          if (overlayMode === 'signed') drawSignedGifTile(i * TILE, key, theta);
          else {
            drawFieldMap(true); const src = ui.fieldCanvas;
            sctx.drawImage(src, 0, 0, src.width, src.height, i * TILE, 0, TILE, TILE);
            if (overlayMode === 'vector') drawVectorGifOverlay(i * TILE, key, theta); else gifTileTag(i * TILE, label, '');
          }
        }
        params.fieldSlice = saved.slice; ui.fieldSlice.value = saved.slice; if (overlayMode !== 'signed') drawFieldMap(true);
        sctx.strokeStyle = 'rgba(188, 225, 255, .36)'; sctx.lineWidth = 1;
        for (const xx of [TILE, TILE * 2]) { sctx.beginPath(); sctx.moveTo(xx + .5, 0); sctx.lineTo(xx + .5, H - TOP); sctx.stroke(); }
        const rawMapDigest = fnv(new Uint8Array(sctx.getImageData(0, 0, W, H - TOP).data));
        if (overlayMode !== 'abs') for (let i = 0; i < sliceCases.length; i++) drawGifPhaseTick(i * TILE, theta);
        renderer.render(scene, camera);
        ctx.fillStyle = '#eff6ff'; ctx.fillRect(0, 0, W, TOP);
        ctx.drawImage(renderer.domElement, cropX * dprX, cropY * dprY, cropW * dprX, cropH * dprY, 0, 0, W, TOP);
        const gr = ctx.createLinearGradient(0, 0, 0, 49); gr.addColorStop(0, 'rgba(7,19,38,.76)'); gr.addColorStop(1, 'rgba(7,19,38,0)'); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, 49);
        const angleDeg = ((theta * DEG + 180) % 360 + 360) % 360 - 180;
        ctx.textAlign = 'left'; ctx.fillStyle = '#f7fbff'; ctx.font = '700 14px "Microsoft YaHei", sans-serif'; ctx.fillText('夹心磁转子 · ' + (mode === 'actual' ? '真机转周期一圈' : '巡航转子一圈'), 12, 21);
        ctx.fillStyle = '#bfe7ff'; ctx.font = '600 9px "Microsoft YaHei", sans-serif'; ctx.fillText('θ=' + angleDeg.toFixed(1) + '° · ' + (direction < 0 ? '−' : '') + targetRpm.toFixed(2) + 'rpm · 帧 ' + (f + 1) + '/' + N + ' · 三云图同步', 12, 36);
        ctx.fillStyle = '#ffd78a'; ctx.textAlign = 'right'; ctx.font = '700 9px "Microsoft YaHei", sans-serif'; ctx.fillText('LAB 03 / REF MOTOR', W - 11, 19);
        ctx.drawImage(strip, 0, TOP);
        frames.push(new Uint8Array(ctx.getImageData(0, 0, W, H).data));
        const bottomDigest = fnv(new Uint8Array(sctx.getImageData(0, 0, W, H - TOP).data)), fieldDigest = gifFieldDigest(theta);
        frameInfo.push({ frame: f, thetaDeg: +angleDeg.toFixed(4), fieldDigest, rawMapDigest, bottomDigest });
      }
    } catch (e) {
      gifExportBusy = false; lastGifResult = { error: e.message }; if (btn) { btn.disabled = false; btn.innerHTML = originalHtml; }
      throw e;
    } finally {
      orbit.yaw = saved.yaw; orbit.pitch = saved.pitch; orbit.zoom = saved.zoom; updateCamera(); renderer.render(scene, camera);
      sim.theta = saved.theta; sim.w = saved.w; rotorVisual.pivot.rotation.x = saved.theta;
      params.fieldSlice = saved.slice; ui.fieldSlice.value = saved.slice; sim.playing = saved.playing; updateFieldVisuals(true); renderer.render(scene, camera); lastHudDraw = -1e9;
    }
    let blob, bytes, palette;
    try {
      const G = window.GIFGen, fsz = W * H * 4, sample = new Uint8Array(fsz * 3);
      for (const [k, ix] of [0, Math.floor(N / 2), N - 1].entries()) sample.set(frames[ix], k * fsz);
      palette = G.quantize(sample, 256);
      const gif = G.GIFEncoder();
      for (let i = 0; i < frames.length; i++) {
        const index = G.applyPalette(frames[i], palette);
        gif.writeFrame(index, W, H, i === 0 ? { palette, delay: DELAY, repeat: 0 } : { delay: DELAY });
      }
      gif.finish(); bytes = gif.bytes(); blob = new Blob([bytes], { type: 'image/gif' });
      if (blob.size > 5 * 1024 * 1024) throw new Error('GIF 超过5MB：' + (blob.size / 1048576).toFixed(2) + 'MB');
      const gifFileStem = (mode === 'actual' ? 'magnet-motor-lab-sticker-actual-rpm' : 'magnet-motor-lab-sticker') + (N === 18 && overlayMode === 'abs' ? '' : '-' + (overlayMode === 'abs' ? '' : overlayMode + '-') + N + 'f') + '.gif';
      lastGifResult = { blob, size: blob.size, width: W, height: H, frames: N, delayMs: DELAY, loopMs: N * DELAY, periodMs: +periodMs.toFixed(2), mode, modeLabel: mode === 'actual' ? '真机转周期（当前rpm）' : '假说巡航（预估怠速）', overlayMode, overlayLabel, phaseMarker: overlayMode !== 'abs', rpmUsed: +targetRpm.toFixed(6), rpmSigned: +(direction * targetRpm).toFixed(6), direction, cruiseRpm: mode === 'cruise' ? +cruiseRpm.toFixed(6) : null, angularStepDeg, frameInfo, paletteBytes: palette.length, encodeMs: +(performance.now() - t0).toFixed(1), fileName: gifFileStem };
      if (download) {
        const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = lastGifResult.fileName;
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1800);
      }
    } catch (e) { lastGifResult = { error: e.message }; throw e; }
    finally { gifExportBusy = false; if (btn) { btn.disabled = false; btn.innerHTML = originalHtml; } }
    return lastGifResult;
  }
  function openGapCompareDialog() {
    if (!ui.gapCompareDialog) return;
    ui.gapDialogImage.src = ui.gapThumbImage.src;
    if (typeof ui.gapCompareDialog.showModal === 'function') { if (!ui.gapCompareDialog.open) ui.gapCompareDialog.showModal(); }
    else ui.gapCompareDialog.setAttribute('open', '');
  }
  function closeGapCompareDialog() { if (ui.gapCompareDialog && ui.gapCompareDialog.open) ui.gapCompareDialog.close(); }
  function drawOcCompareSheet(canvas) {
    if (!canvas) return;
    const c = canvas.getContext('2d'), W = canvas.width, H = canvas.height, Ns = [8, 9, 10, 12];
    c.fillStyle = '#071426'; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 4; i++) {
      const n = Ns[i], x0 = i * W / 4, cx = x0 + W / 8, cy = H * 0.54, R = Math.min(W / 8, H) * 0.52, len = Math.max(4, R * 0.34), lw = Math.max(1.2, W * 0.006);
      c.fillStyle = i === 0 ? 'rgba(70,214,255,.08)' : 'rgba(130,160,210,.035)'; c.fillRect(x0 + 1, 1, W / 4 - 2, H - 2);
      c.strokeStyle = 'rgba(144,183,235,.55)'; c.lineWidth = Math.max(1, W * 0.0025); c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.stroke();
      c.fillStyle = i === 0 ? '#9eeeff' : '#d8e8ff'; c.font = '600 ' + Math.max(11, W * 0.018) + 'px "Microsoft YaHei UI",sans-serif'; c.textAlign = 'center'; c.fillText('N=' + n + ' · ' + n + '边', cx, H * 0.13);
      c.fillStyle = '#87a6cc'; c.font = '500 ' + Math.max(8, W * 0.011) + 'px Bahnschrift,sans-serif'; c.fillText(n % 2 === 0 ? '切向交替闭环' : '奇数边：1处同号接缝', cx, H * 0.94);
      for (let l = 0; l < n; l++) {
        const b = TAU * l / n, s = l % 2 === 0 ? 1 : -1, px = cx + R * Math.cos(b), py = cy + R * Math.sin(b), ux = -Math.sin(b) * s, uy = Math.cos(b) * s, qx = Math.cos(b) * s, qy = Math.sin(b) * s;
        c.lineCap = 'round'; c.lineWidth = lw;
        c.strokeStyle = '#426ee8'; c.beginPath(); c.moveTo(px - ux * len, py - uy * len); c.lineTo(px + qx * len * 0.12, py + qy * len * 0.12); c.stroke();
        c.strokeStyle = '#ff5b6e'; c.beginPath(); c.moveTo(px + qx * len * 0.12, py + qy * len * 0.12); c.lineTo(px + ux * len, py + uy * len); c.stroke();
      }
    }
  }
  function drawOcCompareSheets() { drawOcCompareSheet($('#ocCompareThumb')); drawOcCompareSheet($('#ocCompareLarge')); }
  function openOcCompareDialog() { const d = $('#ocCompareDialog'); if (!d) return; drawOcCompareSheets(); if (typeof d.showModal === 'function') { if (!d.open) d.showModal(); } else d.setAttribute('open', ''); }
  function closeOcCompareDialog() { const d = $('#ocCompareDialog'); if (d && d.open) d.close(); }

  function bindControls() {
    ui.layoutMode.value = params.layoutMode;
    ui.layoutMode.addEventListener('change', () => { applyLayoutMode(ui.layoutMode.value); });
    for (const k of ['ocSlotA', 'ocSlotB', 'ocSlotC']) {
      const el = ui[k];
      el.addEventListener('input', () => {
        const v = ((Math.round(+el.value) % 13) + 13) % 13, keys = ['ocSlotA', 'ocSlotB', 'ocSlotC'];
        const occupant = keys.find((o) => o !== k && params[o] === v);
        if (occupant) params[occupant] = params[k]; // occupied slot: swap the other ring to my old unique slot
        params[k] = v; reconfigureOcGeometry();
      });
    }
    for (const j of ['A', 'B', 'C']) { const ka = 'ocStatorHeight' + j, el = ui[ka]; el.addEventListener('input', () => { const v = Math.max(OC_CONST.statorHeightMinMm, Math.min(OC_CONST.statorHeightMaxMm, Math.round(+el.value))); params[ka] = v; params['ocHeight' + j] = v - OC_CONST.rotorPlaneHeightAboveTableMm; reconfigureOcGeometry(); }); }
    ui.ocRotorSides.addEventListener('input', () => { params.ocRotorSides = Math.max(3, Math.min(16, Math.round(+ui.ocRotorSides.value))); reconfigureOcGeometry(); });
    ui.ocRotorInitialRpm.addEventListener('input', () => { params.ocRotorInitialRpm = +ui.ocRotorInitialRpm.value; syncControlUI(); resetSim(); lastHudDraw = -1e9; });
    ui.ocRotorDamping.addEventListener('input', () => { params.ocRotorDamping = +ui.ocRotorDamping.value / 1000; syncControlUI(); resetSim(); lastHudDraw = -1e9; });
    ui.ocRotorDrive.addEventListener('input', () => { params.ocRotorDrive = +ui.ocRotorDrive.value / 1000; syncControlUI(); resetSim(); lastHudDraw = -1e9; });
    ui.ocRotorPhaseDeg.addEventListener('input', () => { params.ocRotorPhaseDeg = +ui.ocRotorPhaseDeg.value; syncControlUI(); resetSim(); lastHudDraw = -1e9; });
    ui.ocPresetCoast.addEventListener('click', () => applyOcPreset('coast'));
    ui.ocPresetDrive.addEventListener('click', () => applyOcPreset('drive'));
    ui.ocPresetKick.addEventListener('click', () => applyOcPreset('kick'));
    ui.btnOcScan.addEventListener('click', () => { ui.ocScanReadout.textContent = 'OC扫参中：27组，每组0.50s…'; setTimeout(() => { try { const scan = runOcDriveScan(); ui.ocScanReadout.textContent = formatOcScan(scan); } catch (e) { ui.ocScanReadout.textContent = 'OC扫参失败：' + e.message; } }, 30); });
    ui.btnOcScanCsv.addEventListener('click', () => { try { const x = downloadOcScanCsv(); ui.ocScanReadout.textContent += '\n已导出' + x.name + '（' + x.rows + '行，' + x.size + 'B）'; } catch (e) { ui.ocScanReadout.textContent = '导出失败：' + e.message; } });
    for (const j of ['A', 'B', 'C']) {
      for (const [prefix, scale] of [['ocStatorDamping', 1 / 1000], ['ocStatorInitialRpm', 1], ['ocStatorPhase', 1]]) {
        const key = prefix + j, el = $('#' + key); if (!el) continue;
        el.addEventListener('input', () => { params[key] = +el.value * scale; if (prefix === 'ocStatorPhase') physics.configure(params); syncControlUI(); resetSim(); lastHudDraw = -1e9; });
      }
    }
    ui.statorCount.addEventListener('input', () => {
      params.statorCount = +ui.statorCount.value;
      params.pairPhasesDeg = Array(params.statorCount).fill(params.globalPhaseDeg);
      if (params.pairIndex >= params.statorCount) params.pairIndex = 0;
      syncControlUI(); rebuildMagnets(); configurePhysicsAndReset();
    });
    ui.rotorCount.addEventListener('input', () => {
      params.rotorCount = +ui.rotorCount.value; syncControlUI(); rebuildMagnets(); configurePhysicsAndReset();
    });
    ui.pattern.addEventListener('change', () => {
      params.pattern = ui.pattern.value; syncControlUI(); rebuildMagnets(); configurePhysicsAndReset();
    });
    ui.globalPhase.addEventListener('input', () => {
      params.globalPhaseDeg = +ui.globalPhase.value;
      params.pairPhasesDeg = Array(params.statorCount).fill(params.globalPhaseDeg);
      syncControlUI(); rebuildMagnets(); configurePhysicsAndReset();
    });
    ui.pairIndex.addEventListener('change', () => {
      params.pairIndex = +ui.pairIndex.value; syncControlUI();
    });
    ui.pairPhase.addEventListener('input', () => {
      params.pairPhasesDeg[params.pairIndex] = +ui.pairPhase.value;
      syncControlUI(); rebuildMagnets(); configurePhysicsAndReset();
    });
    ui.syncPhaseBtn.addEventListener('click', () => {
      params.pairPhasesDeg = Array(params.statorCount).fill(params.globalPhaseDeg);
      syncControlUI(); rebuildMagnets(); configurePhysicsAndReset();
    });
    ui.phase.addEventListener('input', () => {
      params.phaseDeg = +ui.phase.value; syncControlUI(); configurePhysicsAndReset();
    });
    ui.br.addEventListener('input', () => {
      params.br = +ui.br.value; syncControlUI(); configurePhysicsAndReset();
    });
    ui.gap.addEventListener('input', () => {
    params.gapMm = +ui.gap.value; applyGapPositions(); syncControlUI(); configurePhysicsAndReset(); updateTorusReference();
    });
    ui.damping.addEventListener('input', () => {
      params.damping = +ui.damping.value / 1000;
      sim.hypIdleRpm = hypotheticalIdleRpm(params.hypPower * sim.hypG, params.damping);
      syncControlUI(); updateDriveNote();
    });
    ui.initialRpm.addEventListener('input', () => {
      params.initialRpm = +ui.initialRpm.value; syncControlUI(); resetSim(); syncPlayButton(); lastHudDraw = -1e9;
    });
    ui.drive.addEventListener('input', () => {
      params.drive = +ui.drive.value / 1000; syncControlUI(); updateDriveNote();
    });
    ui.hypPower.addEventListener('input', () => {
      params.hypPower = +ui.hypPower.value / 1000;
      refreshHypInstantaneous();
      sim.hypIdleRpm = hypotheticalIdleRpm(params.hypPower * sim.hypG, params.damping);
      syncControlUI(); updateDriveNote(); lastHudDraw = -1e9;
    });
    ui.hypothesisMode.addEventListener('change', () => {
      params.hypothesisMode = ui.hypothesisMode.checked; syncControlUI(); updateDriveNote(); lastHudDraw = -1e9;
    });
    ui.simSpeed.addEventListener('input', () => {
      params.simSpeed = +ui.simSpeed.value; syncControlUI();
    });
    ui.showArrows.addEventListener('change', () => {
      params.showArrows = ui.showArrows.checked;
      for (const layer of statorLayers) layer.arrows.visible = params.showArrows;
      rotorVisual.arrows.visible = params.showArrows;
    });
    ui.fieldSlice.addEventListener('change', () => {
      if (params.layoutMode === 'oc') params.fieldSliceOc = ui.fieldSlice.value; else params.fieldSlice = ui.fieldSlice.value;
      updateFieldVisuals(true);
    });
    ui.showField3D.addEventListener('change', () => {
      params.showField3D = ui.showField3D.checked;
      updateFieldVisuals(true);
    });
    ui.showFieldShells.addEventListener('change', () => {
      params.showFieldShells = ui.showFieldShells.checked;
      updateFieldVisuals(true);
    });
    // Independent 2D map layers (redraw the field canvas only).
    for (const [key, el] of [['showFieldContours', ui.showFieldContours], ['showFieldRotorProjection', ui.showFieldRotorProjection], ['showFieldStatorProjection', ui.showFieldStatorProjection]]) {
      el.addEventListener('change', () => { params[key] = el.checked; drawFieldMap(true); });
    }
    ui.showEggOutline.addEventListener('change', () => { params.showEggOutline = ui.showEggOutline.checked; drawFieldMap(true); });
    ui.eggSpiralMode.addEventListener('change', () => { params.eggSpiralMode = ui.eggSpiralMode.value; syncControlUI(); drawFieldMap(true); });
    ui.eggSpiralN.addEventListener('input', () => { params.eggSpiralN = +ui.eggSpiralN.value; syncControlUI(); drawFieldMap(true); });
    ui.eggSpiralTotal.addEventListener('input', () => { params.eggSpiralTotalDeg = +ui.eggSpiralTotal.value; syncControlUI(); drawFieldMap(true); });
    ui.eggAngleLaw.addEventListener('change', () => { params.eggAngleLaw = ui.eggAngleLaw.value; syncControlUI(); drawFieldMap(true); });
    ui.eggK.addEventListener('input', () => { params.eggSpiralMode = 'manual'; params.eggK = +ui.eggK.value; const km = Math.min(1.5, 0.96 * params.eggB * params.eggB / 4); if (params.eggK > km) params.eggK = km; syncControlUI(); drawFieldMap(true); });
    ui.eggB.addEventListener('input', () => { params.eggSpiralMode = 'manual'; params.eggB = +ui.eggB.value; const km = Math.min(1.5, 0.96 * params.eggB * params.eggB / 4); if (params.eggK > km) params.eggK = km; syncControlUI(); drawFieldMap(true); });
    ui.btnEggPhase.addEventListener('click', applyEggPhasePreset);
    ui.showTorusRef.addEventListener('change', () => { params.showTorusRef = ui.showTorusRef.checked; updateTorusReference(); });
    ui.torusKnotNK.addEventListener('change', () => { params.torusKnotNK = ui.torusKnotNK.value; updateTorusReference(); });
    ui.torusTwist.addEventListener('input', () => { params.torusTwist = +ui.torusTwist.value; syncControlUI(); updateTorusReference(); });
    ui.torusTopology.addEventListener('change', () => {
      params.torusTopology = ui.torusTopology.value === 'mirror' ? 'mirror' : 'single';
      if (params.torusTopology === 'mirror') { params.torusTwist = 1; params.torusWidth = 0.24; }
      else { params.torusTwist = 1; params.torusWidth = 0.14; }
      syncControlUI(); updateTorusReference();
    });
    ui.torusWidth.addEventListener('input', () => { params.torusWidth = +ui.torusWidth.value; syncControlUI(); updateTorusReference(); });
    // v3.17: d is computed from Δx; the disabled slider is read-only and snaps back to the derived value.
    ui.torusSeparation.addEventListener('input', () => { syncControlUI(); updateTorusReference(); });
    ui.showKoilonFlow.addEventListener('change', () => { params.showKoilonFlow = ui.showKoilonFlow.checked; updateKoilonFlow(); });
    for (const k of ['koilonR', 'koilonZ', 'koilonSkew', 'koilonKnifeEps', 'koilonKnifeN', 'koilonM1', 'koilonSwirl', 'koilonPhase']) {
      const el = $('#' + k); if (!el) continue;
      el.addEventListener('input', () => {
        const v = +el.value;
        if (k === 'koilonSkew') { params.koilonSkew = v; if (v === 0) params.koilonZ = params.koilonR; }
        else if ((k === 'koilonR' || k === 'koilonZ') && params.koilonSkew === 0) { params.koilonR = v; params.koilonZ = v; }
        else params[k] = v;
        syncControlUI(); updateKoilonFlow();
      });
    }
    ui.btnFourier.addEventListener('click', () => { runFourierReadout('manual'); });
    ui.btnScanM0.addEventListener('click', () => {
      ui.m0ScanReadout.textContent = '网格扫描中：19θ × 11Δx × 3相位 = 627 状态…'; ui.m0HeatmapReadout.textContent = '正在重算m=0场、闭合ψ等值线及ι…';
      setTimeout(() => { try { const r = scanM0FluxStates(); ui.m0ScanReadout.textContent = formatM0Scan(r); } catch (e) { ui.m0ScanReadout.textContent = '网格扫描失败：' + e.message; } }, 30);
    });
    ui.m0HeatmapPhase.addEventListener('change', () => { if (lastM0Grid) { lastM0Grid.heatmapPhase = ui.m0HeatmapPhase.value; drawM0Heatmap(lastM0Grid, lastM0Grid.heatmapPhase); ui.m0ScanReadout.textContent = formatM0Scan(lastM0Grid); } });
    ui.btnExportM0GridCsv.addEventListener('click', () => { try { const x = downloadM0GridCsv(); ui.m0ScanReadout.textContent = '已导出 ' + x.name + '（' + x.rows + '行数据，' + x.size + 'B）\n' + formatM0Scan(lastM0Grid); } catch (e) { ui.m0HeatmapReadout.textContent = e.message; } });
    ui.btnExportM0HeatmapPng.addEventListener('click', () => { try { const x = downloadM0HeatmapPng(); ui.m0HeatmapReadout.textContent = '已导出 ' + x.name + '（' + x.width + '×' + x.height + '）'; } catch (e) { ui.m0HeatmapReadout.textContent = e.message; } });
    ui.btnScanM0Extended.addEventListener('click', () => {
      ui.m0ExtScanReadout.textContent = '扩展维度扫描中：9θ × 5Δx × 5Br × 5相位t = 1125 状态…'; ui.m0ExtHeatmapReadout.textContent = '正在重算每状态的m=0场与闭合ψ转数…';
      setTimeout(() => { try { const r = scanM0ExtendedGrid(); ui.m0ExtScanReadout.textContent = formatM0ExtendedScan(r); } catch (e) { ui.m0ExtScanReadout.textContent = '扩展维度扫描失败：' + e.message; } }, 30);
    });
    ui.btnExportM0ExtendedGridCsv.addEventListener('click', () => { try { const x = downloadM0ExtendedCsv(); ui.m0ExtScanReadout.textContent = '已导出 ' + x.name + '（' + x.rows + '行，' + x.size + 'B）\n' + formatM0ExtendedScan(lastM0ExtGrid); } catch (e) { ui.m0ExtScanReadout.textContent = e.message; } });
    ui.btnExportM0ExtendedHeatmapPng.addEventListener('click', () => { try { const x = downloadM0ExtendedHeatmapPng(); ui.m0ExtHeatmapReadout.textContent = '已导出 ' + x.name + '（' + x.width + '×' + x.height + '）'; } catch (e) { ui.m0ExtHeatmapReadout.textContent = e.message; } });
    ui.btnScanM0Boundary.addEventListener('click', () => {
      ui.m0BoundaryReadout.textContent = '局部加密中：主网格跳变区1mm细扫 + 二分 + 跨格T编号匹配…';
      setTimeout(() => { try { const r = scanM0BifurcationBoundary(); ui.m0BoundaryReadout.textContent = formatM0Boundary(r); } catch (e) { ui.m0BoundaryReadout.textContent = '边界局部加密失败：' + e.message; } }, 30);
    });
    ui.btnExportM0BoundaryCsv.addEventListener('click', () => { try { const x = downloadM0BoundaryCsv(); ui.m0BoundaryReadout.textContent = '已导出 ' + x.name + '（' + x.rows + '边界事件，' + x.size + 'B）\n' + formatM0Boundary(lastM0Boundary); } catch (e) { ui.m0BoundaryReadout.textContent = e.message; } });
    ui.analysisNotes.addEventListener('toggle', () => { if (ui.analysisNotes.open) { lastFourierAutoSig = ''; lastFourierAutoAt = -1e9; runFourierReadout('open'); } });
    ui.btnGapCompare.addEventListener('click', openGapCompareDialog);
    ui.closeGapDialog.addEventListener('click', closeGapCompareDialog);
    $('#ocCompareBtn').addEventListener('click', openOcCompareDialog); $('#closeOcDialog').addEventListener('click', closeOcCompareDialog); const ocCmpDlg = $('#ocCompareDialog'); ocCmpDlg.addEventListener('click', (e) => { if (e.target === ocCmpDlg) closeOcCompareDialog(); });
    ui.gapCompareDialog.addEventListener('click', (e) => { if (e.target === ui.gapCompareDialog) closeGapCompareDialog(); });
    ui.btnExportGapCsv.addEventListener('click', downloadDataPackage);
    ui.btnExportGif.addEventListener('click', () => { exportGifSticker(true).catch((e) => { if (ui.btnExportGif) ui.btnExportGif.title = 'GIF导出失败：' + e.message; if (ui.gifMode) ui.gifMode.title = 'GIF导出失败：' + e.message; }); });
    for (const el of [ui.gifMode, ui.gifFrames, ui.gifOverlay]) el.addEventListener('change', () => { lastGifModeSummary = ''; lastHudDraw = -1e9; });
    // Independent 3D line layers + probes.
    for (const [key, el] of [['showLocalLines', ui.showLocalLines], ['showGlobalLines', ui.showGlobalLines], ['showFieldProbes', ui.showFieldProbes], ['fieldLineFar', ui.fieldLineFar]]) {
      el.addEventListener('change', () => {
        params[key] = el.checked; updateFieldLines(true);
        if (key === 'fieldLineFar' && el.checked) autoFrameFieldLines();
      });
    }
    ui.fieldLineColorMode.addEventListener('change', () => { params.fieldLineColorMode = ui.fieldLineColorMode.value === 'magnitude' ? 'magnitude' : 'termination'; updateFieldLines(true); });
    ui.btnAutoFrameFieldLines.addEventListener('click', () => { autoFrameFieldLines(); });
    ui.btnExportFieldLinesCsv.addEventListener('click', () => {
      try { const x = downloadFieldLineTermCsv(); ui.fieldLineMeshTelemetry.textContent += ' ；已导出终止CSV ' + x.rows + '行/' + x.size + 'B'; }
      catch (e) { ui.fieldLineMeshTelemetry.textContent = '场线终止CSV导出失败：' + e.message; }
    });
    ui.btnFluxAudit.addEventListener('click', () => {
      try { ui.fluxAuditReadout.textContent = formatFluxAudit(computeFluxAudit()); }
      catch (e) { ui.fluxAuditReadout.textContent = '磁通积分失败：' + e.message; }
    });
    for (const [key, el] of [['fluxTargetRadius', ui.fluxTargetRadius], ['fluxOuterRadius', ui.fluxOuterRadius]]) {
      el.addEventListener('input', () => { params[key] = +el.value; syncControlUI(); ui.fluxAuditReadout.textContent = '磁通积分参数已改；点“积分磁通”重新计算当前θ/Δx/相位下的面通量。'; });
    }
    ui.btnTorqueAudit.addEventListener('click', () => {
      ui.torqueAuditReadout.textContent = '闭合转矩台账审计运行中：多组几何 × 512θ/圈 + 块bootstrap…';
      setTimeout(() => { try { ui.torqueAuditReadout.textContent = formatTorqueLedger(runTorqueLedgerAudit()); } catch (e) { ui.torqueAuditReadout.textContent = '转矩台账审计失败：' + e.message; } }, 30);
    });
    ui.btnExportTorqueCsv.addEventListener('click', () => { try { const x = downloadTorqueLedgerCsv(); ui.torqueAuditReadout.textContent += ' ；已导出 ' + x.name + '（' + x.rows + '行/' + x.size + 'B）'; } catch (e) { ui.torqueAuditReadout.textContent = '转矩台账CSV导出失败：' + e.message; } });
    ui.fieldLineDensity.addEventListener('input', () => {
      params.fieldLineDensity = +ui.fieldLineDensity.value; syncControlUI(); updateFieldLines(true);
    });
    ui.fieldProbeSpeed.addEventListener('input', () => {
      params.fieldProbeSpeed = +ui.fieldProbeSpeed.value; syncControlUI();
    });
    ui.drive.addEventListener('change', () => { lastHudDraw = -1e9; });
  }

  function kick() {
    const before = 0.5 * PHYS_CONST.Irotor * sim.w * sim.w;
    sim.w += 22 * RPM;
    refreshHypInstantaneous();
    const after = 0.5 * PHYS_CONST.Irotor * sim.w * sim.w;
    sim.work += after - before;
    if (sim.guard) { sim.guard = false; sim.playing = true; }
    else if (!sim.playing) { sim.playing = true; }
    syncPlayButton();
    lastHudDraw = -1e9;
  }

  function onPlayPause() {
    if (sim.guard) {
      // reset guard state; if the user lowered drive/damping this will run normally again
      sim.guard = false; sim.playing = true;
    } else {
      sim.playing = !sim.playing;
    }
    syncPlayButton();
    lastHudDraw = -1e9;
  }

  ui.btnPlay.addEventListener('click', onPlayPause);
  ui.btnKick.addEventListener('click', kick);
  ui.btnTune.addEventListener('click', () => applyTunePlan('ideal'));
  ui.planBtns.forEach((b) => b.addEventListener('click', () => applyTunePlan(b.dataset.plan)));
  ui.btnReset.addEventListener('click', () => {
    if (sim.guard) sim.playing = true;
    sim.guard = false; resetSim(); syncPlayButton(); lastHudDraw = -1e9;
  });
  ui.btnCameraReset.addEventListener('click', resetOrbit);

  // parameter console = collapsible drawer on every viewport; 2D field dock stays separate
  let panelOpen = false;
  function setPanel(open) {
    panelOpen = !!open;
    ui.panel.classList.toggle('open', panelOpen);
    document.body.classList.toggle('panel-open', panelOpen);
    ui.panelToggle.setAttribute('aria-expanded', String(panelOpen));
    ui.panel.inert = !panelOpen;
    if (ui.panelToggleText) ui.panelToggleText.textContent = panelOpen ? '收起参数' : '参数面板';
    updateProjection(); updateCamera();
  }
  function syncMode() {
    ui.panel.inert = !panelOpen;
    ui.panelToggle.setAttribute('aria-expanded', String(panelOpen));
    if (ui.panelToggleText) ui.panelToggleText.textContent = panelOpen ? '收起参数' : '参数面板';
    updateProjection(); updateCamera();
  }
  ui.panelToggle.addEventListener('click', () => setPanel(!panelOpen));
  ui.closePanel.addEventListener('click', () => setPanel(false));
  ui.scrim.addEventListener('click', () => setPanel(false));
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && panelOpen) setPanel(false);
    if ((e.code === 'Space') && !e.repeat) {
      const tag = (document.activeElement && document.activeElement.tagName) || '';
      if (!/INPUT|SELECT|TEXTAREA|BUTTON|SUMMARY/.test(tag)) { e.preventDefault(); onPlayPause(); }
    }
  });
  if (mqMobile.addEventListener) mqMobile.addEventListener('change', syncMode); else mqMobile.addListener(syncMode);
  const onWideChange = () => setPanel(mqWide.matches);
  if (mqWide.addEventListener) mqWide.addEventListener('change', onWideChange); else mqWide.addListener(onWideChange);

  /* ───────────────────────────── HUD rendering ───────────────────────────── */
  const g2d = ui.energyChart.getContext('2d');
  let lastHudDraw = -1e9;
  let fps = 0, fpsFrames = 0, fpsAcc = 0;

  function drawEnergyGraph() {
    const rect = ui.energyChart.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.round(rect.width * dpr), ph = Math.round(rect.height * dpr);
    if (ui.energyChart.width !== pw || ui.energyChart.height !== ph) { ui.energyChart.width = pw; ui.energyChart.height = ph; }
    g2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    g2d.clearRect(0, 0, rect.width, rect.height);
    if (hist.t.length < 2) return;
    const padL = 34, padR = 5, padT = 8, padB = 12;
    const pw2 = rect.width - padL - padR, ph2 = rect.height - padT - padB;
    let maxV = 0.02, minV = 0;
    for (let i = 0; i < hist.t.length; i++) {
      maxV = Math.max(maxV, hist.mech[i], hist.heat[i], hist.work[i], hist.hyp[i]);
      minV = Math.min(minV, hist.heat[i], hist.work[i], hist.hyp[i]);
    }
    const yMax = maxV * 1.16;
    const yMin = minV < 0 ? minV * 1.16 : 0;
    const ySpan = yMax - yMin;
    const t0 = Math.max(0, hist.t[hist.t.length - 1] - 24), t1 = Math.max(hist.t[hist.t.length - 1], t0 + 0.05);
    const g = g2d;
    // grid
    g.font = '500 8.5px Bahnschrift, "Segoe UI", sans-serif';
    g.textBaseline = 'middle'; g.textAlign = 'right';
    for (let k = 0; k <= 2; k++) {
      const y = padT + ph2 * (1 - k / 2);
      g.strokeStyle = 'rgba(151, 186, 245, 0.10)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(padL, y + 0.5); g.lineTo(rect.width - padR, y + 0.5); g.stroke();
      g.fillStyle = 'rgba(128, 151, 182, 0.9)';
      g.fillText((yMin + ySpan * k / 2).toFixed(k === 0 ? (yMin < 0 ? 1 : 0) : 1), padL - 5, y);
    }
    const X = (t) => padL + ((t - t0) / (t1 - t0)) * pw2;
    const Y = (v) => padT + ph2 * (1 - (Math.min(v, yMax) - yMin) / ySpan);
    const first = hist.t.findIndex((t) => t >= t0); const start = first < 0 ? 0 : first;
    const drawSeries = (arr, color, width, fill) => {
      g.beginPath();
      for (let i = start; i < hist.t.length; i++) { const x = X(hist.t[i]), y = Y(arr[i]); if (i === start) g.moveTo(x, y); else g.lineTo(x, y); }
      g.strokeStyle = color; g.lineWidth = width; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke();
      if (fill) {
        g.lineTo(X(hist.t[hist.t.length - 1]), padT + ph2); g.lineTo(X(hist.t[start]), padT + ph2); g.closePath();
        const gr = g.createLinearGradient(0, padT, 0, padT + ph2);
        gr.addColorStop(0, 'rgba(101,227,255,0.18)'); gr.addColorStop(1, 'rgba(101,227,255,0.0)');
        g.fillStyle = gr; g.fill();
      }
    };
    drawSeries(hist.mech, '#65e3ff', 1.7, true);
    drawSeries(hist.heat, '#ffb05d', 1.6, false);
    drawSeries(hist.work, '#bda8ff', 1.4, false);
    drawSeries(hist.hyp, '#ff8fd8', 1.6, false);
    g.textAlign = 'left'; g.fillStyle = 'rgba(122, 147, 182, 0.8)';
    g.fillText('t / s  →', padL + 2, rect.height - 5);
    g.textAlign = 'right'; g.fillText(t1.toFixed(1), rect.width - padR, rect.height - 5);
  }

  function statusInfo() {
    if (sim.guard) return { text: '数值保护停机', cls: 'is-warn' };
    if (!sim.playing) return { text: '已暂停', cls: 'is-idle' };
    if (params.hypothesisMode && sim.hypPowerW > 1e-9) return { text: '假说自激 · 结构耦合供能中', cls: 'is-warn' };
    if (params.drive !== 0) return { text: '外部驱动中', cls: '' };
    const e = physics.mechEnergy(sim.theta, sim.w);
    if (params.pairPhasesDeg.every((v) => Math.abs(v - 180) < 1e-6) && Math.abs(sim.w) < 0.02) return { text: '全对 180° 反相 · 净磁力矩≈0', cls: 'is-idle' };
    if (params.damping === 0 && params.drive === 0 && Math.abs(sim.w) > 0.02) return { text: '无耗散 · 机械能守恒', cls: '' };
    if (e.total * 1000 < 0.03 && Math.abs(sim.w) < 0.015) return { text: '已锁定 · 势能井底', cls: 'is-idle' };
    return { text: '自由衰减', cls: '' };
  }

  function fmtSigned(v, d) { const s = Math.abs(v).toFixed(d); return (v > 0 ? '+' : v < 0 ? '−' : '') + s; }

  function updateHud(now) {
    if (now - lastHudDraw < 90) return;
    lastHudDraw = now;
    const rpm = sim.w / RPM;
    ui.rpmRotor.textContent = fmtSigned(rpm, 1);
    let angle = sim.theta * DEG;
    angle = ((angle + 180) % 360 + 360) % 360 - 180;
    ui.rotorAngle.textContent = fmtSigned(angle, 1);
    const e = physics.mechEnergy(sim.theta, sim.w);
    ui.kineticEnergy.textContent = (e.K * 1000).toFixed(1);
    ui.mechEnergy.textContent = (e.total * 1000).toFixed(1);
    const residual = ledgerEnergy().residual;
    ui.closureErr.textContent = fmtSigned(residual * 1e6, 1);
    ui.hypWorkVal.textContent = (sim.hypWork * 1000).toFixed(2);
    ui.simClock.textContent = sim.t.toFixed(1);
    if (ui.ocReadout) {
      if (params.layoutMode === 'oc' && physics.layout === 'oc') {
        const rr = [0, 1, 2].map(j => (sim.ocOmega[j] / RPM).toFixed(1));
        ui.ocReadout.textContent = 'OC MPMM点偶极模型：转子 ' + rpm.toFixed(1) + ' rpm · 3枚间隙滑动/转动环 ' + rr.join(' / ') + ' rpm · t=' + sim.t.toFixed(2) + 's\n' + '槽位 A/B/C=#' + physics.ocSlots.join('/#') + '（13等分） · 离台面高度 ' + [params.ocStatorHeightA, params.ocStatorHeightB, params.ocStatorHeightC].join('/') + 'mm（相对转子面 ' + physics.ocHeightM.map(v => (v * 1000).toFixed(0)).join('/') + 'mm） · Br=' + params.br.toFixed(2) + 'T\n' + 'Krot=' + (e.Krotor * 1000).toFixed(3) + 'mJ · K环=' + (e.Ksecondary * 1000).toFixed(3) + 'mJ · U=' + (e.U * 1000).toFixed(3) + 'mJ · 账本残差=' + (residual * 1e6).toFixed(1) + 'µJ · 热=' + (sim.heat * 1000).toFixed(3) + 'mJ\n' + physics.Nr + '枚D48圆柱轴向充磁、横卧于正' + physics.Nr + '边形各边中点；红端=N极，沿切向交替。A/B/C是3枚径向充磁带孔R834DIA环，套在螺杆上有径向间隙可滑动/转动，无轴承；当前模型只积分转动，不求解径向滑动/倾斜。非CAD实测、无额外能量结论。';
      } else if (ui.ocReadout.textContent.indexOf('OC MPMM') === 0) ui.ocReadout.textContent = 'OC布局未启用。切到“OC MPMM复刻布局”后会显示水平转子与三枚自由转动的定子磁环；初始梯度高度默认-12/0/+12mm，可分别调。';
    }
    if (params.layoutMode === 'oc' && physics.layout === 'oc') updateOcAuditLive();
    updateWorkbenchStatus();
    updateHypReadout();
    if (ui.btnExportGif && ui.gifMode && !gifExportBusy) {
      const gifModeNow = ui.gifMode.value, frameStr = ui.gifFrames ? ui.gifFrames.value : '18', ov = ui.gifOverlay ? ui.gifOverlay.value : 'abs';
      const gifSummary = (gifModeNow === 'actual' ? '真机当前 · ' + Math.abs(sim.w / RPM).toFixed(2) + ' rpm' + (sim.w < 0 ? ' 反转' : '') : '假说巡航 · ' + (sim.hypIdleRpm > 0 ? sim.hypIdleRpm : 22.240186).toFixed(2) + ' rpm') + ' · ' + frameStr + '帧 · ' + (ov === 'signed' ? 'Bx±' : ov === 'vector' ? 'B矢量' : '|B|');
      if (gifSummary !== lastGifModeSummary) { lastGifModeSummary = gifSummary; const gs = ui.btnExportGif.querySelector('small'); if (gs) gs.textContent = gifSummary; }
    }
    ui.fpsVal.textContent = fps ? String(fps) : '—';
    ui.triVal.textContent = renderer.info.render.triangles ? renderer.info.render.triangles.toLocaleString('en-US') : '—';
    const st = statusInfo();
    if (ui.status.textContent !== st.text) ui.status.textContent = st.text;
    ui.status.className = 'status-pill ' + st.cls;
    drawEnergyGraph();
  }

