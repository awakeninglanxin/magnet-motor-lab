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

