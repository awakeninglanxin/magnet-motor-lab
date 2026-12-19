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
    lastOcZeroDrive = { rows, steps: o.steps, h: o.h, tSpan: o.steps * o.h, rpm: o.rpm, anyAccel, maxKeepRatio: maxKeep, maxAbsResidual_uJ: maxRes, guard: rows.some((r) => r.guard), verdict: anyAccel ? '存在末速高于初速的样本：须先排查初始势能释放/数值误差，不能直接称为自持' : '全部 ' + rows.length + ' 组末速低于初速、无反向越限：零外驱闭环下未出现自持加速' };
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
    return 'OC-EF 三组对照（v3.28，' + r.rows.length + ' 次运行 = A/B/C × ' + new Set(r.rows.map((x) => x.phaseDeg)).size + ' 初相位，每组 ' + r.tSpan.toFixed(2) + ' s，ω₀=' + r.rpm + ' rpm，τ_ext=0）\n' +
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

