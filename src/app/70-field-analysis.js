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

