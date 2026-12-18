/* ═══════════════════════════════════════════════════════════════════
   SANDWICH ROTOR / RING STATOR DIPOLE LAB — v2.2 (side-view, per-pair adjustable stator phase)
   - Geometry from the reference video: ONE transparent annular acrylic stator ring,
     with TWO layers of outer magnets embedded near its two faces, and ONE central
     transparent rotor disc sandwiched between those layers. Clear stands + steel shaft.
     Default: 8 magnets per stator layer (2 layers) + 8 rotor magnets; magnets are thin
     discs (outer 9.5 mm, rotor 9.5 mm, diameters 31 / 21 mm). Facing stator pairs across
     the two layers are in anti-phase (180° electrical): their moments are opposite.
   - Physics: 2 × 8 × 8 = 128 pairwise point dipoles between the fixed stator layers and
     the single moving rotor. U(θ), Q = −dU/dθ, I_r θ̈ = Q − c θ̇ + τext. Viscous bearing.
   - No over-unity: no external input => finite potential/kinetic energy decays to heat
     and the rotor comes to rest in a potential well.
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const RAD = Math.PI / 180;
  const DEG = 180 / Math.PI;
  const RPM = TAU / 60;                 // rad/s per rpm
  const MU0 = 4e-7 * Math.PI;
  const K_DIPOLE = MU0 / (4 * Math.PI); // 1e-7
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const canvas = $('#scene');
  const loader = $('#loader');
  const errorLayer = $('#errorLayer');

  function fatal(message) {
    $('#errorText').textContent = message;
    errorLayer.classList.add('is-show');
    loader.style.display = 'none';
    document.body.dataset.webgl = 'fail';
  }

  if (typeof THREE === 'undefined') {
    fatal('three.js 没有加载成功。请确认供应商脚本已嵌入，或用支持 WebGL 的浏览器重新打开本页。');
    return;
  }

  // A real WebGL context is required. The probe creates it before THREE's renderer;
  // the renderer receives the same canvas and reuses the context.
  let probe = null;
  try { probe = canvas.getContext('webgl2') || canvas.getContext('webgl'); } catch (_) { probe = null; }
  if (!probe) {
    fatal('这个浏览器 / 环境没有可用的 WebGL2 或 WebGL。三维偶极场无法渲染。请换桌面 Chrome / Edge，或在浏览器设置中开启硬件加速后重开本页。');
    return;
  }

  /* ───────────────────────────── renderer / scene ───────────────────────────── */
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (err) {
    fatal('WebGL 渲染器初始化失败：' + (err && err.message ? err.message : err));
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 400);

  // Procedural studio environment — no network textures.
  (function makeEnvironment() {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
    const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.34, '#eef4ff'); g.addColorStop(0.6, '#cbdaf2'); g.addColorStop(1, '#8198c0');
    x.fillStyle = g; x.fillRect(0, 0, 1024, 512);
    x.filter = 'blur(26px)';
    x.fillStyle = 'rgba(255,255,255,0.98)'; x.fillRect(95, 48, 280, 148); x.fillRect(610, 36, 260, 120);
    x.fillStyle = 'rgba(140,177,255,0.9)'; x.fillRect(720, 300, 225, 86);
    x.fillStyle = 'rgba(255,198,155,0.7)'; x.fillRect(60, 320, 180, 80);
    x.filter = 'none';
    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const env = pmrem.fromEquirectangular(tex).texture;
      scene.environment = env;
      tex.dispose(); pmrem.dispose();
    } catch (_) { /* env is an enhancement only */ }
  })();

  scene.add(new THREE.HemisphereLight(0xffffff, 0xa9b7d5, 1.25));
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.45);
  keyLight.position.set(-4.8, 6.8, 6.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -4.2; keyLight.shadow.camera.right = 4.2;
  keyLight.shadow.camera.top = 4.2; keyLight.shadow.camera.bottom = -3.8;
  keyLight.shadow.camera.near = 0.5; keyLight.shadow.camera.far = 22;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.015;
  keyLight.target.position.set(0, -0.3, 0);
  scene.add(keyLight, keyLight.target);
  const fillLight = new THREE.DirectionalLight(0xa9c4ff, 1.15); fillLight.position.set(5.5, 2.3, 4.5); scene.add(fillLight);
  const rimLight = new THREE.DirectionalLight(0xfff1d8, 1.35); rimLight.position.set(-3.6, 3.1, -5.2); scene.add(rimLight);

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

  /* ───────────────────────────── magnetic physics ───────────────────────────── */
  function dipoleUnit(base, index, pattern) {
    if (pattern === 'halbach') return [0, Math.cos(2 * base), Math.sin(2 * base)];
    const sign = index % 2 === 0 ? 1 : -1;
    if (pattern === 'alt-tangential') return [0, -Math.sin(base) * sign, Math.cos(base) * sign];
    return [0, Math.cos(base) * sign, Math.sin(base) * sign];
  }

  const physics = {
    Ns: 8, Nr: 8, pattern: 'alt-radial', Umin: 0, layerHalfM: 0.06,
    stator: [], rotorBase: [], mo: 0, mr: 0, layout: 'lab', Irotor: PHYS_CONST.Irotor, ocAngles: [], ocOmega: [0, 0, 0], ocInitialAngles: [], ocSlots: [0, 4, 8], ocHeightM: [0, 0, 0], maxOmega: PHYS_CONST.maxOmega,
    configure(p, skipUmin) {
      this.layout = p.layoutMode === 'oc' ? 'oc' : 'lab';
      if (this.layout === 'oc') {
        this.Ns = OC_CONST.statorCount; this.Nr = Math.max(3, Math.min(16, Math.round(+p.ocRotorSides || OC_CONST.rotorCount))); this.pattern = 'alt-tangential';
        this.layerHalfM = 0; this.Irotor = OC_CONST.Irotor; this.maxOmega = 800;
        this.mo = p.br * OC_CONST.statorVolumeM3 / MU0; this.mr = p.br * OC_CONST.rotorVolumeM3 / MU0;
        this.rotorBase = Array.from({ length: this.Nr }, (_, l) => TAU * l / this.Nr);
        this.ocSlots = [p.ocSlotA, p.ocSlotB, p.ocSlotC].map((v) => ((Math.round(+v) % OC_CONST.slots) + OC_CONST.slots) % OC_CONST.slots);
        this.ocHeightM = [p.ocHeightA, p.ocHeightB, p.ocHeightC].map((v) => (+v) / 1000);
        this.stator = this.ocSlots.map((slot, j) => { const b = slot * TAU / OC_CONST.slots; return { x: this.ocHeightM[j], y: OC_CONST.statorOrbitM * Math.cos(b), z: OC_CONST.statorOrbitM * Math.sin(b), b, slot, uy: Math.cos(b), uz: Math.sin(b), my: 0, mz: 0 }; });
        this.ocInitialAngles = this.stator.map((st, j) => st.b + (+p['ocStatorPhase' + 'ABC'[j]] || 0) * RAD);
        this.ocAngles = this.ocInitialAngles.slice(); this.ocOmega = [p.ocStatorInitialRpmA, p.ocStatorInitialRpmB, p.ocStatorInitialRpmC].map((v) => (+v || 0) * RPM); this._fieldKey = '';
        this.syncOcDipoles(this.ocAngles);
        if (!skipUmin) this.Umin = this.findUmin();
        return;
      }
      this.Irotor = PHYS_CONST.Irotor; this.maxOmega = PHYS_CONST.maxOmega; this.ocAngles = []; this.ocOmega = [];
      this.Ns = p.statorCount; this.Nr = p.rotorCount; this.pattern = p.pattern;
      this.layerHalfM = p.gapMm / 2000; // half the centre-to-centre layer spacing, metres
      this.mo = p.br * PHYS_CONST.outerVolume / MU0;
      this.mr = p.br * PHYS_CONST.rotorVolume / MU0;
      this.rotorBase = Array.from({ length: this.Nr }, (_, l) => TAU * l / this.Nr);
      this.stator = [];
      for (const side of [-1, 1]) {
        for (let j = 0; j < this.Ns; j++) {
          const b = TAU * j / this.Ns, u = dipoleUnit(b, j, this.pattern);
          const phaseRad = side === 1 ? (p.pairPhasesDeg[j] ?? 180) * RAD : 0;
          const cp = Math.cos(phaseRad), sp = Math.sin(phaseRad);
          const uy = u[1] * cp - u[2] * sp, uz = u[1] * sp + u[2] * cp;
          this.stator.push({
            x: side * this.layerHalfM,
            y: PHYS_CONST.outerOrbitM * Math.cos(b), z: PHYS_CONST.outerOrbitM * Math.sin(b),
            uy, uz, my: uy * this.mo, mz: uz * this.mo
          });
        }
      }
      if (!skipUmin) this.Umin = this.findUmin();
    },
    syncOcDipoles(angles) {
      if (this.layout !== 'oc') return;
      const aa = angles || this.ocAngles;
      for (let j = 0; j < this.stator.length; j++) { const st = this.stator[j], uy = Math.cos(aa[j]), uz = Math.sin(aa[j]); st.uy = uy; st.uz = uz; st.my = uy * this.mo; st.mz = uz * this.mo; }
    },
    potential(theta, ocAngles) {
      if (this.layout === 'oc') this.syncOcDipoles(ocAngles || this.ocAngles);
      const cd = Math.cos(theta), sd = Math.sin(theta);
      let sum = 0;
      const rotorOrbitM = this.layout === 'oc' ? OC_CONST.rotorOrbitM : PHYS_CONST.rotorOrbitM;
      for (let l = 0; l < this.Nr; l++) {
        const b = this.rotorBase[l], a = b + theta;
        const y = rotorOrbitM * Math.cos(a), z = rotorOrbitM * Math.sin(a);
        const u = dipoleUnit(b, l, this.pattern);
        const uy = u[1] * cd - u[2] * sd, uz = u[1] * sd + u[2] * cd;
        for (let s = 0; s < this.stator.length; s++) {
          const st = this.stator[s];
          const rx = -st.x, ry = y - st.y, rz = z - st.z;
          const r2 = rx * rx + ry * ry + rz * rz;
          const r = Math.sqrt(r2), invr = 1 / r, invr3 = invr / r2;
          const uu = uy * st.uy + uz * st.uz;
          const ur1 = (uy * ry + uz * rz) * invr;
          const ur2 = (st.uy * ry + st.uz * rz) * invr;
          sum += (uu - 3 * ur1 * ur2) * invr3;
        }
      }
      return K_DIPOLE * this.mo * this.mr * sum;
    },
    torque(theta) {
      const h = 1e-5;
      return -(this.potential(theta + h) - this.potential(theta - h)) / (2 * h);
    },
    ocStatorTorques(theta, angles) {
      if (this.layout !== 'oc') return [0, 0, 0];
      const aa = angles || this.ocAngles, h = 1e-5, out = [0, 0, 0];
      for (let j = 0; j < this.stator.length; j++) { const ap = aa.slice(), am = aa.slice(); ap[j] += h; am[j] -= h; out[j] = -(this.potential(theta, ap) - this.potential(theta, am)) / (2 * h); }
      this.syncOcDipoles(aa);
      return out;
    },
    /* ── v3.28 OC-EF: Earth field (static + time-varying disturbance) & pick-up coil ── */
    ocEarthField(tSec) {
      if (this.layout !== 'oc' || !params.ocEfOn) return [0, 0, 0];
      const sh = params.ocEfShield ? 0 : 1;
      const B = (+params.ocEfBearthUT || 0) * 1e-6 * sh;
      const I = (+params.ocEfInclDeg || 0) * RAD, D = (+params.ocEfDeclDeg || 0) * RAD;
      const bh = B * Math.cos(I);
      // physics frame: x = vertical (height), y/z = horizontal plane. Inclination I from horizontal, declination D from +y toward +z.
      let bx = -B * Math.sin(I), by = bh * Math.cos(D), bz = bh * Math.sin(D);
      const Ad = (+params.ocEfDistUT || 0) * 1e-6 * sh; // time-varying disturbance polarised along +y (= coil normal)
      if (Ad > 0) by += Ad * Math.sin(TAU * (+params.ocEfDistHz || 1) * (tSec || 0));
      return [bx, by, bz];
    },
    ocEarthDistDerivative(tSec) {
      if (this.layout !== 'oc' || !params.ocEfOn || params.ocEfShield) return [0, 0, 0];
      const Ad = (+params.ocEfDistUT || 0) * 1e-6;
      if (!(Ad > 0)) return [0, 0, 0];
      const w = TAU * (+params.ocEfDistHz || 1);
      return [0, Ad * w * Math.cos(w * (tSec || 0)), 0];
    },
    ocEarthPotential(theta, angles, tSec) {
      if (this.layout !== 'oc' || !params.ocEfOn) return 0;
      const B = this.ocEarthField(tSec || 0);
      if (!B[0] && !B[1] && !B[2]) return 0;
      const aa = angles || this.ocAngles, cd = Math.cos(theta), sd = Math.sin(theta);
      let u = 0;
      for (let l = 0; l < this.Nr; l++) {
        const b = this.rotorBase[l], d = dipoleUnit(b, l, this.pattern);
        const uy = d[1] * cd - d[2] * sd, uz = d[1] * sd + d[2] * cd;
        u -= this.mr * (uy * B[1] + uz * B[2] + 0);
      }
      for (let j = 0; j < this.stator.length; j++) { const a = aa[j]; u -= this.mo * (Math.cos(a) * B[1] + Math.sin(a) * B[2]); }
      return u;
    },
    ocEarthTorques(theta, angles, tSec) {
      const out = { rotor: 0, stator: [0, 0, 0] };
      if (this.layout !== 'oc' || !params.ocEfOn) return out;
      const B = this.ocEarthField(tSec || 0), By = B[1], Bz = B[2];
      if (!By && !Bz) return out;
      const aa = angles || this.ocAngles, cd = Math.cos(theta), sd = Math.sin(theta);
      for (let l = 0; l < this.Nr; l++) {
        const b = this.rotorBase[l], d = dipoleUnit(b, l, this.pattern);
        const uy = d[1] * cd - d[2] * sd, uz = d[1] * sd + d[2] * cd;
        out.rotor += this.mr * (uy * Bz - uz * By); // (m x B) . x̂ ; = −∂U/∂θ
      }
      for (let j = 0; j < this.stator.length; j++) { const a = aa[j]; out.stator[j] = this.mo * (Math.cos(a) * Bz - Math.sin(a) * By); }
      return out;
    },
    ocEarthDipoleEnvPower(theta, angles, tSec) {
      // −Σ m·(dB_ac/dt): explicit time dependence of the ambient field (W, + = energy in) — booked as external input.
      if (this.layout !== 'oc' || !params.ocEfOn) return 0;
      const d = this.ocEarthDistDerivative(tSec); if (!d[0] && !d[1] && !d[2]) return 0;
      const aa = angles || this.ocAngles, cd = Math.cos(theta), sd = Math.sin(theta);
      let p = 0;
      for (let l = 0; l < this.Nr; l++) { const b = this.rotorBase[l], u = dipoleUnit(b, l, this.pattern); const uy = u[1] * cd - u[2] * sd, uz = u[1] * sd + u[2] * cd; p += this.mr * (uy * d[1] + uz * d[2]); }
      for (let j = 0; j < this.stator.length; j++) { const a = aa[j]; p += this.mo * (Math.cos(a) * d[1] + Math.sin(a) * d[2]); }
      return -p;
    },
    ocCoilFlux(theta, angles, tSec) {
      // Flux linkage Ψ = N·B_n·A at the pick-up coil (point-coil approximation, centre at OC_CONST.efCoilCenterM).
      if (this.layout !== 'oc' || !params.ocEfOn) return 0;
      const cc = OC_CONST.efCoilCenterM, nn = OC_CONST.efCoilNormal;
      const cx = cc[0], cy = cc[1], cz = cc[2];
      let bx = 0, by = 0, bz = 0;
      const add = (px, py, pz, mx, my, mz) => {
        const rx = cx - px, ry = cy - py, rz = cz - pz, r2 = rx * rx + ry * ry + rz * rz, invr = 1 / Math.sqrt(r2), invr3 = invr / r2, mr = mx * rx + my * ry + mz * rz, f = K_DIPOLE * invr3;
        bx += f * (3 * mr * rx / r2 - mx); by += f * (3 * mr * ry / r2 - my); bz += f * (3 * mr * rz / r2 - mz);
      };
      const aa = angles || this.ocAngles, cd = Math.cos(theta), sd = Math.sin(theta), Rr = OC_CONST.rotorOrbitM, Rs = OC_CONST.statorOrbitM;
      for (let l = 0; l < this.Nr; l++) {
        const b = this.rotorBase[l], a = b + theta, d = dipoleUnit(b, l, this.pattern), uy = d[1] * cd - d[2] * sd, uz = d[1] * sd + d[2] * cd;
        add(0, Rr * Math.cos(a), Rr * Math.sin(a), 0, uy * this.mr, uz * this.mr);
      }
      for (let j = 0; j < this.stator.length; j++) {
        const st = this.stator[j], a = aa[j];
        add(st.x, Rs * Math.cos(a), Rs * Math.sin(a), 0, Math.cos(a) * this.mo, Math.sin(a) * this.mo);
      }
      const Be = this.ocEarthField(tSec || 0);
      const Bn = (bx + Be[0]) * nn[0] + (by + Be[1]) * nn[1] + (bz + Be[2]) * nn[2];
      return (+params.ocEfTurns || 0) * (+params.ocEfAreaCm2 || 0) * 1e-4 * Bn;
    },
    ocFinitePotential(theta, nseg) {
      // First-order finite-size model: each OC magnet is split along its magnetization axis into n equal sub-dipoles.
      // Rotor D48 axial cylinder → stack along cylinder axis; R834DIA diametric ring → stack along its moment axis. Not FEM/BEM.
      if (this.layout !== 'oc') return this.potential(theta);
      const n = Math.max(1, Math.min(16, Math.round(nseg || 4)));
      const Rr = OC_CONST.rotorOrbitM, Rs = OC_CONST.statorOrbitM;
      const Lr = OC_CONST.rotorMagThickWorld * 0.1, Ls = 2 * OC_CONST.statorOuterRWorld * 0.1;
      const mrs = this.mr / n, mos = this.mo / n, cd = Math.cos(theta), sd = Math.sin(theta), aa = this.ocAngles;
      let sum = 0;
      for (let l = 0; l < this.Nr; l++) {
        const b = this.rotorBase[l], a = b + theta, d = dipoleUnit(b, l, this.pattern);
        const dy = d[1] * cd - d[2] * sd, dz = d[1] * sd + d[2] * cd, py0 = Rr * Math.cos(a), pz0 = Rr * Math.sin(a);
        for (let k = 0; k < n; k++) {
          const off = ((k + 0.5) / n - 0.5) * Lr, py = py0 + off * dy, pz = pz0 + off * dz;
          for (let j = 0; j < this.stator.length; j++) {
            const st = this.stator[j], aj = aa[j], sy = Math.cos(aj), sz = Math.sin(aj);
            for (let q = 0; q < n; q++) {
              const off2 = ((q + 0.5) / n - 0.5) * Ls, qy = st.y + off2 * sy, qz = st.z + off2 * sz;
              const rx = -st.x, ry = py - qy, rz = pz - qz, r2 = rx * rx + ry * ry + rz * rz, invr = 1 / Math.sqrt(r2), invr3 = invr / r2;
              const uu = dy * sy + dz * sz, ur1 = (dy * ry + dz * rz) * invr, ur2 = (sy * ry + sz * rz) * invr;
              sum += (uu - 3 * ur1 * ur2) * invr3;
            }
          }
        }
      }
      return K_DIPOLE * mrs * mos * sum;
    },
    ocFiniteTorque(theta, nseg) { const h = 1e-5; return -(this.ocFinitePotential(theta + h, nseg) - this.ocFinitePotential(theta - h, nseg)) / (2 * h); },
    findUmin() {
      let best = Infinity;
      const N = 1440;
      for (let i = 0; i < N; i++) {
        const v = this.potential(TAU * i / N);
        if (v < best) best = v;
      }
      return best;
    },
    mechEnergy(theta, w) {
      const U = this.potential(theta) - this.Umin;
      let K = 0.5 * this.Irotor * w * w, Ksecondary = 0;
      if (this.layout === 'oc' && sim && sim.ocOmega) for (let j = 0; j < this.stator.length; j++) Ksecondary += 0.5 * OC_CONST.Isecondary * sim.ocOmega[j] * sim.ocOmega[j];
      K += Ksecondary;
      return { K, U, total: K + U, Krotor: K - Ksecondary, Ksecondary };
    },
    // Display-only magnetostatic field of the same point-dipole model.
    // SI inputs/outputs: x,y,z in metres, B in tesla. The tiny softening length
    // removes the r⁻³ singularity at a sample sitting on a point dipole; it is not
    // part of the torque/potential calculation.
    prepareField(theta) {
      if (this.layout === 'oc') this.syncOcDipoles(this.ocAngles);
      const key = this.layout + '|' + this.pattern + '|' + this.Nr + '|' + this.mr + '|' + theta + (this.layout === 'oc' ? '|' + this.ocAngles.join(',') : '');
      if (this._fieldKey === key) return;
      const cd = Math.cos(theta), sd = Math.sin(theta), rr = [];
      for (let l = 0; l < this.Nr; l++) {
        const b = this.rotorBase[l], a = b + theta, u = dipoleUnit(b, l, this.pattern);
        const uy = u[1] * cd - u[2] * sd, uz = u[1] * sd + u[2] * cd;
        const orbit = this.layout === 'oc' ? OC_CONST.rotorOrbitM : PHYS_CONST.rotorOrbitM;
        rr.push({ y: orbit * Math.cos(a), z: orbit * Math.sin(a), my: uy * this.mr, mz: uz * this.mr });
      }
      this._fieldRotor = rr; this._fieldKey = key;
    },
    fieldAt(x, y, z, theta, soft) {
      this.prepareField(theta);
      const soft2 = (soft === undefined ? 0.014 : soft) ** 2;
      let bx = 0, by = 0, bz = 0;
      const addDipole = (px, py, pz, mx, my, mz) => {
        const rx = x - px, ry = y - py, rz = z - pz;
        const r2 = rx * rx + ry * ry + rz * rz + soft2;
        const invr = 1 / Math.sqrt(r2), invr3 = invr / r2;
        const mr = mx * rx + my * ry + mz * rz;
        const f = K_DIPOLE * invr3;
        bx += f * (3 * mr * rx / r2 - mx);
        by += f * (3 * mr * ry / r2 - my);
        bz += f * (3 * mr * rz / r2 - mz);
      };
      for (let i = 0; i < this.stator.length; i++) {
        const st = this.stator[i];
        addDipole(st.x, st.y, st.z, 0, st.my, st.mz);
      }
      const rr = this._fieldRotor;
      for (let i = 0; i < rr.length; i++) {
        const r = rr[i];
        addDipole(0, r.y, r.z, 0, r.my, r.mz);
      }
      return [bx, by, bz];
    }
  };

  /* ───────────────────────────── parameter / state model ───────────────────────────── */
  const params = {
    layoutMode: 'lab', ocRotorSides: 8, ocSlotA: 0, ocSlotB: 4, ocSlotC: 8, ocStatorHeightA: 6, ocStatorHeightB: 12, ocStatorHeightC: 18, ocHeightA: -10, ocHeightB: -4, ocHeightC: 2,
    ocRotorInitialRpm: 80, ocRotorDamping: 0.0006, ocRotorDrive: 0.05, ocRotorPhaseDeg: 0,
    ocRotorCoulomb: 0, ocRotorEddy: 0,
    ocEfOn: false, ocEfBearthUT: 50, ocEfInclDeg: 60, ocEfDeclDeg: 0, ocEfTurns: 1000, ocEfAreaCm2: 1, ocEfRcoil: 10, ocEfLcoilMh: 10, ocEfRload: 10, ocEfCoilMode: 'open', ocEfShield: false, ocEfDistUT: 0, ocEfDistHz: 1,
    ocFiniteSeg: 4, ocCasimirGapNm: 100, ocCasimirAreaCm2: 1,
    ocStatorDampingA: 0.00004, ocStatorDampingB: 0.00004, ocStatorDampingC: 0.00004, ocStatorInitialRpmA: 0, ocStatorInitialRpmB: 0, ocStatorInitialRpmC: 0, ocStatorPhaseA: 0, ocStatorPhaseB: 0, ocStatorPhaseC: 0,
    statorCount: 8, rotorCount: 8, pattern: 'alt-radial',
    globalPhaseDeg: 180, pairPhasesDeg: Array(8).fill(180), pairIndex: 0,
    phaseDeg: 22.5,
    br: 1.3, gapMm: 28, damping: 0.012, drive: 0, initialRpm: 0, simSpeed: 1, showArrows: false,
    hypothesisMode: true, hypPower: 0.068,
    fieldSlice: 'right', fieldSliceOc: 'ocB', showField3D: false, showFieldShells: true,
    showFieldContours: true, showFieldRotorProjection: true, showFieldStatorProjection: true,
    showLocalLines: true, showGlobalLines: true, showFieldProbes: true, fieldLineFar: true,
    fieldLineDensity: 2.5, fieldProbeSpeed: 1, showEggOutline: false,
    eggSpiralMode: 'fibonacci', eggSpiralN: 14, eggSpiralTotalDeg: 540, eggAngleLaw: 'uniform',
    eggK: 0.6180339887498948, eggB: 1.618033988749895,
    showTorusRef: false, torusKnotNK: '2,3', torusTwist: 1, torusTopology: 'single', torusWidth: 0.14, torusSeparation: 0.28,
    fieldLineColorMode: 'termination', fluxTargetRadius: 0.925, fluxOuterRadius: 1.50,
    showKoilonFlow: false, koilonR: 1.50, koilonZ: 1.50, koilonSkew: 0.0, koilonKnifeEps: 0.08, koilonKnifeN: 3, koilonM1: 0.08, koilonSwirl: 2.0, koilonPhase: 0.35
  };
  // Golden-limit egg (kE*=1.9370872, alpha=31.7174744°, z0=phi) fitted to the midplane
  // |B|=1.0 mT contour at theta0=22.5°, Δx=28mm, 8/8 alt-radial, Br1.30T.  120-ray RMS radial error 0.535%.
  const EGG_GOLDEN = {
    name: '黄金极限蛋', phasesDeg: [106.226045, 203.088442, 243.376953, 125.209134, 168.995044, 259.420031, 139.793323, 198.627790],
    gammaRad: 4.328416544945937, scaleM: 0.021292921583261765, B0_T: 0.001, theta0Deg: 22.5, rmsRel: 0.005353526581454131,
    spiralN: 14, spiralTotalDeg: 540,
    targetAspect: 1.4347236295163661, measuredAspect: 1.4122228864466566,
    outlineZY: [
      [0.0, 0.176], [0.00606, 0.17345], [0.01194, 0.17072], [0.01764, 0.16783], [0.02316, 0.1648], [0.02851, 0.16166],
      [0.03367, 0.15842], [0.03867, 0.1551], [0.0435, 0.1517], [0.04817, 0.14824], [0.05268, 0.14473], [0.05703, 0.14117],
      [0.06125, 0.13756], [0.06532, 0.13392], [0.06925, 0.13025], [0.07306, 0.12654], [0.07674, 0.12281], [0.0803, 0.11905],
      [0.08375, 0.11527], [0.08708, 0.11146], [0.09031, 0.10762], [0.09343, 0.10376], [0.09645, 0.09988], [0.09938, 0.09597],
      [0.10222, 0.09204], [0.10496, 0.08807], [0.10762, 0.08408], [0.11019, 0.08005], [0.11267, 0.076], [0.11508, 0.07191],
      [0.1174, 0.06778], [0.11964, 0.06361], [0.1218, 0.05941], [0.12389, 0.05516], [0.1259, 0.05087], [0.12782, 0.04652],
      [0.12967, 0.04213], [0.13144, 0.03769], [0.13313, 0.03319], [0.13473, 0.02864], [0.13625, 0.02402], [0.13768, 0.01935],
      [0.13902, 0.01461], [0.14027, 0.00981], [0.14142, 0.00494], [0.14247, 0.0], [0.14341, -0.00501], [0.14424, -0.01009],
      [0.14495, -0.01524], [0.14554, -0.02045], [0.14601, -0.02574], [0.14633, -0.0311], [0.14651, -0.03653], [0.14654, -0.04202],
      [0.14641, -0.04757], [0.14611, -0.05318], [0.14563, -0.05884], [0.14497, -0.06454], [0.1441, -0.07028], [0.14303, -0.07605],
      [0.14175, -0.08184], [0.14023, -0.08763], [0.13848, -0.09341], [0.13649, -0.09916], [0.13424, -0.10488], [0.13174, -0.11054],
      [0.12896, -0.11612], [0.12592, -0.1216], [0.12261, -0.12697], [0.11902, -0.13219], [0.11516, -0.13725], [0.11103, -0.14212],
      [0.10664, -0.14677], [0.10198, -0.15119], [0.09708, -0.15536], [0.09194, -0.15925], [0.08658, -0.16284], [0.08102, -0.16611],
      [0.07527, -0.16905], [0.06935, -0.17165], [0.06329, -0.17389], [0.05711, -0.17577], [0.05083, -0.17728], [0.04449, -0.17842],
      [0.03809, -0.17919], [0.03167, -0.1796], [0.02525, -0.17965], [0.01885, -0.17936], [0.0125, -0.17873], [0.00621, -0.17777],
      [0.0, -0.17651], [-0.00611, -0.17495], [-0.01211, -0.17312], [-0.01798, -0.17103], [-0.02371, -0.1687], [-0.0293, -0.16614],
      [-0.03473, -0.16339], [-0.04, -0.16045], [-0.04511, -0.15733], [-0.05006, -0.15407], [-0.05484, -0.15066], [-0.05945, -0.14713],
      [-0.06389, -0.14349], [-0.06816, -0.13975], [-0.07227, -0.13593], [-0.07622, -0.13202], [-0.08002, -0.12805], [-0.08366, -0.12402],
      [-0.08714, -0.11994], [-0.09049, -0.11582], [-0.09369, -0.11165], [-0.09675, -0.10745], [-0.09968, -0.10322], [-0.10248, -0.09896],
      [-0.10516, -0.09468], [-0.10771, -0.09038], [-0.11015, -0.08606], [-0.11248, -0.08172], [-0.1147, -0.07737], [-0.11681, -0.07299],
      [-0.11882, -0.0686], [-0.12073, -0.06419], [-0.12255, -0.05977], [-0.12427, -0.05533], [-0.1259, -0.05087], [-0.12744, -0.04638],
      [-0.12889, -0.04188], [-0.13025, -0.03735], [-0.13153, -0.03279], [-0.13273, -0.02821], [-0.13384, -0.0236], [-0.13487, -0.01895],
      [-0.13582, -0.01427], [-0.13668, -0.00956], [-0.13746, -0.0048], [-0.13816, -0.0], [-0.13877, 0.00485], [-0.13929, 0.00974],
      [-0.13972, 0.01469], [-0.14006, 0.01968], [-0.14031, 0.02474], [-0.14046, 0.02986], [-0.14051, 0.03503], [-0.14046, 0.04028],
      [-0.14029, 0.04558], [-0.14002, 0.05096], [-0.13962, 0.05641], [-0.13909, 0.06193], [-0.13843, 0.06752], [-0.13763, 0.07318],
      [-0.13667, 0.07891], [-0.13556, 0.08471], [-0.13427, 0.09057], [-0.1328, 0.09649], [-0.13114, 0.10246], [-0.12927, 0.10847],
      [-0.12718, 0.11451], [-0.12485, 0.12056], [-0.12226, 0.12661], [-0.1194, 0.13261], [-0.11625, 0.13855], [-0.1128, 0.14438],
      [-0.10902, 0.15005], [-0.10489, 0.15551], [-0.10042, 0.1607], [-0.09558, 0.16556], [-0.09039, 0.17], [-0.08485, 0.17397],
      [-0.07899, 0.1774], [-0.07283, 0.18025], [-0.06642, 0.18248], [-0.05981, 0.18409], [-0.05307, 0.18508], [-0.04625, 0.18549],
      [-0.0394, 0.18536], [-0.03257, 0.18473], [-0.02581, 0.18366], [-0.01915, 0.18221], [-0.01262, 0.18042], [-0.00623, 0.17834],
    ]
  };
  /* ── golden-egg spiral reference: fixed mother vs true Fibonacci layers ── */
  function fibNumber(n) { let a = 0, b = 1; for (let i = 0; i < n; i++) { const c = a + b; a = b; b = c; } return a; }
  function polygonMetrics(points) {
    let area2 = 0, cx = 0, cy = 0;
    for (let i = 0; i < points.length; i++) {
      const p = points[i], q = points[(i + 1) % points.length], cr = p[0] * q[1] - q[0] * p[1];
      area2 += cr; cx += (p[0] + q[0]) * cr; cy += (p[1] + q[1]) * cr;
    }
    const A = area2 / 2; cx /= 6 * A; cy /= 6 * A;
    let maxR = 0, maxAngle = 0;
    for (const p of points) { const dx = p[0] - cx, dy = p[1] - cy, rr = Math.hypot(dx, dy); if (rr > maxR) { maxR = rr; maxAngle = Math.atan2(dy, dx); } }
    return { cx, cy, signedArea: A, area: Math.abs(A), maxR, maxAngle };
  }
  const EGG_PHI = (1 + Math.sqrt(5)) / 2, EGG_FIXED_K = 1 / EGG_PHI;
  function eggCurveRaw(k, b, amp, segs = 180) {
    const alpha = Math.atan(k), sa = Math.sin(alpha), ca = Math.cos(alpha), tip = amp / b, out = [];
    for (let i = 0; i < segs; i++) {
      const ph = TAU * i / segs, sp = Math.sin(ph), cp = Math.cos(ph), di = Math.sqrt(sp * sp + cp * cp * ca * ca);
      const ins = b * b - 4 * cp * sa / di, den = 2 * cp * sa;
      let rr = amp * (b - Math.sqrt(Math.max(0, ins))) / den;
      if (Math.abs(den) < 1e-6 || ins < 0) rr = tip;
      out.push([rr * sp, rr * cp]);
    }
    return { points: out, k, b, amp };
  }
  function fibonacciEggRaw(n, segs = 180) {
    const k = fibNumber(n + 1) / fibNumber(n + 2), b = fibNumber(n + 3) / fibNumber(n + 2), amp = Math.sqrt(n);
    return eggCurveRaw(k, b, amp, segs);
  }
  function manualEggParameters(k, b) {
    b = Math.max(1.05, Math.min(2.6, +b || EGG_PHI)); const kRequested = Math.max(0.05, Math.min(1.5, +k || EGG_FIXED_K)), kMax = Math.min(1.5, 0.96 * b * b / 4), kEff = Math.min(kRequested, kMax);
    return { k: kEff, b, kRequested, kMax, clamped: kRequested > kMax + 1e-12 };
  }
  function eggSpiralModeLabel(mode) { return mode === 'fibonacci' ? 'Fibonacci逐层' : (mode === 'manual' ? '手动k/b' : '固定母型'); }
  const EGG_GOLDEN_ANGLE_DEG = 360 / (EGG_PHI * EGG_PHI);
  function goldenAngleStepDeg(n) { return 360 * fibNumber(n) / fibNumber(n + 2); }
  let eggOutlineMetrics = null, eggSpiralCache = { key: '', layers: [], meta: [] };
  function buildEggSpiralLayers(mode, N, totalDeg, manualK = params.eggK, manualB = params.eggB, angleLaw = params.eggAngleLaw) {
    mode = mode === 'fixed' ? 'fixed' : (mode === 'manual' ? 'manual' : 'fibonacci'); N = Math.max(3, Math.min(32, Math.round(+N || 14))); totalDeg = Math.max(0, Math.min(2520, Math.round((+totalDeg || 0) / 90) * 90));
    angleLaw = angleLaw === 'golden' ? 'golden' : 'uniform';
    const mInfo = mode === 'manual' ? manualEggParameters(manualK, manualB) : null;
    const key = mode + '|' + N + '|' + totalDeg + '|' + angleLaw + (mInfo ? '|' + mInfo.k.toFixed(6) + '|' + mInfo.b.toFixed(6) : ''); if (eggSpiralCache.key === key) return eggSpiralCache;
    const base = EGG_GOLDEN.outlineZY; if (!eggOutlineMetrics) eggOutlineMetrics = polygonMetrics(base);
    const om = eggOutlineMetrics, layers = [], meta = [];
    // Uniform: split the total angle equally over N−1 steps. Golden law: each step
    // d_n = 360°·F_n/F_{n+2} oscillates to 360°/φ²=137.507764°; positions are cumulative.
    const relAngles = angleLaw === 'golden' ? new Array(N) : Array.from({ length: N }, (_, i) => -totalDeg * (N - 1 - i) / (N - 1));
    if (angleLaw === 'golden') { relAngles[N - 1] = 0; for (let k = N - 1; k >= 1; k--) relAngles[k - 1] = relAngles[k] - goldenAngleStepDeg(k); }
    const stepDeg = (n) => angleLaw === 'golden' ? goldenAngleStepDeg(n) : (N > 1 ? totalDeg / (N - 1) : 0);
    const angleTotal = angleLaw === 'golden' ? -relAngles[0] : totalDeg;
    if (mode === 'fixed') {
      for (let layer = 1; layer <= N; layer++) {
        const sc = Math.sqrt(layer / N), relative = relAngles[layer - 1], ang = relative * RAD, ca = Math.cos(ang), sa = Math.sin(ang), pts = [];
        for (const p of base) { const dx = p[0] - om.cx, dy = p[1] - om.cy; pts.push([om.cx + sc * (dx * ca - dy * sa), om.cy + sc * (dx * sa + dy * ca)]); }
        layers.push(pts);
        meta.push({ n: layer, k: EGG_FIXED_K, b: EGG_PHI, scale: sc, rotationDeg: relative, worldRotationDeg: relative, spiralDeg: stepDeg(layer), maxRadius: om.maxR * sc, vertices: pts.length });
      }
    } else {
      const raw = [];
      for (let n = 1; n <= N; n++) { const q = mInfo ? eggCurveRaw(mInfo.k, mInfo.b, Math.sqrt(n), 180) : fibonacciEggRaw(n, 180), mt = polygonMetrics(q.points); raw.push({ n, ...q, mt }); }
      const outer = raw[N - 1], align = om.maxAngle - outer.mt.maxAngle, worldScale = om.maxR / outer.mt.maxR;
      for (let idx = 0; idx < N; idx++) {
        const q = raw[idx], relative = relAngles[q.n - 1], ang = align + relative * RAD, ca = Math.cos(ang), sa = Math.sin(ang), pts = [];
        for (const p of q.points) { const dx = p[0] - q.mt.cx, dy = p[1] - q.mt.cy; pts.push([om.cx + worldScale * (dx * ca - dy * sa), om.cy + worldScale * (dx * sa + dy * ca)]); }
        layers.push(pts);
        meta.push({ n: q.n, k: q.k, b: q.b, amp: q.amp, scale: q.mt.maxR / outer.mt.maxR, rotationDeg: relative, worldRotationDeg: relative + align * DEG, spiralDeg: stepDeg(q.n), maxRadius: q.mt.maxR * worldScale, vertices: pts.length });
      }
    }
    eggSpiralCache = { key, mode, N, totalDeg, totalUsedDeg: angleTotal, angleLaw, goldenLimitDeg: EGG_GOLDEN_ANGLE_DEG, manual: mInfo, layers, meta };
    return eggSpiralCache;
  }
  function getEggSpiral(mode = params.eggSpiralMode, N = params.eggSpiralN, totalDeg = params.eggSpiralTotalDeg, manualK = params.eggK, manualB = params.eggB, angleLaw = params.eggAngleLaw) { return buildEggSpiralLayers(mode, N, totalDeg, manualK, manualB, angleLaw); }

  const sim = {
    theta: 22.5 * RAD, w: 0,
    heat: 0, work: 0, hypWork: 0, t: 0, initialE: 0, playing: true, guard: false,
    ocAngles: [], ocOmega: [],
    // v3.28 audit channels (all 0 unless the new loss channels / OC-EF are enabled)
    heatVisc: 0, heatCoulomb: 0, heatEddy: 0, heatCoil: 0, efLoadJoule: 0, efCoilJoule: 0, efEnvWork: 0, efCurrent: 0, efEmf: 0, efFluxPrev: 0, efMechWork: 0,
    hypRefRms: 0, hypRmsT: 0, hypG: 1, hypPowerW: 0.034, hypP0EffW: 0.034, hypSpeedFactor: 0.5, hypIdleRpm: 0
  };
  function coilInductanceH() { return Math.max(0, (+params.ocEfLcoilMh || 0)) * 1e-3; }
  // v3.28 unified OC ledger: mechanical(+earth potential) + coil inductor energy ; envWork = explicit time-varying field input (external!)
  function ledgerEnergy() {
    const e = physics.mechEnergy(sim.theta, sim.w);
    const ocOn = physics.layout === 'oc' && !!params.ocEfOn;
    const Ue = ocOn ? physics.ocEarthPotential(sim.theta, sim.ocAngles, sim.t) : 0;
    const E_coil = ocOn ? 0.5 * coilInductanceH() * sim.efCurrent * sim.efCurrent : 0;
    const total = e.total + Ue + E_coil;
    const residual = total - (sim.initialE + sim.work + sim.hypWork + sim.efEnvWork - sim.heat);
    return { e, Ue, E_coil, total, residual };
  }
  const hist = { t: [], mech: [], heat: [], work: [], hyp: [] };
  const H_STEP = 0.0005;
  // v2.7 hypothetical self-excited source: regularised constant-power torque curve.
  // These two speed scales are phenomenological smoothing, not a derivation from any data.
  const HYP_BIAS_RAD = 0.10, HYP_KNEE_RAD = 0.10;
  // v3.5: the slider is the calibrated reference P0* at (omega_ref, G=1).
  // Dynamic baseline P0,eff = P0* · G · S(omega); S(0)=1/2, S(omega_ref)=1, S(inf)=3/2.
  const HYP_SPEED_REF_RPM = 22.240186030869, HYP_SPEED_REF = HYP_SPEED_REF_RPM * RPM;
  function hypSpeedFactor(w) { const q = (w / HYP_SPEED_REF) ** 2; if (!isFinite(q)) return 1.5; return (1 + 3 * q) / (2 * (1 + q)); }
  let maxSteps = 220;
  let lastSampleT = -1;

  function sampleHistory(force) {
    if (!force && hist.t.length && sim.t - lastSampleT < 0.04) return;
    const e = physics.mechEnergy(sim.theta, sim.w);
    hist.t.push(sim.t); hist.mech.push(e.total * 1000); hist.heat.push(sim.heat * 1000); hist.work.push(sim.work * 1000); hist.hyp.push(sim.hypWork * 1000);
    lastSampleT = sim.t;
    while (hist.t.length > 700 || (hist.t.length > 2 && hist.t[0] < sim.t - 24)) {
      hist.t.shift(); hist.mech.shift(); hist.heat.shift(); hist.work.shift(); hist.hyp.shift();
    }
  }

  // Time-averaged magnetic energy density proxy: RMS of |B| on a fixed coarse 3D grid.
  // Used ONLY by the explicitly hypothetical source; G is normalised to the first (default)
  // reset of the page, so the default 8/8 + 180° + Δx=28mm structure has G=1.
  function measureMagneticCoupling(theta) {
    // 30 mm softening suppresses single-grid-point self-field spikes and leaves the
    // collective outer-layer↔rotor coupling, which is what makes G depend on Δx.
    const nx = 12, ny = 16, nz = 16, soft = 0.030;
    let sum = 0, n = 0;
    for (let k = 0; k < nz; k++) {
      const z = -1.55 + 3.10 * k / (nz - 1);
      for (let j = 0; j < ny; j++) {
        const y = -1.55 + 3.10 * j / (ny - 1);
        for (let i = 0; i < nx; i++) {
          const x = -1.20 + 2.40 * i / (nx - 1);
          const b = physics.fieldAt(x * 0.1, y * 0.1, z * 0.1, theta, soft);
          sum += b[0] * b[0] + b[1] * b[1] + b[2] * b[2]; n++;
        }
      }
    }
    return Math.sqrt(sum / n);
  }
  function hypotheticalIdleRpm(Pbase, c) {
    // Pbase = P0* · G is the nominal power at omega_ref (S=1). Solve self-consistently:
    // c·ω = Pbase·S(ω)·(ω+ω_b)/((ω+ω_b)²+ω_k²). S is bounded (1/2..3/2), so c>0 has a finite root.
    if (!(Pbase > 0) || !(c > 0)) return 0;
    let lo = 0, hi = Math.max(10, Math.sqrt(Pbase / c) * 4 + 1);
    for (let i = 0; i < 64; i++) {
      const mid = 0.5 * (lo + hi), we = mid + HYP_BIAS_RAD;
      const f = c * mid - Pbase * hypSpeedFactor(mid) * we / (we * we + HYP_KNEE_RAD * HYP_KNEE_RAD);
      if (f < 0) lo = mid; else hi = mid;
    }
    return 0.5 * (lo + hi) / RPM;
  }
  function refreshHypInstantaneous() {
    const base = params.hypPower * sim.hypG;
    sim.hypSpeedFactor = hypSpeedFactor(sim.w);
    sim.hypP0EffW = base * sim.hypSpeedFactor;
    sim.hypPowerW = sim.hypP0EffW;
  }
  function refreshHypCoupling() {
    const raw = measureMagneticCoupling(sim.theta);
    if (sim.hypRefRms === 0 && raw > 0) sim.hypRefRms = raw;
    sim.hypRmsT = raw;
    sim.hypG = sim.hypRefRms > 0 ? Math.pow(raw / sim.hypRefRms, 2) : 1;
    refreshHypInstantaneous();
    sim.hypIdleRpm = hypotheticalIdleRpm(params.hypPower * sim.hypG, params.damping);
  }
  function updateHypReadout() {
    if (!ui.hypReadout) return;
    const p = sim.hypPowerW;
    let s = 'G结构=' + sim.hypG.toFixed(3) + ' · S速度=' + sim.hypSpeedFactor.toFixed(3) + ' · P₀,eff=' + (sim.hypP0EffW * 1000).toFixed(1) + ' mW · P隐=' + (p * 1000).toFixed(1) + ' mW';
    if (!params.hypothesisMode) s += ' · 假说已关闭';
    else if (params.damping <= 0) s += ' · c=0：无粘滞稳态';
    else s += ' · 预估怠速≈' + sim.hypIdleRpm.toFixed(1) + ' rpm';
    ui.hypReadout.textContent = s;
    if (ui.fieldEngineReadout) {
      const short = 'G结构 ' + sim.hypG.toFixed(3) + ' · S速度 ' + sim.hypSpeedFactor.toFixed(2) + ' · P隐 ' + (p * 1000).toFixed(1) + ' mW · ' +
        (params.damping > 0 ? '怠速 ' + sim.hypIdleRpm.toFixed(1) + ' rpm' : '怠速 — (c=0)');
      ui.fieldEngineReadout.textContent = short + (params.hypothesisMode ? '' : ' · 假说关');
      ui.fieldEngineReadout.classList.toggle('is-off', !params.hypothesisMode);
    }
  }

  function resetSim() {
    const ocReset = physics.layout === 'oc';
    sim.theta = (ocReset ? params.ocRotorPhaseDeg : params.phaseDeg) * RAD;
    sim.w = (ocReset ? params.ocRotorInitialRpm : params.initialRpm) * RPM; sim.heat = 0; sim.work = 0; sim.hypWork = 0; sim.t = 0; sim.guard = false;
    sim.heatVisc = 0; sim.heatCoulomb = 0; sim.heatEddy = 0; sim.heatCoil = 0; sim.efLoadJoule = 0; sim.efCoilJoule = 0; sim.efEnvWork = 0; sim.efCurrent = 0; sim.efEmf = 0; sim.efFluxPrev = 0; sim.efMechWork = 0;
    if (physics.layout === 'oc') { sim.ocAngles = physics.ocInitialAngles.slice(); physics.ocAngles = sim.ocAngles; sim.ocOmega = [params.ocStatorInitialRpmA, params.ocStatorInitialRpmB, params.ocStatorInitialRpmC].map((v) => (+v || 0) * RPM); physics.ocOmega = sim.ocOmega.slice(); physics.syncOcDipoles(sim.ocAngles); }
    else { sim.ocAngles = []; sim.ocOmega = []; physics.ocAngles = []; }
    syncOcVisualPose();
    const initMech = physics.mechEnergy(sim.theta, sim.w).total;
    const initUe = (physics.layout === 'oc' && params.ocEfOn) ? physics.ocEarthPotential(sim.theta, sim.ocAngles, 0) : 0;
    sim.initialE = initMech + initUe;
    if (physics.layout === 'oc' && params.ocEfOn) sim.efFluxPrev = physics.ocCoilFlux(sim.theta, sim.ocAngles, 0);
    if (physics.layout === 'oc') { sim.hypG = 0; sim.hypPowerW = 0; sim.hypIdleRpm = 0; } else refreshHypCoupling();
    hist.t.length = 0; hist.mech.length = 0; hist.heat.length = 0; hist.work.length = 0; hist.hyp.length = 0;
    lastSampleT = -1;
    sampleHistory(true);
    lastHudDraw = -1e9;
    updateHypReadout();
  }

  function physicsStep(h) {
    if (physics.layout === 'oc' && h > 1.01e-4) { const n = Math.ceil(h / 1e-4); for (let k = 0; k < n && !sim.guard; k++) physicsStep(h / n); return; }
    const ocStep = physics.layout === 'oc';
    const rotorDamping = ocStep ? params.ocRotorDamping : params.damping;
    const rotorDrive = ocStep ? params.ocRotorDrive : params.drive;
    const tauCoulomb = ocStep ? (+params.ocRotorCoulomb || 0) : 0;   // dry friction τ_c·sgn(ω), N·m
    const kEddy = ocStep ? (+params.ocRotorEddy || 0) : 0;           // eddy drag k_e·ω, N·m·s/rad
    const ocEf = ocStep && !!params.ocEfOn;
    let q = physics.torque(sim.theta);
    const eτ = ocEf ? physics.ocEarthTorques(sim.theta, sim.ocAngles, sim.t) : null;
    if (eτ) q += eτ.rotor;
    const oldW = sim.w;
    let tauHyp = 0;
    const pStep = params.hypPower * sim.hypG * hypSpeedFactor(oldW);
    if (!ocStep && params.hypothesisMode && pStep > 0) {
      const we = oldW + HYP_BIAS_RAD;
      tauHyp = pStep * we / (we * we + HYP_KNEE_RAD * HYP_KNEE_RAD);
    }
    // v3.28 OC-EF: pick-up coil (open → I=0; closed → LR circuit driven by e=−dΨ/dt) and its Lenz reaction torque.
    let tauCoil = 0;
    if (ocEf) {
      const fluxNow = physics.ocCoilFlux(sim.theta, sim.ocAngles, sim.t);
      const dFlux = (fluxNow - sim.efFluxPrev) / h;
      sim.efFluxPrev = fluxNow;
      sim.efEmf = -dFlux;
      const dBac = physics.ocEarthDistDerivative(sim.t), nrm = OC_CONST.efCoilNormal;
      const dFluxExp = (+params.ocEfTurns || 0) * (+params.ocEfAreaCm2 || 0) * 1e-4 * (dBac[0] * nrm[0] + dBac[1] * nrm[1] + dBac[2] * nrm[2]);
      let I = 0;
      if (params.ocEfCoilMode === 'load') {
        const Rc = Math.max(0, +params.ocEfRcoil || 0), Rl = Math.max(0, +params.ocEfRload || 0), Rtot = Math.max(1e-9, Rc + Rl), L = coilInductanceH(), Iold = sim.efCurrent;
        I = L > 1e-9 ? (Iold + (h / L) * sim.efEmf) / (1 + (h / L) * Rtot) : sim.efEmf / Rtot;
        if (!Number.isFinite(I) || Math.abs(I) > 1e4) { sim.guard = true; sim.playing = false; syncPlayButton(); return; }
        const eCoil = I * I * Rc * h, eLoad = I * I * Rl * h;
        sim.efCoilJoule += eCoil; sim.efLoadJoule += eLoad; sim.heatCoil += eCoil + eLoad;
        const dFluxMotion = dFlux - dFluxExp;
        if (Math.abs(oldW) > 1e-9) tauCoil = (I * dFluxMotion) / oldW; // mech power lost to circuit = e·I = −I·dΨ_motion/dt → τ = +I·(dΨ_motion/dt)/ω (Lenz)
      }
      sim.efCurrent = I;
      sim.efEnvWork += (physics.ocEarthDipoleEnvPower(sim.theta, sim.ocAngles, sim.t) - I * dFluxExp) * h; // + ∂Ue/∂t (dipoles) − I·dΨ_exp/dt (coil) = explicit-time-dependence power INTO the system
    }
    const newW = oldW + ((q - rotorDamping * oldW - tauCoulomb * Math.sign(oldW) - kEddy * oldW + rotorDrive + tauHyp + tauCoil) / physics.Irotor) * h;
    let ocNewOmega = null, ocOldOmega = null, ocTorques = null;
    if (physics.layout === 'oc') {
      ocOldOmega = sim.ocOmega.slice();
      ocTorques = physics.ocStatorTorques(sim.theta, sim.ocAngles);
      if (eτ) for (let j = 0; j < ocTorques.length; j++) ocTorques[j] += eτ.stator[j];
      ocNewOmega = ocOldOmega.map((om, j) => om + ((ocTorques[j] - params['ocStatorDamping' + 'ABC'[j]] * om) / OC_CONST.Isecondary) * h);
    }
    if (Math.abs(newW) > physics.maxOmega || (ocNewOmega && ocNewOmega.some((om) => !Number.isFinite(om) || Math.abs(om) > physics.maxOmega))) {
      sim.guard = true; sim.playing = false; syncPlayButton();
      return;
    }
    sim.w = newW;
    sim.theta += newW * h;
    const hVisc = rotorDamping * 0.5 * (oldW * oldW + newW * newW) * h;
    sim.heat += hVisc; sim.heatVisc += hVisc;
    if (tauCoulomb) { const hc = tauCoulomb * Math.abs(oldW) * h; sim.heat += hc; sim.heatCoulomb += hc; }
    if (kEddy) { const he = kEddy * oldW * oldW * h; sim.heat += he; sim.heatEddy += he; }
    if (ocNewOmega) {
      for (let j = 0; j < ocNewOmega.length; j++) {
        const hsj = params['ocStatorDamping' + 'ABC'[j]] * 0.5 * (ocOldOmega[j] * ocOldOmega[j] + ocNewOmega[j] * ocNewOmega[j]) * h;
        sim.heat += hsj; sim.heatVisc += hsj;
        sim.ocAngles[j] += ocNewOmega[j] * h;
        if (Math.abs(sim.ocAngles[j]) > 1e4) sim.ocAngles[j] -= Math.floor(sim.ocAngles[j] / TAU) * TAU;
      }
      sim.ocOmega = ocNewOmega; physics.ocAngles = sim.ocAngles; physics.syncOcDipoles(sim.ocAngles);
    }
    sim.work += rotorDrive * 0.5 * (oldW + newW) * h;
    if (tauCoil) sim.efMechWork -= tauCoil * 0.5 * (oldW + newW) * h; // energy extracted from the rotor by the pick-up coil (positive = into the circuit; tauCoil<0 for +ω ⇒ −τ·ω>0)
    sim.hypWork += tauHyp * 0.5 * (oldW + newW) * h;
    sim.t += h;
    refreshHypInstantaneous();
    if (Math.abs(sim.theta) > 1e4) sim.theta -= Math.floor(sim.theta / TAU) * TAU;
  }

  function rebuildMagnets() {
    for (const layer of statorLayers) { layer.magnets.clear(); layer.arrows.clear(); }
    rotorVisual.magnets.clear(); rotorVisual.arrows.clear();
    const addOne = (mParent, aParent, base, i, N, orbit, geoms, phaseRad) => {
      const u = dipoleUnit(base, i, params.pattern);
      const posY = orbit * Math.cos(base), posZ = orbit * Math.sin(base);
      const grp = new THREE.Group();
      grp.position.set(0, posY, posZ);
      grp.rotation.x = Math.atan2(u[1], -u[2]) + (phaseRad || 0);
      const red = new THREE.Mesh(geoms.red, matMagnetRed); red.castShadow = true; red.receiveShadow = true;
      const blue = new THREE.Mesh(geoms.blue, matMagnetBlue); blue.castShadow = true; blue.receiveShadow = true;
      const pin = new THREE.Mesh(geoms.pin, matPin); pin.castShadow = true;
      grp.add(red, blue, pin);
      mParent.add(grp);
      const dir = new THREE.Vector3(u[0], u[1], u[2]);
      const origin = new THREE.Vector3(0, posY, posZ).addScaledVector(dir, geoms.r * 1.22);
      const arrow = new THREE.ArrowHelper(dir, origin, geoms.r * 2.6, 0xffe294, geoms.r * 0.82, geoms.r * 0.48);
      arrow.line.material.opacity = 0.92; arrow.line.material.transparent = true;
      arrow.cone.material.opacity = 0.92; arrow.cone.material.transparent = true;
      aParent.add(arrow);
    };
    // Two stator layers: same count, same angular phase, placed near the two faces of the annulus.
    for (let li = 0; li < statorLayers.length; li++) {
      const layer = statorLayers[li];
      for (let j = 0; j < params.statorCount; j++) {
        const phaseRad = li === 1 ? (params.pairPhasesDeg[j] ?? 180) * RAD : 0;
        addOne(layer.magnets, layer.arrows, TAU * j / params.statorCount, j, params.statorCount, GEO.outerOrbit, magGeo.outer, phaseRad);
      }
      layer.arrows.visible = params.showArrows;
    }
    // One central rotor layer, sandwiched between them.
    for (let l = 0; l < params.rotorCount; l++) addOne(rotorVisual.magnets, rotorVisual.arrows, TAU * l / params.rotorCount, l, params.rotorCount, GEO.rotorOrbit, magGeo.rotor, 0);
    rotorVisual.arrows.visible = params.showArrows;
  }

  function applyGapPositions() {
    const half = params.gapMm / 200; // world units: (mm / 1000 m) / 0.1 m per unit / 2
    statorLayers[0].position.x = -half;
    statorLayers[1].position.x = half;
    rebuildStatorShell(half + GEO.ringMargin);
  }

  const layoutMemory = {};
  function applyLayoutMode(next) {
    const mode = next === 'oc' ? 'oc' : 'lab';
    if (mode === params.layoutMode) return;
    // v3.21: never copy lab dynamics/geometry into OC. OC has its own ocRotor*/ocStator* state, reset and integration paths.
    params.layoutMode = mode;
    document.body.dataset.layout = mode;
    physics.configure(params); rebuildOcVisuals(); resetSim(); syncControlUI(); syncPlayButton(); resetOrbit();
    if (mode === 'oc') { fieldArrowMesh.visible = false; fieldLineGroup.visible = false; fieldParticleMesh.visible = false; fieldShellGroup.visible = false; torusRefGroup.visible = false; ui.fieldLineMeshTelemetry.textContent = 'OC模式：3D偶极场线/等磁密面已隐藏；右侧2D |B|截面仍由同一OC点偶极模型计算。'; updateFieldVisuals(true); }
    else updateFieldVisuals(true);
    // v3.24: in OC the rig maps local +x to world +y, so translate Koilon by the same rotor-plane offset; its equator x_K=0 then lies exactly on the OC D48 rotor plane.
    koilonFlowGroup.position.x = mode === 'oc' ? OC_CONST.rotorPlaneYWorld : 0;
    updateKoilonFlow();
    torusRefGroup.position.x = mode === 'oc' ? OC_CONST.rotorPlaneYWorld : 0;
    if (params.showTorusRef) updateTorusReference();
    drawOcCompareSheets();
    if (mode === 'oc') applyOcPreset('drive'); // v3.26 default on entering OC: drive injection +50 mN m, all other OC defaults
    lastHudDraw = -1e9;
  }
  function reconfigureOcGeometry() {
    if (params.layoutMode !== 'oc') return;
    physics.configure(params); rebuildOcVisuals(); resetSim(); syncControlUI(); lastHudDraw = -1e9;
  }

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

  /* ═══════════════════════════════════════════════════════════════════════════
     v3.28 OC AUDIT TOOLKIT — implements the two review videos' recommendations:
       A) external-drive / full energy ledger, Coulomb + eddy loss channels
       B) zero-drive closed-loop falsification test (Experiment A: 0 drive, ±ω0, 8 phases)
       C) point-dipole vs finite-size sub-dipole model comparison (Experiment C)
       D) Casimir / zero-point order-of-magnitude audit (Experiment D estimate)
       E) OC-EF Earth-Field module: static B_earth, disturbance, pick-up coil, 3-group A/B/C test
     All numbers are computed from the same in-page model; none of these tools is an experiment.
     ═══════════════════════════════════════════════════════════════════════════ */
  const HBAR = 1.054571817e-34, C_LIGHT = 299792458;
  let lastOcZeroDrive = null, lastOcFinite = null, lastOcCasimir = null, lastOcEfCompare = null;
  function fmtSci(v, d) { if (!Number.isFinite(v)) return '—'; if (v === 0) return '0'; const a = Math.abs(v); if (a >= 1e-3 && a < 1e4) return v.toFixed(d === undefined ? 3 : d); return v.toExponential(d === undefined ? 2 : d); }
  function downloadTextFile(name, text) {
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8' }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1800);
    return { name, size: blob.size };
  }
  function csvLine(cells) { return cells.map((c) => { const s = c == null ? '' : String(c); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(','); }

  /* ── OC-EF derived quantities (same order-of-magnitude recipe as the supplementary video) ── */
  function ocEfDerived() {
    const turns = Math.max(0, +params.ocEfTurns || 0), area = Math.max(0, +params.ocEfAreaCm2 || 0) * 1e-4;
    const Rc = Math.max(0, +params.ocEfRcoil || 0), Rl = Math.max(0, +params.ocEfRload || 0), L = coilInductanceH();
    const rpm = Math.abs(sim.w / RPM), f = rpm / 60;
    const B = params.ocEfShield ? 0 : Math.max(0, +params.ocEfBearthUT || 0) * 1e-6;
    const phiMax = turns * B * area, emfPeak = TAU * f * phiMax, emfRms = emfPeak / Math.SQRT2;
    const Rtot = Rc + Rl, Z = Math.sqrt(Rtot * Rtot + Math.pow(TAU * f * L, 2));
    const Irms = emfRms / Math.max(Z, 1e-15), Pload = Irms * Irms * Rl, Pcoil = Irms * Irms * Rc;
    const tauBack = Math.abs(sim.w) > 1e-9 ? (Pload + Pcoil) / Math.abs(sim.w) : 0;
    const Ia = Math.abs(sim.efCurrent), Pinst = Ia * Ia * (Rc + Rl);
    const KE = 0.5 * OC_CONST.Irotor * sim.w * sim.w;
    return { on: !!params.ocEfOn, turns, area, Rc, Rl, L, rpm, f, B, phiMax, emfPeak, emfRms, Irms, Pload, Pcoil, tauBack, Ia, Pinst, KE, loadE: sim.efLoadJoule, coilE: sim.efCoilJoule, emfInst: sim.efEmf, mode: params.ocEfCoilMode };
  }
  function formatOcEfReadout() {
    if (physics.layout !== 'oc') return 'OC-EF 需在 OC MPMM 布局下使用（当前为 lab 布局）。';
    const d = ocEfDerived(), Be = physics.ocEarthField(sim.t), BmagUT = Math.hypot(Be[0], Be[1], Be[2]) * 1e6;
    const tauCeil = physics.Nr * physics.mr * (BmagUT * 1e-6); // N·m ceiling if all rotor moments aligned with B
    const mr = physics.mr, mo = physics.mo;
    return 'OC-EF 地磁耦合：' + (d.on ? '已启用' : '未启用（参数可预调；勾选“启用OC-EF”后进入动力学与账本）') + ' · 线圈 ' + (d.mode === 'load' ? '闭路接负载' : '开路') + (params.ocEfShield ? ' · 地磁场已屏蔽/补偿(B=0)' : '') + '\n' +
      '地磁场：设定 ' + (+params.ocEfBearthUT).toFixed(0) + ' µT，倾角 ' + (+params.ocEfInclDeg).toFixed(0) + '°，偏角 ' + (+params.ocEfDeclDeg).toFixed(0) + '° → 当前 B=(' + Be.map((v) => (v * 1e6).toFixed(1)).join(', ') + ') µT，|B|=' + BmagUT.toFixed(1) + ' µT' + ((+params.ocEfDistUT) > 0 ? '（含扰动 ±' + (+params.ocEfDistUT).toFixed(1) + ' µT @ ' + (+params.ocEfDistHz).toFixed(1) + ' Hz）' : '') + '\n' +
      '磁矩（Br=' + params.br.toFixed(2) + 'T × 体积 / µ0）：转子 D48 每枚 m_r=' + fmtSci(mr, 4) + ' A·m²（' + physics.Nr + ' 枚）；环 R834DIA 每枚 m_s=' + fmtSci(mo, 4) + ' A·m²（3 枚）\n' +
      '静态地磁场对转子力矩上限 |τ|≤Σ|m×B|≈' + fmtSci(tauCeil, 3) + ' N·m（' + (tauCeil * 1000).toFixed(3) + ' mN·m）；这是保守势 −m·B，整圈净功为 0\n' +
      '按当前转速 f=' + d.f.toFixed(2) + ' Hz、N=' + d.turns + ' 匝、A=' + (d.area * 1e4).toFixed(2) + ' cm²：Φ_max=NBA=' + fmtSci(d.phiMax, 3) + ' Wb·匝，ε_peak=2πfNBA=' + fmtSci(d.emfPeak, 3) + ' V（rms ' + fmtSci(d.emfRms, 3) + ' V）\n' +
      '接负载 R_L=' + d.Rl.toFixed(0) + 'Ω、R_coil=' + d.Rc.toFixed(0) + 'Ω、L=' + (d.L * 1000).toFixed(0) + 'mH：Z=√((R_L+R_c)²+(2πfL)²)。I_rms=' + fmtSci(d.Irms, 3) + ' A，P_load=' + fmtSci(d.Pload, 3) + ' W，P_coil=' + fmtSci(d.Pcoil, 3) + ' W，反作用力矩估计 P/ω=' + fmtSci(d.tauBack, 3) + ' N·m\n' +
      '耦合ODE实测（当前状态）：e=−dΨ/dt=' + fmtSci(d.emfInst, 3) + ' V，I=' + fmtSci(d.Ia, 3) + ' A，P=I²R=' + fmtSci(d.Pinst, 3) + ' W；负载累计 E_load=' + fmtSci(d.loadE, 3) + ' J，线圈热=' + fmtSci(d.coilE, 3) + ' J\n' +
      '能量账本：U_earth=' + (physics.ocEarthPotential(sim.theta, sim.ocAngles, sim.t) * 1000).toFixed(4) + ' mJ（入势能）；0.5·L·I²=' + (0.5 * d.L * sim.efCurrent * sim.efCurrent * 1000).toExponential(2) + ' mJ；环境时变场输入 W_env=' + (sim.efEnvWork * 1000).toFixed(4) + ' mJ（单列为外部输入）\n' +
      '判据：静态地磁场只能提供保守势 −m·B（整圈净功 0）；只要线圈输出真实电能（P_induced=I²R>0），就必须由机械能或环境时变场付出并出现电磁反作用。';
  }

  /* ── external-drive / ledger audit (live) ── */
  function formatOcLedger() {
    if (physics.layout !== 'oc') return '账本分账：仅 OC 布局可用。';
    const led = ledgerEnergy(), e = led.e, Pext = (+params.ocRotorDrive) * sim.w, omega0 = (+params.ocRotorInitialRpm) * RPM, Ekick = 0.5 * OC_CONST.Irotor * omega0 * omega0;
    const tauMagNow = physics.torque(sim.theta);
    const lossP = (+params.ocRotorDamping) * sim.w * sim.w + Math.abs((+params.ocRotorCoulomb || 0) * sim.w) + (+params.ocRotorEddy || 0) * sim.w * sim.w + Math.abs(sim.efCurrent * sim.efCurrent * Math.max(0, (+params.ocEfRcoil || 0) + (+params.ocEfRload || 0)));
    return 'OC 外驱与能量分账（v3.28）\n' +
      '动力学：I ω̇ = τ_mag + τ_ext − c_r ω − τ_c·sgn(ω) − k_e ω − τ_coil + τ_hyp（OC 下 τ_hyp=0）\n' +
      'P_ext = τ_ext·ω = ' + fmtSci(Pext, 4) + ' W（τ_ext=' + ((+params.ocRotorDrive) * 1000).toFixed(1) + ' mN·m，ω=' + (sim.w / RPM).toFixed(2) + ' rpm）；累计 W_ext=' + (sim.work * 1000).toFixed(4) + ' mJ\n' +
      'E_mech = K_rotor(' + (e.Krotor * 1000).toFixed(4) + ') + K_环(' + (e.Ksecondary * 1000).toFixed(4) + ') + U(' + (e.U * 1000).toFixed(4) + ' mJ，已减 U_min)；当前残差 |res|=' + (Math.abs(led.residual) * 1e6).toFixed(3) + ' µJ\n' +
      'Krot_0=' + (Ekick * 1000).toFixed(4) + ' mJ（初始拨动能 E_kick=½Iω₀²）；ΔKrot=' + ((e.Krotor - 0.5 * OC_CONST.Irotor * omega0 * omega0) * 1000).toFixed(4) + ' mJ；U_earth=' + (led.Ue * 1000).toFixed(4) + ' mJ；E_coil=' + (led.E_coil * 1000).toExponential(2) + ' mJ\n' +
      '热分项：粘滞=' + (sim.heatVisc * 1000).toFixed(4) + ' mJ（含三环） · 库仑=' + (sim.heatCoulomb * 1000).toFixed(4) + ' mJ · 涡流=' + (sim.heatEddy * 1000).toFixed(4) + ' mJ · 线圈=' + (sim.heatCoil * 1000).toFixed(4) + ' mJ · 合计 Q=' + (sim.heat * 1000).toFixed(4) + ' mJ；W_env=' + (sim.efEnvWork * 1000).toFixed(4) + ' mJ\n' +
      '当前瞬时损耗功率合计≈' + fmtSci(lossP, 3) + ' W；|τ_mag|=' + fmtSci(Math.abs(tauMagNow), 3) + ' N·m。\n' +
      '任何没有扣除累计外驱功 W_ext 的转速增长曲线，都不能作为自持证据。';
  }
  function formatOcObjectives() {
    if (physics.layout !== 'oc') return '多目标指标：仅 OC 布局可用。';
    const omega0 = (+params.ocRotorInitialRpm) * RPM, Ekick = 0.5 * OC_CONST.Irotor * omega0 * omega0;
    const ang0 = physics.ocAngles.slice(); let tmin = Infinity, tmax = -Infinity, sum2 = 0; const N = 180;
    for (let i = 0; i < N; i++) { const t = physics.torque(TAU * i / N); tmin = Math.min(tmin, t); tmax = Math.max(tmax, t); sum2 += t * t; }
    const ripple = tmax - tmin, rms = Math.sqrt(sum2 / N);
    const lossInst = (+params.ocRotorDamping) * sim.w * sim.w + Math.abs((+params.ocRotorCoulomb || 0) * sim.w) + (+params.ocRotorEddy || 0) * sim.w * sim.w;
    return 'OC 多目标指标（视频建议不再只看“最大转速”；以下 5 项均由当前模型实时派生）\n' +
      '① 初始拨动能 E_kick=½I_r ω₀² = ' + Ekick.toFixed(4) + ' mJ（ω₀=' + (+params.ocRotorInitialRpm).toFixed(0) + ' rpm，I_r=' + OC_CONST.Irotor + ' kg·m²，估算值）\n' +
      '② 无外功运行时间：本页不预设“自持”；以实验A（零外驱闭环）末速/初速比与衰减率衡量（点“运行零外驱闭环审计”得 16 组统计）\n' +
      '③ 转矩脉动：一圈 ' + N + ' 点 τ_mag ∈ [' + (tmin * 1000).toFixed(3) + ', ' + (tmax * 1000).toFixed(3) + '] mN·m，峰峰值 ' + (ripple * 1000).toFixed(3) + ' mN·m，RMS ' + (rms * 1000).toFixed(3) + ' mN·m\n' +
      '④ 损耗：当前瞬时粘滞+库仑+涡流功率 ' + fmtSci(lossInst, 3) + ' W；累计热 Q=' + (sim.heat * 1000).toFixed(4) + ' mJ（分项见账本）\n' +
      '⑤ 温升与机械应力：本页未建热传导/应力模型（仅给累计耗散能 Q，不提供假精度温升数值）；此为已知边界。';
  }

  /* ── Experiment A: zero external drive closed loop ── */
  function runOcZeroDriveAudit(opts) {
    if (params.layoutMode !== 'oc') throw new Error('请先切到 OC MPMM 布局');
    const o = Object.assign({ phases: [0, 45, 90, 135, 180, 225, 270, 315], rpm: 80, steps: 800, h: 0.001 }, opts || {});
    const backup = { rpm: params.ocRotorInitialRpm, drive: params.ocRotorDrive, phase: params.ocRotorPhaseDeg };
    const wasPlaying = sim.playing; sim.playing = false;
    const rows = [];
    try {
      for (const dir of [1, -1]) for (const ph of o.phases) {
        params.ocRotorInitialRpm = o.rpm * dir; params.ocRotorDrive = 0; params.ocRotorPhaseDeg = ph; resetSim();
        let maxAbs = 0, neg = false;
        for (let i = 0; i < o.steps && !sim.guard; i++) { physicsStep(o.h); maxAbs = Math.max(maxAbs, Math.abs(sim.w)); if (sim.w * dir < 0) neg = true; }
        const led = ledgerEnergy(), finalRpm = sim.w / RPM;
        rows.push({ dir, phaseDeg: ph, rpm0: o.rpm * dir, finalRpm, maxAbsRpm: maxAbs / RPM, keepRatio: Math.abs(finalRpm) / o.rpm, reversed: neg, heat_mJ: sim.heat * 1000, E0_mJ: sim.initialE * 1000, E_mJ: led.total * 1000, dE_mJ: (led.total - sim.initialE) * 1000, res_uJ: led.residual * 1e6, guard: sim.guard });
      }
    } finally {
      params.ocRotorInitialRpm = backup.rpm; params.ocRotorDrive = backup.drive; params.ocRotorPhaseDeg = backup.phase;
      syncControlUI(); resetSim(); sim.playing = wasPlaying; syncPlayButton(); lastHudDraw = -1e9;
    }
    const anyAccel = rows.some((r) => r.keepRatio > 1.02), maxKeep = Math.max(...rows.map((r) => r.keepRatio)), maxRes = Math.max(...rows.map((r) => Math.abs(r.res_uJ)));
    lastOcZeroDrive = { rows, steps: o.steps, h: o.h, tSpan: o.steps * o.h, rpm: o.rpm, anyAccel, maxKeepRatio: maxKeep, maxAbsResidual_uJ: maxRes, guard: rows.some((r) => r.guard), verdict: anyAccel ? '存在末速高于初速的样本：须先排查初始势能释放/数值误差，不能直接称为自持' : '全部 16 组末速低于初速、无反向越限：零外驱闭环下未出现自持加速' };
    return lastOcZeroDrive;
  }
  function formatOcZeroDrive(r) {
    if (!r) return '尚未运行零外驱闭环审计。';
    return '实验A · 零外驱闭环（v3.28）\n' + r.rows.length + ' 组：θ₀∈{' + r.rows.filter((x) => x.dir === 1).map((x) => x.phaseDeg).join(',') + '}° × ω₀=±' + r.rpm + ' rpm，τ_ext 强制 0，每组积分 ' + r.tSpan.toFixed(2) + ' s（h=' + r.h + 's）\n' +
      '末速/初速比：最大 ' + r.maxKeepRatio.toFixed(4) + '；是否有样本 |末速|>1.02×|初速|：' + (r.anyAccel ? '是' : '否') + '；最大|数值残差|=' + r.maxAbsResidual_uJ.toFixed(3) + ' µJ；guard=' + r.guard + '\n' +
      '结论：' + r.verdict + '。\n' +
      '（数值积分只检验本点偶极模型是否出现自持；任何正结果都需按实验B做完整能量闭合，不能替代装置实测。）';
  }
  function ocZeroDriveCsv(r) {
    const rows = [['dir', 'phase_deg', 'rpm0', 'finalRpm', 'maxAbsRpm', 'keepRatio', 'reversed', 'heat_mJ', 'E0_mJ', 'E_mJ', 'dE_mJ', 'residual_uJ', 'guard']];
    for (const x of r.rows) rows.push([x.dir, x.phaseDeg, x.rpm0, x.finalRpm.toExponential(10), x.maxAbsRpm.toExponential(10), x.keepRatio.toExponential(10), x.reversed, x.heat_mJ.toExponential(10), x.E0_mJ.toExponential(10), x.E_mJ.toExponential(10), x.dE_mJ.toExponential(10), x.res_uJ.toExponential(10), x.guard]);
    return rows.map(csvLine).join('\n') + '\n';
  }

  /* ── Experiment C: point-dipole vs finite-size sub-dipole model ── */
  function runOcFiniteAudit() {
    if (physics.layout !== 'oc') throw new Error('请先切到 OC MPMM 布局');
    const nseg = Math.max(1, Math.min(16, Math.round(+params.ocFiniteSeg || 4))), N = 360, rows = [];
    let maxAbsP = 0, maxAbsF = 0, sum2 = 0, iP = 0, iF = 0, maxDiff = 0, t0 = performance.now();
    for (let i = 0; i <= N; i++) {
      const th = TAU * i / N, tp = physics.torque(th), tf = physics.ocFiniteTorque(th, nseg);
      rows.push({ deg: i, tauPoint: tp, tauFinite: tf });
      const d = tf - tp; sum2 += d * d; maxDiff = Math.max(maxDiff, Math.abs(d)); maxAbsP = Math.max(maxAbsP, Math.abs(tp)); maxAbsF = Math.max(maxAbsF, Math.abs(tf));
    }
    for (let i = 0; i < N; i++) { iP += 0.5 * (rows[i].tauPoint + rows[i + 1].tauPoint) * TAU / N; iF += 0.5 * (rows[i].tauFinite + rows[i + 1].tauFinite) * TAU / N; }
    const rmsDiff = Math.sqrt(sum2 / (N + 1)), rmsP = Math.sqrt(rows.reduce((s, x) => s + x.tauPoint * x.tauPoint, 0) / (N + 1));
    lastOcFinite = { nseg, samples: N + 1, maxAbsPoint_Nm: maxAbsP, maxAbsFinite_Nm: maxAbsF, maxAbsDiff_Nm: maxDiff, rmsPoint_Nm: rmsP, rmsDiff_Nm: rmsDiff, relRms: rmsP > 0 ? rmsDiff / rmsP : null, cycleWorkPoint_J: iP, cycleWorkFinite_J: iF, rotorSegLen_mm: OC_CONST.rotorMagThickWorld * 0.1 * 1000, statorSegLen_mm: 2 * OC_CONST.statorOuterRWorld * 0.1 * 1000, elapsedMs: +(performance.now() - t0).toFixed(1), rows };
    return lastOcFinite;
  }
  function formatOcFinite(r) {
    if (!r) return '尚未运行有限尺寸对照。';
    return '实验C · 点偶极 vs 有限尺寸分段（v3.28，n=' + r.nseg + '/枚，' + r.samples + ' 个 θ）\n' +
      '有限尺寸模型：每个磁体沿磁化轴等分为 ' + r.nseg + ' 个子偶极（D48 段长 ' + r.rotorSegLen_mm.toFixed(1) + 'mm；R834DIA 沿其磁矩轴段长 ' + r.statorSegLen_mm.toFixed(1) + 'mm），总磁矩不变；一阶分段近似，非 FEM/BEM。\n' +
      '|τ|max：点偶极 ' + (r.maxAbsPoint_Nm * 1000).toFixed(4) + ' mN·m ｜ 有限尺寸 ' + (r.maxAbsFinite_Nm * 1000).toFixed(4) + ' mN·m；RMS(τ_point)=' + (r.rmsPoint_Nm * 1000).toFixed(4) + ' mN·m\n' +
      '逐点差 |τ_finite−τ_point|：最大 ' + (r.maxAbsDiff_Nm * 1000).toFixed(4) + ' mN·m；RMS 差 ' + (r.rmsDiff_Nm * 1000).toFixed(4) + ' mN·m（相对 ' + (100 * (r.relRms || 0)).toFixed(2) + '%）\n' +
      '闭合积分 ∮τ dθ：点偶极 ' + fmtSci(r.cycleWorkPoint_J, 3) + ' J ｜ 有限尺寸 ' + fmtSci(r.cycleWorkFinite_J, 3) + ' J（定子固定、保守势 ⇒ 两者都应≈0）\n' +
      '解读：若某个“持续驱动力”随有限尺寸场修正而消失或反号，原结果属于点偶极近似问题；本表只做模型间对照，不是对真实磁体的高精度解。耗时 ' + r.elapsedMs + ' ms';
  }
  function ocFiniteCsv(r) {
    const rows = [['theta_deg', 'tau_point_Nm', 'tau_finite_Nm', 'diff_Nm']];
    for (const x of r.rows) rows.push([x.deg, x.tauPoint.toExponential(10), x.tauFinite.toExponential(10), (x.tauFinite - x.tauPoint).toExponential(10)]);
    return rows.map(csvLine).join('\n') + '\n';
  }

  /* ── Experiment D estimate: Casimir parallel plates ── */
  function runOcCasimirAudit() {
    const d = Math.max(1e-10, (+params.ocCasimirGapNm || 100) * 1e-9), A = Math.max(0, (+params.ocCasimirAreaCm2 || 1)) * 1e-4;
    const F = Math.PI * Math.PI * HBAR * C_LIGHT * A / (240 * Math.pow(d, 4));
    const U = Math.PI * Math.PI * HBAR * C_LIGHT * A / (720 * Math.pow(d, 3));
    const w0 = 80 * RPM, KE80 = 0.5 * OC_CONST.Irotor * w0 * w0;
    const e = physics.mechEnergy(sim.theta, sim.w);
    lastOcCasimir = { gapNm: d * 1e9, areaCm2: A * 1e4, F_N: F, U_J: U, rotorKE_now_J: e.Krotor, rotorKE_80rpm_J: KE80, ratio_U_to_KE80: U / KE80 };
    return lastOcCasimir;
  }
  function formatOcCasimir(r) {
    if (!r) return '尚未运行候选机制数量级审计。';
    return '候选机制数量级审计（v3.28，公式实时计算，非实测）\n' +
      '理想平行导体板（零温、真空）：d=' + r.gapNm.toFixed(1) + ' nm，A=' + r.areaCm2.toFixed(2) + ' cm²\n' +
      'F_C = π²ħcA/(240 d⁴) = ' + r.F_N.toExponential(3) + ' N（' + (r.F_N * 1000).toFixed(3) + ' mN ≈ ' + (r.F_N / 9.80665 * 1000).toFixed(3) + ' gf）\n' +
      'U_C = π²ħcA/(720 d³) = ' + r.U_J.toExponential(3) + ' J（' + (r.U_J * 1e12).toFixed(2) + ' pJ）\n' +
      '与当前 OC 转子动能对比：E_kick(80rpm)=½I_rω²=' + (r.rotorKE_80rpm_J * 1000).toFixed(3) + ' mJ（I_r 为估算惯量） ⇒ U_C/E_kick=' + fmtSci(r.ratio_U_to_KE80, 3) + '\n' +
      'Audit 结论：① Casimir 力已被实验验证，但“吸引释放 U_C” ≠ “循环净取能”：分离、切换边界条件、恢复表面状态与控制系统的功必须计入，准静态循环净功 ≤ 0；任何周期净收益必须超过系统误差并排除控制/温差/外部输入。② 零点能持续提取：无可靠证明。③ 拓扑缺陷：需按 Noether 审计——拓扑只能改变储能/释能路径，不能绕过封闭系统能量守恒。\n' +
      '（本页不存在零点能/Casimir 引擎项；模型中唯一非保守输入是显式 τ_ext 与 OC-EF 的时变扰动 W_env，两者都单列入账。）';
  }

  /* ── OC-EF 3-group falsification test: A open / B closed+load / C shielded+closed+load ── */
  function runOcEfCompare(opts) {
    if (params.layoutMode !== 'oc') throw new Error('请先切到 OC MPMM 布局');
    const o = Object.assign({ phases: [0, 90, 180, 270], rpm: 80, drive: 0, steps: 600, h: 0.001 }, opts || {});
    const keys = ['ocEfOn', 'ocEfCoilMode', 'ocEfShield', 'ocRotorInitialRpm', 'ocRotorDrive', 'ocRotorPhaseDeg'], backup = {};
    for (const k of keys) backup[k] = params[k];
    const wasPlaying = sim.playing; sim.playing = false;
    const groups = [{ id: 'A', label: '地磁场 + 线圈开路', earth: true, mode: 'open', shield: false }, { id: 'B', label: '地磁场 + 线圈闭路接负载', earth: true, mode: 'load', shield: false }, { id: 'C', label: '屏蔽/补偿地磁场 + 线圈闭路接负载', earth: true, mode: 'load', shield: true }];
    const rows = [];
    try {
      for (const ph of o.phases) for (const g of groups) {
        params.ocEfOn = g.earth; params.ocEfCoilMode = g.mode; params.ocEfShield = g.shield;
        params.ocRotorInitialRpm = o.rpm; params.ocRotorDrive = o.drive; params.ocRotorPhaseDeg = ph; resetSim();
        const Ue0 = (g.earth && !g.shield) ? physics.ocEarthPotential(sim.theta, sim.ocAngles, 0) : 0;
        let maxI = 0;
        for (let i = 0; i < o.steps && !sim.guard; i++) { physicsStep(o.h); maxI = Math.max(maxI, Math.abs(sim.efCurrent)); }
        const led = ledgerEnergy(), finalRpm = sim.w / RPM;
        rows.push({ group: g.id, label: g.label, phaseDeg: ph, rpm0: o.rpm, finalRpm, dropRpm: o.rpm - Math.abs(finalRpm), maxI, loadJoule: sim.efLoadJoule, coilJoule: sim.efCoilJoule, heatCoil: sim.heatCoil, heatVisc: sim.heatVisc, heatTotal: sim.heat, efMechWork: sim.efMechWork, eMech: led.e.total, Ue: led.Ue, Ue0, EcoilEnd: led.E_coil, dEtotal: led.total - sim.initialE, res_uJ: led.residual * 1e6, guard: sim.guard });
      }
    } finally {
      for (const k of keys) params[k] = backup[k];
      syncControlUI(); resetSim(); sim.playing = wasPlaying; syncPlayButton(); lastHudDraw = -1e9;
    }
    const mean = (g, f) => { const xs = rows.filter((r) => r.group === g).map(f); return xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length); };
    const rpmA = mean('A', (r) => Math.abs(r.finalRpm)), rpmB = mean('B', (r) => Math.abs(r.finalRpm)), rpmC = mean('C', (r) => Math.abs(r.finalRpm));
    const loadB = mean('B', (r) => r.loadJoule), loadC = mean('C', (r) => r.loadJoule), coilJouleB = mean('B', (r) => r.coilJoule), maxIB = mean('B', (r) => r.maxI), maxIC = mean('C', (r) => r.maxI);
    // ── ① B vs A: where does the load energy come from? ──
    //    Cumulative work extracted from the rotor by the coil  ===  load Joule + coil Joule + ½L·I²(end) (circuit budget).
    const eCoilEndB = mean('B', (r) => r.EcoilEnd), circuitEnergyB = loadB + coilJouleB + eCoilEndB;
    const coilWorkB = mean('B', (r) => r.efMechWork);
    const ratioWorkB = Math.abs(circuitEnergyB) > 1e-18 ? coilWorkB / circuitEnergyB : null;
    const workBalanced = ratioWorkB !== null && Math.abs(ratioWorkB - 1) < 0.01;
    const dEmechBA = mean('A', (r) => r.eMech + r.Ue) - mean('B', (r) => r.eMech + r.Ue);
    const dRpmBA = rpmA - rpmB, dRpmCB = rpmC - rpmB;
    const bSlower = dRpmBA > 1e-9;
    const note = bSlower
      ? 'B 较 A 末速低 ' + fmtSci(dRpmBA, 3) + ' rpm（Lenz 反作用方向为减速）。线圈从转子取走的累计功 ' + fmtSci(coilWorkB, 3) + ' J ＝ 负载焦耳热 ' + fmtSci(loadB, 3) + ' ＋ 线圈焦耳 ' + fmtSci(coilJouleB, 3) + ' ＋ 末态 ½LI² ' + fmtSci(eCoilEndB, 3) + ' ＝ ' + fmtSci(circuitEnergyB, 3) + ' J（比值 ' + (ratioWorkB === null ? '—' : ratioWorkB.toFixed(4)) + (workBalanced ? '，闭合' : '，未达 1% 闭合') + '）；末态机械能差 ' + fmtSci(dEmechBA, 3) + ' J 小于该值，因为 B 略慢后粘滞散热随之少了一部分（耗散反馈，不是能量不守恒）。⇒ 负载电能来自转子动能，不是地磁场。'
      : 'B 相对 A 的末速差 ' + fmtSci(dRpmBA, 3) + ' rpm（' + (Math.abs(dRpmBA) <= 1e-9 ? '双精度内为 0' : '为负：B 反而更快，须排查 tau_coil 符号/模型') + '）；线圈从转子取走功 ' + fmtSci(coilWorkB, 3) + ' J vs 电路收支 ' + fmtSci(circuitEnergyB, 3) + ' J。';
    // ── ② C vs B (shielded vs Earth field on): split the gap into conservative −m·B exchange + dissipation feedback ──
    const dErawCB = mean('C', (r) => r.eMech) - mean('B', (r) => r.eMech);
    const dUeNetB = mean('B', (r) => r.Ue - r.Ue0), Ue0B = mean('B', (r) => r.Ue0), UeEndB = mean('B', (r) => r.Ue);
    const dHeatCB = mean('B', (r) => r.heatTotal) - mean('C', (r) => r.heatTotal);
    const dCloseCB = dErawCB - dUeNetB - dHeatCB;
    const closePct = Math.abs(dUeNetB) > 1e-30 ? Math.abs(dCloseCB) / Math.abs(dUeNetB) * 100 : 0;
    const cNote = 'C 较 B 末速差 ' + fmtSci(dRpmCB, 3) + ' rpm（屏蔽后' + (dRpmCB > 0 ? '更快' : '更慢') + '）。对账：B 的地球势能 −m·B 由 ' + fmtSci(Ue0B, 3) + ' J 变到 ' + fmtSci(UeEndB, 3) + ' J（可逆交换 ' + fmtSci(dUeNetB, 3) + ' J）；B 末态机械能比 C 低 ' + fmtSci(dErawCB, 3) + ' J，累计热损比 C 多 ' + fmtSci(dHeatCB, 3) + ' J；闭合差 ' + fmtSci(dCloseCB, 3) + ' J，仅占可逆势能交换的 ' + closePct.toFixed(2) + '%。⇒ 静态地磁场只做保守功（动能 ↔ −m·B 势能互换），并通过挪动衰减轨迹的相位多耗了散热，没有净能量注入：若地磁场在供能，B 应快于 C 且闭合差应与 µJ 级势能同量级。';
    lastOcEfCompare = { rows, tSpan: o.steps * o.h, rpm: o.rpm, groups: groups.map((g) => g.label), rpmA, rpmB, rpmC, loadB_J: loadB, loadC_J: loadC, coilJouleB_J: coilJouleB, eCoilEndB_J: eCoilEndB, circuitEnergyB_J: circuitEnergyB, coilWorkB_J: coilWorkB, ratioWorkB, workBalanced, dEmechBA_J: dEmechBA, maxIB_A: maxIB, maxIC_A: maxIC, dRpmBA, dRpmCB, dErawCB_J: dErawCB, dUeNetB_J: dUeNetB, dHeatCB_J: dHeatCB, dCloseCB_J: dCloseCB, closePct, Ue0B_J: Ue0B, UeEndB_J: UeEndB, bSlower, note, cNote, guard: rows.some((r) => r.guard) };
    return lastOcEfCompare;
  }
  function formatOcEfCompare(r) {
    if (!r) return '尚未运行 OC-EF 三组对照。';
    return 'OC-EF 三组对照（v3.28，' + r.rows.length + ' 次运行 = A/B/C × 4 初相位，每组 ' + r.tSpan.toFixed(2) + ' s，ω₀=' + r.rpm + ' rpm，τ_ext=0）\n' +
      'A | ' + r.groups[0] + '：末速均值 ' + r.rpmA.toFixed(6) + ' rpm\n' +
      'B | ' + r.groups[1] + '：末速均值 ' + r.rpmB.toFixed(6) + ' rpm，负载电能均值 ' + fmtSci(r.loadB_J, 3) + ' J，线圈焦耳 ' + fmtSci(r.coilJouleB_J, 3) + ' J，最大|I|均值 ' + fmtSci(r.maxIB_A, 3) + ' A\n' +
      'C | ' + r.groups[2] + '：末速均值 ' + r.rpmC.toFixed(6) + ' rpm，负载电能均值 ' + fmtSci(r.loadC_J, 3) + ' J，最大|I|均值 ' + fmtSci(r.maxIC_A, 3) + ' A\n' +
      'B−A（能量判据）：' + r.note + '\nC−B（势能判据）：' + r.cNote + '\nguard=' + r.guard + '。判据按视频：B 相比 A 减速且「线圈从转子取走的功＝负载焦耳热+线圈焦耳+½LI²」闭合 ⇒ 电磁耦合与能量转换成立；C 与 B 的差在计入 −m·B 势能与散热反馈后闭合、且屏蔽后并不更慢 ⇒ 能量来自磁动机自身磁场变化与转子动能，不是地磁场；若出现明显地磁场净输入，还须排除附近电器、输电线、设备与自然地磁扰动。';
  }
  function ocEfCompareCsv(r) {
    const rows = [['group', 'label', 'phase_deg', 'rpm0', 'finalRpm', 'dropRpm', 'maxAbsI_A', 'loadJoule_J', 'coilJoule_J', 'heatCoil_J', 'heatVisc_J', 'heatTotal_J', 'efMechWork_J', 'eMech_J', 'Ue_J', 'Ue0_J', 'E_coil_end_J', 'dEtotal_J', 'residual_uJ', 'guard']];
    for (const x of r.rows) rows.push([x.group, x.label, x.phaseDeg, x.rpm0, x.finalRpm.toExponential(10), x.dropRpm.toExponential(10), x.maxI.toExponential(10), x.loadJoule.toExponential(10), x.coilJoule.toExponential(10), x.heatCoil.toExponential(10), x.heatVisc.toExponential(10), x.heatTotal.toExponential(10), x.efMechWork.toExponential(10), x.eMech.toExponential(10), x.Ue.toExponential(10), x.Ue0.toExponential(10), x.EcoilEnd.toExponential(10), x.dEtotal.toExponential(10), x.res_uJ.toExponential(10), x.guard]);
    return rows.map(csvLine).join('\n') + '\n';
  }

  // v3.28 UI sync/bind for the new OC-EF & audit controls (all optional elements guarded).
  function updateOcAuditLive() {
    const vis = (id) => { const el = document.getElementById(id); if (!el) return false; const d = el.closest('details'); return !d || d.open; };
    if (vis('ocEfReadout')) document.getElementById('ocEfReadout').textContent = formatOcEfReadout();
    if (vis('ocLedgerReadout')) document.getElementById('ocLedgerReadout').textContent = formatOcLedger();
    if (vis('ocObjectiveReadout')) document.getElementById('ocObjectiveReadout').textContent = formatOcObjectives();
  }
  function syncOcAuditUI() {
    const ocDis = params.layoutMode !== 'oc';
    const setRange = (id, key, fmt) => { const el = document.getElementById(id), out = document.getElementById(id + 'Out'); if (!el) return; el.value = String(params[key]); if (out) out.textContent = fmt(params[key]); };
    if (document.getElementById('ocEfOn')) document.getElementById('ocEfOn').checked = !!params.ocEfOn;
    setRange('ocEfBearth', 'ocEfBearthUT', (v) => (+v).toFixed(0) + ' µT');
    setRange('ocEfIncl', 'ocEfInclDeg', (v) => (+v).toFixed(0) + '°');
    setRange('ocEfDecl', 'ocEfDeclDeg', (v) => (+v).toFixed(0) + '°');
    setRange('ocEfTurns', 'ocEfTurns', (v) => (+v).toFixed(0) + ' 匝');
    setRange('ocEfArea', 'ocEfAreaCm2', (v) => (+v).toFixed(2) + ' cm²');
    setRange('ocEfRcoil', 'ocEfRcoil', (v) => (+v).toFixed(0) + ' Ω');
    setRange('ocEfLcoil', 'ocEfLcoilMh', (v) => (+v).toFixed(0) + ' mH');
    setRange('ocEfRload', 'ocEfRload', (v) => (+v).toFixed(0) + ' Ω');
    setRange('ocEfDistAmp', 'ocEfDistUT', (v) => (+v).toFixed(1) + ' µT');
    setRange('ocEfDistHz', 'ocEfDistHz', (v) => (+v).toFixed(1) + ' Hz');
    setRange('ocRotorCoulomb', 'ocRotorCoulomb', (v) => ((+v) * 1000).toFixed(2) + ' mN·m');
    setRange('ocRotorEddy', 'ocRotorEddy', (v) => ((+v) * 1000).toFixed(2) + ' mN·m·s/rad');
    setRange('ocFiniteSeg', 'ocFiniteSeg', (v) => (+v).toFixed(0) + ' 段/枚');
    setRange('ocCasimirGap', 'ocCasimirGapNm', (v) => (+v).toFixed(0) + ' nm');
    setRange('ocCasimirArea', 'ocCasimirAreaCm2', (v) => (+v).toFixed(2) + ' cm²');
    const cm = document.getElementById('ocEfCoilMode'); if (cm) cm.value = params.ocEfCoilMode;
    const sh = document.getElementById('ocEfShield'); if (sh) sh.checked = !!params.ocEfShield;
    for (const id of ['ocEfOn', 'ocEfBearth', 'ocEfIncl', 'ocEfDecl', 'ocEfTurns', 'ocEfArea', 'ocEfRcoil', 'ocEfLcoil', 'ocEfRload', 'ocEfCoilMode', 'ocEfShield', 'ocEfDistAmp', 'ocEfDistHz', 'ocRotorCoulomb', 'ocRotorEddy']) { const el = document.getElementById(id); if (el) el.disabled = ocDis; }
    const ro = document.getElementById('ocEfReadout'); if (ro) ro.textContent = formatOcEfReadout();
    const lo = document.getElementById('ocLedgerReadout'); if (lo) lo.textContent = formatOcLedger();
    const oo = document.getElementById('ocObjectiveReadout'); if (oo) oo.textContent = formatOcObjectives();
  }
  function bindOcAuditControls() {
    const on = (id, ev, fn) => { const el = document.getElementById(id); if (el) el.addEventListener(ev, fn); };
    const num = (id, key, scale, integer) => on(id, 'input', () => { const el = document.getElementById(id); let v = (+el.value) * (scale === undefined ? 1 : scale); if (integer) v = Math.round(v); params[key] = v; syncOcAuditUI(); resetSim(); lastHudDraw = -1e9; });
    on('ocEfOn', 'change', () => { params.ocEfOn = document.getElementById('ocEfOn').checked; syncOcAuditUI(); resetSim(); lastHudDraw = -1e9; });
    num('ocEfBearth', 'ocEfBearthUT', 1, true); num('ocEfIncl', 'ocEfInclDeg', 1, true); num('ocEfDecl', 'ocEfDeclDeg', 1, true);
    num('ocEfTurns', 'ocEfTurns', 1, true); num('ocEfArea', 'ocEfAreaCm2'); num('ocEfRcoil', 'ocEfRcoil', 1, true); num('ocEfLcoil', 'ocEfLcoilMh', 1, true); num('ocEfRload', 'ocEfRload', 1, true);
    num('ocEfDistAmp', 'ocEfDistUT'); num('ocEfDistHz', 'ocEfDistHz');
    on('ocEfCoilMode', 'change', () => { params.ocEfCoilMode = document.getElementById('ocEfCoilMode').value === 'load' ? 'load' : 'open'; syncOcAuditUI(); resetSim(); lastHudDraw = -1e9; });
    on('ocEfShield', 'change', () => { params.ocEfShield = document.getElementById('ocEfShield').checked; syncOcAuditUI(); resetSim(); lastHudDraw = -1e9; });
    num('ocRotorCoulomb', 'ocRotorCoulomb', 1 / 1000); num('ocRotorEddy', 'ocRotorEddy', 1 / 1000);
    num('ocFiniteSeg', 'ocFiniteSeg', 1, true); num('ocCasimirGap', 'ocCasimirGapNm', 1, true); num('ocCasimirArea', 'ocCasimirAreaCm2');
    on('btnOcZeroDriveAudit', 'click', () => { const el = document.getElementById('ocZeroDriveReadout'); if (el) el.textContent = '零外驱闭环审计中：16 组 × 0.8s…'; setTimeout(() => { try { el.textContent = formatOcZeroDrive(runOcZeroDriveAudit()); } catch (e) { el.textContent = '零外驱审计失败：' + e.message; } syncOcAuditUI(); }, 30); });
    on('btnOcZeroDriveCsv', 'click', () => { const el = document.getElementById('ocZeroDriveReadout'); try { if (!lastOcZeroDrive) throw new Error('请先运行零外驱闭环审计'); const x = downloadTextFile('magnet-motor-lab-oc-zero-drive-audit.csv', ocZeroDriveCsv(lastOcZeroDrive)); if (el) el.textContent += '\n已导出 ' + x.name + '（' + x.size + 'B）'; } catch (e) { if (el) el.textContent = '导出失败：' + e.message; } });
    on('btnOcFiniteAudit', 'click', () => { const el = document.getElementById('ocFiniteReadout'); if (el) el.textContent = '有限尺寸对照计算中：360 个 θ × 子偶极…'; setTimeout(() => { try { el.textContent = formatOcFinite(runOcFiniteAudit()); } catch (e) { el.textContent = '有限尺寸对照失败：' + e.message; } }, 30); });
    on('btnOcFiniteCsv', 'click', () => { const el = document.getElementById('ocFiniteReadout'); try { if (!lastOcFinite) throw new Error('请先运行有限尺寸对照'); const x = downloadTextFile('magnet-motor-lab-oc-finite-size.csv', ocFiniteCsv(lastOcFinite)); if (el) el.textContent += '\n已导出 ' + x.name + '（' + x.size + 'B）'; } catch (e) { if (el) el.textContent = '导出失败：' + e.message; } });
    on('btnOcCasimirAudit', 'click', () => { const el = document.getElementById('ocCasimirReadout'); try { el.textContent = formatOcCasimir(runOcCasimirAudit()); } catch (e) { el.textContent = '数量级审计失败：' + e.message; } });
    on('btnOcEfRun', 'click', () => { const el = document.getElementById('ocEfCompareReadout'); if (el) el.textContent = 'OC-EF 三组对照运行中：A/B/C × 4 初相位 × 0.6s…'; setTimeout(() => { try { el.textContent = formatOcEfCompare(runOcEfCompare()); } catch (e) { el.textContent = 'OC-EF 对照失败：' + e.message; } syncOcAuditUI(); }, 30); });
    on('btnOcEfCsv', 'click', () => { const el = document.getElementById('ocEfCompareReadout'); try { if (!lastOcEfCompare) throw new Error('请先运行 OC-EF 三组对照'); const x = downloadTextFile('magnet-motor-lab-oc-ef-abc.csv', ocEfCompareCsv(lastOcEfCompare)); if (el) el.textContent += '\n已导出 ' + x.name + '（' + x.size + 'B）'; } catch (e) { if (el) el.textContent = '导出失败：' + e.message; } });
  }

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

  /* ───────────── azimuthal Fourier decomposition of the actual dipole field ───────────── */
  const FOURIER_SAMPLE = { nx: 16, nr: 24, nphi: 64, xlim: 0.85, rmin: 0.22, rmax: 1.68, soft: 0.030 };
  let lastFourier = null, fourierRunSeq = 0;
  const fourierAutoHistory = [];
  function computeFourierDecomposition(remember = true) {
    const F = FOURIER_SAMPLE, n = F.nphi;
    const xs = new Float64Array(F.nx), rs = new Float64Array(F.nr);
    for (let i = 0; i < F.nx; i++) xs[i] = -F.xlim + 2 * F.xlim * i / (F.nx - 1);
    for (let j = 0; j < F.nr; j++) rs[j] = F.rmin + (F.rmax - F.rmin) * j / (F.nr - 1);
    const cp = new Float64Array(n), sp = new Float64Array(n), ct = new Float64Array(n * n), st = new Float64Array(n * n);
    for (let k = 0; k < n; k++) { const a = TAU * k / n; cp[k] = Math.cos(a); sp[k] = Math.sin(a); }
    for (let m = 0; m < n; m++) for (let k = 0; k < n; k++) {
      const a = TAU * m * k / n; ct[m * n + k] = Math.cos(a); st[m * n + k] = Math.sin(a);
    }
    const epx = new Float64Array(n), epr = new Float64Array(n), ept = new Float64Array(n);
    const bx = new Float64Array(n), br = new Float64Array(n), bp = new Float64Array(n);
    const m0x = new Float32Array(F.nx * F.nr), m0r = new Float32Array(F.nx * F.nr), m0p = new Float32Array(F.nx * F.nr);
    const dx = 2 * F.xlim / (F.nx - 1), dr = (F.rmax - F.rmin) / (F.nr - 1);
    for (let ix = 0; ix < F.nx; ix++) {
      const xM = xs[ix] * 0.1;
      for (let ir = 0; ir < F.nr; ir++) {
        const rr = rs[ir], yM = rr * 0.1;
        for (let k = 0; k < n; k++) {
          const b = physics.fieldAt(xM, yM * cp[k], yM * sp[k], sim.theta, F.soft);
          bx[k] = b[0]; br[k] = b[1] * cp[k] + b[2] * sp[k]; bp[k] = -b[1] * sp[k] + b[2] * cp[k];
        }
        let sx0 = 0, sr0 = 0, st0 = 0; for (let k = 0; k < n; k++) { sx0 += bx[k]; sr0 += br[k]; st0 += bp[k]; }
        m0x[ix * F.nr + ir] = sx0 / n; m0r[ix * F.nr + ir] = sr0 / n; m0p[ix * F.nr + ir] = st0 / n;
        const w = rr * dx * dr;
        for (let m = 0; m < n; m++) {
          let rx = 0, ixv = 0, rr0 = 0, irv = 0, rt = 0, itv = 0;
          const off = m * n;
          for (let kk = 0; kk < n; kk++) {
            const c = ct[off + kk], sn = st[off + kk];
            rx += bx[kk] * c; ixv -= bx[kk] * sn;
            rr0 += br[kk] * c; irv -= br[kk] * sn;
            rt += bp[kk] * c; itv -= bp[kk] * sn;
          }
          epx[m] += w * (rx * rx + ixv * ixv); epr[m] += w * (rr0 * rr0 + irv * irv); ept[m] += w * (rt * rt + itv * itv);
        }
      }
    }
    let ep = 0, et = 0; for (let m = 0; m < n; m++) { ep += epx[m] + epr[m]; et += ept[m]; }
    const total = ep + et, pair = (arr, m) => m === 0 ? arr[0] : (m === n / 2 ? arr[m] : arr[m] + arr[n - m]);
    const polM0 = ep > 0 ? (epx[0] + epr[0]) / ep : 0, torM0 = et > 0 ? ept[0] / et : 0;
    const polM8 = ep > 0 ? (pair(epx, 8) + pair(epr, 8)) / ep : 0, torM8 = et > 0 ? pair(ept, 8) / et : 0;
    let domPol = 0, domTor = 0, bestP = -1, bestT = -1;
    for (let m = 1; m < n / 2; m++) {
      if (pair(epx, m) + pair(epr, m) > bestP) { bestP = pair(epx, m) + pair(epr, m); domPol = m; }
      if (pair(ept, m) > bestT) { bestT = pair(ept, m); domTor = m; }
    }
    const axisymTor = torM0, axisymPol = polM0;
    const hasAxisymTor = axisymTor > 1e-4, hasAxisymPol = axisymPol > 1e-4;
    const result = {
      thetaDeg: sim.theta / RAD, meanAngleDeg: sim.theta / RAD, sample: F,
      E_pol: ep, E_tor: et, Etor_Epol: et / ep, toroidalFraction: et / total,
      pol_m0: polM0, tor_m0: torM0, pol_m8_pair: polM8, tor_m8_pair: torM8,
      m0_totalFraction: total > 0 ? (epx[0] + epr[0] + ept[0]) / total : 0,
      m8_totalFraction: total > 0 ? (pair(epx, 8) + pair(epr, 8) + pair(ept, 8)) / total : 0,
      dominantPolMode: domPol, dominantTorMode: domTor,
      dominantPolPairFraction: ep > 0 ? (pair(epx, domPol) + pair(epr, domPol)) / ep : 0,
      dominantTorPairFraction: et > 0 ? pair(ept, domTor) / et : 0,
      axisymToroidalFraction: axisymTor, axisymPoloidalFraction: axisymPol,
      nearRationalGlobalStreamlines: !!(hasAxisymTor && hasAxisymPol) ? null : false,
      verdict: (!hasAxisymTor || !hasAxisymPol)
        ? '否：m=0的环向/极向能量≈0，无轴对称环向通量面，近有理绕数的全局流线不存在候选'
        : 'm=0分量非零；是否近有理需进一步积分轴对称通量面求转数'
    };
    Object.defineProperty(result, 'm0Field', { enumerable: false, value: { Bx: m0x, BR: m0r, Bphi: m0p, nx: F.nx, nr: F.nr, xmin: -F.xlim, xmax: F.xlim, rmin: F.rmin, rmax: F.rmax } });
    const pm = new Float64Array(n / 2 + 1), tm = new Float64Array(n / 2 + 1);
    for (let m = 0; m <= n / 2; m++) { pm[m] = ep > 0 ? (pair(epx, m) + pair(epr, m)) / ep : 0; tm[m] = et > 0 ? pair(ept, m) / et : 0; }
    Object.defineProperty(result, 'modeEnergy', { enumerable: false, value: { pol: pm, tor: tm } });
    if (remember) lastFourier = result;
    return result;
  }
  function formatFourierReadout(f) {
    const pct = (v) => v < 1e-8 ? '≈0' : (v * 100).toFixed(4) + '%';
    return 'θ=' + f.thetaDeg.toFixed(1) + '° · 16×24×64 · soft30mm\n' +
      'E环/E极 = ' + f.Etor_Epol.toFixed(5) + ' → 环向占 |B|² 能 ' + pct(f.toroidalFraction) + '\n' +
      'm=0：极向 ' + pct(f.pol_m0) + '，环向 ' + pct(f.tor_m0) + '\n' +
      'm=±8：极向 ' + pct(f.pol_m8_pair) + '，环向 ' + pct(f.tor_m8_pair) + '\n' +
      '主极向 m=±' + f.dominantPolMode + '：' + pct(f.dominantPolPairFraction) + '；主环向 m=±' + f.dominantTorMode + '：' + pct(f.dominantTorPairFraction) + '\n' +
      '判定：' + f.verdict;
  }
  let lastPoincare = null, lastFourierAutoSig = '', lastFourierAutoAt = -1e9;
  function fourierAutoSignature() {
    return [params.statorCount, params.rotorCount, params.pattern, params.pairPhasesDeg.join(','), params.br, params.gapMm, sim.theta.toFixed(4)].join('|');
  }
  function sampleM0Poloidal(field, x, r) {
    const fx = (x - field.xmin) / (field.xmax - field.xmin) * (field.nx - 1), fr = (r - field.rmin) / (field.rmax - field.rmin) * (field.nr - 1);
    if (fx < 0 || fx > field.nx - 1 || fr < 0 || fr > field.nr - 1) return null;
    const i = Math.max(0, Math.min(field.nx - 2, Math.floor(fx))), j = Math.max(0, Math.min(field.nr - 2, Math.floor(fr)));
    const a = fx - i, b = fr - j, k = (ii, jj, arr) => arr[ii * field.nr + jj];
    const bil = (arr) => (1 - a) * (1 - b) * k(i, j, arr) + a * (1 - b) * k(i + 1, j, arr) + (1 - a) * b * k(i, j + 1, arr) + a * b * k(i + 1, j + 1, arr);
    return [bil(field.Bx), bil(field.BR), bil(field.Bphi)];
  }
  function m0Direction(field, x, r, dir) {
    const b = sampleM0Poloidal(field, x, r); if (!b) return null;
    const m = Math.hypot(b[0], b[1]); if (!(m > 1e-24)) return null;
    return [dir * b[0] / m, dir * b[1] / m];
  }
  function traceM0Poloidal(field, sx, sr, dir) {
    const h = 0.024, maxSteps = 260, pts = [[sx, sr]]; let x = sx, r = sr, closed = false, why = 'maxsteps';
    for (let step = 0; step < maxSteps; step++) {
      const k1 = m0Direction(field, x, r, dir); if (!k1) { why = 'zero'; break; }
      const k2 = m0Direction(field, x + .5 * h * k1[0], r + .5 * h * k1[1], dir); if (!k2) break;
      const k3 = m0Direction(field, x + .5 * h * k2[0], r + .5 * h * k2[1], dir); if (!k3) break;
      const k4 = m0Direction(field, x + h * k3[0], r + h * k3[1], dir); if (!k4) break;
      x += h / 6 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]); r += h / 6 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
      pts.push([x, r]);
      if (x < field.xmin || x > field.xmax || r < field.rmin || r > field.rmax) { why = 'boundary'; break; }
      if (step > 12 && Math.hypot(x - sx, r - sr) < h * 1.35) { closed = true; why = 'closed'; break; }
    }
    return { pts, closed, why };
  }
  function nearestLowOrderRational(iota, maxDen = 12, tol = 1e-3) {
    const a = Math.abs(iota); if (!(a > 1e-10)) return { near: false, label: '0', p: 0, q: 1, distance: a };
    let best = { near: false, label: '', p: 0, q: 1, distance: Infinity };
    for (let q = 1; q <= maxDen; q++) for (let p = 1; p <= Math.ceil(a * q) + 1; p++) {
      const d = Math.abs(a - p / q); if (d < best.distance) best = { near: d < tol, label: p + '/' + q, p, q, distance: d };
    }
    return best;
  }
  // Explicit low-order rational surfaces requested for the grid audit (turn / poloidal turn).
  const M0_RATIONAL_TARGETS = [['1/12', 1 / 12], ['1/8', 1 / 8], ['1/6', 1 / 6], ['1/5', 1 / 5], ['1/4', 1 / 4], ['1/3', 1 / 3], ['2/5', 2 / 5], ['1/2', 1 / 2]];
  function polygonAbsArea(pts) {
    let s = 0;
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a[0] * b[1] - b[0] * a[1]; }
    return Math.abs(s) / 2;
  }
  function m0RationalTargetAudit(flux) {
    const cs = (flux && flux.contours) || [];
    const out = M0_RATIONAL_TARGETS.map(([label, value]) => {
      let distance = Infinity, nearestFluxId = null, nearestIota = null;
      for (const c of cs) {
        if (!c.closed || !Number.isFinite(c.iota)) continue;
        const d = Math.abs(c.iota - value);
        if (d < distance) { distance = d; nearestFluxId = c.fluxId; nearestIota = c.iota; }
      }
      const rangeContains = cs.length > 0 && Number.isFinite(flux.iotaMin) && Number.isFinite(flux.iotaMax) && flux.iotaMin <= value && value <= flux.iotaMax;
      return { label, value, distance, nearestFluxId, nearestIota, rangeContains, near: distance <= 1e-3 };
    });
    return { targets: out, rangeContains: out.filter((x) => x.rangeContains).map((x) => x.label), near: out.filter((x) => x.near).map((x) => x.label) };
  }
  function fluxContoursAt(field, psi, level) {
    const nx = field.nx, nr = field.nr, xs = (i) => field.xmin + (field.xmax - field.xmin) * i / (nx - 1), rs = (j) => field.rmin + (field.rmax - field.rmin) * j / (nr - 1);
    const points = new Map(), adj = new Map();
    const crossing = (ia, ja, ib, jb, key) => {
      const va = psi[ia * nr + ja], vb = psi[ib * nr + jb];
      if ((va >= level) === (vb >= level)) return null;
      if (!points.has(key)) {
        let t = (level - va) / (vb - va); if (!isFinite(t)) t = 0.5; t = Math.max(0, Math.min(1, t));
        points.set(key, [xs(ia) + (xs(ib) - xs(ia)) * t, rs(ja) + (rs(jb) - rs(ja)) * t]); adj.set(key, []);
      }
      return key;
    };
    for (let i = 0; i < nx - 1; i++) for (let j = 0; j < nr - 1; j++) {
      const edges = [
        [i, j, i + 1, j, 'h' + i + ',' + j], [i + 1, j, i + 1, j + 1, 'v' + (i + 1) + ',' + j], [i + 1, j + 1, i, j, 'd' + i + ',' + j],
        [i, j, i + 1, j + 1, 'd' + i + ',' + j], [i + 1, j + 1, i, j + 1, 'h' + i + ',' + (j + 1)], [i, j + 1, i, j, 'v' + i + ',' + j]
      ];
      for (let tri = 0; tri < 2; tri++) {
        const ks = [];
        for (let e = tri * 3; e < tri * 3 + 3; e++) { const ed = edges[e], k = crossing(ed[0], ed[1], ed[2], ed[3], ed[4]); if (k) ks.push(k); }
        if (ks.length === 2) { adj.get(ks[0]).push(ks[1]); adj.get(ks[1]).push(ks[0]); }
      }
    }
    const visited = new Set(), out = [];
    for (const start of adj.keys()) {
      if (visited.has(start)) continue;
      const comp = [], stack = [start]; visited.add(start);
      while (stack.length) { const k = stack.pop(); comp.push(k); for (const n of adj.get(k)) if (!visited.has(n)) { visited.add(n); stack.push(n); } }
      if (!comp.every((k) => adj.get(k).length === 2)) continue;
      const ordered = []; let prev = null, cur = start;
      while (ordered.length <= comp.length) {
        ordered.push(points.get(cur)); const ns = adj.get(cur); const next = ns[0] === prev ? ns[1] : ns[0]; prev = cur; cur = next; if (cur === start) break;
      }
      if (ordered.length >= 4 && cur === start) out.push({ pts: ordered, closed: true, level });
    }
    return out;
  }
  function fluxContourIota(field, pts) {
    let turn = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], mx = (a[0] + b[0]) / 2, mr = (a[1] + b[1]) / 2, B = sampleM0Poloidal(field, mx, mr);
      if (!B) continue; const bp = Math.hypot(B[0], B[1]); if (!(bp > 1e-18)) continue;
      turn += B[2] / (mr * bp) * Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    return turn / TAU;
  }
  function computeM0FluxTopology(field, levelCount = 19) {
    const nx = field.nx, nr = field.nr, dx = (field.xmax - field.xmin) / (nx - 1), dr = (field.rmax - field.rmin) / (nr - 1), psi = new Float64Array(nx * nr);
    for (let i = 1; i < nx; i++) psi[i * nr] = psi[(i - 1) * nr] - 0.5 * (field.BR[(i - 1) * nr] + field.BR[i * nr]) * dx;
    for (let j = 1; j < nr; j++) {
      const r0 = field.rmin + dr * (j - 1), r1 = field.rmin + dr * j;
      for (let i = 0; i < nx; i++) psi[i * nr + j] = psi[i * nr + j - 1] + 0.5 * (r0 * field.Bx[i * nr + j - 1] + r1 * field.Bx[i * nr + j]) * dr;
    }
    let pmin = Infinity, pmax = -Infinity, fluxExtrema = 0;
    for (let i = 1; i < nx - 1; i++) for (let j = 1; j < nr - 1; j++) {
      const v = psi[i * nr + j]; if (!(Math.abs(v) > 0) && !(v === 0)) continue; if (v < pmin) pmin = v; if (v > pmax) pmax = v;
      let isMin = true, isMax = true;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { if (!di && !dj) continue; const w = psi[(i + di) * nr + j + dj]; if (w < v) isMin = false; if (w > v) isMax = false; }
      if (isMin || isMax) fluxExtrema++;
    }
    const closed = []; let best = { near: false, label: '—', distance: Infinity, p: 0, q: 1 };
    if (pmax > pmin && levelCount > 0) for (let k = 1; k <= levelCount; k++) {
      // tiny irrational offset avoids contour levels landing exactly on a grid node
      const level = pmin + (pmax - pmin) * (k + 0.371) / (levelCount + 0.742) + (pmax - pmin) * 1e-9 * (k - 0.37);
      for (const c of fluxContoursAt(field, psi, level)) {
        const signed = fluxContourIota(field, c.pts), iota = Math.abs(signed), near = nearestLowOrderRational(iota);
        const gm = polygonMetrics(c.pts);
        c.iota = iota; c.iotaSigned = signed; c.nearRational = near.near; c.rational = near.label; c.rationalDistance = near.distance; c.closed = true; c.areaR2 = Math.abs(gm.signedArea); c.cxX = gm.cx; c.cxR = gm.cy; closed.push(c);
        if (near.distance < best.distance) best = { near: near.near, label: near.label, distance: near.distance, p: near.p, q: near.q };
      }
    }
    // Stable flux-surface numbering for overlays/history: innermost (smallest enclosed R–x area) → outermost.
    // Iota is computed only for these closed ψ contours; open field lines never receive an iota.
    closed.sort((a, b) => a.areaR2 - b.areaR2);
    closed.forEach((c, i) => { c.fluxId = i + 1; c.fluxLabel = 'F' + c.fluxId; });
    const iotas = closed.map((c) => c.iota), sortedIotas = iotas.slice().sort((a, b) => a - b);
    const iotaMedian = sortedIotas.length ? (sortedIotas[Math.floor((sortedIotas.length - 1) / 2)] + sortedIotas[Math.floor(sortedIotas.length / 2)]) / 2 : null;
    const iotaMean = iotas.length ? iotas.reduce((s, v) => s + v, 0) / iotas.length : null;
    return { psi, pmin, pmax, fluxExtrema, closedContours: closed.length, contours: closed, fluxIds: closed.map((c) => c.fluxId), iota: closed.length ? closed[0].iota : null, iotaMedian, iotaMean, iotaMin: iotas.length ? Math.min(...iotas) : null, iotaMax: iotas.length ? Math.max(...iotas) : null, bestRational: best, nearRational: closed.some((c) => c.nearRational), rationalAudit: m0RationalTargetAudit({ contours: closed, iotaMin: iotas.length ? Math.min(...iotas) : null, iotaMax: iotas.length ? Math.max(...iotas) : null }) };
  }
  function computeM0Poincare(field) {
    const F = FOURIER_SAMPLE, seeds = [];
    let maxPol = 0, maxTor = 0;
    for (let k = 0; k < field.Bx.length; k++) {
      const p = Math.hypot(field.Bx[k], field.BR[k]); if (p > maxPol) maxPol = p; const t = Math.abs(field.Bphi[k]); if (t > maxTor) maxTor = t;
    }
    for (const xx of [-.65, -.32, 0, .32, .65]) for (const rr of [.30, .50, .70, .90, 1.10, 1.30, 1.55]) seeds.push([xx, rr]);
    const significant = maxPol > 1e-9, lines = []; let closedSeedHits = 0, boundaryStops = 0, maxStops = 0;
    if (significant) {
      for (const [sx, sr] of seeds) for (const dir of [1, -1]) {
        const tr = traceM0Poloidal(field, sx, sr, dir); lines.push({ pts: tr.pts, closed: tr.closed, dir, seed: [sx, sr] });
        if (tr.closed) closedSeedHits++; else if (tr.why === 'boundary') boundaryStops++; else maxStops++;
      }
    }
    const flux = significant ? computeM0FluxTopology(field) : { closedContours: 0, contours: [], fluxExtrema: 0, fluxIds: [], bestRational: { near: false, label: '—', distance: Infinity }, nearRational: false, iota: null, iotaMedian: null, iotaMean: null, iotaMin: null, iotaMax: null, rationalAudit: m0RationalTargetAudit(null) };
    return { significant, maxPol_T: maxPol, maxTor_T: maxTor, toroidalRatio: maxPol > 0 ? maxTor / maxPol : 0, seeds: seeds.length, seedPoints: seeds, traced: lines.length, closedLoops: flux.closedContours, closedSeedHits, boundaryStops, maxStops, lines, flux };
  }
  function drawPoincare(f, p) {
    const cv = ui.poincareCanvas; if (!cv) return;
    const ctx = cv.getContext('2d'), W = cv.width, H = cv.height, F = FOURIER_SAMPLE;
    const x0 = 54, y0 = 18, ww = W - x0 - 18, hh = H - y0 - 38;
    const px = (r) => x0 + (r - F.rmin) / (F.rmax - F.rmin) * ww;
    // v3.7 bugfix: Fourier sample exposes ±xlim (it has no xmin/xmax fields); using F.xmax made every py() NaN and the old canvas blank.
    const py = (x) => y0 + (F.xlim - x) / (2 * F.xlim) * hh;
    ctx.clearRect(0, 0, W, H); ctx.fillStyle = '#061123'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(92,137,198,.22)'; ctx.lineWidth = 1;
    for (const r of [.25, .5, .75, 1, 1.25, 1.5]) { ctx.beginPath(); ctx.moveTo(px(r), y0); ctx.lineTo(px(r), y0 + hh); ctx.stroke(); }
    for (const x of [-.5, 0, .5]) { ctx.beginPath(); ctx.moveTo(x0, py(x)); ctx.lineTo(x0 + ww, py(x)); ctx.stroke(); }
    ctx.fillStyle = '#7ea1cc'; ctx.font = '14px "Microsoft YaHei", sans-serif'; ctx.textAlign = 'right'; ctx.fillText('m=0 轴平均 · 极向流线', W - 17, H - 11);
    ctx.textAlign = 'left'; ctx.fillText('R →', x0, H - 11);
    ctx.save(); ctx.translate(15, y0 + 22); ctx.rotate(-Math.PI / 2); ctx.fillText('x 轴', 0, 0); ctx.restore();
    if (!p.significant) {
      ctx.textAlign = 'center'; ctx.fillStyle = '#a8c9ef'; ctx.font = '22px "Microsoft YaHei", sans-serif';
      ctx.fillText('m=0 极向场 ≈ 0', W / 2, H / 2 - 8);
      ctx.fillStyle = '#7e9dbf'; ctx.font = '16px "Microsoft YaHei", sans-serif';
      ctx.fillText('轴平均场没有可追踪的磁通面 → 无 Poincaré 回归', W / 2, H / 2 + 23);
      if (ui.poincareReadout) ui.poincareReadout.textContent = 'm=0 Poincaré：极向场数值≈0（maxPol=' + p.maxPol_T.toExponential(1) + ' T）→ 无轴对称通量面、无闭合流线。';
      return;
    }
    for (const c of (p.flux && p.flux.contours) || []) {
      if (c.pts.length < 4) continue;
      ctx.beginPath(); ctx.moveTo(px(c.pts[0][1]), py(c.pts[0][0]));
      for (let i = 1; i < c.pts.length; i++) ctx.lineTo(px(c.pts[i][1]), py(c.pts[i][0]));
      ctx.closePath(); ctx.strokeStyle = c.nearRational ? 'rgba(255,236,132,.98)' : 'rgba(255,206,100,.9)'; ctx.lineWidth = c.nearRational ? 2.2 : 1.65; ctx.stroke();
    }
    for (const line of p.lines) {
      if (line.pts.length < 2) continue;
      ctx.beginPath(); ctx.moveTo(px(line.pts[0][1]), py(line.pts[0][0]));
      for (let i = 1; i < line.pts.length; i++) ctx.lineTo(px(line.pts[i][1]), py(line.pts[i][0]));
      ctx.strokeStyle = line.dir > 0 ? 'rgba(83,213,255,.55)' : 'rgba(255,160,110,.42)';
      ctx.lineWidth = 1.15; ctx.stroke();
    }
    ctx.fillStyle = 'rgba(250,247,210,.82)';
    for (const [sx, sr] of p.seedPoints) { ctx.beginPath(); ctx.arc(px(sr), py(sx), 1.25, 0, TAU); ctx.fill(); }
    // v3.7: stable flux-surface badges F1..Fn for closed ψ contours (inner → outer by enclosed area).
    ctx.save(); ctx.font = '700 10px "Microsoft YaHei", sans-serif'; ctx.textBaseline = 'middle';
    for (const c of (p.flux && p.flux.contours) || []) {
      if (!c.closed || !Number.isFinite(c.fluxId) || c.pts.length < 4) continue;
      const tip = c.pts.reduce((a, b) => b[1] > a[1] ? b : a), label = c.fluxLabel || ('F' + c.fluxId), tw = ctx.measureText(label).width;
      let lx = Math.min(W - tw - 18, Math.max(x0 + 2, px(tip[1]) + 5)), ly = py(tip[0]);
      ctx.fillStyle = 'rgba(5,15,31,.88)'; ctx.fillRect(lx - 3, ly - 7, tw + 6, 14);
      ctx.strokeStyle = c.nearRational ? '#fff29a' : 'rgba(255,206,100,.8)'; ctx.lineWidth = 1; ctx.strokeRect(lx - 3.5, ly - 7.5, tw + 7, 15);
      ctx.fillStyle = c.nearRational ? '#fff7b5' : '#ffdc99'; ctx.textAlign = 'left'; ctx.fillText(label, lx, ly + .5);
    }
    ctx.restore();
    ctx.textAlign = 'left'; ctx.fillStyle = '#8bb7e8'; ctx.font = '14px "Microsoft YaHei", sans-serif';
    ctx.fillText('青/橙：±B种子流线 · 金：ψ闭合等值线（实线可积分ι）', 64, H - 12);
    if (ui.poincareReadout) {
      let t = 'm=0 Poincaré：' + p.traced + '条种子流线；ψ等值线19档 → 闭合通量面 ' + p.closedLoops + '（ψ局部极值点 ' + p.flux.fluxExtrema + '）；max|Bφ0|/max|Bpol0|=' + p.toroidalRatio.toExponential(2);
      if (p.flux.closedContours) t += '；ι范围 ' + Math.min(...p.flux.contours.map((c) => c.iota)).toExponential(4) + '–' + Math.max(...p.flux.contours.map((c) => c.iota)).toExponential(4) + '，最近有理 ' + p.flux.bestRational.label + '（Δ=' + p.flux.bestRational.distance.toExponential(2) + '，q≤12，tol1e-3）' + (p.flux.nearRational ? ' ✓近有理' : '') + '；通量面编号 ' + p.flux.contours.map((c) => c.fluxLabel).join(' ') + '（由内到外按面积）';
      else t += ' → 无闭合 m=0 通量面，Poincaré 映射退化';
      ui.poincareReadout.textContent = t;
    }
  }
  function runFourierReadout(trigger = 'manual') {
    const tStart = performance.now(), f = computeFourierDecomposition();
    lastPoincare = computeM0Poincare(f.m0Field);
    if (lastPoincare.significant && lastPoincare.closedLoops > 0) {
      const cs = lastPoincare.flux.contours, iotas = cs.map((c) => c.iota), b = lastPoincare.flux.bestRational;
      f.nearRationalGlobalStreamlines = lastPoincare.flux.nearRational;
      f.verdict = 'm=0极向ψ闭合等值线 ' + cs.length + ' 条 → 有闭合通量面；ι=' + Math.min(...iotas).toExponential(3) + '–' + Math.max(...iotas).toExponential(3) + '，最近低阶有理 ' + b.label + ' Δ=' + b.distance.toExponential(2) + (lastPoincare.flux.nearRational ? ' ✓近有理' : '（否，偏离p/q q≤12）') + '；Bφ0极小→环向推进很弱';
    } else if (!lastPoincare.significant) {
      f.nearRationalGlobalStreamlines = false; f.verdict = '否：m=0场数值≈0，无轴对称通量面，转数未定义';
    } else {
      f.nearRationalGlobalStreamlines = false; f.verdict = '否：m=0极向ψ 19档等值线未检出闭合通量面；转数/近有理均无定义';
    }
    if (ui.fourierReadout) ui.fourierReadout.textContent = formatFourierReadout(f);
    drawPoincare(f, lastPoincare);
    fourierRunSeq++;
    const hflux = lastPoincare.flux || {}, haudit = hflux.rationalAudit || m0RationalTargetAudit(hflux);
    const hTarget = (label) => haudit.targets.find((t) => t.label === label) || { distance: null, near: false, rangeContains: false, nearestFluxId: null };
    fourierAutoHistory.push({
      seq: fourierRunSeq, timeIso: new Date().toISOString(), perfMs: +(performance.now() - tStart).toFixed(1), simTime_s: +sim.t.toFixed(4), thetaDeg: f.thetaDeg, trigger,
      Etor_Epol: f.Etor_Epol, toroidalFraction: f.toroidalFraction, pol_m0: f.pol_m0, tor_m0: f.tor_m0, pol_m8_pair: f.pol_m8_pair, tor_m8_pair: f.tor_m8_pair,
      dominantPolMode: f.dominantPolMode, dominantTorMode: f.dominantTorMode, m0_significant: lastPoincare.significant, m0_closedLoops: lastPoincare.closedLoops, nearRationalGlobalStreamlines: f.nearRationalGlobalStreamlines,
      gap_mm: params.gapMm, phaseSignature: params.pairPhasesDeg.map((v) => Number(v).toFixed(3)).join(';'),
      m0_fluxExtrema: hflux.fluxExtrema ?? null, m0_fluxIds: (hflux.fluxIds || []).join(';'),
      m0_iota_first: hflux.closedContours ? hflux.iota : null, m0_iotaMedian: hflux.closedContours ? hflux.iotaMedian : null,
      m0_iotaMin: hflux.closedContours ? hflux.iotaMin : null, m0_iotaMax: hflux.closedContours ? hflux.iotaMax : null,
      m0_bestRational: hflux.closedContours ? hflux.bestRational.label : '', m0_bestRationalDistance: hflux.closedContours ? hflux.bestRational.distance : null,
      m0_rangeContains1_12: hTarget('1/12').rangeContains, m0_rangeContains1_8: hTarget('1/8').rangeContains,
      m0_near1_12: hTarget('1/12').near, m0_near1_8: hTarget('1/8').near
    });
    if (fourierAutoHistory.length > 600) fourierAutoHistory.shift();
    lastFourierAutoSig = fourierAutoSignature(); lastFourierAutoAt = performance.now();
    return f;
  }
  function autoUpdateFourier(now) {
    if (!ui.analysisNotes || !ui.analysisNotes.open) return;
    if (now - lastFourierAutoAt < 900) return;
    const sig = fourierAutoSignature(); if (sig === lastFourierAutoSig) return;
    runFourierReadout('auto');
  }
  // v3.7: full θ×Δx×phase grid. The old 4×4×3=48-state shortcut is deliberately replaced.
  const M0_GRID_THETAS = Array.from({ length: 19 }, (_, i) => i * 10); // 0..180 deg, 10 deg step
  const M0_GRID_GAPS = [10, 18, 28, 40, 55, 70, 90, 110, 130, 145, 160];
  const M0_PHASE_CASES = [
    { name: 'all180', label: '全180°', phases: new Array(8).fill(180) },
    { name: 'egg', label: '金色蛋相位', phases: EGG_GOLDEN.phasesDeg.slice() },
    { name: 'half-egg', label: '半插值蛋相位', phases: EGG_GOLDEN.phasesDeg.map((v) => 180 + 0.5 * (v - 180)) }
  ];
  function emptyM0FluxForGrid() { return { closedContours: 0, fluxExtrema: 0, nearRational: false, bestRational: { label: '—', distance: Infinity }, iota: null, iotaMedian: null, iotaMean: null, iotaMin: null, iotaMax: null, contours: [], fluxIds: [], rationalAudit: m0RationalTargetAudit(null) }; }
  // v3.8: cross-cell correspondence of closed-flux contours by normalized centroid + log-area.
  // Local F labels are sorted by area inside each state; persistent T labels are propagated across the grid.
  function matchFluxContours(prev, next, threshold = 0.42) {
    const pairs = [];
    for (let i = 0; i < prev.length; i++) for (let j = 0; j < next.length; j++) {
      const a = prev[i], b = next[j]; if (!(a.area > 1e-14) || !(b.area > 1e-14)) continue;
      const dpos = Math.hypot((a.cx - b.cx) / 1.70, (a.cr - b.cr) / 1.46), darea = Math.abs(Math.log(b.area / a.area));
      pairs.push({ i, j, cost: dpos + 0.12 * darea, dpos, darea });
    }
    pairs.sort((a, b) => a.cost - b.cost);
    const usedPrev = new Set(), usedNext = new Set(), fromPrev = new Array(next.length).fill(-1), toNext = new Array(prev.length).fill(-1);
    for (const p of pairs) { if (p.cost > threshold) continue; if (usedPrev.has(p.i) || usedNext.has(p.j)) continue; usedPrev.add(p.i); usedNext.add(p.j); fromPrev[p.j] = p.i; toNext[p.i] = p.j; }
    let maxCost = 0; for (let j = 0; j < next.length; j++) { const i = fromPrev[j]; if (i >= 0) { const a = prev[i], b = next[j]; maxCost = Math.max(maxCost, Math.hypot((a.cx - b.cx) / 1.70, (a.cr - b.cr) / 1.46) + 0.12 * Math.abs(Math.log(b.area / a.area))); } }
    return { fromPrev, toNext, maxCost };
  }
  function annotateFluxTracks(rows, phaseNames) {
    let nextTrackId = 1, instances = 0, matches = 0, newTracks = 0, maxMatchedCost = 0, missedOnSameCount = 0, edgesWithMatching = 0;
    const perPhase = {};
    for (const phase of phaseNames) {
      const rr = rows.filter((r) => r.phase === phase), thetas = [...new Set(rr.map((r) => r.thetaDeg))].sort((a, b) => a - b);
      let prevThetaGap = new Map(), phaseMatches = 0, phaseNew = 0, phaseInstances = 0;
      for (const th of thetas) {
        const line = rr.filter((r) => r.thetaDeg === th).sort((a, b) => a.gapMm - b.gapMm);
        let prev = null;
        for (const row of line) {
          if (!row.contours) row.contours = [];
          let primary = null;
          if (prev && prev.closedContours > 0) primary = prev;
          else if (prevThetaGap.has(row.gapMm) && prevThetaGap.get(row.gapMm).closedContours > 0) primary = prevThetaGap.get(row.gapMm);
          if (primary) { const mm = matchFluxContours(primary.contours, row.contours, primary.closedContours === row.closedContours ? 1.2 : 0.42); edgesWithMatching++; maxMatchedCost = Math.max(maxMatchedCost, mm.maxCost); let hit = 0; const ids = row.contours.map((_, j) => { const pi = mm.fromPrev[j]; if (pi >= 0) { hit++; matches++; phaseMatches++; return primary.fluxTrackIds[pi]; } newTracks++; phaseNew++; return 'T' + nextTrackId++; }); row.fluxTrackIds = ids; if (row.closedContours === primary.closedContours && hit !== row.closedContours) missedOnSameCount++; } else { row.fluxTrackIds = row.contours.map(() => { newTracks++; phaseNew++; return 'T' + nextTrackId++; }); }
          row.fluxTrackMap = row.fluxTrackIds.map((id, i) => 'F' + (i + 1) + '=' + id).join('|');
          instances += row.fluxTrackIds.length; phaseInstances += row.fluxTrackIds.length;
          prev = row; prevThetaGap.set(row.gapMm, row);
        }
      }
      perPhase[phase] = { instances: phaseInstances, matches: phaseMatches, newTracks: phaseNew };
    }
    return { nextTrackId, instances, matches, newTracks, maxMatchedCost, missedOnSameCount, identitySwapEdges: missedOnSameCount, edgesWithMatching, perPhase, threshold: '0.42; 1.2 when contour counts equal', description: 'T IDs propagated row-major over θ then Δx by normalized centroid + 0.12*|log(area ratio)|; unmatched contour gets new T.' };
  }
  let lastM0Grid = null, lastM0Boundary = null;
  function scanM0FluxStates() {
    const savedTheta = sim.theta, savedUmin = physics.Umin, t0 = performance.now();
    const thetas = M0_GRID_THETAS, gaps = M0_GRID_GAPS, phaseCases = M0_PHASE_CASES, rows = [];
    try {
      for (const pc of phaseCases) for (const gmm of gaps) {
        const test = Object.assign({}, params, { statorCount: 8, rotorCount: 8, pattern: 'alt-radial', globalPhaseDeg: 180, pairPhasesDeg: pc.phases.slice(), gapMm: gmm, phaseDeg: 22.5, br: 1.3 });
        physics.configure(test, true);
        for (const th of thetas) {
          sim.theta = th * RAD;
          const f = computeFourierDecomposition(false);
          let maxPol = 0; for (let k = 0; k < f.m0Field.Bx.length; k++) { const p = Math.hypot(f.m0Field.Bx[k], f.m0Field.BR[k]); if (p > maxPol) maxPol = p; }
          const ft = maxPol > 1e-9 ? computeM0FluxTopology(f.m0Field) : emptyM0FluxForGrid();
          const audit = ft.rationalAudit || m0RationalTargetAudit(ft), ta = (label) => audit.targets.find((x) => x.label === label) || { rangeContains: false, near: false, distance: Infinity };
          const t12 = ta('1/12'), t8 = ta('1/8');
          rows.push({ phase: pc.name, gapMm: gmm, thetaDeg: th, pol_m0: f.pol_m0, tor_m0: f.tor_m0, closedContours: ft.closedContours, fluxExtrema: ft.fluxExtrema, nearRational: ft.nearRational, bestRational: ft.bestRational.label, rationalDistance: ft.bestRational.distance, iota: ft.iota, iotaMedian: ft.iotaMedian, iotaMean: ft.iotaMean, iotaMin: ft.iotaMin, iotaMax: ft.iotaMax, iotaValues: (ft.contours || []).filter((c) => c.closed).map((c) => c.iota), contours: (ft.contours || []).map((c) => ({ fluxId: c.fluxId, area: c.areaR2, cx: c.cxX, cr: c.cxR, iota: c.iota })), fluxIds: (ft.fluxIds || []).join(';'), rangeContains1_12: t12.rangeContains, rangeContains1_8: t8.rangeContains, near1_12: t12.near, near1_8: t8.near, distance1_12: t12.distance, distance1_8: t8.distance, rationalHits: audit.rangeContains.join(';') });
        }
      }
    } finally {
      sim.theta = savedTheta; physics.configure(params); physics.Umin = savedUmin; physics.prepareField(savedTheta);
    }
    const closed = rows.filter((r) => r.closedContours > 0), near = rows.filter((r) => r.nearRational);
    const iotas = closed.flatMap((r) => [r.iotaMin, r.iotaMax]).filter((v) => Number.isFinite(v));
    const meds = closed.map((r) => r.iotaMedian).filter(Number.isFinite);
    const closedByPhase = {}, perPhase = {};
    for (const pc of phaseCases) { const pr = rows.filter((r) => r.phase === pc.name), cr = pr.filter((r) => r.closedContours > 0); closedByPhase[pc.name] = cr.length; perPhase[pc.name] = { cells: pr.length, closedCells: cr.length, iotaMedianMin: cr.length ? Math.min(...cr.map((r) => r.iotaMedian)) : null, iotaMedianMax: cr.length ? Math.max(...cr.map((r) => r.iotaMedian)) : null }; }
    const targetLabels = M0_RATIONAL_TARGETS.map((x) => x[0]);
    const targetAudit = targetLabels.map((label) => {
      const numeric = M0_RATIONAL_TARGETS.find((x) => x[0] === label)[1];
      const rangeRows = closed.filter((r) => r.closedContours > 0 && Number.isFinite(r.iotaMin) && Number.isFinite(r.iotaMax) && r.iotaMin <= numeric && numeric <= r.iotaMax);
      const nearRows = closed.filter((r) => (r.iotaValues || []).some((v) => Math.abs(v - numeric) <= 1e-3));
      const allIotas = closed.flatMap((r) => r.iotaValues || []).filter(Number.isFinite);
      const minDistance = allIotas.length ? Math.min(...allIotas.map((v) => Math.abs(v - numeric))) : null;
      return { label, value: numeric, rangeHitCells: rangeRows.length, nearCells: nearRows.length, minDistance, rangeHit: rangeRows.length > 0, near: nearRows.length > 0 };
    });
    const minRationalDistance = closed.length ? Math.min(...closed.map((r) => r.rationalDistance).filter(Number.isFinite)) : null;
    const result = { states: rows.length, axes: { thetaDeg: thetas, gapMm: gaps, phases: phaseCases.map((p) => p.name), thetaStepDeg: 10, gapsN: gaps.length, thetaN: thetas.length }, closedCount: closed.length, nearRationalCount: near.length, closedByPhase, perPhase, targetAudit, iotaMin: iotas.length ? Math.min(...iotas) : null, iotaMax: iotas.length ? Math.max(...iotas) : null, iotaMedianMin: meds.length ? Math.min(...meds) : null, iotaMedianMax: meds.length ? Math.max(...meds) : null, minRationalDistance, closed, near, rows, elapsedMs: +(performance.now() - t0).toFixed(1), heatmapPhase: (ui && ui.m0HeatmapPhase && ui.m0HeatmapPhase.value) || 'egg' };
    result.tracking = annotateFluxTracks(result.rows, ['egg', 'half-egg']);
    lastM0Grid = result; lastM0Boundary = null;
    if (ui && ui.m0HeatmapCanvas) drawM0Heatmap(result, result.heatmapPhase);
    return result;
  }
  function m0GridCsv(r) {
    const rows = [['phase', 'gap_mm', 'theta_deg', 'closed_contours', 'flux_extrema', 'near_rational_1e_3', 'best_rational', 'best_rational_distance', 'iota_first', 'iota_median', 'iota_mean', 'iota_min', 'iota_max', 'range_contains_1_12', 'range_contains_1_8', 'near_1_12', 'near_1_8', 'distance_1_12', 'distance_1_8', 'rational_range_hits', 'flux_ids', 'flux_track_ids', 'flux_track_map']];
    for (const x of r.rows) rows.push([x.phase, x.gapMm, x.thetaDeg, x.closedContours, x.fluxExtrema, x.nearRational, x.bestRational, x.rationalDistance, x.iota == null ? '' : x.iota.toExponential(10), x.iotaMedian == null ? '' : x.iotaMedian.toExponential(10), x.iotaMean == null ? '' : x.iotaMean.toExponential(10), x.iotaMin == null ? '' : x.iotaMin.toExponential(10), x.iotaMax == null ? '' : x.iotaMax.toExponential(10), x.rangeContains1_12, x.rangeContains1_8, x.near1_12, x.near1_8, x.distance1_12 == null ? '' : x.distance1_12.toExponential(10), x.distance1_8 == null ? '' : x.distance1_8.toExponential(10), x.rationalHits, x.fluxIds, (x.fluxTrackIds || []).join(';'), x.fluxTrackMap || '']);
    return csvTable(rows);
  }
  function drawM0Heatmap(r, phase = 'egg') {
    const cv = ui && ui.m0HeatmapCanvas; if (!cv || !r) return;
    const ctx = cv.getContext('2d'), W = cv.width, H = cv.height, gaps = r.axes.gapMm, thetas = r.axes.thetaDeg, cols = gaps.length, nrows = thetas.length;
    const x0 = 58, y0 = 48, pw = 610, ph = 260, cellW = pw / cols, cellH = ph / nrows, cbarX = x0 + pw + 24;
    ctx.clearRect(0, 0, W, H); ctx.fillStyle = '#061123'; ctx.fillRect(0, 0, W, H);
    const rows = r.rows.filter((x) => x.phase === phase), cellAt = new Map(rows.map((x) => [x.gapMm + '|' + x.thetaDeg, x]));
    const vals = rows.filter((x) => x.closedContours > 0 && x.iotaMedian > 0).map((x) => Math.log10(x.iotaMedian));
    const lo = vals.length ? Math.min(...vals) : -8, hi = vals.length ? Math.max(...vals) : -5;
    const mapColor = (t) => { const stops = [[7,20,48], [13,73,125], [24,153,181], [72,211,157], [235,221,102]]; t = Math.max(0, Math.min(1, t)); const f = t * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(f)), q = f - i, a = stops[i], b = stops[i + 1]; return 'rgb(' + a.map((v, k) => Math.round(v + (b[k] - v) * q)).join(',') + ')'; };
    for (let ri = 0; ri < nrows; ri++) for (let ci = 0; ci < cols; ci++) {
      const th = thetas[ri], g = gaps[ci], cell = cellAt.get(g + '|' + th), x = x0 + ci * cellW, y = y0 + (nrows - 1 - ri) * cellH;
      if (!cell || !(cell.closedContours > 0) || !(cell.iotaMedian > 0)) { ctx.fillStyle = '#14263d'; ctx.fillRect(x + 1, y + 1, cellW - 2, cellH - 2); ctx.strokeStyle = 'rgba(148,184,224,.18)'; ctx.beginPath(); ctx.moveTo(x + 5, y + cellH - 4); ctx.lineTo(x + cellW - 5, y + 5); ctx.stroke(); }
      else { ctx.fillStyle = mapColor((Math.log10(cell.iotaMedian) - lo) / Math.max(1e-12, hi - lo)); ctx.fillRect(x + 1, y + 1, cellW - 2, cellH - 2); }
    }
    ctx.strokeStyle = 'rgba(152,198,247,.38)'; ctx.lineWidth = 1; ctx.strokeRect(x0, y0, pw, ph);
    // v3.7: highlight grid cell nearest current Δx/θ (no interpolation, just a locator outline).
    let nearCi = 0; for (let i = 1; i < cols; i++) if (Math.abs(gaps[i] - params.gapMm) < Math.abs(gaps[nearCi] - params.gapMm)) nearCi = i;
    let curTheta = ((sim.theta * DEG % 360) + 360) % 360; if (curTheta > 180) curTheta = 360 - curTheta;
    let nearRi = 0; for (let i = 1; i < nrows; i++) if (Math.abs(thetas[i] - curTheta) < Math.abs(thetas[nearRi] - curTheta)) nearRi = i;
    ctx.strokeStyle = 'rgba(255,255,255,.96)'; ctx.lineWidth = 2.2; ctx.strokeRect(x0 + nearCi * cellW + 2, y0 + (nrows - 1 - nearRi) * cellH + 2, cellW - 4, cellH - 4); ctx.lineWidth = 1;
    const pc = M0_PHASE_CASES.find((x) => x.name === phase);
    ctx.textAlign = 'left'; ctx.fillStyle = '#e8f5ff'; ctx.font = '700 18px "Microsoft YaHei", sans-serif'; ctx.fillText('m=0 极向转数 ι(Δx, θ) · ' + (pc ? pc.label : phase), x0, 25);
    ctx.fillStyle = '#8bb7e8'; ctx.font = '11px "Microsoft YaHei", sans-serif'; ctx.fillText('色=闭合ψ等值线ι中位数（对数）；斜线=无闭合面/无ι。白色轮廓突出当前参数所在格。', x0, 41);
    ctx.font = '10px "Microsoft YaHei", sans-serif'; ctx.fillStyle = '#9fc4ed'; ctx.textAlign = 'center';
    for (let ci = 0; ci < cols; ci++) ctx.fillText(String(gaps[ci]), x0 + (ci + .5) * cellW, y0 + ph + 14);
    ctx.fillText('Δx (mm)', x0 + pw / 2, y0 + ph + 29);
    ctx.textAlign = 'right'; for (let ri = 0; ri < nrows; ri++) if (ri % 2 === 0 || ri === nrows - 1) ctx.fillText(String(thetas[ri] + '°'), x0 - 7, y0 + (nrows - 1 - ri + .68) * cellH);
    ctx.save(); ctx.translate(15, y0 + ph / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.fillText('转子角 θ₀', 0, 0); ctx.restore();
    // colour bar (log medians)
    for (let i = 0; i < 120; i++) { ctx.fillStyle = mapColor(1 - i / 119); ctx.fillRect(cbarX, y0 + i * ph / 120, 16, ph / 120 + 1); }
    ctx.strokeStyle = 'rgba(152,198,247,.45)'; ctx.strokeRect(cbarX, y0, 16, ph); ctx.textAlign = 'left'; ctx.fillStyle = '#b9d9fa'; ctx.font = '10px "Microsoft YaHei", sans-serif';
    ctx.fillText('10^' + hi.toFixed(2), cbarX + 22, y0 + 8); ctx.fillText('10^' + lo.toFixed(2), cbarX + 22, y0 + ph);
    ctx.fillText('ι中位', cbarX, y0 - 6); ctx.fillText('turn /', cbarX, y0 - 19); ctx.fillText('极向圈', cbarX, y0 + ph + 14);
    // Explicit target audit below plot.
    const audit=(r.targetAudit||[]), t12=audit.find(x=>x.label==='1/12')||{}, t8=audit.find(x=>x.label==='1/8')||{};
    const closedCells=r.closedCount, total=r.states;
    ctx.font = '700 12px "Microsoft YaHei", sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#ffcb82';
    ctx.fillText('目标审计（全部3相位）：1/12=0.083333 → 范围命中 ' + (t12.rangeHitCells||0) + ' 格、近邻 ' + (t12.nearCells||0) + '；1/8=0.125 → 范围命中 ' + (t8.rangeHitCells||0) + ' 格、近邻 ' + (t8.nearCells||0), x0, H - 44);
    ctx.font = '11px "Microsoft YaHei", sans-serif'; ctx.fillStyle = '#adc9e9';
    const hitN = (t12.rangeHitCells || 0) + (t8.rangeHitCells || 0) + (t12.nearCells || 0) + (t8.nearCells || 0);
    ctx.fillText('网格 ' + total + ' 状态 = ' + thetas.length + 'θ × ' + gaps.length + 'Δx × ' + r.axes.phases.length + '相位；闭合胞 ' + closedCells + '；当前相位闭合 ' + (r.closedByPhase[phase] || 0) + ' 格。ι中位 ' + (vals.length ? Math.pow(10, lo).toExponential(2) + '–' + Math.pow(10, hi).toExponential(2) : '无定义（无闭合面）') + (hitN ? '；⚠ 检出目标命中' : '；未穿过1/12、1/8（范围/近邻均0）'), x0, H - 20);
    if (ui && ui.m0HeatmapReadout) ui.m0HeatmapReadout.textContent = '热图：' + (pc ? pc.label : phase) + '；' + r.states + '状态；闭合胞 ' + (r.closedByPhase[phase] || 0) + '/' + rows.length + '；ι中位范围 ' + (vals.length ? Math.pow(10, lo).toExponential(3) + '–' + Math.pow(10, hi).toExponential(3) : '无闭合→无定义') + '。1/12/1/8范围命中 ' + (t12.rangeHitCells || 0) + '/' + (t8.rangeHitCells || 0) + '；近邻 ' + (t12.nearCells || 0) + '/' + (t8.nearCells || 0) + '。';
  }
  function formatM0Scan(r) {
    if (!r || !r.perPhase) return '尚未扫描。';
    const lines = r.axes.phases.map((ph) => { const q = r.perPhase[ph]; return '· ' + ph + '：闭合 ' + q.closedCells + '/' + q.cells + '；ι中位 ' + (q.closedCells ? q.iotaMedianMin.toExponential(3) + '–' + q.iotaMedianMax.toExponential(3) : '—'); });
    const audit = r.targetAudit || [];
    const hits = audit.filter((x) => x.rangeHit || x.near).map((x) => x.label);
    return '参数网格扫描：' + r.states + '状态 = ' + r.axes.thetaN + '个θ(0–180°,10°) × ' + r.axes.gapsN + '个Δx(10–160mm) × ' + r.axes.phases.length + '相位；用时 ' + r.elapsedMs + 'ms。\n' + lines.join('\n') + '\n低阶有理面审计（全网格）：' + audit.slice(0, 8).map((x) => x.label + ' 范围命中' + x.rangeHitCells + '格/近邻' + x.nearCells + '格' + (x.minDistance == null ? '' : '/minΔ=' + x.minDistance.toExponential(3))).join('；') + '。\n→ ' + (hits.length ? '⚠ 检出命中：' + hits.join('、') : '未见ι穿过1/12或1/8（范围命中/近邻均0）') + '；全部闭合面ι中位范围 ' + (r.iotaMedianMin == null ? '—' : r.iotaMedianMin.toExponential(3) + '–' + r.iotaMedianMax.toExponential(3)) + '。可在下方查看ι(Δx,θ)热图并导出CSV/PNG。';
  }
  function downloadM0GridCsv() {
    if (!lastM0Grid) throw new Error('请先运行 m=0 参数网格扫描');
    const blob = new Blob([m0GridCsv(lastM0Grid)], { type: 'text/csv;charset=utf-8' }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'magnet-motor-lab-m0-iota-grid.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1800);
    return { name: a.download, size: blob.size, rows: lastM0Grid.rows.length };
  }
  function downloadM0HeatmapPng() {
    if (!lastM0Grid) throw new Error('请先运行 m=0 参数网格扫描');
    drawM0Heatmap(lastM0Grid, lastM0Grid.heatmapPhase);
    const a = document.createElement('a'); a.href = ui.m0HeatmapCanvas.toDataURL('image/png'); a.download = 'magnet-motor-lab-m0-iota-heatmap-' + lastM0Grid.heatmapPhase + '.png';
    document.body.appendChild(a); a.click(); a.remove(); return { name: a.download, width: ui.m0HeatmapCanvas.width, height: ui.m0HeatmapCanvas.height };
  }

  // v3.8: extended iota grid adds Br_T and continuous phase interpolation t.
  // phases_i(t) = 180 + t*(egg_i-180); t=0 all180, t=.5 half-egg, t=1 egg.
  const M0_EXT_THETAS = [0, 22.5, 45, 67.5, 90, 112.5, 135, 157.5, 180];
  const M0_EXT_GAPS = [10, 28, 60, 110, 160];
  const M0_EXT_BR = [0.8, 1.0, 1.3, 1.6, 2.0];
  const M0_EXT_T = [0, 0.25, 0.5, 0.75, 1];
  let lastM0ExtGrid = null;
  function m0InterpolatedPhaseName(t) { return t === 0 ? 'all180' : t === 1 ? 'egg' : t === 0.5 ? 'half-egg' : 'mix-' + t.toFixed(2); }
  function m0InterpolatedPhases(t) { return EGG_GOLDEN.phasesDeg.map((v) => 180 + t * (v - 180)); }
  function scanM0ExtendedGrid() {
    const savedTheta = sim.theta, savedUmin = physics.Umin, t0 = performance.now(), rows = [];
    try {
      for (const t of M0_EXT_T) for (const brT of M0_EXT_BR) for (const gmm of M0_EXT_GAPS) {
        const test = Object.assign({}, params, { statorCount: 8, rotorCount: 8, pattern: 'alt-radial', globalPhaseDeg: 180, pairPhasesDeg: m0InterpolatedPhases(t), gapMm: gmm, phaseDeg: 22.5, br: brT });
        physics.configure(test, true);
        for (const th of M0_EXT_THETAS) {
          sim.theta = th * RAD;
          const f = computeFourierDecomposition(false);
          let maxPol = 0; for (let k = 0; k < f.m0Field.Bx.length; k++) { const p = Math.hypot(f.m0Field.Bx[k], f.m0Field.BR[k]); if (p > maxPol) maxPol = p; }
          const ft = maxPol > 1e-9 ? computeM0FluxTopology(f.m0Field) : emptyM0FluxForGrid();
          const audit = ft.rationalAudit || m0RationalTargetAudit(ft), ta = (label) => audit.targets.find((x) => x.label === label) || { rangeContains: false, near: false, distance: Infinity };
          const t12 = ta('1/12'), t8 = ta('1/8');
          rows.push({ br_T: brT, phase_t: t, phase: m0InterpolatedPhaseName(t), gapMm: gmm, thetaDeg: th, pol_m0: f.pol_m0, tor_m0: f.tor_m0, closedContours: ft.closedContours, fluxExtrema: ft.fluxExtrema, nearRational: ft.nearRational, bestRational: ft.bestRational.label, rationalDistance: ft.bestRational.distance, iota: ft.iota, iotaMedian: ft.iotaMedian, iotaMean: ft.iotaMean, iotaMin: ft.iotaMin, iotaMax: ft.iotaMax, iotaValues: (ft.contours || []).filter((c) => c.closed).map((c) => c.iota), fluxIds: (ft.fluxIds || []).join(';'), rangeContains1_12: t12.rangeContains, rangeContains1_8: t8.rangeContains, near1_12: t12.near, near1_8: t8.near, distance1_12: t12.distance, distance1_8: t8.distance, rationalHits: audit.rangeContains.join(';') });
        }
      }
    } finally {
      sim.theta = savedTheta; physics.configure(params); physics.Umin = savedUmin; physics.prepareField(savedTheta);
    }
    const closed = rows.filter((r) => r.closedContours > 0), iotas = closed.flatMap((r) => r.iotaValues || []).filter(Number.isFinite), meds = closed.map((r) => r.iotaMedian).filter(Number.isFinite);
    const targetAudit = M0_RATIONAL_TARGETS.map(([label, numeric]) => {
      const rangeRows = closed.filter((r) => Number.isFinite(r.iotaMin) && Number.isFinite(r.iotaMax) && r.iotaMin <= numeric && numeric <= r.iotaMax);
      const nearRows = closed.filter((r) => (r.iotaValues || []).some((v) => Math.abs(v - numeric) <= 1e-3));
      const minDistance = iotas.length ? Math.min(...iotas.map((v) => Math.abs(v - numeric))) : null;
      return { label, value: numeric, rangeHitCells: rangeRows.length, nearCells: nearRows.length, minDistance, rangeHit: rangeRows.length > 0, near: nearRows.length > 0 };
    });
    let maxSpread = 0, invarianceSamples = 0;
    for (const t of M0_EXT_T) for (const th of M0_EXT_THETAS) for (const gmm of M0_EXT_GAPS) {
      const vals = M0_EXT_BR.map((br) => rows.find((r) => r.br_T === br && r.phase_t === t && r.thetaDeg === th && r.gapMm === gmm)).map((r) => r && r.closedContours > 0 ? r.iotaMedian : null);
      if (vals.every((v) => Number.isFinite(v))) { const mn = Math.min(...vals), mx = Math.max(...vals), mean = vals.reduce((s, v) => s + v, 0) / vals.length; maxSpread = Math.max(maxSpread, (mx - mn) / Math.max(Math.abs(mean), 1e-30)); invarianceSamples++; }
    }
    const byPhaseT = {};
    for (const t of M0_EXT_T) { const rr = rows.filter((r) => r.phase_t === t), cc = rr.filter((r) => r.closedContours > 0); byPhaseT[t.toFixed(2)] = { phase: m0InterpolatedPhaseName(t), cells: rr.length, closedCells: cc.length, iotaMin: cc.length ? Math.min(...cc.flatMap((r) => r.iotaValues || [])) : null, iotaMax: cc.length ? Math.max(...cc.flatMap((r) => r.iotaValues || [])) : null, iotaMedianMin: cc.length ? Math.min(...cc.map((r) => r.iotaMedian)) : null, iotaMedianMax: cc.length ? Math.max(...cc.map((r) => r.iotaMedian)) : null }; }
    const result = { states: rows.length, axes: { thetaDeg: M0_EXT_THETAS, gapMm: M0_EXT_GAPS, brT: M0_EXT_BR, phaseT: M0_EXT_T, phaseNames: M0_EXT_T.map(m0InterpolatedPhaseName), thetaN: M0_EXT_THETAS.length, gapsN: M0_EXT_GAPS.length, brN: M0_EXT_BR.length, phaseTN: M0_EXT_T.length }, closedCount: closed.length, iotaMin: iotas.length ? Math.min(...iotas) : null, iotaMax: iotas.length ? Math.max(...iotas) : null, iotaMedianMin: meds.length ? Math.min(...meds) : null, iotaMedianMax: meds.length ? Math.max(...meds) : null, targetAudit, brInvariance: { maxRelativeSpread: maxSpread, testedSeries: invarianceSamples, invariantWithin1e5: maxSpread < 1e-5 }, byPhaseT, rows, elapsedMs: +(performance.now() - t0).toFixed(1) };
    lastM0ExtGrid = result;
    if (ui && ui.m0ExtHeatmapCanvas) drawM0ExtendedHeatmap(result);
    return result;
  }
  function m0ExtendedCsv(r) {
    const rows = [['br_T', 'phase_t', 'phase_name', 'gap_mm', 'theta_deg', 'closed_contours', 'flux_extrema', 'near_rational_1e_3', 'best_rational', 'best_rational_distance', 'iota_first', 'iota_median', 'iota_mean', 'iota_min', 'iota_max', 'range_contains_1_12', 'range_contains_1_8', 'near_1_12', 'near_1_8', 'distance_1_12', 'distance_1_8', 'rational_range_hits', 'flux_ids']];
    const exp = (v) => v == null ? '' : Number(v).toExponential(10);
    for (const x of r.rows) rows.push([x.br_T, x.phase_t, x.phase, x.gapMm, x.thetaDeg, x.closedContours, x.fluxExtrema, x.nearRational, x.bestRational, exp(x.rationalDistance), exp(x.iota), exp(x.iotaMedian), exp(x.iotaMean), exp(x.iotaMin), exp(x.iotaMax), x.rangeContains1_12, x.rangeContains1_8, x.near1_12, x.near1_8, exp(x.distance1_12), exp(x.distance1_8), x.rationalHits, x.fluxIds]);
    return csvTable(rows);
  }
  function drawM0ExtendedHeatmap(r) {
    const cv = ui && ui.m0ExtHeatmapCanvas; if (!cv || !r) return;
    const ctx = cv.getContext('2d'), W = cv.width, H = cv.height, ts = r.axes.phaseT, bs = r.axes.brT, cols = ts.length, nrows = bs.length;
    const x0 = 76, y0 = 56, pw = 590, ph = 238, cw = pw / cols, ch = ph / nrows;
    ctx.clearRect(0, 0, W, H); ctx.fillStyle = '#061123'; ctx.fillRect(0, 0, W, H);
    const cells = r.rows.filter((x) => x.gapMm === 28 && x.thetaDeg === 22.5), get = (br, t) => cells.find((x) => x.br_T === br && x.phase_t === t);
    const vals = cells.filter((x) => x.closedContours > 0 && x.iotaMedian > 0).map((x) => Math.log10(x.iotaMedian));
    const lo = vals.length ? Math.min(...vals) : -7, hi = vals.length ? Math.max(...vals) : -5;
    const stops = [[29,25,70], [34,83,156], [43,158,190], [102,218,155], [246,228,121]], mapColor = (u) => { u = Math.max(0, Math.min(1, u)); const f = u * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(f)), q = f - i, a = stops[i], b = stops[i + 1]; return 'rgb(' + a.map((v, k) => Math.round(v + (b[k] - v) * q)).join(',') + ')'; };
    for (let ri = 0; ri < nrows; ri++) for (let ci = 0; ci < cols; ci++) {
      const br = bs[ri], t = ts[ci], c = get(br, t), x = x0 + ci * cw, y = y0 + (nrows - 1 - ri) * ch;
      if (!c || !(c.closedContours > 0) || !(c.iotaMedian > 0)) { ctx.fillStyle = '#15263c'; ctx.fillRect(x + 1, y + 1, cw - 2, ch - 2); ctx.strokeStyle = 'rgba(153,185,225,.22)'; ctx.beginPath(); ctx.moveTo(x + 8, y + ch - 6); ctx.lineTo(x + cw - 8, y + 6); ctx.stroke(); ctx.fillStyle = '#7794b8'; ctx.font = '12px "Microsoft YaHei", sans-serif'; ctx.textAlign = 'center'; ctx.fillText('无闭合面无ι', x + cw / 2, y + ch / 2 + 4); }
      else { ctx.fillStyle = mapColor((Math.log10(c.iotaMedian) - lo) / Math.max(1e-12, hi - lo)); ctx.fillRect(x + 1, y + 1, cw - 2, ch - 2); ctx.fillStyle = '#061123'; ctx.font = '700 15px "Microsoft YaHei", sans-serif'; ctx.textAlign = 'center'; ctx.fillText((c.iotaMedian * 1e6).toFixed(3), x + cw / 2, y + ch / 2 + 5); }
    }
    ctx.textAlign = 'left'; ctx.fillStyle = '#e8f5ff'; ctx.font = '700 18px "Microsoft YaHei", sans-serif'; ctx.fillText('m=0 ι(Br, 相位插值t) @ Δx=28mm, θ=22.5°', x0, 24);
    ctx.fillStyle = '#8bb7e8'; ctx.font = '11px "Microsoft YaHei", sans-serif'; ctx.fillText('格内数字=闭合面ι中位数×10⁻⁶；相位θ_i(t)=180+t(egg_i−180)；色=log10(ι中位)。', x0, 42);
    ctx.font = '11px "Microsoft YaHei", sans-serif'; ctx.fillStyle = '#bed7f4'; ctx.textAlign = 'center';
    for (let ci = 0; ci < cols; ci++) ctx.fillText('t=' + ts[ci], x0 + (ci + .5) * cw, y0 + ph + 17);
    ctx.fillText('相位插值 t（0=全180°,0.5=半蛋,1=蛋）', x0 + pw / 2, y0 + ph + 35);
    ctx.textAlign = 'right'; for (let ri = 0; ri < nrows; ri++) ctx.fillText(bs[ri].toFixed(1) + ' T', x0 - 9, y0 + (nrows - 1 - ri + .62) * ch);
    ctx.save(); ctx.translate(19, y0 + ph / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.fillText('Br (T)', 0, 0); ctx.restore();
    const cbarX = x0 + pw + 30, cbh = 150;
    for (let i = 0; i < 90; i++) { ctx.fillStyle = mapColor(1 - i / 89); ctx.fillRect(cbarX, y0 + 25 + i * cbh / 90, 15, cbh / 90 + 1); }
    ctx.textAlign = 'left'; ctx.font = '10px "Microsoft YaHei", sans-serif'; ctx.fillStyle = '#b9d9fa'; ctx.fillText('10^' + hi.toFixed(2), cbarX + 21, y0 + 34); ctx.fillText('10^' + lo.toFixed(2), cbarX + 21, y0 + 25 + cbh); ctx.fillText('log10 ι', cbarX, y0 + 14);
    const t12 = r.targetAudit.find((x) => x.label === '1/12'), t8 = r.targetAudit.find((x) => x.label === '1/8'), inv = r.brInvariance;
    ctx.fillStyle = '#ffcb82'; ctx.font = '700 12px "Microsoft YaHei", sans-serif';
    ctx.fillText('目标审计：1/12 命中 ' + t12.rangeHitCells + ' 近邻 ' + t12.nearCells + ' minΔ=' + t12.minDistance.toExponential(4) + '；1/8 命中 ' + t8.rangeHitCells + ' 近邻 ' + t8.nearCells + ' minΔ=' + t8.minDistance.toExponential(4) + '。', x0, H - 34);
    ctx.fillStyle = '#adc9e9'; ctx.font = '11px "Microsoft YaHei", sans-serif';
    ctx.fillText('共 ' + r.states + ' 状态；Br缩放下ι最大相对差 ' + inv.maxRelativeSpread.toExponential(2) + '（' + inv.testedSeries + '组完整序列）→ ' + (inv.invariantWithin1e5 ? 'Br全局缩放不改无量纲ι（差值为数值离散）' : 'Br存在非缩放效应'), x0, H - 14);
    if (ui.m0ExtHeatmapReadout) ui.m0ExtHeatmapReadout.textContent = 'Br×相位t热图：固定Δx28mm,θ22.5°；' + cells.length + '格。全局目标审计 1/12 范围命中' + t12.rangeHitCells + '/近邻' + t12.nearCells + '；1/8 范围命中' + t8.rangeHitCells + '/近邻' + t8.nearCells + '；Br不变最大相对差 ' + inv.maxRelativeSpread.toExponential(2) + '。';
  }
  function formatM0ExtendedScan(r) {
    const lines = Object.keys(r.byPhaseT).map((k) => { const q = r.byPhaseT[k]; return 't=' + k + '（' + q.phase + '）：闭合 ' + q.closedCells + '/' + q.cells + '，ι中位 ' + (q.closedCells ? q.iotaMedianMin.toExponential(3) + '–' + q.iotaMedianMax.toExponential(3) : '—'); });
    const h = r.targetAudit.filter((x) => x.rangeHit || x.near).map((x) => x.label);
    return '扩展维度扫描：' + r.states + '状态 = Br ' + r.axes.brT.join('/') + 'T × 相位t ' + r.axes.phaseT.join('/') + ' × θ ' + r.axes.thetaN + '档 × Δx ' + r.axes.gapsN + '档；用时 ' + r.elapsedMs + 'ms。\n' + lines.join('\n') + '\n→ ' + (h.length ? '⚠ 命中：' + h.join('、') : '1/12、1/8等8个目标均范围命中0/近邻0') + '；ι全闭合面范围 ' + r.iotaMin.toExponential(3) + '–' + r.iotaMax.toExponential(3) + '。Br不变性：' + r.brInvariance.testedSeries + '组完整序列最大相对差 ' + r.brInvariance.maxRelativeSpread.toExponential(2) + '。';
  }
  function downloadM0ExtendedCsv() {
    if (!lastM0ExtGrid) throw new Error('请先运行扩展维度ι扫描');
    const blob = new Blob([m0ExtendedCsv(lastM0ExtGrid)], { type: 'text/csv;charset=utf-8' }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'magnet-motor-lab-m0-extended-br-phase-grid.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1800);
    return { name: a.download, size: blob.size, rows: lastM0ExtGrid.rows.length };
  }
  function downloadM0ExtendedHeatmapPng() {
    if (!lastM0ExtGrid) throw new Error('请先运行扩展维度ι扫描');
    drawM0ExtendedHeatmap(lastM0ExtGrid);
    const a = document.createElement('a'); a.href = ui.m0ExtHeatmapCanvas.toDataURL('image/png'); a.download = 'magnet-motor-lab-m0-heatmap-br-phase.png'; document.body.appendChild(a); a.click(); a.remove(); return { name: a.download, width: ui.m0ExtHeatmapCanvas.width, height: ui.m0ExtHeatmapCanvas.height };
  }

  // v3.8: local refinement around coarse topology-change cells (closed-contour counts 5..9),
  // bisection to ~0.002 mm, and persistent T-ID maps for surviving/terminated/born contours.
  const M0_BOUNDARY_THETAS = [0, 30, 60, 90, 120, 150, 180];
  function m0TopologySnapshot(f) {
    let maxPol = 0; for (let k = 0; k < f.m0Field.Bx.length; k++) { const p = Math.hypot(f.m0Field.Bx[k], f.m0Field.BR[k]); if (p > maxPol) maxPol = p; }
    const ft = maxPol > 1e-9 ? computeM0FluxTopology(f.m0Field) : emptyM0FluxForGrid();
    return { closedContours: ft.closedContours, fluxExtrema: ft.fluxExtrema, iotaMedian: ft.iotaMedian, contours: (ft.contours || []).map((c) => ({ fluxId: c.fluxId, area: c.areaR2, cx: c.cxX, cr: c.cxR, iota: c.iota })) };
  }
  function m0BoundarySnapshot(pc, thetaDeg, brT, gapMm) {
    const test = Object.assign({}, params, { statorCount: 8, rotorCount: 8, pattern: 'alt-radial', globalPhaseDeg: 180, pairPhasesDeg: pc.phases.slice(), gapMm, phaseDeg: 22.5, br: brT });
    physics.configure(test, true); sim.theta = thetaDeg * RAD;
    return m0TopologySnapshot(computeFourierDecomposition(false));
  }
  function scanM0BifurcationBoundary() {
    if (!lastM0Grid) throw new Error('请先运行 θ×Δx×相位 主网格扫描，再局部加密');
    const base = lastM0Grid, t0 = performance.now(), savedTheta = sim.theta, savedUmin = physics.Umin;
    const phases = M0_PHASE_CASES.filter((p) => p.name === 'egg' || p.name === 'half-egg');
    let nextTrackId = base.tracking ? base.tracking.nextTrackId : 1, fineEvaluations = 0, bisectionEvaluations = 0, coarseEdges = 0, coarseIdentityEdges = 0, coarseUnionEdges = 0, coarseThetaInvariant = true;
    const bracketsByPhase = {}, boundaries = [];
    const setKey = (ids) => [...new Set(ids || [])].sort((a, b) => parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10)).join(';');
    for (const pc of phases) {
      const map = new Map();
      for (const row of base.rows.filter((r) => r.phase === pc.name)) { const key = row.thetaDeg + '|' + row.gapMm; map.set(key, row); }
      const gaps = base.axes.gapMm;
      for (const th of base.axes.thetaDeg) for (let i = 0; i < gaps.length - 1; i++) { const a = map.get(th + '|' + gaps[i]), b = map.get(th + '|' + gaps[i + 1]), cd = a.closedContours !== b.closedContours, id = setKey(a.fluxTrackIds) !== setKey(b.fluxTrackIds); if (cd) coarseEdges++; if (id) coarseUnionEdges++; if (!cd && id) coarseIdentityEdges++; }
      for (const g of gaps) { const set = new Set(base.axes.thetaDeg.map((th) => map.get(th + '|' + g).closedContours)); if (set.size !== 1) coarseThetaInvariant = false; }
      const refTh = 30, ref = gaps.map((g) => map.get(refTh + '|' + g)), brs = [];
      for (let i = 0; i < gaps.length - 1; i++) { const cd = ref[i].closedContours !== ref[i + 1].closedContours, id = setKey(ref[i].fluxTrackIds) !== setKey(ref[i + 1].fluxTrackIds); if (cd || id) brs.push({ lo: gaps[i], hi: gaps[i + 1], nLo: ref[i].closedContours, nHi: ref[i + 1].closedContours, kind: cd ? 'count-change' : 'identity-swap-same-count' }); }
      bracketsByPhase[pc.name] = brs;
    }
    try {
      for (const pc of phases) {
        const brackets = bracketsByPhase[pc.name], fineGaps = new Set();
        for (const b of brackets) for (let g = Math.ceil(b.lo); g <= Math.floor(b.hi); g++) fineGaps.add(g);
        const fine = new Map();
        for (const g of [...fineGaps].sort((a, b) => a - b)) {
          const test = Object.assign({}, params, { statorCount: 8, rotorCount: 8, pattern: 'alt-radial', globalPhaseDeg: 180, pairPhasesDeg: pc.phases.slice(), gapMm: g, phaseDeg: 22.5, br: 1.3 });
          physics.configure(test, true);
          for (const th of M0_BOUNDARY_THETAS) { sim.theta = th * RAD; fine.set(g + '|' + th, m0TopologySnapshot(computeFourierDecomposition(false))); fineEvaluations++; }
        }
        for (const th of M0_BOUNDARY_THETAS) for (const b of brackets) {
          let prev = fine.get(Math.ceil(b.lo) + '|' + th);
          const startRow = base.rows.find((r) => r.phase === pc.name && r.thetaDeg === th && r.gapMm === Math.ceil(b.lo));
          let prevTracks = (startRow && startRow.fluxTrackIds || []).slice();
          const eventStart = boundaries.length;
          for (let g = Math.ceil(b.lo) + 1; g <= Math.floor(b.hi); g++) {
            const cur = fine.get(g + '|' + th), mm = matchFluxContours(prev.contours, cur.contours);
            const curTracks = cur.contours.map((_, j) => { const pi = mm.fromPrev[j]; return pi >= 0 ? prevTracks[pi] : 'T' + nextTrackId++; });
            const countChange = prev.closedContours !== cur.closedContours, setChange = setKey(prevTracks) !== setKey(curTracks);
            if (countChange || setChange) {
              let blo = g - 1, bhi = g, nlo = prev.closedContours, nhi = cur.closedContours, unresolved = false;
              while (bhi - blo > 0.002) {
                const mid = 0.5 * (blo + bhi), sm = m0BoundarySnapshot(pc, th, 1.3, mid); bisectionEvaluations++;
                if (countChange) { if (sm.closedContours === nlo) blo = mid; else if (sm.closedContours === nhi) bhi = mid; else { unresolved = true; break; } }
                else { if (sm.closedContours !== nlo) { unresolved = true; break; } const mmid = matchFluxContours(prev.contours, sm.contours), matched = new Set(mmid.fromPrev.filter((x) => x >= 0)); const before = prev.contours.every((_, i) => matched.has(i)); if (before) blo = mid; else bhi = mid; }
              }
              const prevSet = new Set(prevTracks), curSet = new Set(curTracks);
              boundaries.push({ boundaryId: 'B' + (boundaries.length + 1), eventType: countChange ? 'count-change' : 'identity-swap-same-count', phase: pc.name, thetaDeg: th, coarseGapLo: b.lo, coarseGapHi: b.hi, fineGapLo: g - 1, fineGapHi: g, gapEstimateMm: +((blo + bhi) / 2).toFixed(5), bracketWidthMm: +(bhi - blo).toFixed(6), closedBefore: prev.closedContours, closedAfter: cur.closedContours, delta: cur.closedContours - prev.closedContours, terminatedTracks: prevTracks.filter((id) => !curSet.has(id)), bornTracks: curTracks.filter((id) => !prevSet.has(id)), survivingTracks: curTracks.filter((id) => prevSet.has(id)), fromMap: prevTracks.map((id, i) => 'F' + (i + 1) + '=' + id).join('|'), toMap: curTracks.map((id, i) => 'F' + (i + 1) + '=' + id).join('|'), unresolvedMultipleTransition: unresolved });
            }
            prev = cur; prevTracks = curTracks;
          }
          // Align fine-born T IDs with the base-grid T IDs at the upper coarse endpoint when the contour persists there.
          const upperBase = base.rows.find((r) => r.phase === pc.name && r.thetaDeg === th && r.gapMm === Math.floor(b.hi));
          if (upperBase && upperBase.fluxTrackIds && upperBase.fluxTrackIds.length) {
            const upMatch = matchFluxContours(prev.contours, upperBase.contours), rename = new Map();
            for (let jb = 0; jb < upperBase.contours.length; jb++) { const jf = upMatch.fromPrev[jb]; if (jf >= 0) { const fineId = prevTracks[jf], baseId = upperBase.fluxTrackIds[jb]; if (fineId !== baseId) rename.set(fineId, baseId); } }
            if (rename.size) for (let bi = eventStart; bi < boundaries.length; bi++) { const ev = boundaries[bi], rn = (id) => rename.get(id) || id; ev.terminatedTracks = ev.terminatedTracks.map(rn); ev.bornTracks = ev.bornTracks.map(rn); ev.survivingTracks = ev.survivingTracks.map(rn); ev.fromMap = ev.fromMap.split('|').map((p) => { const [f, id] = p.split('='); return f + '=' + rn(id); }).join('|'); ev.toMap = ev.toMap.split('|').map((p) => { const [f, id] = p.split('='); return f + '=' + rn(id); }).join('|'); }
          }
        }
      }
    } finally { sim.theta = savedTheta; physics.configure(params); physics.Umin = savedUmin; physics.prepareField(savedTheta); }
    const result = { coarseEdges, coarseIdentityEdges, coarseUnionEdges, coarseThetaInvariant, bracketsByPhase, fineThetaRefs: M0_BOUNDARY_THETAS, fineEvaluations, bisectionEvaluations, nextTrackId, boundaries, elapsedMs: +(performance.now() - t0).toFixed(1) };
    lastM0Boundary = result; return result;
  }
  function m0BoundaryCsv(r) {
    const rows = [['boundary_id', 'event_type', 'phase', 'theta_deg', 'coarse_gap_lo_mm', 'coarse_gap_hi_mm', 'fine_gap_lo_mm', 'fine_gap_hi_mm', 'boundary_gap_mm', 'bracket_width_mm', 'closed_before', 'closed_after', 'delta', 'terminated_track_ids', 'born_track_ids', 'surviving_track_ids', 'from_flux_track_map', 'to_flux_track_map', 'unresolved_multiple_transition']];
    for (const b of r.boundaries) rows.push([b.boundaryId, b.eventType, b.phase, b.thetaDeg, b.coarseGapLo, b.coarseGapHi, b.fineGapLo, b.fineGapHi, b.gapEstimateMm, b.bracketWidthMm, b.closedBefore, b.closedAfter, b.delta, b.terminatedTracks.join(';'), b.bornTracks.join(';'), b.survivingTracks.join(';'), b.fromMap, b.toMap, b.unresolvedMultipleTransition]);
    return csvTable(rows);
  }
  function formatM0Boundary(r) {
    if (!r) return '尚未局部加密。';
    const allCounts = r.boundaries.flatMap((b) => [b.closedBefore, b.closedAfter]), min = Math.min(...allCounts), max = Math.max(...allCounts);
    const identity = r.boundaries.filter((b) => b.eventType === 'identity-swap-same-count').length;
    const pair = r.boundaries.slice(0, 4).concat(r.boundaries.filter((b) => b.eventType === 'identity-swap-same-count').slice(0, 2)).map((b) => b.boundaryId + ' ' + b.phase + '/θ' + b.thetaDeg + '°：' + b.closedBefore + '→' + b.closedAfter + ' @Δx≈' + b.gapEstimateMm.toFixed(3) + 'mm，消失[' + b.terminatedTracks.join(',') + '] 新生[' + b.bornTracks.join(',') + ']').join('\n');
    return '分岔边界局部加密：粗网格闭合数跳变边 ' + r.coarseEdges + '条，保持闭合数但T身份替换边 ' + r.coarseIdentityEdges + '条；粗网格θ不变=' + r.coarseThetaInvariant + '；细扫 ' + r.fineEvaluations + '状态 + 二分 ' + r.bisectionEvaluations + '次，用时 ' + r.elapsedMs + 'ms。\n得到 ' + r.boundaries.length + '条边界事件（含' + identity + '条同闭合数身份替换；' + r.fineThetaRefs.length + '个θ代表，二分宽度≤0.002mm），闭面数范围 ' + min + '–' + max + '。\n' + pair + '\n…全部见CSV';
  }
  function downloadM0BoundaryCsv() {
    if (!lastM0Boundary) throw new Error('请先运行拓扑边界局部加密');
    const blob = new Blob([m0BoundaryCsv(lastM0Boundary)], { type: 'text/csv;charset=utf-8' }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'magnet-motor-lab-m0-bifurcation-boundary.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1800);
    return { name: a.download, size: blob.size, rows: lastM0Boundary.boundaries.length };
  }

  /* ───────────── 3D isosurfaces of |B|: translucent “field envelope” shells ───────────── */
  // A coarse full-3D scalar grid is contoured by marching tetrahedra. They are not force
  // surfaces and do not bound a hard mechanical object: they are iso-|B| levels (mT).
  const FIELD_SHELL_NX = 24, FIELD_SHELL_NY = 36, FIELD_SHELL_NZ = 36;
  const FIELD_SHELL_BOUNDS = { xmin: -1.20, xmax: 1.20, ymin: -1.66, ymax: 1.66, zmin: -1.66, zmax: 1.66 };
  const FIELD_SHELL_CUBE = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
  const FIELD_SHELL_TETS = [[0, 1, 2, 6], [0, 2, 3, 6], [0, 3, 7, 6], [0, 7, 4, 6], [0, 4, 5, 6], [0, 5, 1, 6]];
  const fieldShellGroup = new THREE.Group(); fieldShellGroup.name = '3d-isomagnetic-envelope-shells'; rig.add(fieldShellGroup);
  const fieldShellCollider = new THREE.MeshBasicMaterial({ color: 0x6ad8ff, transparent: true, opacity: 0.105, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });
  const fieldShellHighMat = new THREE.MeshBasicMaterial({ color: 0xffa34f, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });
  const fieldShellStats = { tris: 0, levels_mT: [], grid: [FIELD_SHELL_NX, FIELD_SHELL_NY, FIELD_SHELL_NZ], max_mT: 0, ms: 0 };
  let fieldShellSig = '', fieldShellLastUpdate = -1e9;

  function buildIsoEnvelope(values, level, bounds) {
    const nx = FIELD_SHELL_NX, ny = FIELD_SHELL_NY, nz = FIELD_SHELL_NZ;
    const dx = (bounds.xmax - bounds.xmin) / (nx - 1), dy = (bounds.ymax - bounds.ymin) / (ny - 1), dz = (bounds.zmax - bounds.zmin) / (nz - 1);
    const positions = [];
    const push3 = (a, b, c) => { positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); };
    const xs = new Float32Array(8), ys = new Float32Array(8), zs = new Float32Array(8), vs = new Float32Array(8);
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      for (let c = 0; c < 8; c++) {
        const co = FIELD_SHELL_CUBE[c], ci = i + co[0], cj = j + co[1], ck = k + co[2];
        xs[c] = bounds.xmin + ci * dx; ys[c] = bounds.ymin + cj * dy; zs[c] = bounds.zmin + ck * dz;
        vs[c] = values[ci + nx * (cj + ny * ck)];
      }
      for (let tt = 0; tt < 6; tt++) {
        const tet = FIELD_SHELL_TETS[tt], ins = [], outs = [];
        for (let q = 0; q < 4; q++) (vs[tet[q]] >= level ? ins : outs).push(tet[q]);
        if (!ins.length || !outs.length) continue;
        const ip = (a, b) => {
          const va = vs[a], vb = vs[b], t = (level - va) / (vb - va);
          return [xs[a] + (xs[b] - xs[a]) * t, ys[a] + (ys[b] - ys[a]) * t, zs[a] + (zs[b] - zs[a]) * t];
        };
        if (ins.length === 1) {
          const a = ins[0];
          push3(ip(a, outs[0]), ip(a, outs[1]), ip(a, outs[2]));
        } else if (ins.length === 3) {
          const a = outs[0];
          push3(ip(a, ins[0]), ip(a, ins[1]), ip(a, ins[2]));
        } else {
          const p00 = ip(ins[0], outs[0]), p01 = ip(ins[0], outs[1]);
          const p10 = ip(ins[1], outs[0]), p11 = ip(ins[1], outs[1]);
          push3(p00, p01, p11); push3(p00, p11, p10);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
    return geo;
  }

  function updateFieldShells(force) {
    if (!params.showFieldShells) { fieldShellGroup.visible = false; return; }
    fieldShellGroup.visible = true;
    const now = performance.now();
    if (!force && now - fieldShellLastUpdate < 850) return;
    const sig = fieldSignature();
    if (!force && sig === fieldShellSig) return;
    fieldShellLastUpdate = now;
    const t0 = performance.now();
    for (const ch of fieldShellGroup.children) ch.geometry.dispose();
    fieldShellGroup.clear();
    const nx = FIELD_SHELL_NX, ny = FIELD_SHELL_NY, nz = FIELD_SHELL_NZ, b = FIELD_SHELL_BOUNDS;
    const vals = new Float32Array(nx * ny * nz); let maxB = 0;
    for (let k = 0; k < nz; k++) {
      const z = b.zmin + (b.zmax - b.zmin) * k / (nz - 1);
      for (let j = 0; j < ny; j++) {
        const y = b.ymin + (b.ymax - b.ymin) * j / (ny - 1);
        for (let i = 0; i < nx; i++) {
          const x = b.xmin + (b.xmax - b.xmin) * i / (nx - 1);
          const bv = physics.fieldAt(x * 0.1, y * 0.1, z * 0.1, sim.theta, 0.016);
          const mT = Math.hypot(bv[0], bv[1], bv[2]) * 1000;
          vals[i + nx * (j + ny * k)] = mT; if (mT > maxB) maxB = mT;
        }
      }
    }
    const low = Math.max(0.05, maxB * 0.055), high = Math.max(low + 0.03, maxB * 0.18);
    let tris = 0;
    const geoLow = buildIsoEnvelope(vals, low, b), geoHigh = buildIsoEnvelope(vals, high, b);
    const mLow = new THREE.Mesh(geoLow, fieldShellCollider); mLow.name = 'iso-low'; mLow.renderOrder = 9; mLow.frustumCulled = false; fieldShellGroup.add(mLow);
    const mHigh = new THREE.Mesh(geoHigh, fieldShellHighMat); mHigh.name = 'iso-high'; mHigh.renderOrder = 10; mHigh.frustumCulled = false; fieldShellGroup.add(mHigh);
    tris = geoLow.attributes.position.count / 3 + geoHigh.attributes.position.count / 3;
    fieldShellStats.tris = tris; fieldShellStats.levels_mT = [low, high]; fieldShellStats.max_mT = maxB; fieldShellStats.ms = performance.now() - t0;
    fieldShellSig = sig;
  }

  function updateFieldVisuals(force) {
    lastFieldFrame = performance.now();
    if (params.layoutMode === 'oc') {
      fieldArrowMesh.visible = false; fieldLineGroup.visible = false; fieldParticleMesh.visible = false; fieldShellGroup.visible = false;
      drawFieldMap(force);
      return;
    }
    drawFieldMap(force); updateFieldVectors(); updateFieldLines(force); updateFieldShells(force);
  }

  /* ───────────────────── one-click ideal sustained-rotation tuner ───────────────────── */
  // Physical scope: c=0, tau_ext=0, conservative point-dipole dynamics only.
  // One initial speed is supplied at a chosen starting angle. A solution is accepted if
  //   E0 = U(theta0) + 1/2 I w0^2 > Umax
  // over the complete rotor cycle. This is an ideal frictionless coasting orbit, not an
  // energy-producing motor. The tuner maximises magnetic peak-to-peak potential range
  // subject to a fixed nudge budget and a fractional minimum-kinetic-energy safety margin.
  const TUNE = {
    safety: 0.20, minRange_mJ: 20, maxPeakRpm: 220,
    patterns: ['alt-radial', 'alt-tangential', 'halbach'],
    counts: Array.from({ length: 13 }, (_, i) => i + 4),
    gaps: [10, 30, 60, 90, 120, 160],
    brs: [0.3, 0.6, 0.9, 1.3, 1.8],
    screenAngles: 90, refineAngles: 720
  };
  const tuneState = { running: false, applied: false, last: null, lastMs: 0, scanned: 0, feasible: 0 };

  function tuneAllowedTheta() {
    const arr = [];
    for (let d = 0; d <= 90 + 1e-9; d += 1.5) arr.push(d);
    return arr;
  }
  function assessTunedCandidate(c, sampleCount, phases) {
    const trial = Object.assign({}, c, { pairPhasesDeg: phases || c.pairPhasesDeg, damping: 0, drive: 0, initialRpm: 0 });
    physics.configure(trial, true);
    let umin = Infinity, umax = -Infinity;
    for (let k = 0; k < sampleCount; k++) {
      const v = physics.potential(k * TAU / sampleCount);
      if (v < umin) umin = v; if (v > umax) umax = v;
    }
    const allowed = tuneAllowedTheta(); let bestU = -Infinity, bestTheta = 0;
    for (const deg of allowed) {
      const v = physics.potential(deg * RAD);
      if (v > bestU) { bestU = v; bestTheta = deg; }
    }
    const range = Math.max(0, umax - umin), dU = Math.max(0, umax - bestU);
    const requiredRpm = Math.sqrt(2 * Math.max(0, dU + TUNE.safety * range) / PHYS_CONST.Irotor) / RPM;
    const peakRpm = Math.sqrt(2 * Math.max(0, dU + range + TUNE.safety * range) / PHYS_CONST.Irotor) / RPM;
    return { range_mJ: range * 1000, requiredRpm, peakRpm, theta0: bestTheta, umin, umax, bestU };
  }

  function searchSustainedSolution(budgetRpm) {
    const tStart = performance.now();
    const budget = clamp(+budgetRpm || 22, 0.5, 80);
    const Kbudget = 0.5 * PHYS_CONST.Irotor * Math.pow(budget * RPM, 2);
    const coarse = [];
    let scanned = 0, feasible = 0;
    try {
      for (const pat of TUNE.patterns) for (const Ns of TUNE.counts) for (const Nr of TUNE.counts) for (const gap of TUNE.gaps) {
        const c = {
          statorCount: Ns, rotorCount: Nr, pattern: pat, globalPhaseDeg: 0,
          pairPhasesDeg: new Array(Ns).fill(0), pairIndex: 0, phaseDeg: 0,
          br: 1.3, gapMm: gap, damping: 0, drive: 0, simSpeed: 1, showArrows: false, initialRpm: 0
        };
        physics.configure(c, true); scanned++;
        let umin = Infinity, umax = -Infinity;
        for (let k = 0; k < TUNE.screenAngles; k++) {
          const v = physics.potential(k * TAU / TUNE.screenAngles);
          if (v < umin) umin = v; if (v > umax) umax = v;
        }
        if (!(umax > umin)) continue;
        let bestU = -Infinity, bestTheta = 0;
        for (const deg of tuneAllowedTheta()) {
          const v = physics.potential(deg * RAD);
          if (v > bestU) { bestU = v; bestTheta = deg; }
        }
        const r13 = umax - umin;
        for (const br of TUNE.brs) {
          const scale = Math.pow(br / 1.3, 2), range = r13 * scale;
          if (range * 1000 < TUNE.minRange_mJ) continue;
          const dU = Math.max(0, umax - bestU) * scale;
          const Kneed = dU + TUNE.safety * range;
          if (Kneed > Kbudget * (1 + 1e-9)) continue;
          const peakRpm = Math.sqrt(2 * Math.max(0, dU + range + TUNE.safety * range) / PHYS_CONST.Irotor) / RPM;
          if (peakRpm > TUNE.maxPeakRpm) continue;
          feasible++;
          coarse.push(Object.assign({}, c, {
            br, theta0: bestTheta, range_mJ: range * 1000, requiredRpm: Math.sqrt(2 * Kneed / PHYS_CONST.Irotor) / RPM, peakRpm,
            globalPhaseDeg: 0, pairPhasesDeg: new Array(Ns).fill(0), initialRpm: budget
          }));
        }
      }
    } finally { physics.configure(params); }
    coarse.sort((a, b) => b.range_mJ - a.range_mJ || a.requiredRpm - b.requiredRpm);
    let best = null;
    for (const c of coarse.slice(0, 28)) {
      const r = assessTunedCandidate(c, TUNE.refineAngles);
      c.range_mJ = r.range_mJ; c.requiredRpm = r.requiredRpm; c.peakRpm = r.peakRpm; c.theta0 = r.theta0;
      c.phaseDeg = r.theta0;
      if (r.peakRpm > TUNE.maxPeakRpm) continue;
      const rounded = Math.min(80, Math.ceil(r.requiredRpm * 2 - 1e-9) / 2);
      if (r.requiredRpm > budget + 1e-6 || rounded > budget + 1e-6) continue;
      c.initialRpm = rounded;
      if (!best || c.range_mJ > best.range_mJ + 1e-7) best = c;
    }
    let phaseMutations = 0;
    if (best) {
      // Explicitly test single-pair phase adjustments (the individual-phase control).
      // Keep a mutation only when it improves the feasible potential-range objective.
      let phases = best.pairPhasesDeg.slice(), baseBest = best.range_mJ;
      for (let j = 0; j < best.statorCount; j++) {
        let bestPhase = phases[j];
        for (const delta of [30, 60, 90, 120, 180, 240, 270, 300, 330]) {
          const trialPhases = phases.slice(); trialPhases[j] = (trialPhases[j] + delta) % 360;
          const r = assessTunedCandidate(best, 240, trialPhases); phaseMutations++;
          if (r.requiredRpm <= budget + 1e-6 && r.range_mJ > baseBest + 0.01) { baseBest = r.range_mJ; bestPhase = trialPhases[j]; phases = trialPhases; }
        }
        phases[j] = bestPhase;
      }
      best.pairPhasesDeg = phases;
      const rr = assessTunedCandidate(best, TUNE.refineAngles);
      Object.assign(best, { range_mJ: rr.range_mJ, requiredRpm: rr.requiredRpm, peakRpm: rr.peakRpm, theta0: rr.theta0, phaseDeg: rr.theta0 });
      const rounded = Math.min(80, Math.ceil(rr.requiredRpm * 2 - 1e-9) / 2);
      best.initialRpm = rounded; best.phaseMutations = phaseMutations;
    }
    tuneState.lastMs = performance.now() - tStart; tuneState.scanned = scanned; tuneState.feasible = feasible;
    if (!best) physics.configure(params);
    return best;
  }

  function applyTunedCandidate(c) {
    params.pattern = c.pattern; params.statorCount = c.statorCount; params.rotorCount = c.rotorCount;
    params.globalPhaseDeg = c.globalPhaseDeg; params.pairPhasesDeg = c.pairPhasesDeg.slice(); params.pairIndex = 0;
    params.phaseDeg = c.theta0; params.br = c.br; params.gapMm = c.gapMm;
    params.damping = 0; params.drive = 0; params.initialRpm = c.initialRpm; params.simSpeed = 1;
    syncControlUI(true); rebuildMagnets(); applyGapPositions(); physics.configure(params); resetSim(); updateTorusReference();
    sim.playing = true; syncPlayButton(); updateFieldVisuals(true);
    tuneState.applied = true;
  }

  function setTuneStatus(text, cls) {
    ui.tuneStatus.textContent = text;
    ui.tuneStatus.className = 'tune-line' + (cls ? ' ' + cls : '');
  }

  async function onTuneClick() {
    if (tuneState.running) return;
    tuneState.running = true; ui.btnTune.disabled = true;
    setTuneStatus('搜索中：3种排布 × 4–16枚 × 6档 Δx × 5档 Br + 单对相位试探…', '');
    await new Promise((resolve) => setTimeout(resolve, 30));
    const budget = params.initialRpm > 0.01 ? params.initialRpm : 22;
    let c = null;
    try { c = searchSustainedSolution(budget); }
    catch (err) { console.error('Tune failed', err); }
    tuneState.running = false; ui.btnTune.disabled = false;
    if (!c) {
      tuneState.applied = false;
      setTuneStatus('未找到：初速预算 ' + budget.toFixed(1) + ' rpm 下，无 ΔU≥20 mJ 且安全余量≥20% 的解；请提高「初始拨动速度」后再试。', 'is-warn');
      return;
    }
    applyTunedCandidate(c);
    tuneState.last = Object.assign({}, c, { budgetRpm: budget, ms: tuneState.lastMs, scanned: tuneState.scanned, feasible: tuneState.feasible });
    const label = PATTERN_LABEL[c.pattern] || c.pattern;
    setTuneStatus('已应用：' + c.statorCount + '/' + c.rotorCount + ' 枚 · ' + label + ' · 0°同相 · Br ' + c.br.toFixed(2) + ' T · Δx ' + c.gapMm + ' mm · θ₀ ' + c.theta0 + '° · ω₀ ' + c.initialRpm.toFixed(1) + ' rpm · c=0 · τ=0 · ΔU ' + c.range_mJ.toFixed(1) + ' mJ · Kmin/R=20%', 'is-good');
    ui.tuneStatus.title = '扫描 ' + tuneState.scanned + ' 组基几何，可行组合 ' + tuneState.feasible + '，耗时 ' + tuneState.lastMs.toFixed(0) + ' ms；单对相位试探 ' + (c.phaseMutations || 0) + ' 次；峰值转速约 ' + c.peakRpm.toFixed(1) + ' rpm。理想 c=0、τext=0，能量全部来自一次性初动能，不对外输出净能量。';
  }

  /* ───────── v2.5: four one-click schemes locked to the video structure ───────── */
  // Locked for every scheme: Ns=8 (per axial layer), Nr=8, alt-radial, and all
  // eight one-to-one facing pairs across the two layers = 180°. theta0=22.5°,
  // Br=1.3 T, gap=28 mm. Only c, tau_ext and initial omega are chosen.
  // At this exact mirror+anti-phase symmetry, U(theta)=constant and Q(theta)=0.
  const PLAN_SPECS = {
    ideal: {
      id: 'ideal', title: '① 无耗散 · 标准拨动', damping: 0, drive: 0, initialRpm: 22,
      statusClass: 'is-good',
      statusText: '方案①已应用：8/8枚 · 8对对望180° · c=0、τ=0、ω₀=22 rpm。对称反相 U≡常数 ⇒ 净磁力矩≈0；理想无耗散下恒速22 rpm一直转（不是永动机）。',
    detail: '锁定结构：外圈每层8枚、中间转子8枚、交替径向、对望8对全部180°、Br1.30T、Δx28mm、θ0=22.5°。仅设置 c=0、τext=0、initialRpm=22。转子以22rpm匀速惯性转动。'
    },
    minimum: {
      id: 'minimum', title: '② 极小扰动 · 恒速', damping: 0, drive: 0, initialRpm: 0.5,
      statusClass: 'is-good',
      statusText: '方案②已应用：8/8枚 · 对望180° · c=0、τ=0、ω₀=0.5 rpm（最小非零档）。净磁力矩≈0，所以极小初速也能理想匀速一直转。',
      detail: '锁定结构不变；仅设置 c=0、τext=0、initialRpm=0.5 rpm（滑块step=0.5的最小非零档）。由于 U≡常数，无需越过任何磁势垒，恒速0.5rpm。'
    },
    glide: {
      id: 'glide', title: '③ 微阻尼 · 超长滑行', damping: 0.0005, drive: 0, initialRpm: 80,
      statusClass: 'is-warn',
      statusText: '方案③已应用：8/8枚 · 对望180° · c=0.5 mN·m·s/rad、τ=0、ω₀=80 rpm。转速按 ω=80·exp(−t/64s) 衰减（约44.4s减半）；有限滑行，不是永久解。',
      detail: '锁定结构不变；c取最小正档0.5mN·m·s/rad，initialRpm取最大80rpm。无磁力矩：ω(t)=80exp(−ct/I)=80exp(−t/64s)，半衰期I·ln2/c≈44.36s，t=120s约12.27rpm，最终趋于停止。'
    },
    driven: {
      id: 'driven', title: '④ 外驱稳速 · 19.1 rpm', damping: 0.005, drive: 0.010, initialRpm: 0,
      statusClass: '',
      statusText: '方案④已应用：8/8枚 · 对望180° · c=5 mN·m·s/rad、τext=+10 mN·m、ω₀=0。稳态 ω=τ/c=2 rad/s≈19.10 rpm；必须持续输入外功 W外>0，不是单次拨动。',
      detail: '锁定结构不变；c=5mN·m·s/rad，τext=+10mN·m，initialRpm=0。由于Q≈0：ω(t)=ω∞(1−exp(−ct/I))，ω∞=τ/c=2rad/s=19.10rpm，机械时间常数I/c=6.4s；HUD累计外功持续增长。'
    }
  };
  const planState = { current: null, applied: false, last: null, history: [] };
  function applyTunePlan(id) {
    const p = PLAN_SPECS[id]; if (!p) return null;
    // hard lock to the structure in the reference video
    params.statorCount = 8; params.rotorCount = 8; params.pattern = 'alt-radial';
    params.globalPhaseDeg = 180; params.pairPhasesDeg = new Array(8).fill(180); params.pairIndex = 0;
    params.phaseDeg = 22.5; params.br = 1.3; params.gapMm = 28; params.simSpeed = 1;
    // tuned dynamics for the selected scheme
    params.damping = p.damping; params.drive = p.drive; params.initialRpm = p.initialRpm;
    params.hypothesisMode = false; // all four standard-physics schemes stay unassisted
    syncControlUI(true); rebuildMagnets(); applyGapPositions(); physics.configure(params); resetSim(); updateTorusReference();
    sim.playing = true; syncPlayButton(); updateFieldVisuals(true); lastHudDraw = -1e9;
    planState.current = id; planState.applied = true;
    planState.last = {
      id, title: p.title, damping: p.damping, drive: p.drive, initialRpm: p.initialRpm,
    lockedStructure: { statorCount: 8, rotorCount: 8, pattern: 'alt-radial', globalPhaseDeg: 180, facingPairs: 8, pairPhasesDeg: new Array(8).fill(180), br: 1.3, gapMm: 28, phaseDeg: 22.5 }
    };
    planState.history.push(planState.last);
    ui.planBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.plan === id));
    ui.tuneStatus.className = 'tune-line' + (p.statusClass ? ' ' + p.statusClass : '');
    ui.tuneStatus.textContent = p.statusText; ui.tuneStatus.title = p.detail;
    return planState.last;
  }

  /* ───────────────────────────── main loop ───────────────────────────── */
  let lastFrame = performance.now();
  let accumulator = 0;
  let raf = 0;

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dtReal = Math.min((now - lastFrame) / 1000, 0.05);
    lastFrame = now;
    fpsAcc += dtReal; fpsFrames++;
    if (fpsAcc >= 0.5) { fps = Math.round(fpsFrames / fpsAcc); fpsFrames = 0; fpsAcc = 0; }

    if (sim.playing) {
      accumulator += dtReal * params.simSpeed;
      let steps = 0;
      while (accumulator >= H_STEP && steps < maxSteps && !sim.guard) {
        physicsStep(H_STEP); accumulator -= H_STEP; steps++;
      }
      if (steps >= maxSteps) accumulator = 0;
      if (sim.playing) sampleHistory(false);
    }

    rotorVisual.pivot.rotation.x = sim.theta;
    syncOcVisualPose();
    if (now - lastFieldFrame >= 190) updateFieldVisuals(false);
    updateFieldParticles(now);
    autoUpdateFourier(now);
    updateTorusParticles(now);
    renderer.render(scene, camera);
    updateHud(now);
  }

  function resizeAll() {
    const W = window.innerWidth, H = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(W, H, false);
    updateProjection();
    updateCamera();
    updateFieldVisuals(true);
    lastHudDraw = -1e9;
  }
  let resizeRaf = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(resizeAll);
  });

  /* ───────────────────────────── boot ───────────────────────────── */
  function boot() {
    syncControlUI(true);
    physics.configure(params);
    rebuildMagnets();
    applyGapPositions();
    rebuildOcVisuals();
    resetSim();
    bindControls();
    bindOcAuditControls();
    setPanel(mqWide.matches);
    syncMode();
    syncPlayButton();
    // Capture the 1.0× / 80-line reference once for the telemetry comparison; default is now 2.5×.
    const bootDensity = params.fieldLineDensity;
    if (bootDensity !== 1) { params.fieldLineDensity = 1; updateFieldLines(true); params.fieldLineDensity = bootDensity; }
    resizeAll();
    updateTorusReference();
    updateKoilonFlow();
    updateHud(performance.now());
    document.body.classList.add('ready', 'webgl-ok');
    document.body.dataset.webgl = 'ok';
    raf = requestAnimationFrame(frame);

    // Debug / verification surface (read-only by convention).
    window.__rotorLab = {
      version: '3.28.0',
      renderer, scene, camera, rig, rotorVisual, statorLayers, statorShell, physics, params, sim, orbit, view, hist,
      ocLayout: { group: ocVisualGroup, bench: ocBenchGroup, posts: ocPostGroup, visual: ocVisual, labBenchObjects, constants: OC_CONST, apply: applyLayoutMode, resetOrbit },
      ocNative: { preset: applyOcPreset, runScan: runOcDriveScan, scan: () => lastOcScan ? JSON.parse(JSON.stringify(lastOcScan)) : null, csv: () => lastOcScan ? ocScanRowsCsv(lastOcScan) : '', formatScan: formatOcScan },
      ocAudit: {
        ledger: () => { const l = ledgerEnergy(); return { total_J: l.total, residual_uJ: l.residual * 1e6, Krotor_mJ: l.e.Krotor * 1000, Ksecondary_mJ: l.e.Ksecondary * 1000, U_mJ: l.e.U * 1000, Ue_mJ: l.Ue * 1000, E_coil_mJ: l.E_coil * 1000 }; },
        ledgerText: formatOcLedger, objectivesText: formatOcObjectives,
        zeroDrive: runOcZeroDriveAudit, zeroDriveLast: () => lastOcZeroDrive ? JSON.parse(JSON.stringify(lastOcZeroDrive)) : null, zeroDriveCsv: () => lastOcZeroDrive ? ocZeroDriveCsv(lastOcZeroDrive) : '',
        finite: runOcFiniteAudit, finiteLast: () => lastOcFinite ? JSON.parse(JSON.stringify(lastOcFinite)) : null, finiteCsv: () => lastOcFinite ? ocFiniteCsv(lastOcFinite) : '',
        casimir: runOcCasimirAudit, casimirLast: () => lastOcCasimir ? JSON.parse(JSON.stringify(lastOcCasimir)) : null,
        efDerived: ocEfDerived, efText: formatOcEfReadout, efCompare: runOcEfCompare, efCompareLast: () => lastOcEfCompare ? JSON.parse(JSON.stringify(lastOcEfCompare)) : null, efCompareCsv: () => lastOcEfCompare ? ocEfCompareCsv(lastOcEfCompare) : '',
        efCompareText: formatOcEfCompare
      },
      fieldViz: { drawFieldMap, updateFieldVectors, updateFieldLines, updateFieldShells, updateFieldVisuals, fieldStats, fieldLineStats, fieldLineBaseline, fieldLineGroup, fieldParticleMesh, fieldParticleState, fieldShellStats, fieldShellGroup, fieldArrowMesh, fieldSamples, vectorMags: fieldVecStore.mag, lut: FIELD_LUT, sliceXWorld: fieldSliceXWorld, fieldLineDetails: () => lastFieldLineDetails.map((r) => Object.assign({}, r)), fieldLineTermCsv: () => fieldLineTermCsv(), autoFrameFieldLines: () => autoFrameFieldLines(), fluxAudit: (opts) => computeFluxAudit(opts), lastFluxAudit: () => lastFluxAudit ? JSON.parse(JSON.stringify(lastFluxAudit)) : null, formatFluxAudit: (r) => formatFluxAudit(r) },
      plans: { specs: PLAN_SPECS, state: planState, apply: applyTunePlan },
      eggGolden: EGG_GOLDEN, applyEggPhasePreset, lastEggFit: () => lastEggFit ? JSON.parse(JSON.stringify(lastEggFit)) : null,
      eggSpiral: { get: getEggSpiral, build: buildEggSpiralLayers, fibonacciRaw: fibonacciEggRaw, fib: fibNumber },
      torusRef: { group: torusRefGroup, stats: torusRefStats, update: updateTorusReference, countBoundary: countTorusBoundary, particles: torusParticleMesh, updateParticles: updateTorusParticles },
      koilonFlow: { group: koilonFlowGroup, stats: koilonFlowStats, update: updateKoilonFlow, rhoE: koilonRhoE, psiBase: koilonPsiBase, velocityWorld: koilonVelocityWorld, traceDirection: traceKoilonDirection },
      torqueLedger: { configs: torqueAuditConfigList, run: runTorqueLedgerAudit, last: () => lastTorqueLedger, csv: () => lastTorqueLedger ? torqueLedgerCsv(lastTorqueLedger) : '', format: formatTorqueLedger, download: downloadTorqueLedgerCsv },
      fieldAnalysis: { fourier: computeFourierDecomposition, last: () => lastFourier, poincare: computeM0Poincare, lastPoincare: () => lastPoincare, readout: formatFourierReadout, run: runFourierReadout, autoUpdate: autoUpdateFourier, history: () => fourierAutoHistory.slice(), scanM0: scanM0FluxStates, formatScan: formatM0Scan, fluxTopology: computeM0FluxTopology, gridLast: () => lastM0Grid, gridCsv: () => lastM0Grid ? m0GridCsv(lastM0Grid) : '', drawGrid: drawM0Heatmap, rationalTargets: M0_RATIONAL_TARGETS, scanM0Extended: scanM0ExtendedGrid, formatScanExtended: formatM0ExtendedScan, extendedLast: () => lastM0ExtGrid, extendedCsv: () => lastM0ExtGrid ? m0ExtendedCsv(lastM0ExtGrid) : '', drawExtended: drawM0ExtendedHeatmap, scanBoundary: scanM0BifurcationBoundary, boundaryLast: () => lastM0Boundary, boundaryCsv: () => lastM0Boundary ? m0BoundaryCsv(lastM0Boundary) : '', formatBoundary: formatM0Boundary, matchFluxContours, historyColumns: () => ['seq','time_iso','perf_ms','sim_time_s','theta_deg','trigger','Etor_Epol','toroidalFraction','pol_m0','tor_m0','pol_m8_pair','tor_m8_pair','dominantPolMode','dominantTorMode','m0_significant','m0_closedLoops','nearRationalGlobalStreamlines','gap_mm','phase_signature','m0_fluxExtrema','m0_fluxIds','m0_iota_first','m0_iotaMedian','m0_iotaMin','m0_iotaMax','m0_bestRational','m0_bestRationalDistance','m0_rangeContains1_12','m0_rangeContains1_8','m0_near1_12','m0_near1_8'] },
      hypModel: { speedFactor: hypSpeedFactor, idleRpm: hypotheticalIdleRpm, refreshInstantaneous: refreshHypInstantaneous, refreshReadout: updateHypReadout, speedRefRpm: HYP_SPEED_REF_RPM },
      gapCsv: { text: buildGapCsvText },
      dataPackage: { files: buildDataPackageFiles, zip: () => makeStoreZip(buildDataPackageFiles()), zipFiles: makeStoreZip, download: downloadDataPackage, gapSweep: computeGapSweepReference },
      gif: { make: exportGifSticker, last: () => lastGifResult },
      threeRevision: THREE.REVISION,
      resetSim, configurePhysicsAndReset, updateProjection, updateCamera, resetOrbit, kick, stepPhysics: physicsStep,
      getTelemetry() {
        const e = physics.mechEnergy(sim.theta, sim.w);
        const led = ledgerEnergy();
        const residual = led.residual;
        return {
          theta: sim.theta, w: sim.w, t: sim.t, playing: sim.playing, guard: sim.guard,
          rpm: sim.w / RPM, K_mJ: e.K * 1000, U_mJ: e.U * 1000, E_mJ: e.total * 1000,
          heat_mJ: sim.heat * 1000, work_mJ: sim.work * 1000, hypWork_mJ: sim.hypWork * 1000, initialE_mJ: sim.initialE * 1000,
          hypothesisMode: params.hypothesisMode, hypPowerBase_mW: params.hypPower * 1000,
          hypPower_mW: sim.hypPowerW * 1000, hypP0Effective_mW: sim.hypP0EffW * 1000,
          hypPowerAtRefSpeed_mW: params.hypPower * sim.hypG * 1000, hypSpeedFactor: sim.hypSpeedFactor, hypSpeedRefRpm: HYP_SPEED_REF_RPM,
          hypG: sim.hypG, hypRms_T: sim.hypRmsT, hypIdleRpm: sim.hypIdleRpm,
          residual_uJ: residual * 1e6,
          heatVisc_mJ: sim.heatVisc * 1000, heatCoulomb_mJ: sim.heatCoulomb * 1000, heatEddy_mJ: sim.heatEddy * 1000, heatCoil_mJ: sim.heatCoil * 1000,
          efLoadJoule_uJ: sim.efLoadJoule * 1e6, efCoilJoule_uJ: sim.efCoilJoule * 1e6, efEnvWork_mJ: sim.efEnvWork * 1000, efCurrent_A: sim.efCurrent, efEmf_V: sim.efEmf, efUe_mJ: led.Ue * 1000, efCoilEnergy_mJ: led.E_coil * 1000, efMechWork_uJ: sim.efMechWork * 1e6,
          layout: params.layoutMode, ocAngles: sim.ocAngles.slice(), ocOmega: sim.ocOmega.slice(), ocRpm: sim.ocOmega.map((x) => x / RPM), ocSlots: physics.layout === 'oc' ? physics.ocSlots.slice() : [], ocHeightMm: physics.layout === 'oc' ? physics.ocHeightM.map((x) => x * 1000) : [], ocHeightAboveTableMm: params.layoutMode === 'oc' ? [params.ocStatorHeightA, params.ocStatorHeightB, params.ocStatorHeightC] : [], Krotor_mJ: e.Krotor === undefined ? e.K * 1000 : e.Krotor * 1000, Ksecondary_mJ: (e.Ksecondary || 0) * 1000,
          statorMagnets: params.layoutMode === 'oc' ? ocVisual.statorPivots.length : statorLayers.reduce((s, l) => s + l.magnets.children.length, 0),
          rotorMagnets: params.layoutMode === 'oc' ? ocVisual.rotorMagnets.children.length : rotorVisual.magnets.children.length,
          particles: params.layoutMode === 'oc' ? ocVisual.statorPivots.length + ocVisual.rotorMagnets.children.length : statorLayers.reduce((s, l) => s + l.magnets.children.length, 0) + rotorVisual.magnets.children.length,
          pairs: physics.stator.length * physics.Nr,
          statorLayers: statorLayers.length, statorShellMeshes,
          triangles: renderer.info.render.triangles, fps
        };
      }
    };
  }

  // rAF should already be available; this also covers the rare case where the
  // script loads before DOM layout has settled (fonts are all system fonts).
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
