/**
 * Phase 3 — Lobanoff & Ross (Ch. 2, 3, 5) Hydraulic, Impeller & Volute Sizing Core.
 * Layered with ANSI/HI 9.6.7 viscosity corrections and entrained-gas factor C_b.
 */

import { G_STD, fromSI, toSI } from '../units.js';
import { computeHI967Correction } from './hi967Viscosity.js';

// Reference water curve for EBARA TH 50-200 (DN80 x DN50, D2 = 200 mm, 3500 RPM, single stage)
const BASE_CURVE = {
  ratedRpm: 3500,
  ratedDiaM: 0.200,
  qBepM3h: 36.0,
  qMaxM3h: 54.0,
  hShutoffM: 44.5,
  hBepM: 36.0,
  etaBepPct: 74.0,
  npshrMinM: 1.8,
  npshrBepM: 3.1,
  npshrMaxM: 6.4,
};

export function evalWaterStageCurve(qStageM3h, speedRpm, impellerDiaM, stages = 1, doubleSuction = false) {
  const nRatio = Math.max(0.15, speedRpm / BASE_CURVE.ratedRpm);
  const dRatio = Math.max(0.5, impellerDiaM / BASE_CURVE.ratedDiaM);

  // Exact affinity scaling: Q ~ (N/N0)*(D/D0), H ~ (N/N0)^2*(D/D0)^2
  const qBepM3h = BASE_CURVE.qBepM3h * nRatio * dRatio;
  const qMaxM3h = BASE_CURVE.qMaxM3h * nRatio * dRatio;
  const hShutoffStage = BASE_CURVE.hShutoffM * nRatio * nRatio * dRatio * dRatio;
  const hBepStage = BASE_CURVE.hBepM * nRatio * nRatio * dRatio * dRatio;

  const kH = (hShutoffStage - hBepStage) / Math.max(1e-6, qBepM3h * qBepM3h);
  const headStageM = Math.max(1.5, hShutoffStage - kH * qStageM3h * qStageM3h);

  const qFrac = qStageM3h / Math.max(1e-6, qBepM3h);
  const dq = qFrac - 1.0;
  const etaWaterPct = Math.max(18.0, BASE_CURVE.etaBepPct * (1 - 0.68 * dq * dq));

  // Double-suction 1st stage halves flow per eye, reducing NPSHr (~25–33% lower)
  const eyeFactor = doubleSuction ? 0.72 : 1.0;
  const qNpshFrac = Math.max(0, qStageM3h / Math.max(1e-6, qMaxM3h));
  const npshrStage0 = BASE_CURVE.npshrMinM + (BASE_CURVE.npshrMaxM - BASE_CURVE.npshrMinM) * Math.pow(qNpshFrac, 1.85);
  const npshrM = Math.max(0.8, npshrStage0 * nRatio * nRatio * eyeFactor);

  return {
    nRatio,
    dRatio,
    qBepM3h,
    qMaxM3h,
    qFrac,
    headStageM,
    headTotalWaterM: headStageM * stages,
    hBepStageM: hBepStage,
    hShutoffTotalM: hShutoffStage * stages,
    etaWaterPct,
    npshrM,
  };
}

