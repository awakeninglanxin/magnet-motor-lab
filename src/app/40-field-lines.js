  /* ───────────────────── 2D |B| cloud map + 3D field glyphs ───────────────────── */
  // The reference clip is a 2D scalar magnetostatic map: |B| rendered with a rainbow
  // palette and iso-lines. Here B is the superposition of the SAME point dipoles
  // that generate U(theta) (no FE mesh, no new force law). The 3D glyph layer is
  // sampled from the same field in the left-hand three.js world.
  const FIELD_N = 160, FIELD_HALF = 1.66, FIELD_DECADES = 3.2;
  const FIELD_STOPS = [
    [0.00, 3, 4, 15], [0.10, 11, 15, 61], [0.22, 19, 27, 216], [0.32, 0, 107, 255],
    [0.44, 0, 216, 245], [0.55, 29, 255, 193], [0.65, 97, 255, 85], [0.75, 217, 255, 46],
    [0.84, 255, 208, 46], [0.92, 255, 122, 33], [1.00, 255, 51, 43]
  ];
  const FIELD_LUT = new Uint8Array(256 * 3);
  (function buildFieldLut() {
    for (let i = 0; i < 256; i++) {
      const t = i / 255; let k = 0;
      while (k < FIELD_STOPS.length - 2 && t > FIELD_STOPS[k + 1][0]) k++;
      const a = FIELD_STOPS[k], b = FIELD_STOPS[k + 1];
      const f = clamp((t - a[0]) / (b[0] - a[0]), 0, 1);
      FIELD_LUT[i * 3] = Math.round(a[1] + (b[1] - a[1]) * f);
      FIELD_LUT[i * 3 + 1] = Math.round(a[2] + (b[2] - a[2]) * f);
      FIELD_LUT[i * 3 + 2] = Math.round(a[3] + (b[3] - a[3]) * f);
    }
  })();
  const fieldWork = { mag: new Float32Array(FIELD_N * FIELD_N), norm: new Float32Array(FIELD_N * FIELD_N) };
  const fieldOff = document.createElement('canvas'); fieldOff.width = FIELD_N; fieldOff.height = FIELD_N;
  const fieldOffCtx = fieldOff.getContext('2d');
  const fieldCtx = ui.fieldCanvas.getContext('2d');
  const fieldStats = { grid: FIELD_N, maxSlice_mT: 0, minColor_mT: 0, sliceXWorld: 0.6, contours: 5, arrows: 0, arrowSamples: 0, arrowMax_mT: 0 };
  let fieldLastSig = '';
  let lastFieldFrame = -1e9;

  function fieldSliceXWorld() {
    if (params.layoutMode === 'oc') {
      const key = { ocA: 'ocHeightA', ocB: 'ocHeightB', ocC: 'ocHeightC' }[params.fieldSliceOc] || 'ocHeightB';
      return params[key] / 100; // relative-to-rotor-plane mm -> world; physics local x == OC vertical axis
    }
    const half = params.gapMm / 200;
    return params.fieldSlice === 'left' ? -half : params.fieldSlice === 'mid' ? 0 : half;
  }
  function syncFieldSliceControl() {
    if (!ui.fieldSlice) return;
    if (params.layoutMode === 'oc') {
      const rows = [['ocC', 'C', '上'], ['ocB', 'B', '中'], ['ocA', 'A', '下']].map(([v, j, level]) => ({ v, j, level, h: +params['ocStatorHeight' + j] })).sort((a, b) => b.h - a.h);
      ui.fieldSlice.innerHTML = rows.map((r) => '<option value="' + r.v + '">' + r.level + ' · 定子' + r.j + '磁环赤道面（离台面+' + r.h + 'mm；相对转子面' + (params['ocHeight' + r.j] >= 0 ? '+' : '') + params['ocHeight' + r.j] + 'mm）</option>').join('');
      if (!['ocA', 'ocB', 'ocC'].includes(params.fieldSliceOc)) params.fieldSliceOc = 'ocB';
      ui.fieldSlice.value = params.fieldSliceOc;
    } else {
      ui.fieldSlice.innerHTML = '<option value="right">右外层所在面（+a）</option><option value="mid">中心转子中面（x = 0）</option><option value="left">左外层所在面（−a）</option>';
      ui.fieldSlice.value = ['left', 'mid', 'right'].includes(params.fieldSlice) ? params.fieldSlice : 'mid';
    }
  }
  function fieldSignature() {
    return [params.layoutMode, params.fieldSlice, params.fieldSliceOc, params.ocHeightA, params.ocHeightB, params.ocHeightC, params.ocRotorSides, params.ocSlotA, params.ocSlotB, params.ocSlotC, sim.ocAngles.join(','), params.statorCount, params.rotorCount, params.pattern,
      params.pairPhasesDeg.join(','), params.br, params.gapMm, sim.theta.toFixed(4), params.fieldLineFar ? 1 : 0,
      params.showFieldContours ? 1 : 0, params.showFieldRotorProjection ? 1 : 0, params.showFieldStatorProjection ? 1 : 0,
      params.showEggOutline ? 1 : 0].join('|');
  }
  function fmtFieldValue(v) {
    if (!isFinite(v)) return '—';
    if (v >= 100) return v.toFixed(0);
    if (v >= 10) return v.toFixed(1);
    if (v >= 1) return v.toFixed(2);
    if (v >= 0.1) return v.toFixed(3);
    return v.toExponential(1);
  }

  function drawFieldMap(force) {
    const sig = fieldSignature();
    if (!force && sig === fieldLastSig) return;
    const rect = ui.fieldCanvas.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return;
    const N = FIELD_N, mags = fieldWork.mag, norm = fieldWork.norm;
    const xWorld = fieldSliceXWorld(), xM = xWorld * 0.1;
    let hi = 0;
    for (let iy = 0; iy < N; iy++) {
      const yW = FIELD_HALF * (1 - 2 * (iy + 0.5) / N);
      for (let ix = 0; ix < N; ix++) {
        const zW = FIELD_HALF * (2 * (ix + 0.5) / N - 1);
        const b = physics.fieldAt(xM, yW * 0.1, zW * 0.1, sim.theta, 0.014);
        const mT = Math.hypot(b[0], b[1], b[2]) * 1000;
        mags[iy * N + ix] = mT;
        if (mT > hi) hi = mT;
      }
    }
    if (!(hi > 1e-9)) hi = 1e-6;
    const lo = hi / Math.pow(10, FIELD_DECADES);
    const img = fieldOffCtx.createImageData(N, N), px = img.data;
    for (let i = 0; i < N * N; i++) {
      const v = mags[i];
      let t = 0;
      if (v > hi * 1e-8) t = clamp((Math.log10(v / hi) + FIELD_DECADES) / FIELD_DECADES, 0, 1);
      norm[i] = t;
      const k = Math.min(255, Math.max(0, Math.round(t * 255))) * 3;
      px[i * 4] = FIELD_LUT[k]; px[i * 4 + 1] = FIELD_LUT[k + 1]; px[i * 4 + 2] = FIELD_LUT[k + 2]; px[i * 4 + 3] = 255;
    }
    fieldOffCtx.putImageData(img, 0, 0);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.max(1, Math.round(rect.width * dpr)), ch = Math.max(1, Math.round(rect.height * dpr));
    if (ui.fieldCanvas.width !== cw || ui.fieldCanvas.height !== ch) { ui.fieldCanvas.width = cw; ui.fieldCanvas.height = ch; }
    const g = fieldCtx;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, rect.width, rect.height);
    g.fillStyle = '#02040c'; g.fillRect(0, 0, rect.width, rect.height);
    const side = Math.min(rect.width, rect.height), ox = (rect.width - side) / 2, oy = (rect.height - side) / 2;
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(fieldOff, ox, oy, side, side);
    const sx = side / (2 * FIELD_HALF), cx = ox + side / 2, cy = oy + side / 2;
    const pxOf = (z, y) => [cx + z * sx, cy - y * sx];

    // faint measurement grid + centre crosshair, as in a 2D field solver viewport
    g.save(); g.lineWidth = 0.6; g.strokeStyle = 'rgba(174,213,255,0.075)'; g.beginPath();
    for (let q = -1.5; q <= 1.501; q += 0.5) {
      const gx = cx + q * sx, gy = cy - q * sx;
      g.moveTo(gx, oy); g.lineTo(gx, oy + side); g.moveTo(ox, gy); g.lineTo(ox + side, gy);
    }
    g.stroke(); g.strokeStyle = 'rgba(205,232,255,0.16)'; g.beginPath();
    g.moveTo(cx, oy); g.lineTo(cx, oy + side); g.moveTo(ox, cy); g.lineTo(ox + side, cy); g.stroke();
    g.restore();

    // marching-squares iso-lines at five |B| levels (log-normalised colour coordinate)
    const MS = [
      [], [[3, 0]], [[0, 1]], [[3, 1]], [[1, 2]], [[3, 0], [1, 2]], [[0, 2]], [[3, 2]],
      [[2, 3]], [[0, 2]], [[0, 1], [2, 3]], [[1, 2]], [[1, 3]], [[0, 1]], [[3, 0]], []
    ];
    const levels = params.showFieldContours ? [0.34, 0.48, 0.62, 0.75, 0.87] : [];
    g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
    for (let li = 0; li < levels.length; li++) {
      const lev = levels[li]; g.beginPath();
      for (let iy = 0; iy < N - 1; iy++) for (let ix = 0; ix < N - 1; ix++) {
        const i0 = iy * N + ix;
        const v0 = norm[i0], v1 = norm[i0 + 1], v2 = norm[i0 + N + 1], v3 = norm[i0 + N];
        const mask = (v0 >= lev ? 1 : 0) | (v1 >= lev ? 2 : 0) | (v2 >= lev ? 4 : 0) | (v3 >= lev ? 8 : 0);
        const pairs = MS[mask]; if (!pairs.length) continue;
        const edge = (e) => {
          if (e === 0) return [ix + (lev - v0) / (v1 - v0), iy];
          if (e === 1) return [ix + 1, iy + (lev - v1) / (v2 - v1)];
          if (e === 2) return [ix + (lev - v3) / (v2 - v3), iy + 1];
          return [ix, iy + (lev - v0) / (v3 - v0)];
        };
        for (let p = 0; p < pairs.length; p++) {
          const a = edge(pairs[p][0]), b = edge(pairs[p][1]);
          g.moveTo(ox + side * (a[0] + 0.5) / N, oy + side * (a[1] + 0.5) / N);
          g.lineTo(ox + side * (b[0] + 0.5) / N, oy + side * (b[1] + 0.5) / N);
        }
      }
      g.strokeStyle = 'rgba(218,244,255,' + (0.2 + li * 0.035).toFixed(3) + ')';
      g.lineWidth = 0.68; g.stroke();
    }
    g.restore();

    // transparent physical outlines, split into independent stator / rotor projection layers
    g.save();
    const circle = (radius) => { g.beginPath(); g.arc(cx, cy, radius * sx, 0, TAU); g.stroke(); };
    if (params.showFieldStatorProjection) {
      if (physics.layout === 'oc') {
        g.lineWidth = 1.1; g.strokeStyle = 'rgba(204,234,255,0.48)'; circle(OC_CONST.rotorDiscRWorld * 0.86);
        for (let j = 0; j < physics.stator.length; j++) { const st = physics.stator[j], p = pxOf(st.z / 0.1, st.y / 0.1); g.beginPath(); g.arc(p[0], p[1], OC_CONST.statorOuterRWorld * sx, 0, TAU); g.stroke(); }
      } else {
        g.lineWidth = 1.1; g.strokeStyle = 'rgba(204,234,255,0.58)'; circle(GEO.statorOuterR);
        g.lineWidth = 0.85; g.strokeStyle = 'rgba(190,224,255,0.40)'; circle(GEO.statorBoreR);
        g.lineWidth = 0.8; g.strokeStyle = 'rgba(255,241,206,0.54)';
        for (let j = 0; j < physics.Ns; j++) {
          const st = physics.stator[physics.Ns + j];
          const p = pxOf(st.z, st.y);
          g.beginPath(); g.arc(p[0], p[1], GEO.outerMagR * sx, 0, TAU); g.stroke();
        }
      }
    }
    if (params.showFieldRotorProjection) {
      const rotorProjectionR = physics.layout === 'oc' ? OC_CONST.rotorDiscRWorld * 0.86 : GEO.rotorR;
      g.lineWidth = 0.85; g.strokeStyle = 'rgba(190,224,255,0.40)'; circle(rotorProjectionR);
      g.fillStyle = 'rgba(214,235,255,0.06)'; g.beginPath(); g.arc(cx, cy, rotorProjectionR * sx, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(215,240,255,0.52)';
      for (let l = 0; l < physics.Nr; l++) {
        const a = physics.rotorBase[l] + sim.theta;
        const p = pxOf((physics.layout === 'oc' ? OC_CONST.rotorOrbitM : PHYS_CONST.rotorOrbitM) / 0.1 * Math.sin(a), (physics.layout === 'oc' ? OC_CONST.rotorOrbitM : PHYS_CONST.rotorOrbitM) / 0.1 * Math.cos(a));
        g.beginPath(); g.arc(p[0], p[1], (physics.layout === 'oc' ? OC_CONST.rotorMagRWorld : GEO.rotorMagR) * sx, 0, TAU); g.stroke();
      }
    }
    g.restore();

    // Golden-limit egg spiral reference (design overlay only; not an extra field term).
    // Fibonacci mode uses the source page's per-layer k_n=F(n+1)/F(n+2), b_n=F(n+3)/F(n+2),
    // amp=sqrt(n); fixed mode keeps the fitted golden boundary as a fixed mother shape.
    if (params.showEggOutline) {
      const spiral = getEggSpiral(), SN = spiral.N;
      g.save(); g.lineJoin = 'round';
      for (let idx = 0; idx < spiral.layers.length; idx++) {
        const layer = idx + 1, pts = spiral.layers[idx];
        g.beginPath();
        for (let i = 0; i < pts.length; i++) {
          const p = pxOf(pts[i][0], pts[i][1]);
          if (i === 0) g.moveTo(p[0], p[1]); else g.lineTo(p[0], p[1]);
        }
        g.closePath();
        if (layer === SN) { g.strokeStyle = 'rgba(7, 12, 24, 0.76)'; g.lineWidth = 3.1; g.stroke(); }
        g.strokeStyle = layer === SN ? '#ffd166' : 'rgba(255, 205, 104, ' + (0.27 + 0.58 * layer / SN).toFixed(3) + ')';
        g.lineWidth = layer === SN ? 1.45 : (0.64 + 0.45 * layer / SN); g.stroke();
      }
      g.restore();
    }

    ui.fieldBadge.textContent = 'YZ 截面 · x = ' + (xWorld >= 0 ? '+' : '') + (xWorld * 100).toFixed(1) + ' mm';
    ui.fieldMin.textContent = fmtFieldValue(lo) + ' mT';
    ui.fieldMax.textContent = fmtFieldValue(hi) + ' mT';
    fieldStats.grid = N; fieldStats.maxSlice_mT = hi; fieldStats.minColor_mT = lo; fieldStats.sliceXWorld = xWorld;
    fieldStats.contours = params.showFieldContours ? 5 : 0;
    fieldStats.statorProjection = params.showFieldStatorProjection;
    fieldStats.rotorProjection = params.showFieldRotorProjection;
    fieldStats.eggOutline = params.showEggOutline;
    fieldLastSig = sig;
  }

  const FIELD_VEC_DECADES = 1.8;
  const fieldSamples = [];
  for (const xx of [-0.9, 0, 0.9]) {
    for (let iy = -3; iy <= 3; iy++) for (let iz = -3; iz <= 3; iz++) {
      const yy = iy * 0.4, zz = iz * 0.4, rr = Math.hypot(yy, zz);
      if (rr >= 0.27 && rr <= 1.63) fieldSamples.push([xx, yy, zz]);
    }
  }
  function makeFieldArrowGeometry() {
    const shaft = new THREE.CylinderGeometry(0.027, 0.027, 0.70, 5, 1, false); shaft.translate(0, 0.35, 0);
    const head = new THREE.ConeGeometry(0.075, 0.30, 7, 1, false); head.translate(0, 0.85, 0);
    const sh = shaft.toNonIndexed(), hd = head.toNonIndexed();
    const sp = sh.attributes.position.array, hp = hd.attributes.position.array;
    const arr = new Float32Array(sp.length + hp.length); arr.set(sp, 0); arr.set(hp, sp.length);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    sh.dispose(); hd.dispose(); shaft.dispose(); head.dispose();
    return geo;
  }
  const fieldArrowMesh = new THREE.InstancedMesh(
    makeFieldArrowGeometry(),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }),
    fieldSamples.length
  );
  fieldArrowMesh.name = 'dipole-field-vectors-3d'; fieldArrowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  fieldArrowMesh.frustumCulled = false; fieldArrowMesh.renderOrder = 12; fieldArrowMesh.count = 0;
  rig.add(fieldArrowMesh);
  fieldStats.arrowSamples = fieldSamples.length;
  const fieldVecOrder = Array.from({ length: fieldSamples.length }, (_, i) => i);
  const fieldVecStore = { b: new Float32Array(fieldSamples.length * 3), mag: new Float32Array(fieldSamples.length) };
  const _Y_AXIS = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion(), _m4 = new THREE.Matrix4();
  const _pos = new THREE.Vector3(), _scale = new THREE.Vector3(), _dir = new THREE.Vector3(), _col = new THREE.Color();

  function updateFieldVectors() {
    if (!params.showField3D) { fieldArrowMesh.visible = false; fieldStats.arrows = 0; return; }
    fieldArrowMesh.visible = true;
    const n = fieldSamples.length, bs = fieldVecStore.b, mags = fieldVecStore.mag; let maxMag = 0;
    for (let i = 0; i < n; i++) {
      const s = fieldSamples[i];
      const b = physics.fieldAt(s[0] * 0.1, s[1] * 0.1, s[2] * 0.1, sim.theta, 0.018);
      bs[i * 3] = b[0]; bs[i * 3 + 1] = b[1]; bs[i * 3 + 2] = b[2];
      const mag = Math.hypot(b[0], b[1], b[2]); mags[i] = mag; if (mag > maxMag) maxMag = mag;
    }
    if (!(maxMag > 1e-15)) maxMag = 1e-15;
    let active = 0;
    fieldVecOrder.sort((a, b) => mags[b] - mags[a]);
    for (let k = 0; k < fieldVecOrder.length && active < 64; k++) {
      const i = fieldVecOrder[k];
      const mag = mags[i]; if (!(mag > maxMag * 1e-8)) continue;
      const t = clamp((Math.log10(mag / maxMag) + FIELD_VEC_DECADES) / FIELD_VEC_DECADES, 0, 1);
      if (t < 0.35) continue;
      const L = 0.065 + 0.16 * t;
      _dir.set(bs[i * 3], bs[i * 3 + 1], bs[i * 3 + 2]).normalize();
      _q.setFromUnitVectors(_Y_AXIS, _dir);
      _pos.set(fieldSamples[i][0], fieldSamples[i][1], fieldSamples[i][2]);
      _m4.compose(_pos, _q, _scale.set(L, L, L));
      fieldArrowMesh.setMatrixAt(active, _m4);
      const ki = Math.min(255, Math.max(0, Math.round(t * 255))) * 3;
      _col.setRGB(FIELD_LUT[ki] / 255, FIELD_LUT[ki + 1] / 255, FIELD_LUT[ki + 2] / 255, THREE.SRGBColorSpace);
      fieldArrowMesh.setColorAt(active, _col); active++;
    }
    fieldArrowMesh.count = active;
    fieldArrowMesh.instanceMatrix.needsUpdate = true;
    if (fieldArrowMesh.instanceColor) fieldArrowMesh.instanceColor.needsUpdate = true;
    fieldStats.arrows = active; fieldStats.arrowMax_mT = maxMag * 1000;
  }

  /* ───────────── full-3D magnetic field lines: streamlines integrated along B ───────────── */
  // Unlike the right-hand 2D slice, these curves live in the full 3D rig. Seeds sit on a
  // small cone around each magnet's north pole; forward RK4 integration follows B until
  // the line reaches a south-pole region or leaves the display box. Tubes can be coloured
  // by local |B| (original rainbow) or, by default in v3.13, by per-line termination type.
  const FIELD_LINE_STEP = 0.026, FIELD_LINE_MAX_STEPS = 150, FIELD_LINE_SOFT = 0.013;
  const FIELD_LINE_EXTENT = { x: 1.72, y: 1.88, z: 1.88 };
  // v3.9: far-field closure mode. v3.12: default ON so outer return lines close on a pole where possible.
  // The compact ±1.72/±1.88, 150-step mode remains available by unchecking the fieldLineFar control.
  // The far mode extends the integration domain to ±12 world and permits up to 3000 RK4 steps.
  const FIELD_LINE_FAR_MAX_STEPS = 3000, FIELD_LINE_FAR_EXTENT = { x: 12.0, y: 12.0, z: 12.0 };
  const FIELD_LINE_DA = 3.0;
  const FIELD_LINE_LIN = new Float32Array(256 * 3);
  (function makeFieldLineLut() {
    const c = new THREE.Color();
    for (let i = 0; i < 256; i++) {
      c.setRGB(FIELD_LUT[i * 3] / 255, FIELD_LUT[i * 3 + 1] / 255, FIELD_LUT[i * 3 + 2] / 255, THREE.SRGBColorSpace);
      FIELD_LINE_LIN[i * 3] = c.r; FIELD_LINE_LIN[i * 3 + 1] = c.g; FIELD_LINE_LIN[i * 3 + 2] = c.b;
    }
  })();
  const FIELD_LINE_TERMINATIONS = {
    poleClosed: { css: '#2ee6b0', label: '极区闭合', color: new THREE.Color('#2ee6b0') },
    farBoundary: { css: '#ffa23f', label: '远场出界', color: new THREE.Color('#ffa23f') },
    maxSteps: { css: '#ff4fa3', label: '步数上限', color: new THREE.Color('#ff4fa3') },
    other: { css: '#a9b8d0', label: '其它未闭合', color: new THREE.Color('#a9b8d0') }
  };
  function fieldLineTermType(stop) { return stop === 'poleRegion' ? 'poleClosed' : stop === 'boxBoundary' ? 'farBoundary' : stop === 'maxSteps' ? 'maxSteps' : 'other'; }
  function combineFieldLineTermTypes(a, b) { if (a === 'poleClosed' && b === 'poleClosed') return 'poleClosed'; if (a === 'maxSteps' || b === 'maxSteps') return 'maxSteps'; if (a === 'farBoundary' || b === 'farBoundary') return 'farBoundary'; return a === 'other' || b === 'other' ? 'other' : (a || b || 'other'); }
  let lastFieldLineDetails = [];
  function fieldLinePathLength(pts) { let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); return len; }
  function updateFieldLineLegendUI(counts) {
    if (!ui.fieldLegendClosed) return;
    const c = counts || { poleClosed: 0, farBoundary: 0, maxSteps: 0, other: 0 };
    ui.fieldLegendClosed.textContent = c.poleClosed || 0; ui.fieldLegendFar.textContent = c.farBoundary || 0; ui.fieldLegendMax.textContent = c.maxSteps || 0; ui.fieldLegendOther.textContent = c.other || 0;
  }
  const fieldLineGroup = new THREE.Group(); fieldLineGroup.name = '3d-magnetic-field-lines'; rig.add(fieldLineGroup);
  const fieldLineMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false });
  const fieldLineStats = { lines: 0, seeds: 0, points: 0, maxMag_mT: 0, ms: 0, mergedVertices: 0, mergedTriangles: 0, drawMeshes: 0, highDensityMode: false, probeBudget: 0, soft_m: FIELD_LINE_SOFT, step_world: FIELD_LINE_STEP, maxSteps: FIELD_LINE_MAX_STEPS };
  const fieldLineBaseline = { density: 1, lines: 0, localLines: 0, globalLines: 0, vertices: 0, triangles: 0, ms: 0 };
  let fieldLineSig = '', fieldLineLastUpdate = -1e9;
  // Moving “tracer magnetic probes” along the lines make the B-direction visible.
  // They are visual test particles following the streamlines, not Coulomb/Lorentz-force outputs.
  const FIELD_PARTICLE_MAX = 160;
  const fieldParticleMesh = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.024, 0), new THREE.MeshBasicMaterial({ color: 0xff4f9a, transparent: true, opacity: 0.96, depthWrite: false, toneMapped: false }), FIELD_PARTICLE_MAX
  );
  fieldParticleMesh.name = 'magnetic-tracer-probes-on-streamlines'; fieldParticleMesh.count = 0; fieldParticleMesh.frustumCulled = false; fieldParticleMesh.renderOrder = 14; rig.add(fieldParticleMesh);
  const fieldParticleState = { items: [], lastT: -1e9 };
  const _fieldParticleMatrix = new THREE.Matrix4();

  function traceFieldLine(seed, sources, sign = 1, maxSteps = FIELD_LINE_MAX_STEPS, extent = FIELD_LINE_EXTENT) {
    const h = FIELD_LINE_STEP, pts = [], mags = [];
    let x = seed[0], y = seed[1], z = seed[2], stop = 'maxSteps';
    for (let step = 0; step < maxSteps; step++) {
      // stop at the finite display domain
      if (Math.abs(x) > extent.x || Math.abs(y) > extent.y || Math.abs(z) > extent.z) { stop = 'boxBoundary'; break; }
      // stop when swallowed by a pole (display softening makes B finite there)
      let nearSource = false;
      for (let si = 0; si < sources.length; si++) {
        const s = sources[si], dx = x - s[0], dy = y - s[1], dz = z - s[2];
        if (dx * dx + dy * dy + dz * dz < 0.0121) { nearSource = true; break; } // 0.11 world = 11 mm
      }
      if (nearSource) { stop = 'poleRegion'; break; }
      const b0 = physics.fieldAt(x * 0.1, y * 0.1, z * 0.1, sim.theta, FIELD_LINE_SOFT);
      const m0 = Math.hypot(b0[0], b0[1], b0[2]);
      if (!(m0 > 1e-16) || !isFinite(m0)) { stop = 'zeroField'; break; }
      pts.push([x, y, z]); mags.push(m0);
      if (step === maxSteps - 1) break;
      // RK4 on dx/ds = B/|B| (world coordinates; fieldAt converts to metres)
      const k1x = sign * b0[0] / m0, k1y = sign * b0[1] / m0, k1z = sign * b0[2] / m0;
      const b1 = physics.fieldAt((x + 0.5 * h * k1x) * 0.1, (y + 0.5 * h * k1y) * 0.1, (z + 0.5 * h * k1z) * 0.1, sim.theta, FIELD_LINE_SOFT);
      const m1 = Math.hypot(b1[0], b1[1], b1[2]); if (!(m1 > 1e-16)) { stop = 'zeroField'; break; }
      const k2x = sign * b1[0] / m1, k2y = sign * b1[1] / m1, k2z = sign * b1[2] / m1;
      const b2 = physics.fieldAt((x + 0.5 * h * k2x) * 0.1, (y + 0.5 * h * k2y) * 0.1, (z + 0.5 * h * k2z) * 0.1, sim.theta, FIELD_LINE_SOFT);
      const m2 = Math.hypot(b2[0], b2[1], b2[2]); if (!(m2 > 1e-16)) { stop = 'zeroField'; break; }
      const k3x = sign * b2[0] / m2, k3y = sign * b2[1] / m2, k3z = sign * b2[2] / m2;
      const b3 = physics.fieldAt((x + h * k3x) * 0.1, (y + h * k3y) * 0.1, (z + h * k3z) * 0.1, sim.theta, FIELD_LINE_SOFT);
      const m3 = Math.hypot(b3[0], b3[1], b3[2]); if (!(m3 > 1e-16)) { stop = 'zeroField'; break; }
      const k4x = sign * b3[0] / m3, k4y = sign * b3[1] / m3, k4z = sign * b3[2] / m3;
      x += h / 6 * (k1x + 2 * k2x + 2 * k3x + k4x);
      y += h / 6 * (k1y + 2 * k2y + 2 * k3y + k4y);
      z += h / 6 * (k1z + 2 * k2z + 2 * k3z + k4z);
      if (!isFinite(x + y + z)) { stop = 'nonFinite'; break; }
    }
    return pts.length >= 7 ? { pts, mags, stop } : null;
  }

  function updateFieldLines(force) {
    const anyLineLayer = params.showLocalLines || params.showGlobalLines;
    if (!anyLineLayer) { fieldLineGroup.visible = false; fieldParticleMesh.visible = false; fieldLineStats.terminationTypes = { built: fieldLineStats.terminationTypes ? fieldLineStats.terminationTypes.built : null, shown: { poleClosed: 0, farBoundary: 0, maxSteps: 0, other: 0 } }; fieldLineStats.boundsWorld = null; updateFieldLineLegendUI(null); return; }
    fieldLineGroup.visible = true;
    const now = performance.now();
    if (!force && (now - fieldLineLastUpdate < 430)) return;
    const sig = fieldSignature();
    if (!force && sig === fieldLineSig) return;
    fieldLineLastUpdate = now;
    const t0 = performance.now();
    for (const ch of fieldLineGroup.children) ch.geometry.dispose();
    fieldLineGroup.clear();
    physics.prepareField(sim.theta);
    const sources = [], seeds = [];
    const perMagnet = Math.max(1, Math.round(3 * params.fieldLineDensity));
    for (const st of physics.stator) sources.push([st.x * 10, st.y * 10, st.z * 10]);
    for (const rr of physics._fieldRotor) sources.push([0, rr.y * 10, rr.z * 10]);
    const addSeeds = (px, py, pz, my, mz, radius) => {
      const mm = Math.hypot(my, mz); if (!(mm > 1e-15)) return;
      const ay = my / mm, az = mz / mm, ny = -az, nz = ay;
      const cone = 52 * RAD, sc = Math.sin(cone), cc = Math.cos(cone), dist = radius * 1.14;
      for (let q = 0; q < perMagnet; q++) {
        const azim = q * TAU / perMagnet, ss = Math.sin(azim);
        const dx = sc * Math.cos(azim), dy = cc * ay + sc * ss * ny, dz = cc * az + sc * ss * nz;
        seeds.push([px + dx * dist, py + dy * dist, pz + dz * dist]);
      }
    };
    for (const st of physics.stator) addSeeds(st.x * 10, st.y * 10, st.z * 10, st.my, st.mz, GEO.outerMagR);
    for (const rr of physics._fieldRotor) addSeeds(0, rr.y * 10, rr.z * 10, rr.my, rr.mz, GEO.rotorMagR);
    // Global return lines: seeds on an outer toroidal halo (r=1.70 world, midplane).
    // They are integrated in BOTH directions, so one seed yields a long field line that
    // can sweep around the whole stator and return to another pole — the “整体场” view.
    const globalSeeds = [];
    const globalCount = Math.max(4, Math.round(16 * params.fieldLineDensity));
    for (let k = 0; k < globalCount; k++) {
      const ang = k * TAU / globalCount + TAU / (2 * globalCount);
      globalSeeds.push([0, 1.70 * Math.cos(ang), 1.70 * Math.sin(ang)]);
    }
    const farMode = !!params.fieldLineFar, maxSteps = farMode ? FIELD_LINE_FAR_MAX_STEPS : FIELD_LINE_MAX_STEPS, extent = farMode ? FIELD_LINE_FAR_EXTENT : FIELD_LINE_EXTENT;
    const traces = []; let maxMag = 0, totalPts = 0, globalLines = 0;
    const termLocal = { poleRegion: 0, boxBoundary: 0, maxSteps: 0, zeroField: 0, nonFinite: 0 }, termGlobalEnds = { poleRegion: 0, boxBoundary: 0, maxSteps: 0, zeroField: 0, nonFinite: 0 }, termGlobal = { poleClosedBoth: 0, unresolvedOpen: 0 };
    let localDiscarded = 0;
    for (let seedIndex = 0; seedIndex < seeds.length; seedIndex++) {
      const sd = seeds[seedIndex], tr = traceFieldLine(sd, sources, 1, maxSteps, extent); if (!tr) { localDiscarded++; continue; }
      termLocal[tr.stop] = (termLocal[tr.stop] || 0) + 1;
      tr.scope = 'local'; tr.seedIndex = seedIndex; tr.seed = sd; tr.stops = { forward: tr.stop, backward: null }; tr.terminationType = fieldLineTermType(tr.stop);
      traces.push(tr); totalPts += tr.pts.length;
      for (const m of tr.mags) if (m > maxMag) maxMag = m;
    }
    for (let seedIndex = 0; seedIndex < globalSeeds.length; seedIndex++) {
      const gs = globalSeeds[seedIndex];
      const fw = traceFieldLine(gs, sources, 1, maxSteps, extent), bw = traceFieldLine(gs, sources, -1, maxSteps, extent);
      if (!fw && !bw) continue;
      if (fw) termGlobalEnds[fw.stop] = (termGlobalEnds[fw.stop] || 0) + 1;
      if (bw) termGlobalEnds[bw.stop] = (termGlobalEnds[bw.stop] || 0) + 1;
      const pts = [], mags = [];
      if (bw) { for (let i = bw.pts.length - 1; i >= 1; i--) { pts.push(bw.pts[i]); mags.push(bw.mags[i]); } }
      if (fw) { for (let i = 0; i < fw.pts.length; i++) { pts.push(fw.pts[i]); mags.push(fw.mags[i]); } }
      if (pts.length < 10) continue;
      traces.push({ pts, mags, global: true, scope: 'global', seedIndex, seed: gs, stops: { forward: fw ? fw.stop : null, backward: bw ? bw.stop : null }, terminationType: combineFieldLineTermTypes(fw ? fieldLineTermType(fw.stop) : 'other', bw ? fieldLineTermType(bw.stop) : 'other') }); totalPts += pts.length; globalLines++;
      if (fw && bw && fw.stop === 'poleRegion' && bw.stop === 'poleRegion') termGlobal.poleClosedBoth++; else termGlobal.unresolvedOpen++;
      for (const m of mags) if (m > maxMag) maxMag = m;
    }
    if (!(maxMag > 1e-15)) maxMag = 1e-15;
    // v3.13: per-line termination records (CSV source) + visible bounding sphere for auto-framing.
    let localRecord = 0, globalRecord = 0;
    lastFieldLineDetails = traces.map((tr) => {
      const scopeCount = tr.global ? ++globalRecord : ++localRecord;
      let maxRadius = 0, maxAbsX = 0;
      for (const p of tr.pts) { maxRadius = Math.max(maxRadius, Math.hypot(p[1], p[2])); maxAbsX = Math.max(maxAbsX, Math.abs(p[0])); }
      return {
        lineId: (tr.global ? 'G' : 'L') + scopeCount, scope: tr.global ? 'global' : 'local', lineIndex: scopeCount, seedIndex: tr.seedIndex,
        seedX: tr.seed[0], seedY: tr.seed[1], seedZ: tr.seed[2], endStopForward: tr.stops.forward || '', endStopBackward: tr.stops.backward || '',
        terminationType: tr.terminationType, terminationLabel: (FIELD_LINE_TERMINATIONS[tr.terminationType] || FIELD_LINE_TERMINATIONS.other).label,
        isClosedThroughPole: tr.terminationType === 'poleClosed', pathLengthWorld: fieldLinePathLength(tr.pts), maxRadiusWorld: maxRadius, maxAbsXWorld: maxAbsX, pointCount: tr.pts.length,
        statorCount: physics.Ns, rotorCount: physics.Nr, pattern: physics.pattern, brT: params.br, gapMm: params.gapMm, thetaDeg: sim.theta * DEG, fieldLineDensity: params.fieldLineDensity, farMode, traceLimitSteps: maxSteps
      };
    });
    const termBuilt = { poleClosed: 0, farBoundary: 0, maxSteps: 0, other: 0 }, termShown = { poleClosed: 0, farBoundary: 0, maxSteps: 0, other: 0 };
    let bx0 = Infinity, by0 = Infinity, bz0 = Infinity, bx1 = -Infinity, by1 = -Infinity, bz1 = -Infinity, visibleTraceCount = 0, visiblePointCount = 0;
    for (const tr of traces) {
      const type = tr.terminationType in termBuilt ? tr.terminationType : 'other'; termBuilt[type]++;
      const shown = tr.global ? params.showGlobalLines : params.showLocalLines; if (!shown) continue;
      termShown[type]++; visibleTraceCount++; visiblePointCount += tr.pts.length;
      for (const p of tr.pts) { bx0 = Math.min(bx0, p[0]); by0 = Math.min(by0, p[1]); bz0 = Math.min(bz0, p[2]); bx1 = Math.max(bx1, p[0]); by1 = Math.max(by1, p[1]); bz1 = Math.max(bz1, p[2]); }
    }
    fieldLineStats.terminationTypes = { built: termBuilt, shown: termShown };
    if (visibleTraceCount > 0) {
      const center = [(bx0 + bx1) / 2, (by0 + by1) / 2, (bz0 + bz1) / 2]; let radius = 0;
      for (const tr of traces) { if (!(tr.global ? params.showGlobalLines : params.showLocalLines)) continue; for (const p of tr.pts) radius = Math.max(radius, Math.hypot(p[0] - center[0], p[1] - center[1], p[2] - center[2])); }
      fieldLineStats.boundsWorld = { min: [bx0, by0, bz0], max: [bx1, by1, bz1], center, radiusWorld: radius, visibleTraceCount, visiblePointCount, scope: params.showLocalLines && params.showGlobalLines ? 'local+global' : params.showGlobalLines ? 'global' : 'local' };
    } else fieldLineStats.boundsWorld = null;
    const lineBuckets = {
      local: { pos: [], col: [], idx: [], verts: 0 },
      global: { pos: [], col: [], idx: [], verts: 0 }
    };
    for (const tr of traces) {
      const curve = new THREE.CatmullRomCurve3(tr.pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, 'centripetal', 0.5);
      const segs = Math.max(8, tr.pts.length - 1);
      const geo = new THREE.TubeGeometry(curve, segs, tr.global ? 0.0095 : 0.0085, 3, false);
      const vertCount = geo.attributes.position.count, colors = new Float32Array(vertCount * 3);
      const radialRows = 4; // TubeGeometry radialSegments=3 → 4 vertices per ring
      const termColor = FIELD_LINE_TERMINATIONS[tr.terminationType] || FIELD_LINE_TERMINATIONS.other;
      for (let i = 0; i <= segs; i++) {
        if (params.fieldLineColorMode === 'termination') {
          for (let j = 0; j < radialRows; j++) {
            const vi = (i * radialRows + j) * 3;
            colors[vi] = termColor.color.r; colors[vi + 1] = termColor.color.g; colors[vi + 2] = termColor.color.b;
          }
        } else {
          const src = Math.min(tr.mags.length - 1, Math.round(i / segs * (tr.mags.length - 1)));
          const ratio = tr.mags[src] / maxMag;
          let t = ratio > 1e-8 ? clamp((Math.log10(ratio) + FIELD_LINE_DA) / FIELD_LINE_DA, 0, 1) : 0;
          const ki = Math.min(255, Math.max(0, Math.round(t * 255))) * 3;
          for (let j = 0; j < radialRows; j++) {
            const vi = (i * radialRows + j) * 3;
            colors[vi] = FIELD_LINE_LIN[ki]; colors[vi + 1] = FIELD_LINE_LIN[ki + 1]; colors[vi + 2] = FIELD_LINE_LIN[ki + 2];
          }
        }
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      // Merge all tube segments per layer (local/global) into one draw call.  At 4×
      // density this is ~304 separate tubes → 2 meshes; vertex colours/mesh count unchanged.
      const bucket = lineBuckets[tr.global ? 'global' : 'local'], base = bucket.verts, pos = geo.attributes.position, col = geo.attributes.color, ind = geo.index;
      for (let i = 0; i < pos.count; i++) { bucket.pos.push(pos.getX(i), pos.getY(i), pos.getZ(i)); bucket.col.push(col.getX(i), col.getY(i), col.getZ(i)); }
      if (ind) for (let i = 0; i < ind.count; i++) bucket.idx.push(base + ind.getX(i));
      else for (let i = 0; i < pos.count; i++) bucket.idx.push(base + i);
      bucket.verts += pos.count; geo.dispose();
    }
    for (const key of ['local', 'global']) {
      const b = lineBuckets[key]; if (!(b.verts > 0)) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
      geo.setIndex(b.idx);
      const mesh = new THREE.Mesh(geo, fieldLineMat); mesh.name = key + '-field-lines-merged'; mesh.renderOrder = 11; mesh.frustumCulled = false;
      mesh.visible = key === 'global' ? params.showGlobalLines : params.showLocalLines; fieldLineGroup.add(mesh);
    }
    const localLines = traces.length - globalLines;
    fieldLineStats.lines = (params.showLocalLines ? localLines : 0) + (params.showGlobalLines ? globalLines : 0);
    fieldLineStats.builtLines = traces.length; fieldLineStats.localLines = localLines; fieldLineStats.globalLines = globalLines;
    fieldLineStats.shownLocalLines = params.showLocalLines ? localLines : 0; fieldLineStats.shownGlobalLines = params.showGlobalLines ? globalLines : 0;
    fieldLineStats.seeds = seeds.length + globalSeeds.length; fieldLineStats.points = totalPts; fieldLineStats.density = params.fieldLineDensity;
    fieldLineStats.farMode = farMode; fieldLineStats.maxSteps = maxSteps; fieldLineStats.extentWorld = { x: extent.x, y: extent.y, z: extent.z };
    fieldLineStats.termination = { local: termLocal, globalEnds: termGlobalEnds, globalLines: termGlobal, localDiscarded, localClosedThroughPole: termLocal.poleRegion, localUnresolved: termLocal.boxBoundary + termLocal.maxSteps + termLocal.zeroField + termLocal.nonFinite };
    updateFieldLineLegendUI(termShown);
    fieldLineStats.maxMag_mT = maxMag * 1000; fieldLineStats.ms = performance.now() - t0;
    fieldLineStats.mergedVertices = lineBuckets.local.verts + lineBuckets.global.verts;
    fieldLineStats.mergedTriangles = (lineBuckets.local.idx.length + lineBuckets.global.idx.length) / 3;
    fieldLineStats.drawMeshes = (lineBuckets.local.verts > 0 ? 1 : 0) + (lineBuckets.global.verts > 0 ? 1 : 0);
    // Tracer probes: two per visible global sweeper, then fill a density-scaled budget from local loops.
    const items = [];
    const requestedProbeBudget = Math.min(FIELD_PARTICLE_MAX, Math.max(0, Math.round(40 * params.fieldLineDensity)));
    const highDensityMode = params.fieldLineDensity > 1.5;
    const particleBudget = highDensityMode ? Math.min(requestedProbeBudget, 64) : requestedProbeBudget;
    fieldLineStats.highDensityMode = highDensityMode; fieldLineStats.probeBudget = particleBudget; fieldLineStats.requestedProbes = requestedProbeBudget;
    if (params.showFieldProbes) {
      for (const tr of traces) {
        if (!tr.global || !params.showGlobalLines) continue;
        for (let q = 0; q < 2 && items.length < particleBudget; q++) items.push({ path: tr.pts, u: (0.17 + q * 0.47 + items.length * 0.013) % 1, speed: 0.30 });
      }
      const localTraces = traces.filter((tr) => !tr.global && params.showLocalLines);
      const localTarget = Math.max(0, particleBudget - items.length);
      if (localTarget > 0 && localTraces.length) {
        const stride = Math.max(1, Math.floor(localTraces.length / localTarget));
        for (let li = 0; li < localTraces.length && items.length < particleBudget; li += stride) {
          items.push({ path: localTraces[li].pts, u: (li * 0.173) % 1, speed: 0.21 });
        }
      }
    }
    for (const it of items) it.length = Math.max(FIELD_LINE_STEP, (it.path.length - 1) * FIELD_LINE_STEP);
    fieldParticleState.items = items; fieldParticleState.lastT = now;
    fieldParticleMesh.count = items.length; fieldParticleMesh.visible = items.length > 0;
    fieldLineStats.particles = items.length;
    if (params.fieldLineDensity === 1 && params.showLocalLines && params.showGlobalLines && params.showFieldProbes && fieldLineBaseline.lines === 0) {
      Object.assign(fieldLineBaseline, { lines: fieldLineStats.lines, localLines: fieldLineStats.shownLocalLines, globalLines: fieldLineStats.shownGlobalLines, vertices: fieldLineStats.mergedVertices, triangles: fieldLineStats.mergedTriangles, ms: fieldLineStats.ms });
    }
    if (ui.fieldLineMeshTelemetry) {
      const fmt = (v) => Math.round(v).toLocaleString('en-US');
      const baseText = fieldLineBaseline.lines > 0 ? '基准1.0×：' + fieldLineBaseline.lines + '条 · ' + fmt(fieldLineBaseline.vertices) + '顶点 · 建立 ' + fieldLineBaseline.ms.toFixed(1) + 'ms' : '基准1.0×：等待首次标定';
      const closureText = '；极区闭合 局部 ' + termLocal.poleRegion + '/' + localLines + '，全局 ' + termGlobal.poleClosedBoth + '/' + globalLines + (termGlobal.unresolvedOpen ? '（远场出界 ' + termGlobal.unresolvedOpen + ' 条' + (farMode ? '' : '，可勾“远场延拓”') + '）' : '');
      ui.fieldLineMeshTelemetry.textContent = '合并场线网格：当前 ' + fieldLineStats.lines + '条 · ' + fieldLineStats.drawMeshes + ' mesh · ' + fmt(fieldLineStats.mergedVertices) + '顶点 · 建立 ' + fieldLineStats.ms.toFixed(1) + 'ms ｜ ' + baseText + closureText;
    }
    fieldLineSig = sig;
  }

  function fieldLineTermCsv() {
    const headers = ['line_id', 'scope', 'seed_index', 'seed_x_world', 'seed_y_world', 'seed_z_world', 'end_stop_forward', 'end_stop_backward', 'termination_type', 'termination_label', 'is_closed_through_pole', 'path_length_world', 'max_radius_world', 'max_abs_x_world', 'point_count', 'stator_count', 'rotor_count', 'pattern', 'br_T', 'gap_mm', 'theta_deg', 'field_line_density', 'far_mode', 'trace_limit_steps'];
    const rows = [headers];
    for (const r of lastFieldLineDetails) rows.push([r.lineId, r.scope, r.seedIndex, r.seedX, r.seedY, r.seedZ, r.endStopForward, r.endStopBackward, r.terminationType, r.terminationLabel, r.isClosedThroughPole, r.pathLengthWorld.toFixed(6), r.maxRadiusWorld.toFixed(6), r.maxAbsXWorld.toFixed(6), r.pointCount, r.statorCount, r.rotorCount, r.pattern, r.brT, r.gapMm, r.thetaDeg.toFixed(4), r.fieldLineDensity, r.farMode, r.traceLimitSteps]);
    return csvTable(rows);
  }
  function downloadFieldLineTermCsv() {
    updateFieldLines(true);
    if (!lastFieldLineDetails.length) throw new Error('当前没有已绘制的场线可导出');
    const blob = new Blob([fieldLineTermCsv()], { type: 'text/csv;charset=utf-8' }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'magnet-motor-lab-field-line-terminations.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1800);
    return { name: a.download, size: blob.size, rows: lastFieldLineDetails.length };
  }

  // Fit the visible field-line set (including long far-field returns) into the current usable camera rectangle.
  function autoFrameFieldLines() {
    updateFieldLines(true);
    const b = fieldLineStats.boundsWorld; if (!b) return { framed: false, reason: 'no visible field lines' };
    orbit.target.set(b.center[0], b.center[1], b.center[2]);
    const tanV = Math.tan(camera.fov * RAD * 0.5), tanVert = tanV * view.H / view.fullH, tanHoriz = tanV * view.W / view.fullH, tanEff = Math.min(tanVert, tanHoriz);
    const dReq = b.radiusWorld * Math.sqrt(1 + tanEff * tanEff) / tanEff * 1.06;
    const v = new THREE.Vector3(); let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, iterations = 0;
    // Never zoom in tighter than the normal default framing. Then iteratively fit the actual tube geometry,
    // which can extend beyond the sampled centerline polyline due to spline/tube radii.
    let zoom = clamp(Math.max(1, dReq / view.fit), 0.04, 8);
    for (; iterations < 8; iterations++) {
      orbit.zoom = zoom; updateCamera(); camera.updateMatrixWorld(true);
      minX = Infinity; maxX = -Infinity; minY = Infinity; maxY = -Infinity;
      for (const tr of fieldLineGroup.children) {
        const pos = tr.geometry && tr.geometry.attributes && tr.geometry.attributes.position; if (!pos || !tr.visible) continue;
        const a = pos.array; for (let i = 0; i < a.length; i += 3) { v.set(a[i], a[i + 1], a[i + 2]).project(camera); minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y); }
      }
      const worst = Math.max(Math.abs(minX), Math.abs(maxX), Math.abs(minY), Math.abs(maxY));
      if (worst <= 0.97 || zoom >= 8) break;
      zoom = Math.min(8, zoom * worst / 0.94 * 1.01);
    }
    const stats = { framed: true, zoom: orbit.zoom, targetWorld: b.center.slice(), radiusWorld: b.radiusWorld, boundsWorld: { min: b.min.slice(), max: b.max.slice() }, requiredDistanceWorld: dReq, cameraDistanceWorld: view.fit * orbit.zoom, ndc: { minX, maxX, minY, maxY }, marginPx: 1.06, iterations, usableViewport: [view.W - view.P, view.H - view.B], zoomBounds: [0.04, 8] };
    fieldLineStats.autoFrame = stats; return stats;
  }

  // v3.13: quantitative flux audit on chosen coaxial cylindrical surfaces. SI B [T], area [m²] -> flux [Wb].
  let lastFluxAudit = null;
  function computeFluxAudit(opts = {}) {
    const targetR = clamp(Number(opts.targetR ?? params.fluxTargetRadius) || 0.925, 0.78, 1.25), outerR = clamp(Number(opts.outerR ?? params.fluxOuterRadius) || 1.50, 1.30, 2.20);
    // Put the end caps beyond the stator-layer centers so they enclose all sources without landing on their peaks.
    const axialPad = opts.axialPad === undefined ? 0.20 : Number(opts.axialPad), H = params.gapMm / 200 + axialPad, theta = sim.theta, nX = opts.nX || 32, nPhi = opts.nPhi || 256, nRad = opts.nRad || 24, soft = opts.soft === undefined ? 0 : Number(opts.soft);
    physics.prepareField(theta);
    const sideFlux = (Rworld) => {
      const rm = Rworld * 0.1, dxM = (2 * H / nX) * 0.1, dphi = TAU / nPhi, dA = rm * dphi * dxM;
      let net = 0, positive = 0, inward = 0, abs = 0;
      for (let ix = 0; ix < nX; ix++) { const xM = (-H + (ix + 0.5) * 2 * H / nX) * 0.1; for (let ip = 0; ip < nPhi; ip++) { const ph = (ip + 0.5) * dphi, cp = Math.cos(ph), sp = Math.sin(ph), B = physics.fieldAt(xM, rm * cp, rm * sp, theta, soft), br = B[1] * cp + B[2] * sp, q = br * dA; net += q; abs += Math.abs(q); if (q > 0) positive += q; else inward -= q; } }
      return { netWb: net, positiveWb: positive, inwardWb: inward, absWb: abs, sideAreaM2: TAU * rm * (2 * H * 0.1), nodes: nX * nPhi };
    };
    const diskBx = (xWorld, Rworld) => {
      const xM = xWorld * 0.1, dphi = TAU / nPhi, rmStep = Rworld * 0.1 / nRad; let sum = 0;
      for (let ir = 0; ir < nRad; ir++) { const rm = (ir + 0.5) * rmStep, dA = rm * dphi * rmStep; for (let ip = 0; ip < nPhi; ip++) { const ph = (ip + 0.5) * dphi, B = physics.fieldAt(xM, rm * Math.cos(ph), rm * Math.sin(ph), theta, soft); sum += B[0] * dA; } }
      return sum;
    };
    const targetSide = sideFlux(targetR), outerSide = sideFlux(outerR);
    const targetRightCap = diskBx(H, targetR), targetLeftCap = diskBx(-H, targetR), outerRightCap = diskBx(H, outerR), outerLeftCap = diskBx(-H, outerR);
    const targetGauss = targetSide.netWb + targetRightCap - targetLeftCap, outerGauss = outerSide.netWb + outerRightCap - outerLeftCap;
    const targetScale = Math.max(targetSide.absWb, Math.abs(targetSide.netWb), 1e-30), outerScale = Math.max(outerSide.absWb, Math.abs(outerSide.netWb), 1e-30);
    const mWb = (v) => v * 1000, coverage = targetSide.positiveWb > 0 ? outerSide.inwardWb / targetSide.positiveWb : null, innerLeak = coverage == null ? null : Math.max(0, Math.min(1, 1 - coverage));
    const result = {
      thetaDeg: theta * DEG, gapMm: params.gapMm, halfHeightWorld: H, axialPadWorld: axialPad, targetR, outerR, soft_m: soft, quadrature: { nX, nPhi, nRad },
      target: Object.assign({}, targetSide, { rightCapBxWb: targetRightCap, leftCapBxWb: targetLeftCap, gaussResidualWb: targetGauss, gaussResidualRel: Math.abs(targetGauss) / targetScale }),
      outer: Object.assign({}, outerSide, { rightCapBxWb: outerRightCap, leftCapBxWb: outerLeftCap, gaussResidualWb: outerGauss, gaussResidualRel: Math.abs(outerGauss) / outerScale }),
      targetPositive_mWb: mWb(targetSide.positiveWb), targetInwardReturn_mWb: mWb(targetSide.inwardWb), targetNet_mWb: mWb(targetSide.netWb), targetAbs_mWb: mWb(targetSide.absWb),
      outerReturnInward_mWb: mWb(outerSide.inwardWb), outerEscapeOutward_mWb: mWb(outerSide.positiveWb), outerNet_mWb: mWb(outerSide.netWb), outerAbs_mWb: mWb(outerSide.absWb),
      outerReturnCoverage: coverage, innerReturnLeakageProxy: innerLeak, outerFringeRatio: targetSide.positiveWb > 0 ? outerSide.positiveWb / targetSide.positiveWb : null
    };
    lastFluxAudit = result; return result;
  }
  function formatFluxAudit(r) {
    const pct = (v) => v == null || !Number.isFinite(v) ? '—' : (v * 100).toFixed(2) + '%', e = (v) => v.toExponential(2);
    return '磁通积分审计（未软化点偶极B场，B单位T、面积m²→Wb；1mWb=1e-3Wb）\nθ=' + r.thetaDeg.toFixed(3) + '° · Δx=' + r.gapMm + 'mm → 圆柱轴向半高H=' + r.halfHeightWorld.toFixed(3) + 'world；R_t=' + r.targetR.toFixed(3) + 'world，R_o=' + r.outerR.toFixed(2) + 'world；每侧面' + r.quadrature.nX + '×' + r.quadrature.nPhi + '节点，端盖' + r.quadrature.nRad + '×' + r.quadrature.nPhi + '；soft=' + r.soft_m + 'm（精确∇·B=0场）\n' +
      '目标气隙面：正向出流 +' + r.targetPositive_mWb.toFixed(5) + 'mWb ｜ 反向返入 ' + r.targetInwardReturn_mWb.toFixed(5) + 'mWb ｜ 净符号通量 ' + r.targetNet_mWb.toExponential(3) + 'mWb ｜ 绝对总通量 ' + r.targetAbs_mWb.toFixed(5) + 'mWb\n' +
      '外部返回面：向心返流 ' + r.outerReturnInward_mWb.toFixed(5) + 'mWb ｜ 向外逸出 ' + r.outerEscapeOutward_mWb.toFixed(5) + 'mWb ｜ 总绝对 ' + r.outerAbs_mWb.toFixed(5) + 'mWb ｜ 净 ' + r.outerNet_mWb.toExponential(3) + 'mWb\n' +
      '比较：外返覆盖=外返面向心返流/目标面正向出流=' + pct(r.outerReturnCoverage) + ' ｜ 目标面内闭合代理漏磁=1−覆盖=' + pct(r.innerReturnLeakageProxy) + ' ｜ 外逸/目标正向=' + pct(r.outerFringeRatio) + '\n' +
      '高斯闭合校验：目标面侧净+右端盖Bx−左端盖Bx残差=' + e(r.target.gaussResidualWb) + 'Wb（相对 ' + e(r.target.gaussResidualRel) + '）；外返面残差=' + e(r.outer.gaussResidualWb) + 'Wb（相对 ' + e(r.outer.gaussResidualRel) + '）。\n' +
      '解释：这是指定圆柱面的实际B通量积分和几何归属代理，不是材料磁导/能量效率，也不是实验漏磁系数；“漏磁代理”=目标正向出流中未在外返面向心返回、在内外柱面之间闭合的部分。';
  }

  /* ───────────── v3.14 torque-angle closed-cycle ledger audit (falsification test, zero-gain null) ───────────── */
  let lastTorqueLedger = null;
  function torqueAuditConfigList() {
    const out = [], seen = new Set();
    const add = (group, label, over) => { const c = Object.assign({ statorCount: 8, rotorCount: 8, pattern: 'alt-radial', br: 1.3, gapMm: 28, phaseDeg: sim.theta / RAD, globalPhaseDeg: 180, pairPhasesDeg: new Array(8).fill(180) }, over); const key = [c.statorCount, c.rotorCount, c.pattern, (+c.br).toFixed(4), (+c.gapMm).toFixed(4), (+c.phaseDeg).toFixed(4), c.pairPhasesDeg.map(v => (+v).toFixed(4)).join(';')].join('|'); if (seen.has(key)) return; seen.add(key); out.push(Object.assign({ id: out.length + 1, group, label }, c)); };
    add('baseline', '8/8 all180 · Br1.3 · Δx28mm', { pairPhasesDeg: new Array(8).fill(180) });
    for (const ns of [8, 10, 12]) for (const nr of [8, 10, 12]) add('counts', '定子' + ns + '枚/层 × 转子' + nr + ' · all180', { statorCount: ns, rotorCount: nr, pairPhasesDeg: new Array(ns).fill(180) });
    for (const br of [1.0, 1.3, 1.6, 2.0]) add('br', 'Br ' + br.toFixed(1) + 'T · 8/8 all180', { br });
    for (const gap of [10, 28, 60, 110, 160]) add('gap', 'Δx ' + gap + 'mm · 8/8 all180', { gapMm: gap });
    add('phase', '8/8 half-egg · Δx28mm', { pairPhasesDeg: EGG_GOLDEN.phasesDeg.map(v => 180 + 0.5 * (v - 180)) });
    add('phase', '8/8 egg · Δx28mm', { pairPhasesDeg: EGG_GOLDEN.phasesDeg.slice(), gapMm: 28, phaseDeg: 22.5 });
    add('pattern', '8/8 halbach · all0相位', { pattern: 'halbach', globalPhaseDeg: 0, pairPhasesDeg: new Array(8).fill(0) });
    add('pattern', '8/8 alt-tangential · all180', { pattern: 'alt-tangential', pairPhasesDeg: new Array(8).fill(180) });
    add('current', '当前UI快照', { statorCount: params.statorCount, rotorCount: params.rotorCount, pattern: params.pattern, br: params.br, gapMm: params.gapMm, phaseDeg: sim.theta / RAD, pairPhasesDeg: params.pairPhasesDeg.slice() });
    return out;
  }
  function runTorqueLedgerAudit(opts = {}) {
    const configs = torqueAuditConfigList(), N = Math.max(64, Math.round(opts.samples || 512)), bs = Math.max(50, Math.round(opts.bootstrap || 400)), dt = TAU / N, biasTorque = opts.biasTorque === undefined ? 0.25 : +opts.biasTorque, t0 = performance.now();
    const rows = [], savedTheta = sim.theta;
    for (let ci = 0; ci < configs.length; ci++) {
      const c = configs[ci];
      try {
        physics.configure(c, true);
        const taus = new Float64Array(N), U = new Float64Array(N);
        for (let k = 0; k < N; k++) { const th = k * dt; taus[k] = physics.torque(th); U[k] = physics.potential(th); }
        let W = 0, Wabs = 0, tauMin = Infinity, tauMax = -Infinity; for (let k = 0; k < N; k++) { W += taus[k] * dt; Wabs += Math.abs(taus[k]) * dt; tauMin = Math.min(tauMin, taus[k]); tauMax = Math.max(tauMax, taus[k]); }
        const Ustart = U[0], Uend = physics.potential(TAU), deltaU = Uend - Ustart, R_T = W + deltaU;
        // Numerical quadrature error indicator: compare full periodic trapezoid with the even-node subset.
        let Wh = 0; for (let k = 0; k < N; k += 2) Wh += taus[k] * 2 * dt; const quadErr = Math.abs(W - Wh), roundoff = 4 * Number.EPSILON * Math.max(Wabs, 1e-30), noise = Math.max(quadErr, roundoff);
        // Deterministic moving-block bootstrap of the mean torque -> energy residual confidence interval. This is a sampling interval over phase blocks, not a measurement claim.
        const rng = eggMulberry32(0xC1B0A5 + ci * 7919), block = Math.max(1, Math.floor(N / 16)), B = bs, boot = new Float64Array(B);
        for (let b = 0; b < B; b++) { let sum = 0, cnt = 0; while (cnt < N) { const start = Math.floor(rng() * N); for (let j = 0; j < block && cnt < N; j++) { sum += taus[(start + j) % N]; cnt++; } } boot[b] = sum * TAU / N + deltaU; }
        const sorted = Array.from(boot).sort((a, b) => a - b), q = (p) => sorted[Math.min(B - 1, Math.max(0, Math.floor(p * (B - 1))))], ciLow = q(0.025), ciHigh = q(0.975), ciHalf = (ciHigh - ciLow) / 2;
        const denom = Math.max(ciHalf, noise, 1e-30), z = Math.abs(R_T) / denom, passZero = ciLow <= 0 && ciHigh >= 0 && Math.abs(R_T) <= Math.max(ciHalf, noise);
        const Wbias = biasTorque * TAU, Rctrl = R_T + Wbias, ctrlLow = ciLow + Wbias, ctrlHigh = ciHigh + Wbias, controlDetected = ctrlLow > 0 || ctrlHigh < 0;
        rows.push({ id: c.id, group: c.group, label: c.label, statorCount: c.statorCount, rotorCount: c.rotorCount, pattern: c.pattern, brT: c.br, gapMm: c.gapMm, phaseRule: c.pairPhasesDeg.every(v => Math.abs(v - 180) < 1e-9) ? 'all180' : (c.pairPhasesDeg.every(v => Math.abs(v) < 1e-9) ? 'all0' : 'custom'), phasesDeg: c.pairPhasesDeg.map(v => +(+v).toFixed(3)).join(';'), samples: N, torqueMin_Nm: tauMin, torqueMax_Nm: tauMax, W_abs_mJ: Wabs * 1000, W_torque_mJ: W * 1000, U_start_mJ: Ustart * 1000, U_end_mJ: Uend * 1000, deltaU_mJ: deltaU * 1000, R_T_mJ: R_T * 1000, R_T_over_Wabs: Wabs > 0 ? R_T / Wabs : null, quadratureDiff_mJ: quadErr * 1000, noiseFloor_mJ: noise * 1000, ci95Low_mJ: ciLow * 1000, ci95High_mJ: ciHigh * 1000, ci95Half_mJ: ciHalf * 1000, zAbs: z, passZero, controlBiasTorque_Nm: biasTorque, controlAddedW_mJ: Wbias * 1000, controlR_T_mJ: Rctrl * 1000, controlCiLow_mJ: ctrlLow * 1000, controlCiHigh_mJ: ctrlHigh * 1000, controlDetected });
      } finally { }
    }
    try { physics.configure(params, true); physics.prepareField(savedTheta); } catch (_) {}
    const meaningful = rows.filter(r => r.W_abs_mJ > 1e-6);
    const res = { label: '闭合转矩积分/零增益审计', hypothesis: 'H0: R_T = ∮τmag dθ + ΔU = 0 on a closed static cycle; κ=0', R_T_definition: 'R_T = W_torque + (U_end − U_start); U is the same point-dipole potential that defines τ=−dU/dθ', samples: N, bootstrap: bs, bootstrapBlock: Math.max(1, Math.floor(N / 16)), biasTorque_Nm: biasTorque, configs: configs.length, rows, allPassZero: rows.every(r => r.passZero), controlAllDetected: rows.every(r => r.controlDetected), maxAbsR_T_mJ: Math.max(...rows.map(r => Math.abs(r.R_T_mJ))), maxAbsR_T_over_Wabs: Math.max(...meaningful.map(r => Math.abs(r.R_T_over_Wabs) || 0)), meaningfulTorqueConfigs: meaningful.length, elapsedMs: +(performance.now() - t0).toFixed(1), status: 'This is a deterministic conservative point-dipole null test, not an experimental measurement; a nonzero R_T would only motivate a separately powered hypothesis term.' };
    lastTorqueLedger = res; return res;
  }
  function formatTorqueLedger(r) {
    return '闭合转矩积分审计（H0: R_T=∮τmag dθ+ΔU=0；静态点偶极零假设，非实测）\n' + r.configs + '组几何：定子/转子数、Br、Δx、相位、pattern；N=' + r.samples + ' θ/圈，moving-block bootstrap B=' + r.bootstrap + '（块长' + r.bootstrapBlock + '）\n全部闭合残差在数值噪声内=' + r.allPassZero + '；注入+κ恒定探针 τbias=' + r.biasTorque_Nm + 'Nm 的对照全部检出=' + r.controlAllDetected + '；最大|R_T|=' + r.maxAbsR_T_mJ.toExponential(3) + 'mJ，最大|R_T|/∫|τ|dθ=' + r.maxAbsR_T_over_Wabs.toExponential(3) + '；耗时' + r.elapsedMs + 'ms。\nR_T定义：W_torque=∮τmag dθ，ΔU=Uend−Ustart，R_T=W_torque+ΔU。bootstrap 95%区间是对θ区块重采样的离散不确定性，不是实验置信度。\n注意：这里∮τdθ来自同一势能数值差分，若系统无额外非保守项它应闭合到数值误差；真正发现额外能量还需装置实测输入/输出/热/内部能，本表不能把“0”当作已经证明不存在任何新物理。';
  }
  function torqueLedgerCsv(r) {
    const headers = ['id', 'group', 'label', 'stator_count', 'rotor_count', 'pattern', 'br_T', 'gap_mm', 'phase_rule', 'phases_deg', 'theta_samples', 'torque_min_Nm', 'torque_max_Nm', 'W_abs_mJ', 'W_torque_mJ', 'U_start_mJ', 'U_end_mJ', 'deltaU_mJ', 'R_T_mJ', 'R_T_over_Wabs', 'quadratureDiff_mJ', 'noiseFloor_mJ', 'ci95Low_mJ', 'ci95High_mJ', 'ci95Half_mJ', 'zAbs', 'passZero', 'controlBiasTorque_Nm', 'controlAddedW_mJ', 'controlR_T_mJ', 'controlCiLow_mJ', 'controlCiHigh_mJ', 'controlDetected'];
    const rows = [headers]; const f = (v) => v == null || !Number.isFinite(v) ? '' : (typeof v === 'number' ? v.toExponential(10) : String(v));
    for (const x of r.rows) rows.push([x.id, x.group, x.label, x.statorCount, x.rotorCount, x.pattern, x.brT, x.gapMm, x.phaseRule, x.phasesDeg, x.samples, f(x.torqueMin_Nm), f(x.torqueMax_Nm), f(x.W_abs_mJ), f(x.W_torque_mJ), f(x.U_start_mJ), f(x.U_end_mJ), f(x.deltaU_mJ), f(x.R_T_mJ), f(x.R_T_over_Wabs), f(x.quadratureDiff_mJ), f(x.noiseFloor_mJ), f(x.ci95Low_mJ), f(x.ci95High_mJ), f(x.ci95Half_mJ), f(x.zAbs), x.passZero, x.controlBiasTorque_Nm, f(x.controlAddedW_mJ), f(x.controlR_T_mJ), f(x.controlCiLow_mJ), f(x.controlCiHigh_mJ), x.controlDetected]);
    return csvTable(rows);
  }
  function downloadTorqueLedgerCsv() {
    if (!lastTorqueLedger) throw new Error('请先运行闭合转矩台账审计');
    const blob = new Blob([torqueLedgerCsv(lastTorqueLedger)], { type: 'text/csv;charset=utf-8' }), url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = 'magnet-motor-lab-torque-ledger-audit.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1800);
    return { name: a.download, size: blob.size, rows: lastTorqueLedger.rows.length };
  }

  // v3.22 OC-native presets and drive scan: these write ONLY oc* state and never touch lab tuning parameters.
  let lastOcScan = null;
  function applyOcPreset(kind) {
    if (params.layoutMode !== 'oc') return;
    const allD = ['A', 'B', 'C'];
    if (kind === 'coast') { params.ocRotorInitialRpm = 80; params.ocRotorDamping = .0006; params.ocRotorDrive = 0; params.ocRotorPhaseDeg = 0; for (const j of allD) { params['ocStatorDamping' + j] = .00004; params['ocStatorInitialRpm' + j] = 0; params['ocStatorPhase' + j] = 0; } }
    else if (kind === 'drive') { params.ocRotorInitialRpm = 80; params.ocRotorDamping = .0006; params.ocRotorDrive = .05; params.ocRotorPhaseDeg = 0; for (const j of allD) { params['ocStatorDamping' + j] = .00004; params['ocStatorInitialRpm' + j] = 0; params['ocStatorPhase' + j] = 0; } }
    else { params.ocRotorInitialRpm = 80; params.ocRotorDamping = 0; params.ocRotorDrive = 0; params.ocRotorPhaseDeg = 0; for (const j of allD) { params['ocStatorDamping' + j] = 0; params['ocStatorInitialRpm' + j] = 0; params['ocStatorPhase' + j] = 0; } }
    params.ocStatorHeightA = 6; params.ocStatorHeightB = 12; params.ocStatorHeightC = 18; params.ocHeightA = -10; params.ocHeightB = -4; params.ocHeightC = 2;
    physics.configure(params); syncControlUI(); resetSim(); sim.playing = true; syncPlayButton(); lastHudDraw = -1e9;
  }
  function ocScanRowsCsv(scan) {
    const header = ['rotorInitialRpm_setting', 'rotorDrive_mNm_setting', 'rotorDamping_mNm_setting', 't_s', 'rotorFinalRpm', 'statorFinalRpmA', 'statorFinalRpmB', 'statorFinalRpmC', 'externalWork_mJ', 'viscousHeat_mJ', 'hypWork_mJ', 'Emech_mJ', 'residual_uJ', 'guard', 'rotorSides', 'statorDampingAmNm', 'statorDampingBmNm', 'statorDampingCmNm', 'statorInitialRpmA', 'statorInitialRpmB', 'statorInitialRpmC', 'statorPhaseAdeg', 'statorPhaseBdeg', 'statorPhaseCdeg'];
    const lines = [header.join(',')];
    for (const r of scan.rows) lines.push([r.rpm, r.drive_mNm, r.damping_mNm, r.t, r.finalRpm, r.statorRpmA, r.statorRpmB, r.statorRpmC, r.work_mJ, r.heat_mJ, r.hypWork_mJ, r.E_mJ, r.res_uJ, r.guard, scan.context.rotorSides, scan.context.statorDampingA_mNm, scan.context.statorDampingB_mNm, scan.context.statorDampingC_mNm, scan.context.statorInitialRpmA, scan.context.statorInitialRpmB, scan.context.statorInitialRpmC, scan.context.statorPhaseA, scan.context.statorPhaseB, scan.context.statorPhaseC].join(','));
    return lines.join('\n') + '\n';
  }
  function runOcDriveScan() {
    if (params.layoutMode !== 'oc') throw new Error('请先切到OC MPMM布局');
    const keys = ['ocRotorInitialRpm', 'ocRotorDamping', 'ocRotorDrive'], backup = {}; for (const k of keys) backup[k] = params[k];
    const wasPlaying = sim.playing; sim.playing = false;
    const rpms = [0, 80, 160], drives = [-5, 0, 5], damps = [.2, .6, 2], steps = 500, h = .001, rows = [];
    const context = { rotorSides: params.ocRotorSides, statorDampingA_mNm: params.ocStatorDampingA * 1000, statorDampingB_mNm: params.ocStatorDampingB * 1000, statorDampingC_mNm: params.ocStatorDampingC * 1000, statorInitialRpmA: params.ocStatorInitialRpmA, statorInitialRpmB: params.ocStatorInitialRpmB, statorInitialRpmC: params.ocStatorInitialRpmC, statorPhaseA: params.ocStatorPhaseA, statorPhaseB: params.ocStatorPhaseB, statorPhaseC: params.ocStatorPhaseC };
    try {
      for (const rpm of rpms) for (const drive of drives) for (const damp of damps) {
        params.ocRotorInitialRpm = rpm; params.ocRotorDrive = drive / 1000; params.ocRotorDamping = damp / 1000; resetSim();
        for (let i = 0; i < steps && !sim.guard; i++) physicsStep(h);
        const rr = sim.ocOmega.map((w) => w * 60 / Math.PI / 2), res = ledgerEnergy().residual * 1e6;
        rows.push({ rpm, drive_mNm: drive, damping_mNm: damp, t: sim.t, finalRpm: sim.w * 60 / Math.PI / 2, statorRpmA: rr[0], statorRpmB: rr[1], statorRpmC: rr[2], work_mJ: sim.work * 1000, heat_mJ: sim.heat * 1000, hypWork_mJ: sim.hypWork * 1000, E_mJ: ledgerEnergy().total * 1000, res_uJ: res, guard: sim.guard });
      }
    } finally {
      Object.assign(params, backup); syncControlUI(); resetSim(); sim.playing = wasPlaying; syncPlayButton(); lastHudDraw = -1e9;
    }
    lastOcScan = { rows, context, steps, h };
    return lastOcScan;
  }
  function formatOcScan(scan) {
    const rs = scan.rows, maxAbs = Math.max(...rs.map((r) => Math.abs(r.res_uJ))), guards = rs.filter((r) => r.guard).length, negRes = Math.min(...rs.map((r) => r.res_uJ));
    return 'OC扫参完成：' + rs.length + '组 × ' + scan.steps + '步(h=' + scan.h + 's) → t=' + (scan.steps * scan.h).toFixed(2) + 's；初速{0,80,160}rpm × 外驱{−5,0,+5}mN·m × 转子阻尼{.2,.6,2}mN·m·s/rad。最大|数值残差|=' + maxAbs.toFixed(2) + 'µJ（最小残差' + negRes.toFixed(2) + '），guard=' + guards + '。\n正外驱行externalWork>0是外部注入，不是无源输出；默认参考行(80,0,.6)末速=' + (rs.find((r) => r.rpm === 80 && r.drive_mNm === 0 && r.damping_mNm === .6)?.finalRpm ?? NaN).toFixed(3) + 'rpm。';
  }
  function downloadOcScanCsv() {
    if (!lastOcScan) throw new Error('请先运行OC扫参');
    const blob = new Blob([ocScanRowsCsv(lastOcScan)], { type: 'text/csv;charset=utf-8' }), url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = 'magnet-motor-lab-oc-drive-scan.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1800);
    return { name: a.download, size: blob.size, rows: lastOcScan.rows.length };
  }

