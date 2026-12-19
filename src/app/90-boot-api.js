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
    bindWorkbench();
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
      version: '3.29.0',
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
      workbench: {
        status: workbenchStatus, applyPreset: applyWorkbenchPreset, run: runWorkbenchExperiment,
        capture: captureCurrentRun, runs: () => cloneData(workbenchState.runs),
        compare: compareWorkbenchRuns, report: workbenchReport, reportText: () => JSON.stringify(workbenchReport(), null, 2) + '\n',
        clear: () => { workbenchState.runs.length = 0; renderRunComparison(); }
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
