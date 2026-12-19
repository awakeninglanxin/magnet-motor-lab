  /* ═══════════════════════════════════════════════════════════════════════════
     v3.29 EXPERIMENT WORKBENCH
     UI orchestration only. Physics remains in physicsStep/ocAudit; this module never
     duplicates a field formula. Snapshots store pre-run parameters plus audit metrics.
     ═══════════════════════════════════════════════════════════════════════════ */
  const WORKBENCH_VERSION = '3.29.0';
  const workbenchState = { runs: [], active: null, preset: 'coast', serial: 0 };
  const WORKBENCH_EXPERIMENTS = {
    zero: { label: '实验A · 零外驱闭环', readout: 'ocZeroDriveReadout', run: runOcZeroDriveAudit, format: formatOcZeroDrive },
    ef: { label: '实验B · OC-EF 三组对照', readout: 'ocEfCompareReadout', run: runOcEfCompare, format: formatOcEfCompare },
    finite: { label: '实验C · 有限尺寸对照', readout: 'ocFiniteReadout', run: runOcFiniteAudit, format: formatOcFinite },
    casimir: { label: '实验D · Casimir 数量级', readout: 'ocCasimirReadout', run: runOcCasimirAudit, format: formatOcCasimir }
  };
  const cloneData = (v) => JSON.parse(JSON.stringify(v));

  function workbenchStatus() {
    const oc = params.layoutMode === 'oc' && physics.layout === 'oc';
    const led = ledgerEnergy();
    const drive = oc ? +params.ocRotorDrive || 0 : +params.drive || 0;
    const externalPower = drive * sim.w;
    const hypActive = !oc && !!params.hypothesisMode && sim.hypPowerW > 1e-12;
    const envActive = oc && !!params.ocEfOn && !params.ocEfShield && (+params.ocEfDistUT || 0) > 0;
    const ideal = !oc && !hypActive && Math.abs(drive) <= 1e-15 && (+params.damping || 0) === 0;
    let tone = 'zero', badge = oc ? '零外驱实验' : '标准守恒';
    let conclusion = oc
      ? '当前无显式外驱/环境输入；是否衰减须由闭环实验与完整账本判定。'
      : '当前无显式外驱/隐源输入；有限初能仍受磁势与阻尼约束。';
    if (sim.guard) {
      tone = 'guard'; badge = '数值保护';
      conclusion = 'guard 已触发：本段状态不能用于物理结论，请降低初速/步长或检查参数。';
    } else if (hypActive) {
      tone = 'input'; badge = '假说隐源输入';
      conclusion = '人为唯象隐源正在注入能量；持续转动不是标准物理下的自持证据。';
    } else if (Math.abs(drive) > 1e-15) {
      tone = 'input'; badge = '外部驱动输入';
      conclusion = 'P_ext=τ_ext·ω=' + fmtSci(externalPower, 4) + ' W；有外部能量通道，不能据此宣称自持。';
    } else if (envActive) {
      tone = 'input'; badge = '环境时变输入';
      conclusion = '地磁扰动已启用，功单列为 W_env；这是显式环境输入，不是静态地磁免费供能。';
    } else if (ideal) {
      tone = 'zero'; badge = '理想无耗散';
      conclusion = 'c=0 且无输入：持续转动仅来自一次初动能与保守势交换，不对外提供净能量。';
    } else if (oc && params.ocEfOn) {
      badge = params.ocEfCoilMode === 'load' ? '零外驱 · 闭路线圈' : '零外驱 · 静态地磁';
      conclusion = params.ocEfCoilMode === 'load'
        ? '静态地磁只有保守势 −m·B；负载电能必须由转子动能支付，并产生 Lenz 反作用。'
        : '静态地磁只提供保守势 −m·B；开路无电流，不能据此宣称自持。';
    }
    return {
      version: WORKBENCH_VERSION, layout: params.layoutMode, tone, badge, conclusion,
      externalPower_W: externalPower, envWork_uJ: sim.efEnvWork * 1e6,
      residual_uJ: led.residual * 1e6, guard: !!sim.guard,
      rpm: sim.w / RPM, t_s: sim.t, total_J: led.total,
      heat_mJ: sim.heat * 1000, work_mJ: sim.work * 1000,
      hypWork_mJ: sim.hypWork * 1000
    };
  }

  function updateWorkbenchStatus() {
    const root = document.getElementById('experimentStatus');
    if (!root) return;
    const s = workbenchStatus();
    root.dataset.tone = s.tone;
    document.getElementById('experimentStateBadge').textContent = s.badge;
    document.getElementById('experimentConclusion').textContent = s.conclusion;
    document.getElementById('experimentExternalPower').textContent = fmtSci(s.externalPower_W, 4) + ' W';
    document.getElementById('experimentEnvWork').textContent = fmtSci(s.envWork_uJ, 4) + ' µJ';
    document.getElementById('experimentResidual').textContent = fmtSci(s.residual_uJ, 4) + ' µJ';
    const guard = document.getElementById('experimentGuard');
    guard.textContent = s.guard ? '已触发' : '正常';
    guard.style.color = s.guard ? '#ffaaa8' : '';
  }

  function workbenchMetrics(kind, result) {
    if (kind === 'current') return { rpm: result.rpm, t_s: result.t_s, total_J: result.total_J, heat_mJ: result.heat_mJ, work_mJ: result.work_mJ, residual_uJ: result.residual_uJ, envWork_uJ: result.envWork_uJ };
    if (kind === 'zero') return { runs: result.rows.length, maxKeepRatio: result.maxKeepRatio, maxAbsResidual_uJ: result.maxAbsResidual_uJ, anyAccel: result.anyAccel, guard: result.guard };
    if (kind === 'ef') return { runs: result.rows.length, rpmA: result.rpmA, rpmB: result.rpmB, rpmC: result.rpmC, dRpmBA: result.dRpmBA, coilWorkB_J: result.coilWorkB_J, circuitEnergyB_J: result.circuitEnergyB_J, ratioWorkB: result.ratioWorkB, closePct: result.closePct, workBalanced: result.workBalanced, guard: result.guard };
    if (kind === 'finite') return { nseg: result.nseg, samples: result.samples, maxAbsPoint_Nm: result.maxAbsPoint_Nm, maxAbsFinite_Nm: result.maxAbsFinite_Nm, rmsDiff_Nm: result.rmsDiff_Nm, relRms: result.relRms, cycleWorkPoint_J: result.cycleWorkPoint_J, cycleWorkFinite_J: result.cycleWorkFinite_J };
    if (kind === 'casimir') return { gapNm: result.gapNm, areaCm2: result.areaCm2, F_N: result.F_N, U_J: result.U_J, rotorKE_80rpm_J: result.rotorKE_80rpm_J, ratio_U_to_KE80: result.ratio_U_to_KE80 };
    return {};
  }

  function workbenchSummary(kind, result) {
    if (kind === 'zero') return 'maxKeep=' + result.maxKeepRatio.toFixed(6) + ' · anyAccel=' + result.anyAccel + ' · max|res|=' + result.maxAbsResidual_uJ.toFixed(3) + 'µJ';
    if (kind === 'ef') return 'B−A=' + fmtSci(result.dRpmBA, 4) + 'rpm · 功收支比=' + fmtSci(result.ratioWorkB, 5) + ' · C−B闭合=' + result.closePct.toFixed(4) + '%';
    if (kind === 'finite') return 'n=' + result.nseg + ' · RMS差=' + (100 * (result.relRms || 0)).toFixed(4) + '% · 闭合积分=' + fmtSci(result.cycleWorkFinite_J, 3) + 'J';
    if (kind === 'casimir') return 'F=' + fmtSci(result.F_N, 5) + 'N · U=' + fmtSci(result.U_J, 5) + 'J · U/E_kick80=' + fmtSci(result.ratio_U_to_KE80, 4);
    return '';
  }

  function recordWorkbenchRun(kind, paramsBefore, result, label, summary) {
    const spec = WORKBENCH_EXPERIMENTS[kind];
    const record = {
      id: 'R' + String(++workbenchState.serial).padStart(2, '0'),
      createdAt: new Date().toISOString(), version: WORKBENCH_VERSION,
      kind, label: label || (spec ? spec.label : '当前实时状态'),
      params: cloneData(paramsBefore), metrics: workbenchMetrics(kind, result),
      summary: summary || workbenchSummary(kind, result), result: cloneData(result)
    };
    workbenchState.runs.push(record);
    if (workbenchState.runs.length > 12) workbenchState.runs.shift();
    renderRunComparison();
    return record;
  }

  function captureCurrentRun() {
    const s = workbenchStatus();
    const result = {
      rpm: s.rpm, t_s: s.t_s, total_J: s.total_J, heat_mJ: s.heat_mJ,
      work_mJ: s.work_mJ, hypWork_mJ: s.hypWork_mJ,
      residual_uJ: s.residual_uJ, envWork_uJ: s.envWork_uJ, guard: s.guard
    };
    const record = recordWorkbenchRun('current', params, result, '当前实时快照', 't=' + s.t_s.toFixed(3) + 's · rpm=' + s.rpm.toFixed(6) + ' · 残差=' + fmtSci(s.residual_uJ, 4) + 'µJ');
    setExperimentProgress('已保存 ' + record.id + '：当前参数与实时遥测（不是已完成的闭环审计）。', 'done');
    return record;
  }

  function formatWorkbenchValue(v) {
    if (Array.isArray(v)) return '[' + v.map(formatWorkbenchValue).join(', ') + ']';
    if (typeof v === 'number') return Number.isFinite(v) ? (Math.abs(v) > 0 && Math.abs(v) < 1e-4 ? v.toExponential(4) : String(+v.toFixed(8))) : String(v);
    return String(v);
  }

  function compareWorkbenchRuns(idA, idB) {
    const a = workbenchState.runs.find((r) => r.id === idA), b = workbenchState.runs.find((r) => r.id === idB);
    if (!a || !b) return { ok: false, text: '请选择两个有效快照。', parameterDiffs: [], metricDiffs: [] };
    const keys = Array.from(new Set([...Object.keys(a.params || {}), ...Object.keys(b.params || {})])).sort();
    const parameterDiffs = [];
    for (const k of keys) {
      const av = a.params?.[k], bv = b.params?.[k];
      if (JSON.stringify(av) !== JSON.stringify(bv)) parameterDiffs.push({ key: k, A: av, B: bv });
    }
    const metricKeys = Array.from(new Set([...Object.keys(a.metrics || {}), ...Object.keys(b.metrics || {})])).sort();
    const metricDiffs = [];
    for (const k of metricKeys) {
      const av = a.metrics?.[k], bv = b.metrics?.[k];
      if (JSON.stringify(av) !== JSON.stringify(bv)) metricDiffs.push({ key: k, A: av, B: bv, delta: typeof av === 'number' && typeof bv === 'number' ? bv - av : null });
    }
    const lines = [a.id + '（' + a.label + '） → ' + b.id + '（' + b.label + '）', '版本：' + a.version + ' → ' + b.version + '；参数差 ' + parameterDiffs.length + ' 项；指标差 ' + metricDiffs.length + ' 项。'];
    lines.push('', '[参数差 · B−A]');
    if (!parameterDiffs.length) lines.push('无：两次实验的参数完全一致。');
    for (const d of parameterDiffs.slice(0, 40)) lines.push(d.key + ': ' + formatWorkbenchValue(d.A) + ' → ' + formatWorkbenchValue(d.B));
    if (parameterDiffs.length > 40) lines.push('…另有 ' + (parameterDiffs.length - 40) + ' 项，完整值见导出 JSON。');
    lines.push('', '[指标差 · B−A]');
    if (!metricKeys.length || !metricDiffs.length) lines.push('无可比较的数值差异。');
    for (const d of metricDiffs) lines.push(d.key + ': ' + formatWorkbenchValue(d.A) + ' → ' + formatWorkbenchValue(d.B) + (d.delta === null ? '' : ' · Δ=' + formatWorkbenchValue(d.delta)));
    lines.push('', '注意：不同实验类型的指标名可能相同但物理含义不同；跨类型对比只作记录，不构成同一实验对照。');
    return { ok: true, A: a.id, B: b.id, parameterDiffs, metricDiffs, text: lines.join('\n') };
  }

  function renderRunComparison() {
    const count = document.getElementById('runCount'); if (!count) return;
    const runs = workbenchState.runs;
    count.textContent = runs.length + ' 次快照';
    const sa = document.getElementById('runSelectA'), sb = document.getElementById('runSelectB');
    const oldA = sa.value, oldB = sb.value;
    const options = runs.map((r) => '<option value="' + r.id + '">' + r.id + ' · ' + r.label + '</option>').join('');
    sa.innerHTML = options || '<option value="">暂无快照</option>';
    sb.innerHTML = options || '<option value="">暂无快照</option>';
    sa.value = runs.some((r) => r.id === oldA) ? oldA : (runs[Math.max(0, runs.length - 2)]?.id || '');
    sb.value = runs.some((r) => r.id === oldB) ? oldB : (runs[runs.length - 1]?.id || '');
    document.getElementById('runCompareHint').textContent = runs.length < 2 ? '至少保存 2 次' : '共 ' + runs.length + ' 次';
    document.getElementById('runCompareOut').textContent = compareWorkbenchRuns(sa.value, sb.value).text;
  }

  function workbenchReport() {
    return {
      schema: 'magnet-motor-lab/run-report/v1', version: WORKBENCH_VERSION,
      exportedAt: new Date().toISOString(), source: 'index.html',
      note: '模型计算记录，不是装置实测；审计 params 为实验开始前配置，result 为对应审计输出。',
      currentStatus: workbenchStatus(), runs: cloneData(workbenchState.runs)
    };
  }

  function exportRunReport() {
    if (!workbenchState.runs.length) throw new Error('请先运行实验或保存当前快照');
    const text = JSON.stringify(workbenchReport(), null, 2) + '\n';
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'magnet-motor-lab-v3.29-run-report.json';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1800);
    return { name: a.download, size: blob.size, runs: workbenchState.runs.length };
  }

  function setExperimentProgress(text, state) {
    const root = document.getElementById('experimentProgress');
    root.classList.toggle('is-running', state === 'running');
    root.classList.toggle('is-done', state === 'done');
    root.classList.toggle('is-error', state === 'error');
    document.getElementById('experimentProgressText').textContent = text;
  }

  function setWorkbenchBusy(kind) {
    workbenchState.active = kind;
    for (const b of document.querySelectorAll('[data-oc-experiment]')) {
      b.disabled = !!kind; b.classList.toggle('is-active', b.dataset.ocExperiment === kind);
    }
  }

  async function runWorkbenchExperiment(kind, opts) {
    const spec = WORKBENCH_EXPERIMENTS[kind];
    if (!spec) throw new Error('未知实验：' + kind);
    if (params.layoutMode !== 'oc') throw new Error('请先切换到 OC MPMM 布局');
    if (workbenchState.active) throw new Error('另一项实验正在运行：' + workbenchState.active);
    const paramsBefore = cloneData(params), started = performance.now();
    setWorkbenchBusy(kind);
    setExperimentProgress(spec.label + ' 正在计算；请等待真实积分/采样完成…', 'running');
    document.getElementById('experimentResult').textContent = spec.label + ' 运行中，尚未产生结论。';
    await new Promise((resolve) => setTimeout(resolve, 30));
    try {
      const result = spec.run(opts);
      const text = spec.format(result), record = recordWorkbenchRun(kind, paramsBefore, result);
      document.getElementById(spec.readout).textContent = text;
      document.getElementById('experimentResult').textContent = record.id + ' · ' + record.label + '\n' + record.summary + '\n完整判据已同步到原实验面板；可导出 JSON 或原 CSV。';
      setExperimentProgress(record.id + ' 完成，用时 ' + ((performance.now() - started) / 1000).toFixed(2) + ' s；参数已恢复到实验前状态。', 'done');
      updateWorkbenchStatus();
      return { record, result };
    } catch (err) {
      document.getElementById('experimentResult').textContent = spec.label + ' 失败：' + (err?.message || err);
      setExperimentProgress('实验失败：' + (err?.message || err), 'error');
      throw err;
    } finally {
      setWorkbenchBusy(null); syncOcAuditUI(); updateWorkbenchStatus();
    }
  }

  function applyWorkbenchPreset(id) {
    if (params.layoutMode !== 'oc') applyLayoutMode('oc');
    if (id === 'baseline') applyOcPreset('drive'); else applyOcPreset('coast');
    params.ocEfOn = false; params.ocEfShield = false; params.ocEfCoilMode = 'open';
    params.ocEfDistUT = 0; params.ocRotorCoulomb = 0; params.ocRotorEddy = 0;
    if (id === 'ef-open') { params.ocEfOn = true; params.ocEfCoilMode = 'open'; }
    if (id === 'ef-load') { params.ocEfOn = true; params.ocEfCoilMode = 'load'; }
    if (id === 'ef-shield') { params.ocEfOn = true; params.ocEfShield = true; params.ocEfCoilMode = 'load'; }
    if (id === 'losses') { params.ocRotorCoulomb = 0.0002; params.ocRotorEddy = 0.00005; }
    workbenchState.preset = id;
    const select = document.getElementById('workbenchPreset'); if (select) select.value = id;
    physics.configure(params); syncControlUI(); resetSim(); sim.playing = true; syncPlayButton(); lastHudDraw = -1e9;
    updateWorkbenchStatus();
    const labels = { baseline: 'v3.28 外驱基线', coast: '零外驱标准阻尼', 'ef-open': 'A 地磁+开路', 'ef-load': 'B 地磁+闭路', 'ef-shield': 'C 屏蔽+闭路', losses: '损耗分解' };
    setExperimentProgress('已应用预设：' + (labels[id] || id) + '。转子 80 rpm；预设只组织条件，不预设实验结论。', 'done');
    return workbenchStatus();
  }

  function bindWorkbench() {
    const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    on('btnApplyWorkbenchPreset', () => applyWorkbenchPreset(document.getElementById('workbenchPreset').value));
    for (const b of document.querySelectorAll('[data-oc-experiment]')) b.addEventListener('click', () => { runWorkbenchExperiment(b.dataset.ocExperiment).catch(() => {}); });
    on('btnCaptureRun', () => captureCurrentRun());
    on('btnExportRunReport', () => {
      try { const x = exportRunReport(); setExperimentProgress('已导出 ' + x.name + '（' + x.size + ' B，含 ' + x.runs + ' 次快照）。', 'done'); }
      catch (err) { setExperimentProgress('导出失败：' + err.message, 'error'); }
    });
    on('btnClearRuns', () => {
      workbenchState.runs.length = 0; renderRunComparison();
      setExperimentProgress('已清空本页内存中的快照；磁盘文件与物理参数未改动。', 'done');
    });
    for (const id of ['runSelectA', 'runSelectB']) document.getElementById(id)?.addEventListener('change', renderRunComparison);
    on('btnOpenWorkbench', () => {
      setPanel(true);
      const target = document.getElementById(params.layoutMode === 'oc' ? 'experimentHub' : 'ocLayoutSection');
      target?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
    renderRunComparison(); updateWorkbenchStatus();
  }
