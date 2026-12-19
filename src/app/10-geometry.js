  /* ───────────────────────────── constants / geometries ───────────────────────────── */
  // 1 world unit = 100 mm in the physical model.
  // v2 structure (after side-view review): ONE transparent annular stator,
  // two magnet layers embedded in it (same angular phase, both sides),
  // and ONE central rotor sandwiched between the layers.
  const GEO = {
    statorOuterR: 1.42, statorBoreR: 0.99,
    rotorR: 0.92, rotorDiscT: 0.18,
    outerOrbit: 1.17, rotorOrbit: 0.68,
    outerMagR: 0.155, outerMagT: 0.095,
    rotorMagR: 0.105, rotorMagT: 0.095,
    ringMargin: 0.10, // extra half-width beyond the outer magnet faces
    supportX: 1.56,
    baseTop: -1.22
  };
  const PHYS_CONST = {
    outerOrbitM: 0.117, rotorOrbitM: 0.068,
    outerVolume: Math.PI * 0.0155 * 0.0155 * 0.0095,
    rotorVolume: Math.PI * 0.0105 * 0.0105 * 0.0095,
    Irotor: 0.0320,
    maxOmega: 260 // rad/s numerical guard
  };

  // v3.15 OC MPMM replication layout. Blueprint 39935703 (Jason Owens, 2008):
  // base 8.50×7.75in, 13 equally spaced stator holes on R3.375in, rotor disk R2.875in,
  // v3.19: rotor is EIGHT K&J D48 AXIALLY magnetised cylinders (1/4in dia x 1/2in long), lying flat
  // in the eight octagon-side slots, centred on each side midpoint. Their N ends follow the alternating
  // tangential arrow pattern in the annotated drawing. NOT D48DIA and NOT radially magnetised.
  // The 3 outer R834DIA rings are diametrically/radially magnetised annuli (N/S on opposite curved sides).
  // They are loosely threaded on screws: hole clearance allows rotation and sliding, no bearing is modelled.
  // World units: 1 world = 100 mm (1 in = 0.254 world).
  // The point-dipole reduction replaces finite rings/cylinders by their centres and
  // volumes; it is a kinematic/dynamic model, not a CAD solution and not evidence of gain.
  const OC_CONST = {
    slots: 13, rotorCount: 8, statorCount: 3,
    rotorOrbitWorld: 2.375 * 0.254, rotorOrbitM: 0.0254 * 2.375,
    statorOrbitWorld: 3.375 * 0.254, statorOrbitM: 0.0254 * 3.375,
    rotorDiscRWorld: 2.875 * 0.254, rotorDiscThickWorld: 0.75 * 0.254,
    rotorMagRWorld: 0.125 * 0.254, rotorMagThickWorld: 0.5 * 0.254,
    rotorMagnetization: 'axial', rotorMomentPattern: 'alt-tangential', rotorPart: 'K&J D48 axial cylinder (NOT D48DIA)',
    statorHolder: 'loose clearance on screw / no bearing', statorBoreRWorld: 0.09375 * 0.254, statorScrewRWorld: 0.014,
    statorRadialClearanceWorld: 0.09375 * 0.254 - 0.014, statorMagnetization: 'diametric/radial through curved sides',
    rotorVolumeM3: Math.PI * Math.pow(0.0254 * 0.125, 2) * (0.0254 * 0.5),
    statorOuterRWorld: 0.25 * 0.254, statorInnerRWorld: 0.09375 * 0.254, statorThickWorld: 0.25 * 0.254,
    statorVolumeM3: Math.PI * (Math.pow(0.0254 * 0.25, 2) - Math.pow(0.0254 * 0.09375, 2)) * (0.0254 * 0.25),
    Irotor: 0.00115, Isecondary: 2.4e-6,
    tableTopYWorld: -0.86, tableCenterYWorld: -0.905, baseWWorld: 8.5 * 0.254, baseDWorld: 7.75 * 0.254,
    // v3.18: the whole OC rotating assembly sits just above the tabletop (rotor midplane 16.0mm above table).
    // This is a rigid display offset only; heights A/B/C remain relative to the rotor plane in physics.
    rotorPlaneYWorld: -0.70, rotorBottomGapWorld: -0.70 - 0.75 * 0.254 / 2 - (-0.86), rotorPlaneHeightAboveTableMm: 16,
    statorHeightMinMm: 6, statorHeightMaxMm: 120,
    // v3.28 OC-EF (Earth Field) module: pick-up coil placed beside the rotor plane, axis radial +y.
    efCoilCenterM: [0, 0.22, 0], efCoilNormal: [0, 1, 0]
  };

  const rig = new THREE.Group();
  rig.name = 'sandwich-stator-rotor-bench';
  scene.add(rig);

  // Materials.
  // Acrylic panes use Standard (not clearcoat Physical) materials: they are large
  // overdraw surfaces and the cheaper shader keeps software WebGL responsive.
  const matGlassDisc = new THREE.MeshStandardMaterial({
    color: 0xd9e8ff, transparent: true, opacity: 0.17, roughness: 0.08, metalness: 0.0,
    envMapIntensity: 1.3, side: THREE.FrontSide, depthWrite: false
  });
  const matGlassSupport = new THREE.MeshStandardMaterial({
    color: 0xe3efff, transparent: true, opacity: 0.115, roughness: 0.07, metalness: 0.0,
    envMapIntensity: 1.2, side: THREE.FrontSide, depthWrite: false
  });
  const matGlassBase = new THREE.MeshStandardMaterial({
    color: 0xe7f1ff, transparent: true, opacity: 0.24, roughness: 0.08, metalness: 0.0,
    envMapIntensity: 1.15, side: THREE.FrontSide, depthWrite: false
  });
  const matGlassRing = new THREE.MeshStandardMaterial({
    color: 0xd9e9ff, transparent: true, opacity: 0.18, roughness: 0.075, metalness: 0.0,
    envMapIntensity: 1.25, side: THREE.FrontSide, depthWrite: false
  });
  const matGlassEdge = new THREE.LineBasicMaterial({ color: 0xaec9ec, transparent: true, opacity: 0.66 });
  const matRim = new THREE.MeshStandardMaterial({ color: 0xbfd7f8, transparent: true, opacity: 0.62, roughness: 0.16, metalness: 0.26, envMapIntensity: 1.3 });
  const matMagnetRed = new THREE.MeshPhysicalMaterial({ color: 0xe33143, metalness: 0.46, roughness: 0.22, clearcoat: 0.9, clearcoatRoughness: 0.13, envMapIntensity: 1.1 });
  const matMagnetBlue = new THREE.MeshPhysicalMaterial({ color: 0x2346e8, metalness: 0.46, roughness: 0.22, clearcoat: 0.9, clearcoatRoughness: 0.13, envMapIntensity: 1.1 });
  const matChrome = new THREE.MeshPhysicalMaterial({ color: 0xd5e0ef, metalness: 1.0, roughness: 0.13, envMapIntensity: 1.3 });
  const matSteel = new THREE.MeshStandardMaterial({ color: 0x8f9eb2, metalness: 0.92, roughness: 0.22, envMapIntensity: 1.0 });
  const matDark = new THREE.MeshStandardMaterial({ color: 0x111a2a, metalness: 0.7, roughness: 0.32 });
  const matShaft = new THREE.MeshStandardMaterial({ color: 0x1e2735, metalness: 0.88, roughness: 0.2 });
  const matPin = new THREE.MeshStandardMaterial({ color: 0x66768e, metalness: 0.95, roughness: 0.25 });
  const matRedCollar = new THREE.MeshStandardMaterial({ color: 0xef3850, metalness: 0.3, roughness: 0.35, emissive: 0x2b0005, emissiveIntensity: 0.35 });
  const matBearingGlass = new THREE.MeshStandardMaterial({ color: 0xd3e6ff, transparent: true, opacity: 0.36, roughness: 0.1, metalness: 0.1, envMapIntensity: 1.3 });

  const shared = {};
  shared.matRed = matMagnetRed; shared.matBlue = matMagnetBlue;

  // Rounded rectangle shape (XY plane, centered).
  function roundedRectShape(w, h, r) {
    const s = new THREE.Shape();
    const x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
    return s;
  }

  function halfDiscGeometry(r, depth, positive) {
    const s = new THREE.Shape();
    if (positive) {
      s.moveTo(0, -r);
      s.absarc(0, 0, r, -Math.PI / 2, Math.PI / 2, false);
      s.lineTo(0, -r);
    } else {
      s.moveTo(0, r);
      s.absarc(0, 0, r, Math.PI / 2, Math.PI * 1.5, false);
      s.lineTo(0, r);
    }
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2, curveSegments: 20 });
    g.translate(0, 0, -depth / 2);
    g.rotateY(Math.PI / 2); // extrusion axis -> world X; positive local X -> world -Z (red half)
    return g;
  }

  function makeMagGeo(radius, depth) {
    const red = halfDiscGeometry(radius, depth, true);
    const blue = halfDiscGeometry(radius, depth, false);
    const pin = new THREE.CylinderGeometry(radius * 0.23, radius * 0.23, depth * 1.055, 20);
    pin.rotateZ(Math.PI / 2);
    return { red, blue, pin, r: radius };
  }
  const magGeo = {
    outer: makeMagGeo(GEO.outerMagR, GEO.outerMagT),
    rotor: makeMagGeo(GEO.rotorMagR, GEO.rotorMagT)
  };

  /* ───────────────────────────── static bench geometry ───────────────────────────── */
  // Ground shadow catcher (the background is CSS; alpha canvas).
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ color: 0x1e3457, opacity: 0.2 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -1.60; ground.receiveShadow = true; rig.add(ground);

  // Transparent base slab with beveled edges.
  (function makeBase() {
    const shape = roundedRectShape(4.10, 2.16, 0.24);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.024, bevelSize: 0.024, bevelSegments: 2, curveSegments: 18 });
    geo.rotateX(-Math.PI / 2); geo.translate(0, -1.36, 0);
    const mesh = new THREE.Mesh(geo, matGlassBase); mesh.receiveShadow = true; mesh.castShadow = true; mesh.renderOrder = 1; rig.add(mesh);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), matGlassEdge); edges.renderOrder = 2; rig.add(edges);
    // Four rubber feet with a chrome trim ring.
    const footPos = [[-1.62, -0.73], [1.62, -0.73], [-1.62, 0.73], [1.62, 0.73]];
    for (const [x, z] of footPos) {
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.22, 32), matDark);
      foot.position.set(x, -1.49, z); foot.castShadow = true; foot.receiveShadow = true; rig.add(foot);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.163, 0.017, 10, 32), matChrome);
      ring.rotation.x = Math.PI / 2; ring.position.set(x, -1.392, z); rig.add(ring);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.028, 32), matSteel);
      cap.position.set(x, -1.372, z); cap.castShadow = true; rig.add(cap);
    }
  })();

  // Transparent upright supports (parallel to rotor planes, axis = X).
  for (const sx of [-GEO.supportX, GEO.supportX]) {
    const pivot = new THREE.Group(); pivot.position.set(sx, 0, 0);
    const shape = roundedRectShape(1.36, 2.50, 0.48);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.022, bevelSegments: 2, curveSegments: 22 });
    geo.translate(0, 0, -0.06); geo.rotateY(Math.PI / 2);
    const mesh = new THREE.Mesh(geo, matGlassSupport); mesh.position.y = -0.02; mesh.renderOrder = 2; pivot.add(mesh);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 28), matGlassEdge); edges.position.y = -0.02; edges.renderOrder = 3; pivot.add(edges);
    // Clear flange + chrome bearing stack + dark inner seal.
    const flange = new THREE.Mesh(new THREE.TorusGeometry(0.30, 0.062, 18, 80), matBearingGlass); flange.rotation.y = Math.PI / 2; flange.position.x = -0.025; flange.renderOrder = 4; pivot.add(flange);
    const chrome = new THREE.Mesh(new THREE.TorusGeometry(0.195, 0.04, 16, 64), matChrome); chrome.rotation.y = Math.PI / 2; chrome.position.x = -0.03; chrome.castShadow = true; pivot.add(chrome);
    const innerRing = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.19, 48), matSteel); innerRing.rotation.z = Math.PI / 2; innerRing.position.x = -0.02; pivot.add(innerRing);
    const seal = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.021, 12, 48), matDark); seal.rotation.y = Math.PI / 2; seal.position.x = -0.08; pivot.add(seal);
    rig.add(pivot);
  }

  // Horizontal steel shaft + end caps and the small red position collar from the video.
  (function makeShaft() {
    const shaftGeo = new THREE.CylinderGeometry(0.046, 0.046, 4.12, 40); shaftGeo.rotateZ(Math.PI / 2);
    const shaft = new THREE.Mesh(shaftGeo, matShaft); shaft.castShadow = true; rig.add(shaft);
    for (const sx of [-2.065, 2.065]) {
      const end = new THREE.Mesh(new THREE.SphereGeometry(0.056, 20, 14), matSteel); end.position.x = sx; end.castShadow = true; rig.add(end);
    }
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.061, 0.061, 0.052, 28), matRedCollar); collar.rotation.z = Math.PI / 2; collar.position.x = -1.91; rig.add(collar);
    const collar2 = new THREE.Mesh(new THREE.CylinderGeometry(0.061, 0.061, 0.028, 28), matRedCollar); collar2.rotation.z = Math.PI / 2; collar2.position.x = -1.86; rig.add(collar2);
    const trim = new THREE.Mesh(new THREE.CylinderGeometry(0.053, 0.053, 0.03, 24), matSteel); trim.rotation.z = Math.PI / 2; trim.position.x = -2.0; rig.add(trim);
  })();

  /* ───────────────────────────── stator ring + central rotor ───────────────────────────── */
  // v2 (corrected from side-view): stator = ONE thick annular acrylic ring.
  // Two magnet layers sit near its two faces. The central rotor is sandwiched between them.
  const statorLayers = [];
  for (const sx of [-1, 1]) {
    const layer = new THREE.Group();
    layer.name = 'stator-layer-' + (sx > 0 ? 'plus' : 'minus');
    layer.userData.sign = sx;
    layer.magnets = new THREE.Group(); layer.magnets.name = layer.name + '-magnets';
    layer.arrows = new THREE.Group(); layer.arrows.name = layer.name + '-dipole-arrows'; layer.arrows.visible = false;
    layer.add(layer.magnets, layer.arrows);
    rig.add(layer);
    statorLayers.push(layer);
  }

  const statorShell = new THREE.Group(); statorShell.name = 'annular-acrylic-stator'; rig.add(statorShell);
  let statorShellMeshes = 0;
  function rebuildStatorShell(halfWidth) {
    for (const ch of [...statorShell.children]) { if (ch.geometry) ch.geometry.dispose(); }
    statorShell.clear();
    // Annulus profile, extruded along X. This is a hollow drum with a real bore.
    const s = new THREE.Shape();
    s.absarc(0, 0, GEO.statorOuterR, 0, TAU, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, GEO.statorBoreR, 0, TAU, true);
    s.holes.push(hole);
    const depth = halfWidth * 2;
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 96, steps: 1 });
    g.translate(0, 0, -depth / 2); g.rotateY(Math.PI / 2);
    const body = new THREE.Mesh(g, matGlassRing); body.renderOrder = 4; body.receiveShadow = false; statorShell.add(body);
    // Crisp acrylic edges on both faces (outer rim + bore rim).
    for (const xx of [-halfWidth, halfWidth]) {
      for (const rr of [GEO.statorOuterR, GEO.statorBoreR]) {
        const tor = new THREE.Mesh(new THREE.TorusGeometry(rr, rr === GEO.statorBoreR ? 0.009 : 0.012, 8, 160), matRim);
        tor.rotation.y = Math.PI / 2; tor.position.x = xx; tor.renderOrder = 5; statorShell.add(tor);
      }
    }
    statorShellMeshes = statorShell.children.length;
  }

  const rotorVisual = {};
  (function buildCentralRotorVisual() {
    const pivot = new THREE.Group(); pivot.name = 'center-rotor';
    const radius = GEO.rotorR, thick = GEO.rotorDiscT;
    const discGeo = new THREE.CylinderGeometry(radius, radius, thick, 112, 1, false); discGeo.rotateZ(Math.PI / 2);
    const disc = new THREE.Mesh(discGeo, matGlassDisc); disc.renderOrder = 6; pivot.add(disc);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.018, 10, 180), matRim); rim.rotation.y = Math.PI / 2; rim.renderOrder = 7; pivot.add(rim);
    const engrave = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.86, 0.0038, 6, 160), new THREE.MeshBasicMaterial({ color: 0xc6dcff, transparent: true, opacity: 0.45 })); engrave.rotation.y = Math.PI / 2; engrave.position.x = -thick / 2 - 0.003; pivot.add(engrave);
    const hubR = 0.195;
    const flange = new THREE.Mesh(new THREE.TorusGeometry(hubR, 0.055, 16, 72), matBearingGlass); flange.rotation.y = Math.PI / 2; flange.renderOrder = 8; pivot.add(flange);
    const chrome = new THREE.Mesh(new THREE.TorusGeometry(hubR * 0.72, 0.045, 16, 64), matChrome); chrome.rotation.y = Math.PI / 2; chrome.position.x = -thick / 2 - 0.02; chrome.castShadow = true; pivot.add(chrome);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(hubR * 0.49, hubR * 0.49, 0.2, 40), matSteel); core.rotation.z = Math.PI / 2; core.position.x = -thick / 2 - 0.08; pivot.add(core);
    const dark = new THREE.Mesh(new THREE.TorusGeometry(hubR * 0.31, 0.03, 12, 48), matDark); dark.rotation.y = Math.PI / 2; dark.position.x = -thick / 2 - 0.13; pivot.add(dark);
    const magnets = new THREE.Group(); magnets.name = 'rotor-magnets'; pivot.add(magnets);
    const arrows = new THREE.Group(); arrows.name = 'rotor-dipole-arrows'; arrows.visible = false; pivot.add(arrows);
    rig.add(pivot);
    rotorVisual.pivot = pivot; rotorVisual.magnets = magnets; rotorVisual.arrows = arrows;
  })();

  // Direct lab-bench meshes created above are shown in the lab layout only; the OC layout rotates
  // the same diagnostic coordinate system (local x -> world +y) and supplies its own turntable + stator rings.
  const labBenchObjects = rig.children.slice();

  /* ───────────── v3.15 OC MPMM replication layout: horizontal turntable, 8 rotor + 3 free-spinning rings ───────────── */
  const ocVisualGroup = new THREE.Group(); ocVisualGroup.name = 'oc-mpmm-rotor-and-free-stators'; ocVisualGroup.visible = false; rig.add(ocVisualGroup);
  const ocVisual = { rotorPivot: null, rotorMagnets: new THREE.Group(), statorPivots: [] };
  const ocBenchGroup = new THREE.Group(); ocBenchGroup.name = 'oc-mpmm-world-table'; ocBenchGroup.visible = false; scene.add(ocBenchGroup);
  const ocPostGroup = new THREE.Group(); ocPostGroup.name = 'oc-mpmm-height-posts';
  // v3.19 axial rotor magnets: a real D48 is a solid cylinder magnetised through its flat ends.
  // Split the lying cylinder into red N (+local z) and blue S (-local z) halves; no radial split/pin.
  function makeOcAxialMagnetGeo(radius, length) {
    const half = length / 2;
    const red = new THREE.CylinderGeometry(radius, radius, half, 28, 1, false); red.translate(0, half / 2, 0); red.rotateX(Math.PI / 2);
    const blue = new THREE.CylinderGeometry(radius, radius, half, 28, 1, false); blue.translate(0, -half / 2, 0); blue.rotateX(Math.PI / 2);
    return { red, blue };
  }
  (function buildOcVisualBase() {
    ocVisualGroup.add(ocVisual.rotorMagnets);
    const pivot = new THREE.Group(); pivot.name = 'oc-mpmm-horizontal-rotor-pivot'; ocVisual.rotorPivot = pivot; ocVisualGroup.add(pivot);
    const discGeo = new THREE.CylinderGeometry(OC_CONST.rotorDiscRWorld * 0.86, OC_CONST.rotorDiscRWorld * 0.86, OC_CONST.rotorDiscThickWorld, 96); discGeo.rotateZ(Math.PI / 2);
    const disc = new THREE.Mesh(discGeo, matGlassDisc); disc.renderOrder = 6; disc.receiveShadow = true; pivot.add(disc);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(OC_CONST.rotorDiscRWorld * 0.86, 0.014, 10, 140), matRim); rim.rotation.y = Math.PI / 2; rim.renderOrder = 7; pivot.add(rim);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.25, 36), matSteel); hub.rotation.z = Math.PI / 2; hub.castShadow = true; pivot.add(hub);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.03, 24), matDark); cap.rotation.z = Math.PI / 2; cap.position.x = 0.14; pivot.add(cap);
    ocVisual.rotorMagnets = new THREE.Group(); ocVisual.rotorMagnets.name = 'oc-mpmm-8-rotor-D48-dipoles'; pivot.add(ocVisual.rotorMagnets);
    const meanR = (OC_CONST.statorOuterRWorld + OC_CONST.statorInnerRWorld) / 2, tube = (OC_CONST.statorOuterRWorld - OC_CONST.statorInnerRWorld) / 2;
    for (let j = 0; j < OC_CONST.statorCount; j++) {
      const pg = new THREE.Group(); pg.name = 'oc-mpmm-free-ring-' + 'ABC'[j]; ocVisualGroup.add(pg); ocVisual.statorPivots.push(pg);
      const redG = new THREE.TorusGeometry(meanR, tube, 12, 36, Math.PI); redG.rotateY(Math.PI / 2);
      const blueG = new THREE.TorusGeometry(meanR, tube, 12, 36, Math.PI); blueG.rotateZ(Math.PI); blueG.rotateY(Math.PI / 2);
      const red = new THREE.Mesh(redG, matMagnetRed); red.castShadow = true; const blue = new THREE.Mesh(blueG, matMagnetBlue); blue.castShadow = true;
      red.name = 'oc-ring-red-north-half'; blue.name = 'oc-ring-blue-south-half'; pg.add(red, blue);
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(OC_CONST.statorScrewRWorld, OC_CONST.statorScrewRWorld, OC_CONST.statorThickWorld * 1.5, 20), matChrome); axle.rotation.z = Math.PI / 2; axle.name = 'oc-ring-clearance-screw'; pg.add(axle);
    }
    // Horizontal acrylic tabletop below the horizontal rotor. Its coordinates are world (not rotated with rig).
    const table = new THREE.Mesh(new THREE.BoxGeometry(OC_CONST.baseWWorld, 0.09, OC_CONST.baseDWorld), matGlassBase); table.position.y = OC_CONST.tableCenterYWorld; table.receiveShadow = true; table.castShadow = true; ocBenchGroup.add(table);
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(table.geometry, 20), matGlassEdge); edge.position.y = OC_CONST.tableCenterYWorld; ocBenchGroup.add(edge);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.17, 24), matDark); foot.position.set(sx * (OC_CONST.baseWWorld / 2 - 0.14), OC_CONST.tableCenterYWorld - 0.105, sz * (OC_CONST.baseDWorld / 2 - 0.14)); ocBenchGroup.add(foot); }
    const spindleH = (OC_CONST.rotorPlaneYWorld - OC_CONST.tableTopYWorld) + 0.15, spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, spindleH, 28), matChrome); spindle.position.y = OC_CONST.tableTopYWorld + spindleH / 2; ocBenchGroup.add(spindle);
    ocBenchGroup.add(ocPostGroup);
  })();
  function rebuildOcVisuals() {
    const isOc = params.layoutMode === 'oc';
    ocVisualGroup.visible = isOc; ocBenchGroup.visible = isOc;
    ocVisualGroup.position.set(isOc ? OC_CONST.rotorPlaneYWorld : 0, 0, 0);
    for (const o of labBenchObjects) o.visible = !isOc;
    rig.rotation.z = isOc ? Math.PI / 2 : 0;
    if (!isOc) return;
    for (const ch of [...ocVisual.rotorMagnets.children]) { if (ch.geometry) ch.geometry.dispose(); }
    ocVisual.rotorMagnets.clear();
    const ocRotorGeo = makeOcAxialMagnetGeo(OC_CONST.rotorMagRWorld, OC_CONST.rotorMagThickWorld);
    const nr = physics.Nr || OC_CONST.rotorCount;
    ocVisual.rotorMagnets.name = 'oc-mpmm-' + nr + '-rotor-D48-dipoles';
    for (let l = 0; l < nr; l++) {
      const b = TAU * l / nr, u = dipoleUnit(b, l, OC_CONST.rotorMomentPattern);
      const grp = new THREE.Group(); grp.name = 'oc-d48-axial-rotor-' + (l + 1); grp.userData.dipole = Array.from(u); grp.userData.index = l;
      grp.position.set(0, OC_CONST.rotorOrbitWorld * Math.cos(b), OC_CONST.rotorOrbitWorld * Math.sin(b)); grp.rotation.x = Math.atan2(-u[1], u[2]);
      const red = new THREE.Mesh(ocRotorGeo.red, matMagnetRed); red.castShadow = true; red.name = 'oc-d48-red-N-end'; const blue = new THREE.Mesh(ocRotorGeo.blue, matMagnetBlue); blue.castShadow = true; blue.name = 'oc-d48-blue-S-end'; grp.add(red, blue); ocVisual.rotorMagnets.add(grp);
    }
    for (const ch of [...ocPostGroup.children]) { if (ch.geometry) ch.geometry.dispose(); }
    ocPostGroup.clear();
    const slots = physics.layout === 'oc' ? physics.ocSlots : [params.ocSlotA, params.ocSlotB, params.ocSlotC].map((v) => ((Math.round(v) % 13) + 13) % 13);
    const heights = [params.ocHeightA, params.ocHeightB, params.ocHeightC].map((v) => v / 100);
    for (let j = 0; j < 3; j++) {
      const b = slots[j] * TAU / 13, hw = heights[j], worldH = OC_CONST.rotorPlaneYWorld + hw, y = OC_CONST.statorOrbitWorld * Math.cos(b), z = OC_CONST.statorOrbitWorld * Math.sin(b);
      const pg = ocVisual.statorPivots[j]; pg.position.set(hw, y, z); pg.rotation.x = sim.ocAngles[j] ?? b; pg.userData.slot = slots[j]; pg.userData.heightMm = params[['ocHeightA', 'ocHeightB', 'ocHeightC'][j]]; pg.userData.heightAboveTableMm = params['ocStatorHeight' + 'ABC'[j]];
      const postH = Math.max(0.015, worldH - OC_CONST.tableTopYWorld), post = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, postH, 20), matChrome); post.position.set(-y, OC_CONST.tableTopYWorld + postH / 2, z); ocPostGroup.add(post);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.012, 24), matDark); foot.position.set(-y, OC_CONST.tableTopYWorld + 0.006, z); ocPostGroup.add(foot);
      if (worldH - OC_CONST.tableTopYWorld > 0.09) { const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.035, 24), matRedCollar); collar.position.set(-y, worldH - OC_CONST.statorThickWorld * 0.42, z); ocPostGroup.add(collar); }
    }
  }
  function syncOcVisualPose() {
    if (params.layoutMode !== 'oc' || !ocVisual.rotorPivot) return;
    ocVisual.rotorPivot.rotation.x = sim.theta;
    for (let j = 0; j < ocVisual.statorPivots.length; j++) ocVisual.statorPivots[j].rotation.x = sim.ocAngles[j] ?? 0;
  }

