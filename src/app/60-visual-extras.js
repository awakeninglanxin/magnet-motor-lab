
  function updateFieldParticles(now) {
    if (params.layoutMode === 'oc') { fieldParticleMesh.visible = false; return; }
    const st = fieldParticleState;
    if (!params.showFieldProbes || !(params.showLocalLines || params.showGlobalLines) || !st.items.length) { fieldParticleMesh.visible = false; return; }
    fieldParticleMesh.visible = true;
    let dt = (now - st.lastT) / 1000; if (!(dt > 0)) dt = 0; st.lastT = now;
    dt = Math.min(0.05, dt);
    if (sim.playing) {
      const rate = Math.max(0, (params.simSpeed || 1) * (params.fieldProbeSpeed || 0));
      for (const it of st.items) { it.u = (it.u + dt * rate * it.speed / it.length) % 1; if (it.u < 0) it.u += 1; }
    }
    for (let i = 0; i < st.items.length; i++) {
      const it = st.items[i], pts = it.path, f = it.u * (pts.length - 1), a = Math.min(pts.length - 2, Math.floor(f)), fr = f - a;
      const pa = pts[a], pb = pts[a + 1];
      _fieldParticleMatrix.makeTranslation(pa[0] + (pb[0] - pa[0]) * fr, pa[1] + (pb[1] - pa[1]) * fr, pa[2] + (pb[2] - pa[2]) * fr);
      fieldParticleMesh.setMatrixAt(i, _fieldParticleMatrix);
    }
    fieldParticleMesh.instanceMatrix.needsUpdate = true;
  }

  /* ───────────── optional torus-knot / Möbius geometry reference (NOT an integrated B field) ───────────── */
  const TORUS_REF = { R: 1.20, r: 0.52, width: 0.14, ribbonSegments: 192, widthSegments: 6, mirrorR: 1.02 };
  const torusRefGroup = new THREE.Group(); torusRefGroup.name = 'torus-knot-mobius-geometry-reference'; torusRefGroup.visible = false; rig.add(torusRefGroup);
  const torusRefStats = { visible: false, topology: 'single', mirrored: false, ribbonCount: 1, n: 2, k: 3, twistHalfTurns: 1, mobius: true, surface: 'torus R1.20/r0.52', ribbonWidth: 0.14, separation: 0, ribbonBoundaryLoops: 0, ribbonBoundaryLoopsPerRibbon: 0, ribbonBoundaryEdges: 0, ribbonTriangles: 0, ribbonVertices: 0, badBoundaryVertices: 0, knotVertices: 0, particles: 0 };
  let torusKnotMesh = null, torusRibbonMesh = null, torusRootGeometry = null, torusRootSurface = null, torusRootWire = null;
  const TORUS_PARTICLE_COUNT = 24;
  const torusParticleMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.028, 1), new THREE.MeshBasicMaterial({ color: 0x9ef7ff, transparent: true, opacity: 0.98, depthWrite: false, toneMapped: false }), TORUS_PARTICLE_COUNT);
  torusParticleMesh.name = 'torus-knot-traveling-particles'; torusParticleMesh.count = TORUS_PARTICLE_COUNT; torusParticleMesh.frustumCulled = false; torusParticleMesh.renderOrder = 16; torusRefGroup.add(torusParticleMesh);
  let torusParticlePhase = 0.07, torusParticleLastT = -1e9, torusParticleN = 2, torusParticleK = 3, torusParticleMode = 'single';
  const _torusParticleMatrix = new THREE.Matrix4();
  (function initTorusReference(){
    const geo = new THREE.TorusGeometry(TORUS_REF.R, TORUS_REF.r, 24, 120); geo.rotateY(Math.PI / 2); torusRootGeometry = geo;
    const surface = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x4bc9ff, transparent: true, opacity: 0.048, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
    surface.name = 'torus-reference-surface'; surface.renderOrder = 2; surface.frustumCulled = false; torusRefGroup.add(surface); torusRootSurface = surface;
    const wire = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x65d6ff, wireframe: true, transparent: true, opacity: 0.105, depthWrite: false, toneMapped: false }));
    wire.name = 'torus-reference-wire'; wire.renderOrder = 3; wire.frustumCulled = false; torusRefGroup.add(wire); torusRootWire = wire;
  })();

  function torusKnotFrame(a, n, k) {
    const u = n * a, v = k * a, cv = Math.cos(v), sv = Math.sin(v), cu = Math.cos(u), su = Math.sin(u);
    const R = TORUS_REF.R, r = TORUS_REF.r, rad = R + r * cv;
    const C = [r * sv, rad * cu, rad * su];
    const N = [sv, cv * cu, cv * su]; // outward tube normal, periodic in u,v
    const tx = r * cv * k;
    const ty = -rad * su * n - r * sv * cu * k;
    const tz = rad * cu * n - r * sv * su * k;
    const tl = Math.hypot(tx, ty, tz) || 1, T = [tx / tl, ty / tl, tz / tl];
    // B = T x N; both T and N are unit and orthogonal on the torus
    const B = [T[1] * N[2] - T[2] * N[1], T[2] * N[0] - T[0] * N[2], T[0] * N[1] - T[1] * N[0]];
    return { C, N, B, T };
  }

  function buildTorusRibbonGeometry(n, k, twistHalfTurns, width = TORUS_REF.width) {
    const S = TORUS_REF.ribbonSegments, M = TORUS_REF.widthSegments, W = width;
    const mobius = twistHalfTurns % 2 === 1;
    const cols = M + 1, verts = S * cols, positions = new Float32Array(verts * 3), indices = [];
    for (let i = 0; i < S; i++) {
      const a = TAU * i / S, fr = torusKnotFrame(a, n, k), th = twistHalfTurns * a * 0.5, cth = Math.cos(th), sth = Math.sin(th);
      for (let j = 0; j < cols; j++) {
        const s = -1 + 2 * j / M, v3 = i * cols * 3 + j * 3;
        for (let q = 0; q < 3; q++) positions[v3 + q] = fr.C[q] + W * s * (cth * fr.N[q] + sth * fr.B[q]);
      }
    }
    const vid = (i, j) => i * cols + j;
    for (let i = 0; i < S - 1; i++) for (let j = 0; j < M; j++) {
      const a = vid(i, j), b = vid(i, j + 1), c = vid(i + 1, j + 1), d = vid(i + 1, j);
      indices.push(a, b, c, a, c, d);
    }
    // Seam: with a half-twist, width coordinate j returns to j' = M-j (s flips sign).
    for (let j = 0; j < M; j++) {
      const j1 = mobius ? M - j : j, j0 = mobius ? M - (j + 1) : j + 1;
      const a = vid(S - 1, j), b = vid(S - 1, j + 1), c = vid(0, j0), d = vid(0, j1);
      indices.push(a, b, c, a, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(indices); geo.computeVertexNormals();
    return geo;
  }

  // v3.11: two mirror-related Möbius ribbons flanking the rotor midplane x=0.
  // Centerlines are plain circles around the shaft at x=±separation. The right ribbon twist is +h·a/2
  // in the (radial, axial) frame; the left ribbon is its exact reflection x→−x (opposite handedness).
  // h odd gives one boundary loop on EACH ribbon (2 total), h even gives a two-sided band on each.
  function buildMirrorMobiusGeometry(twistHalfTurns, width, separation) {
    const S = TORUS_REF.ribbonSegments, M = TORUS_REF.widthSegments, W = width, R = TORUS_REF.mirrorR;
    const cols = M + 1, perSide = S * cols, positions = new Float32Array(2 * perSide * 3), indices = [];
    for (let side = 0; side < 2; side++) {
      const sign = side === 0 ? 1 : -1;
      for (let i = 0; i < S; i++) {
        const a = TAU * i / S, ca = Math.cos(a), sa = Math.sin(a), th = twistHalfTurns * a * 0.5, cth = Math.cos(th), sth = Math.sin(th);
        for (let j = 0; j < cols; j++) {
          const s = -1 + 2 * j / M, rr = R + W * s * cth, v3 = (side * perSide + i * cols + j) * 3;
          positions[v3] = sign * (separation + W * s * sth); positions[v3 + 1] = rr * ca; positions[v3 + 2] = rr * sa;
        }
      }
      const vid = (i, j) => side * perSide + i * cols + j, mobius = twistHalfTurns % 2 === 1;
      for (let i = 0; i < S - 1; i++) for (let j = 0; j < M; j++) {
        const a = vid(i, j), b = vid(i, j + 1), c = vid(i + 1, j + 1), d = vid(i + 1, j);
        if (side === 0) indices.push(a, b, c, a, c, d); else indices.push(a, c, b, a, d, c);
      }
      for (let j = 0; j < M; j++) {
        const j1 = mobius ? M - j : j, j0 = mobius ? M - (j + 1) : j + 1;
        const a = vid(S - 1, j), b = vid(S - 1, j + 1), c = vid(0, j0), d = vid(0, j1);
        if (side === 0) indices.push(a, b, c, a, c, d); else indices.push(a, c, b, a, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(indices); geo.computeVertexNormals();
    return geo;
  }

  function countTorusBoundary(geo) {
    const idx = geo.index.array, V = geo.attributes.position.count, edges = new Map();
    for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) {
      let a = idx[t + e], b = idx[t + ((e + 1) % 3)]; if (a > b) { const q = a; a = b; b = q; }
      const key = a * V + b; edges.set(key, (edges.get(key) || 0) + 1);
    }
    const adj = new Map(); let boundaryEdges = 0;
    for (const [key, cnt] of edges) {
      if (cnt !== 1) continue; boundaryEdges++;
      const a = Math.floor(key / V), b = key % V;
      if (!adj.has(a)) adj.set(a, []); if (!adj.has(b)) adj.set(b, []);
      adj.get(a).push(b); adj.get(b).push(a);
    }
    let loops = 0, seen = new Set();
    for (const v of adj.keys()) if (!seen.has(v)) {
      loops++; const st = [v]; seen.add(v);
      while (st.length) { const u = st.pop(); for (const w of adj.get(u)) if (!seen.has(w)) { seen.add(w); st.push(w); } }
    }
    let bad = 0; for (const ns of adj.values()) if (ns.length !== 2) bad++;
    return { boundaryEdges, boundaryLoops: loops, badBoundaryVertices: bad, vertices: V, triangles: idx.length / 3 };
  }

  let torusBuiltKey = '', torusParticleSeparation = 0.30;
  function updateTorusReference() {
    const nk = String(params.torusKnotNK).split(',').map(Number), n = nk[0] || 2, k = nk[1] || 3;
    const twist = Math.max(0, Math.min(5, Math.round(params.torusTwist))), mobius = twist % 2 === 1;
    const mode = params.torusTopology === 'mirror' ? 'mirror' : 'single';
    const width = Math.max(0.08, Math.min(0.34, Number(params.torusWidth) || TORUS_REF.width));
    // v3.17: d is the left-right centre distance, auto-equal to the outer layer spacing Δx in world units.
    const separation = Math.max(0.10, Math.min(1.60, params.gapMm / 100)), halfSeparation = separation / 2;
    params.torusSeparation = separation;
    // v3.25: in OC the rig maps local +x to world +y; put the mirror pair's mid-plane on the rotor plane.
    // There the two ribbons sit ABOVE/BELOW the horizontal D48 rotor, not left/right.
    torusRefGroup.position.x = params.layoutMode === 'oc' ? OC_CONST.rotorPlaneYWorld : 0;
    torusRefGroup.visible = !!params.showTorusRef;
    if (torusRootSurface) torusRootSurface.visible = torusRefGroup.visible && mode === 'single';
    if (torusRootWire) torusRootWire.visible = torusRefGroup.visible && mode === 'single';
    const key = [mode, mode === 'single' ? n : 1, mode === 'single' ? k : 1, twist, width.toFixed(4), separation.toFixed(4)].join('|');
    if (torusBuiltKey !== key) {
      if (torusKnotMesh) { torusRefGroup.remove(torusKnotMesh); torusKnotMesh.geometry.dispose(); if (torusKnotMesh.material) torusKnotMesh.material.dispose(); torusKnotMesh = null; }
      if (torusRibbonMesh) { torusRefGroup.remove(torusRibbonMesh); torusRibbonMesh.geometry.dispose(); if (torusRibbonMesh.material) torusRibbonMesh.material.dispose(); torusRibbonMesh = null; }
      let knotVertices = 0;
      if (mode === 'single') {
        const pts = []; for (let i = 0; i < 360; i++) { const fr = torusKnotFrame(TAU * i / 360, n, k); pts.push(new THREE.Vector3(fr.C[0], fr.C[1], fr.C[2])); }
        const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);
        const kg = new THREE.TubeGeometry(curve, 480, 0.018, 6, true);
        torusKnotMesh = new THREE.Mesh(kg, new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.98, depthWrite: false, toneMapped: false }));
        torusKnotMesh.name = 'torus-knot-centerline'; torusKnotMesh.renderOrder = 15; torusKnotMesh.frustumCulled = false; torusRefGroup.add(torusKnotMesh); knotVertices = kg.attributes.position.count;
      }
      const rg = mode === 'mirror' ? buildMirrorMobiusGeometry(twist, width, halfSeparation) : buildTorusRibbonGeometry(n, k, twist, width);
      torusRibbonMesh = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: mode === 'mirror' ? 0xffd447 : 0xb38cff, transparent: true, opacity: mode === 'mirror' ? 0.62 : 0.72, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
      torusRibbonMesh.name = mode === 'mirror' ? 'mirror-pair-mobius-yellow-ribbons' : (mobius ? 'mobius-half-twist-ribbon' : (twist === 0 ? 'orientable-ribbon' : 'orientable-even-twist-ribbon'));
      torusRibbonMesh.renderOrder = 14; torusRibbonMesh.frustumCulled = false; torusRefGroup.add(torusRibbonMesh);
      const info = countTorusBoundary(rg), ribbonCount = mode === 'mirror' ? 2 : 1;
      Object.assign(torusRefStats, { topology: mode, mirrored: mode === 'mirror', ribbonCount, n, k, twistHalfTurns: twist, mobius, surface: mode === 'mirror' ? 'two plain circles R1.02 at x=±d/2 (d=Δx auto); not a torus-knot (1,0) embedding' : 'torus-knot (n,k) centerline on R1.20/r0.52', ribbonWidth: width, separation: mode === 'mirror' ? separation : 0, halfSeparation: mode === 'mirror' ? halfSeparation : 0, separationAuto: true, separationSource: 'd = Δx/100 world = gapMm/100 (centre-to-centre)', gapMm: params.gapMm, ribbonBoundaryLoops: info.boundaryLoops, ribbonBoundaryLoopsPerRibbon: info.boundaryLoops / ribbonCount, ribbonBoundaryEdges: info.boundaryEdges, ribbonTriangles: info.triangles, ribbonVertices: info.vertices, badBoundaryVertices: info.badBoundaryVertices, knotVertices });
      torusParticleN = n; torusParticleK = k; torusParticleMode = mode; torusParticleSeparation = halfSeparation;
      torusBuiltKey = key;
    }
    torusRefStats.visible = torusRefGroup.visible; torusRefStats.particles = TORUS_PARTICLE_COUNT;
    if (ui.torusVerifyReadout) {
      const s = torusRefStats;
      if (mode === 'mirror') {
        ui.torusVerifyReadout.textContent = (params.layoutMode === 'oc' ? '双镜像黄带（OC上下对照）：上/下各1条（中心y=转子面±' + halfSeparation.toFixed(3) + 'world；上下中心间距 d=' : '双镜像黄带：左右各1条（中心x=±' + halfSeparation.toFixed(3) + 'world；左右中心距 d=') + separation.toFixed(3) + 'world＝Δx/100，自动跟随' + (params.layoutMode === 'oc' ? 'd基准Δx=' : '外层间距Δx=') + params.gapMm + 'mm；' + (params.layoutMode === 'oc' ? '中心平面=OC转子磁铁水平中间面world y=' + OC_CONST.rotorPlaneYWorld.toFixed(3) + 'world；' : '') + '半宽W=' + width.toFixed(2) + '，总宽=' + (2 * width).toFixed(2) + 'world）；每带半扭转 h=' + twist + (twist === 0 ? '（普通环带）' : (mobius ? '（奇数）' : '（偶数全扭）')) +
          ' → 每带边界环数=' + s.ribbonBoundaryLoopsPerRibbon + (mobius && s.ribbonBoundaryLoopsPerRibbon === 1 ? ' ✓ Möbius单边界' : (mobius ? ' ✗ 预期1' : '，可定向双边界；不是Möbius')) +
          '；两条合计边界环=' + s.ribbonBoundaryLoops + '；带面顶点' + s.ribbonVertices + '，三角' + s.ribbonTriangles + '，坏边界顶点' + s.badBoundaryVertices + '；左右镜像反射x→−x、手性相反；是几何参考，不是磁通管或NASA装置复原。';
      } else {
        ui.torusVerifyReadout.textContent = '半扭转 h=' + twist + (twist === 0 ? '（普通环带）' : (mobius ? '（奇数）' : '（偶数全扭）')) +
          '：边界环数 = ' + s.ribbonBoundaryLoops + (mobius && s.ribbonBoundaryLoops === 1 ? ' ✓ Möbius单边界' : (mobius ? ' ✗ 预期1' : '，可定向双边界；不是Möbius')) +
          '；边' + s.ribbonBoundaryEdges + '，坏边界顶点' + s.badBoundaryVertices + '；沿(' + s.n + ',' + s.k + ')路径粒子24';
      }
    }
  }

  function updateTorusParticles(now) {
    if (!params.showTorusRef) return;
    let dt = (now - torusParticleLastT) / 1000; if (!(dt > 0)) dt = 0; torusParticleLastT = now; dt = Math.min(0.05, dt);
    torusParticlePhase = (torusParticlePhase + dt * 0.22) % 1;
    for (let i = 0; i < TORUS_PARTICLE_COUNT; i++) {
      let px, py, pz;
      if (torusParticleMode === 'mirror') { const side = i % 2 === 0 ? 1 : -1, a = TAU * (Math.floor(i / 2) / (TORUS_PARTICLE_COUNT / 2) + torusParticlePhase); px = side * torusParticleSeparation; py = TORUS_REF.mirrorR * Math.cos(a); pz = TORUS_REF.mirrorR * Math.sin(a); }
      else { const a = TAU * (i / TORUS_PARTICLE_COUNT + torusParticlePhase), fr = torusKnotFrame(a, torusParticleN, torusParticleK); px = fr.C[0]; py = fr.C[1]; pz = fr.C[2]; }
      _torusParticleMatrix.makeTranslation(px, py, pz); torusParticleMesh.setMatrixAt(i, _torusParticleMatrix);
    }
    torusParticleMesh.instanceMatrix.needsUpdate = true;
  }

  /* ───────────── v3.14 Koilon kinematic hypothesis layer (NON-B-FIELD; separate from dipole B) ───────────── */
  // This is a deliberately labelled toy/hypothesis flow. It reads psi = z_K rho^2 (1-eta^2), eta=rho/rho_e(z_K),
  // with a parametric equatorial radius R, half-height Z and egg skew a. Knife harmonics and an m=1 term are added
  // as a solenoidal kinematic ansatz (v_phi contains the compensating 1/rho * d/dphi terms). It is not Maxwell B,
  // is not calibrated to a magnet, and does not enter the torque/energy ledger.
  const KOILON_FLOW_STYLE = { color: 0xf45cff, shellColor: 0x8a6cff };
  const koilonFlowGroup = new THREE.Group(); koilonFlowGroup.name = 'koilon-hypothesis-flow-non-B'; koilonFlowGroup.visible = false; rig.add(koilonFlowGroup);
  let koilonFlowStats = { visible: false, kind: 'kinematic non-B hypothesis field', lines: 0, points: 0, maxSteps: 0, ms: 0, formula: 'psi = z_K*rho^2*(1-(rho/rho_e(z_K))^2)', axisMap: 'z_K -> lab x; rho=sqrt(y^2+z^2)', params: null };
  function koilonRhoE(z) { const Z = params.koilonZ, u = z / Z; if (Math.abs(u) >= 1) return 0; return Math.max(0, params.koilonR * Math.sqrt(1 - u * u) * (1 + params.koilonSkew * u)); }
  function koilonPsiBase(rho, z) { const re = koilonRhoE(z); if (!(rho > 0 && re > 0)) return 0; const eta = rho / re; return z * rho * rho * (1 - eta * eta); }
  function koilonVelocityWorld(p) {
    const x = p[0], rho = Math.hypot(p[1], p[2]), Z = params.koilonZ, u = x / Z, R = params.koilonR, skew = params.koilonSkew;
    if (!(rho > 0.025) || Math.abs(u) >= 0.985) return [0, 0, 0];
    const root = Math.sqrt(Math.max(0, 1 - u * u)), re = Math.max(0, R * root * (1 + skew * u));
    if (!(re > 0.03) || rho >= re * 0.985) return [0, 0, 0];
    const F = re * re, h = 1e-4, zp = Math.min(Z * 0.999, x + h), zm = Math.max(-Z * 0.999, x - h);
    const rp = koilonRhoE(zp), rm = koilonRhoE(zm), Fz = (rp * rp - rm * rm) / (zp - zm);
    const vrho0 = -rho * (1 - rho * rho / F + x * rho * rho * Fz / (F * F));
    const vz0 = 2 * x * (1 - 2 * rho * rho / F);
    const phi = Math.atan2(p[2], p[1]), n = Math.max(1, Math.round(params.koilonKnifeN)), eps = params.koilonKnifeEps, m1 = params.koilonM1;
    const chi = n * phi + 1.8 * x - params.koilonPhase, chi1 = phi - params.koilonPhase;
    const vrho = vrho0 + eps * rho * Math.sin(chi) + m1 * rho * Math.sin(chi1);
    // Divergence-free completion of the radial harmonic terms: (1/rho)d(vphi)/dphi cancels (1/rho)d(rho*vrho)/d rho.
    const vphi = rho * params.koilonSwirl / Math.pow(rho + 0.25, 1.5) + (2 * eps * rho / n) * Math.cos(chi) + 2 * m1 * rho * Math.cos(chi1);
    if (!(Number.isFinite(vrho) && Number.isFinite(vphi) && Number.isFinite(vz0))) return [0, 0, 0];
    return [vz0, vrho * Math.cos(phi) - vphi * Math.sin(phi), vrho * Math.sin(phi) + vphi * Math.cos(phi)];
  }
  function traceKoilonDirection(seed, direction = 1, h = 0.022, maxSteps = 260) {
    const out = [seed.slice()]; let p = seed.slice();
    const nrm = (v) => { const m = Math.hypot(v[0], v[1], v[2]); return m > 1e-14 ? [v[0] / m, v[1] / m, v[2] / m] : [0, 0, 0]; };
    for (let s = 0; s < maxSteps; s++) {
      const k1 = nrm(koilonVelocityWorld(p)); if (k1[0] === 0 && k1[1] === 0 && k1[2] === 0) break;
      const q = (a, d) => [p[0] + a * k1[0] * direction * h + d[0], p[1] + a * k1[1] * direction * h + d[1], p[2] + a * k1[2] * direction * h + d[2]];
      const k2 = nrm(koilonVelocityWorld(q(0.5, [0, 0, 0]))); if (!(k2[0] || k2[1] || k2[2])) break;
      const k3 = nrm(koilonVelocityWorld(q(0.5, [0.5 * (k2[0] - k1[0]) * direction * h, 0.5 * (k2[1] - k1[1]) * direction * h, 0.5 * (k2[2] - k1[2]) * direction * h]))); if (!(k3[0] || k3[1] || k3[2])) break;
      const k4 = nrm(koilonVelocityWorld(q(1, [(k3[0] - k1[0]) * direction * h, (k3[1] - k1[1]) * direction * h, (k3[2] - k1[2]) * direction * h]))); if (!(k4[0] || k4[1] || k4[2])) break;
      const np = [0, 0, 0]; for (let j = 0; j < 3; j++) np[j] = p[j] + direction * h / 6 * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j]);
      if (!np.every(Number.isFinite)) break; const rn = Math.hypot(np[1], np[2]); if (rn <= 0.02 || Math.abs(np[0]) >= params.koilonZ * 0.992) break;
      out.push(np); p = np;
    }
    return out;
  }
  function updateKoilonFlow() {
    koilonFlowGroup.visible = !!params.showKoilonFlow;
    if (!params.showKoilonFlow) { koilonFlowStats.visible = false; if (ui.koilonReadout) ui.koilonReadout.textContent = 'Koilon流场（非B场/假说）已隐藏。默认R=Z=1.50world、a=0→球形壳；勾选后显示ψ等值流线，不参与磁通/转矩/能量账本。'; return; }
    const t0 = performance.now();
    for (const ch of koilonFlowGroup.children) { if (ch.geometry) ch.geometry.dispose(); if (ch.material) ch.material.dispose(); }
    koilonFlowGroup.clear();
    const Z = params.koilonZ, R = params.koilonR, levelZ = [-0.62, -0.38, -0.14, 0.14, 0.38, 0.62], phi0 = [0.35, 2.45, 4.55], seeds = [];
    for (const lv of levelZ) { const z = lv * Z, re = koilonRhoE(z); for (const ph of phi0) { const rho = re * (0.38 + 0.34 * ((Math.round(ph * 10) % 5) / 4)); seeds.push([z, rho * Math.cos(ph), rho * Math.sin(ph)]); } }
    let totalPts = 0, used = 0, maxSteps = 0, streamMaxRadiusWorld = 0, streamMaxAbsXWorld = 0;
    const linesMat = new THREE.LineBasicMaterial({ color: KOILON_FLOW_STYLE.color, transparent: true, opacity: 0.88, depthWrite: false, toneMapped: false });
    for (const seed of seeds) {
      const fwd = traceKoilonDirection(seed, 1), bwd = traceKoilonDirection(seed, -1), pts = [];
      for (let i = bwd.length - 1; i >= 1; i--) pts.push(bwd[i]); for (let i = 0; i < fwd.length; i++) pts.push(fwd[i]);
      if (pts.length < 12) continue;
      for (const p of pts) { streamMaxRadiusWorld = Math.max(streamMaxRadiusWorld, Math.hypot(p[1], p[2])); streamMaxAbsXWorld = Math.max(streamMaxAbsXWorld, Math.abs(p[0])); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
      const ln = new THREE.Line(geo, linesMat.clone()); ln.name = 'koilon-hypothesis-streamline-' + (++used); ln.renderOrder = 12; ln.frustumCulled = false; koilonFlowGroup.add(ln); totalPts += pts.length; maxSteps = Math.max(maxSteps, Math.max(fwd.length, bwd.length));
    }
    // Faint envelope wireframe eta=1: meridians around axis + latitude rings, same violet family but dimmer than streamlines.
    const wire = [], lat = [-0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75];
    for (let k = 0; k < 12; k++) { const ph = TAU * k / 12, cp = Math.cos(ph), sp = Math.sin(ph); let prev = null; for (let j = 0; j <= 48; j++) { const z = -Z * 0.999 + 2 * Z * 0.999 * j / 48, re = koilonRhoE(z), p = [z, re * cp, re * sp]; if (prev) wire.push(...prev, ...p); prev = p; } }
    for (const lv of lat) { const z = lv * Z, re = koilonRhoE(z), segs = 48; for (let j = 0; j < segs; j++) { const a = TAU * j / segs, b = TAU * (j + 1) / segs; wire.push(z, re * Math.cos(a), re * Math.sin(a), z, re * Math.cos(b), re * Math.sin(b)); } }
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
    const wm = new THREE.LineBasicMaterial({ color: KOILON_FLOW_STYLE.shellColor, transparent: true, opacity: 0.24, depthWrite: false, toneMapped: false });
    const shell = new THREE.LineSegments(wg, wm); shell.name = 'koilon-eta1-envelope-wire'; shell.renderOrder = 11; shell.frustumCulled = false; koilonFlowGroup.add(shell);
    koilonFlowStats = Object.assign(koilonFlowStats, { visible: true, lines: used, points: totalPts, maxSteps: Math.max(maxSteps, 1), ms: +(performance.now() - t0).toFixed(1), envelopeWireWorld: wire.length / 3, shellMaxRadiusWorld: Math.max(R, Z), sphere: Math.abs(R - Z) < 1e-9 && Math.abs(params.koilonSkew) < 1e-9, streamMaxRadiusWorld, streamMaxAbsXWorld, color: '#f45cff', shellColor: '#8a6cff', equatorLocalX: koilonFlowGroup.position.x, equatorWorldY: params.layoutMode === 'oc' ? OC_CONST.rotorPlaneYWorld : 0, rotorPlaneWorldY: params.layoutMode === 'oc' ? OC_CONST.rotorPlaneYWorld : 0, params: { R, Z, skew: params.koilonSkew, knifeEps: params.koilonKnifeEps, knifeN: Math.round(params.koilonKnifeN), M1: params.koilonM1, swirl: params.koilonSwirl, phase: params.koilonPhase }, seedCount: seeds.length });
    if (ui.koilonReadout) ui.koilonReadout.textContent = 'Koilon假说流场（非B场、不入磁通/转矩账本）：ψ=z_K ρ²(1−η²)，η=ρ/ρ_e(z_K)，ρ_e=R√(1−(z_K/Z)²)(1+a z_K/Z)。R=' + R.toFixed(2) + ', Z=' + Z.toFixed(2) + ', a=' + params.koilonSkew.toFixed(2) + (koilonFlowStats.sphere ? ' → 球形半径' + R.toFixed(2) + 'world（' + (R >= 1.42 ? '包住' : '未包住') + '定子层外半径1.42）' : '') + ', 刀瓣n=' + Math.round(params.koilonKnifeN) + ', ε=' + params.koilonKnifeEps.toFixed(2) + ', M₁=' + params.koilonM1.toFixed(2) + ', 旋流Ω=' + params.koilonSwirl.toFixed(1) + ', 相位=' + params.koilonPhase.toFixed(2) + '；' + used + '条流线/' + totalPts + '点，包络最大径向' + streamMaxRadiusWorld.toFixed(3) + 'world，' + koilonFlowStats.ms + 'ms。仅运动学类比，不是Maxwell场、不是Kryon原式复刻、无能量增益声明。';
  }