export function solveHydraulics(input, stream) {
  const speedRpm = Math.max(300, Number(input.speedRpm || 3500));
  const stages = Math.max(1, Math.min(8, Math.round(Number(input.stages || 1))));
  const d2M = Math.max(0.08, Number(input.impellerDiaM || 0.200));
  const d2MaxM = Math.max(d2M, Number(input.impellerMaxDiaM || 0.210));
  const b2M = Math.max(0.005, Number(input.impellerExitWidthM || 0.018));
  const dsM = Math.max(0.025, Number(input.suctionPipeIdM || 0.080));
  const ddM = Math.max(0.020, Number(input.dischargePipeIdM || 0.050));
  const qM3s = Math.max(1e-5, Number(input.flowRatedM3S));
  const qM3h = fromSI.m3sToM3h(qM3s);
  const gvfPct = Math.max(0, Number(stream.gasVolumeFractionPct || 0));

  const water = evalWaterStageCurve(qM3h, speedRpm, d2M, stages, Boolean(input.doubleSuctionFirstStage));
  const nuCst = fromSI.paSToCst(stream.dynamicViscosityPaS, stream.densityKgM3);

  // ANSI/HI 9.6.7 viscosity correction
  const vis = computeHI967Correction({
    nuCst,
    qBepM3h: water.qBepM3h,
    hBepStageM: water.hBepStageM,
    speedRpm,
    qRatio: water.qFrac,
  });

  // Entrained gas correction C_b (mildly degrades head & efficiency above 1% GVF)
  const cGasHead = gvfPct <= 0.5 ? 1.0 : Math.max(0.55, 1.0 - 0.035 * gvfPct);
  const cGasEta = gvfPct <= 0.5 ? 1.0 : Math.max(0.60, 1.0 - 0.028 * gvfPct);

  const headStageM = water.headStageM * vis.cH * cGasHead;
  const headTotalM = headStageM * stages;
  const effPct = Math.max(12.0, water.etaWaterPct * vis.cEta * cGasEta);

  // Specific Speed Ns (US) and ns (SI) using per-stage BEP head (Lobanoff & Ross Ch. 2)
  const qBepGpm = fromSI.m3sToGpm(toSI.m3hToM3s(water.qBepM3h));
  const hBepFt = fromSI.mToFt(water.hBepStageM);
  const qEyeGpm = input.doubleSuctionFirstStage ? qBepGpm * 0.5 : qBepGpm;
  const nsUS = (speedRpm * Math.sqrt(qBepGpm)) / Math.pow(Math.max(1, hBepFt), 0.75);
  const nsSI = nsUS / 51.64;

  // Suction Specific Speed Nss (US & SI)
  const qOpGpm = fromSI.m3sToGpm(qM3s);
  const qOpEyeGpm = input.doubleSuctionFirstStage ? qOpGpm * 0.5 : qOpGpm;
  const npshrFt = fromSI.mToFt(water.npshrM);
  const nssUS = (speedRpm * Math.sqrt(Math.max(1, qOpEyeGpm))) / Math.pow(Math.max(0.5, npshrFt), 0.75);
  const nssSI = nssUS / 51.64;

  // NPSHA = (P1 - Pv) / (rho * g)
  const npshaM = Math.max(0, (stream.pressurePa - stream.vaporPressurePa) / (stream.densityKgM3 * G_STD));
  const npshMarginM = npshaM - water.npshrM;
  const npshRatio = water.npshrM > 0 ? npshaM / water.npshrM : 99;

  // Lobanoff & Ross Ch. 3 & 5 Geometry Checks
  const d2In = fromSI.mToIn(d2M);
  const b2In = fromSI.mToIn(b2M);
  const hTotalFt = fromSI.mToFt(headTotalM);
  const hStageFt = fromSI.mToFt(headStageM);
  const ku = (d2In * speedRpm) / (1840 * Math.sqrt(Math.max(1, hStageFt)));
  const k3 = Math.max(0.32, Math.min(0.60, 0.50 - 0.00004 * nsUS));
  const a8In2 = (0.04 * qOpGpm) / (k3 * Math.sqrt(Math.max(1, hStageFt)));
  const a8Mm2 = a8In2 * 645.16;
  const trimPct = ((d2MaxM - d2M) / d2MaxM) * 100;

  // Radial thrust Fr (lbf -> N): single volute max K = 0.36 at shutoff; double volute much lower
  const qRatioOp = water.qFrac;
  const sg = stream.densityKgM3 / 999.0;
  const kThrust =
    input.voluteType === 'double'
      ? 0.06 + 0.12 * Math.abs(1 - qRatioOp)
      : Math.max(0.05, 0.36 * Math.abs(1 - Math.pow(Math.min(1.3, qRatioOp), 2)) + 0.04);
  const frLbf = (kThrust * hStageFt * d2In * b2In * sg) / 2.31;
  const radialThrustN = toSI.lbfToN(frLbf);

  // Pipe velocities
  const areaS = Math.PI * 0.25 * dsM * dsM;
  const areaD = Math.PI * 0.25 * ddM * ddM;
  const vSuctionMS = qM3s / areaS;
  const vDischargeMS = qM3s / areaD;

  // Pressures & Incompressible Brake Power (BHP)
  const deltaPPa = stream.densityKgM3 * G_STD * headTotalM;
  const dischargePressPa = stream.pressurePa + deltaPPa;
  const massFlowKgS = qM3s * stream.densityKgM3;
  const hydraulicPowerW = massFlowKgS * G_STD * headTotalM;
  const bhpW = hydraulicPowerW / (effPct / 100);
  const waterTestBhpW = (998.0 * G_STD * qM3s * water.headTotalWaterM) / (water.etaWaterPct / 100);
  const deltaTC = (bhpW * (1 - effPct / 100)) / Math.max(0.05, massFlowKgS * stream.specificHeatJKgK);

  // POR / AOR / MCSF operating region
  const porMin = 0.70 * water.qBepM3h * vis.cQ;
  const porMax = 1.20 * water.qBepM3h * vis.cQ;
  const aorMin = 0.50 * water.qBepM3h * vis.cQ;
  const aorMax = 1.25 * water.qBepM3h * vis.cQ;
  const mcsf = 0.35 * water.qBepM3h * vis.cQ;
  const operatingZone =
    qM3h < mcsf
      ? 'BELOW MCSF'
      : qM3h > aorMax
      ? 'RUNOUT'
      : qM3h >= porMin && qM3h <= porMax
      ? 'POR'
      : 'AOR';

  // Generate curve sweep arrays for interactive SVG plotting
  const qPlotMax = Math.max(56, water.qMaxM3h * 1.05);
  const curves = [];
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const qp = (water.qMaxM3h * i) / steps;
    const wPt = evalWaterStageCurve(qp, speedRpm, d2M, stages, Boolean(input.doubleSuctionFirstStage));
    const vPt = computeHI967Correction({
      nuCst,
      qBepM3h: water.qBepM3h,
      hBepStageM: water.hBepStageM,
      speedRpm,
      qRatio: wPt.qFrac,
    });
    const hDerated = wPt.headTotalWaterM * vPt.cH * cGasHead;
    const hSys = Math.max(0, Number(input.staticElevationM || 18) + Number(input.pipeLossCoeff || 0.011) * qp * qp);
    curves.push({
      qM3h: qp,
      hWaterM: wPt.headTotalWaterM,
      hDeratedM: hDerated,
      hSysM: hSys,
      etaWaterPct: wPt.etaWaterPct,
      etaDeratedPct: Math.max(12, wPt.etaWaterPct * vPt.cEta * cGasEta),
      npshrM: wPt.npshrM,
    });
  }

  return {
    speedRpm,
    stages,
    qM3s,
    qM3h,
    qBepM3h: water.qBepM3h * vis.cQ,
    qBepWaterM3h: water.qBepM3h,
    qPlotMaxM3h: qPlotMax,
    qRatio: qRatioOp,
    porMinM3h: porMin,
    porMaxM3h: porMax,
    aorMinM3h: aorMin,
    aorMaxM3h: aorMax,
    mcsfM3h: mcsf,
    operatingZone,
    headStageM,
    headTotalM,
    headTotalWaterM: water.headTotalWaterM,
    effPct,
    etaWaterPct: water.etaWaterPct,
    npshaM,
    npshrM: water.npshrM,
    npshMarginM,
    npshRatio,
    nsUS,
    nsSI,
    nssUS,
    nssSI,
    nuCst,
    vis,
    cGasHead,
    cGasEta,
    ku,
    k3,
    a8Mm2,
    trimPct,
    kThrust,
    radialThrustN,
    vSuctionMS,
    vDischargeMS,
    deltaPPa,
    dischargePressPa,
    massFlowKgS,
    hydraulicPowerW,
    bhpW,
    waterTestBhpW,
    deltaTC,
    curves,
  };
}
