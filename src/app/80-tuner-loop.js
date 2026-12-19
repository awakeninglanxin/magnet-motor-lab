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

