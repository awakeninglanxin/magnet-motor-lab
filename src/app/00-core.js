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

