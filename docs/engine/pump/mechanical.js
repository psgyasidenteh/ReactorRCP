/**
 * Phase 4 — Shaft & Bearings (Soderberg, ISO 281 L10h), API 682 Mechanical Seals,
 * Rotordynamics (BPF, Korteweg acoustic speed, Lomakin critical speed), and Master 12-KPI Scorecard.
 */

import { fromSI } from '../units.js';
import { GOVERNING_STANDARDS, SHAFT_MATERIALS, SEAL_FACE_PAIRS } from '../thermo/types.js';

export function solveMechanicalAndSeals(input, stream, hyd, regimeRes, parity) {
  const std = GOVERNING_STANDARDS[input.standard] || GOVERNING_STANDARDS.ASME_B73_1;
  const mat = SHAFT_MATERIALS[input.shaftMat] || SHAFT_MATERIALS['316SS'];
  const face = SEAL_FACE_PAIRS[input.sealFacePair] || SEAL_FACE_PAIRS['Carbon/Ceramic'];

  const dM = Math.max(0.015, Number(input.shaftDiaSealM || 0.035));
  const spanM = Math.max(0.10, Number(input.shaftSpanM || 0.253));
  const aM = Math.max(0.05, Number(input.shaftOverhangM || 0.165));
  const speedRpm = hyd.speedRpm;
  const omega = (speedRpm * 2 * Math.PI) / 60;
  const govPowerW = regimeRes.governingPowerW;
  const frN = hyd.radialThrustN;

  // ------------------------------------------------------------------
  // 1. Shaft Stress, Soderberg Infinite-Life FoS & Seal-Face Deflection
  // ------------------------------------------------------------------
  const torqueNm = omega > 0 ? govPowerW / omega : 0;
  const tauMPa = (16 * torqueNm) / (Math.PI * Math.pow(dM, 3)) / 1e6;
  const sigmaBendMPa = (32 * frN * aM) / (Math.PI * Math.pow(dM, 3)) / 1e6;
  // Soderberg infinite-life fatigue factor of safety (Kt = 1.6 fillet/keyway)
  const kt = 1.6;
  const soderbergInv = (kt * sigmaBendMPa) / mat.enduranceMPa + (Math.sqrt(3) * tauMPa) / mat.yieldMPa;
  const soderbergFoS = soderbergInv > 1e-6 ? 1 / soderbergInv : 99;

  // Cantilever deflection at seal plane: y = F * a^2 * (a + L) / (3 * E * I)
  const E_Pa = mat.E_GPa * 1e9;
  const I_m4 = (Math.PI * Math.pow(dM, 4)) / 64;
  const ySealM = (frN * aM * aM * (aM + spanM)) / (3 * E_Pa * I_m4);
  const ySealMm = ySealM * 1000;

  // ------------------------------------------------------------------
  // 2. ISO 281 Bearing Fatigue Life (L10h) & Oil Viscosity Check
  // ------------------------------------------------------------------
  // DE radial reaction from overhang lever arm
  const rRadialDE = frN * ((aM + spanM) / spanM);
  const rAxialN = 0.18 * frN * (input.regime === 'multistage-bb' && hyd.stages % 2 === 0 ? 0.25 : 1.0);
  const pEqN = Math.max(50, 0.56 * rRadialDE + 1.4 * rAxialN);
  const cDynN = Math.max(1000, Number(input.bearingDynamicC_N || 41000));
  const pExp = input.bearingType === 'roller' ? 10 / 3 : 3.0;
  const l10h = (Math.pow(cDynN / pEqN, pExp) * 1e6) / Math.max(1, 60 * speedRpm);

  // Oil kinematic viscosity at operating bearing temperature (ISO VG 32/46/68/100)
  const vg40 = Number(input.bearingOilIsoVg || 46);
  const tBrgC = Number(input.bearingTempC || 65);
  const oilCst = vg40 * Math.exp(3300 * (1 / (tBrgC + 273.15) - 1 / 313.15));
  const oilSus = fromSI.cstToSus(oilCst);
  const oilOk = oilCst >= 13.1;

  // ------------------------------------------------------------------
  // 3. API 682 4th Ed. Mechanical Seal Analysis & Flush Plan Selection
  // ------------------------------------------------------------------
  const isSealless = Boolean(regimeRes.isSealless);
  const b = Math.max(0.60, Math.min(0.95, Number(input.sealBalanceB || 0.72)));
  const kGrad = 0.5; // liquid face pressure gradient
  const pSpringPa = Number(input.sealSpringPressPa || 2.0e5);
  const pChamberPa = stream.pressurePa + 0.15 * (regimeRes.dischargePressPa - stream.pressurePa);
  const dpSealBar = Math.max(0, (pChamberPa - 101325) / 1e5);
  const pNetBar = dpSealBar * (b - kGrad) + pSpringPa / 1e5;
  const vmMS = (Math.PI * (dM + 0.004) * speedRpm) / 60;
  const pvBarMs = pNetBar * vmMS;
  const pvUtilPct = (pvBarMs / face.pvLimitBarMs) * 100;
  const aFaceM2 = Math.PI * (dM + 0.004) * Number(input.sealFaceWidthM || 0.0045);
  const heatSealW = pvBarMs * 1e5 * face.frictionCoeff * aFaceM2;
  const vaporMarginBar = (pChamberPa - stream.vaporPressurePa) / 1e5;
  const tC = stream.temperatureK - 273.15;

  let api682Plan = 'Plan 11 (Discharge Recirc.)';
  if (isSealless) {
    api682Plan = 'Sealless Mag-Drive (No Mech. Seal)';
  } else if (input.hazardClass === 'toxic' || input.hazardClass === 'flammable') {
    api682Plan = vaporMarginBar < 1.7 ? 'Plan 53B (Pressurized Dual Barrier)' : 'Plan 52 / 53A (Dual Seal)';
  } else if (input.regime === 'slurry') {
    api682Plan = 'Plan 31 / 32 (Cyclone / Clean Flush)';
  } else if (input.hazardClass === 'crystallizing') {
    api682Plan = 'Plan 62 (External Quench Drain)';
  } else if (tC > 120) {
    api682Plan = 'Plan 21 / 23 (Cooled Recirc. w/ HX)';
  } else if (input.regime === 'vertical-sealless') {
    api682Plan = 'Plan 13 / 14 (Vertical Venting)';
  }

  // ------------------------------------------------------------------
  // 4. Vibration & Rotordynamics (BPF, Korteweg, Lomakin, Critical Speed)
  // ------------------------------------------------------------------
  const freq1xHz = speedRpm / 60;
  const zV = Math.max(4, Math.round(Number(input.vaneCount || 6)));
  const bpfHz = zV * freq1xHz;

  // Korteweg elastic-pipe acoustic wave speed: a = c / sqrt(1 + (K_f / E_steel)*(D/t))
  const dPipeM = Math.max(0.025, Number(input.dischargePipeIdM || 0.050));
  const tWallM = Math.max(0.002, Number(input.pipeWallThicknessM || 0.0045));
  const kFluid = Number(stream.bulkModulusPa || 2.15e9);
  const ePipeSteel = 200e9;
  const aAcousticMS = stream.soundSpeedMS / Math.sqrt(1 + (kFluid / ePipeSteel) * (dPipeM / tWallM));
  const quarterWaveM = aAcousticMS / (4 * bpfHz);
  const halfWaveM = aAcousticMS / (2 * bpfHz);

  // First lateral critical speed with Lomakin wear-ring stiffness shift
  const crMm = Math.max(0.08, Number(input.wearRingClearM || 0.00020) * 1000);
  const lomakinBoost = 1.0 + 0.14 * Math.min(2.0, (0.25 / crMm)) * (Math.max(1, hyd.headStageM) / 36);
  const nCritDryRpm = (30 / Math.PI) * Math.sqrt((3 * E_Pa * I_m4) / (Math.max(0.8, 3.8 * (dM / 0.035) ** 2) * aM * aM * (aM + spanM)));
  const nCritWetRpm = Math.min(28000, nCritDryRpm * Math.sqrt(lomakinBoost));
  const critMarginPct = (Math.abs(nCritWetRpm - speedRpm) / speedRpm) * 100;
  const logDec = 0.42 + 0.12 * lomakinBoost;
  const rotorMassKg = 14.0 * Math.pow(dM / 0.035, 2) * hyd.stages;
  const unbalanceLimitGmm = (4 * rotorMassKg * 9.81 * 0.102 * 6.35) / Math.max(100, speedRpm); // API 610 residual ~4W/N

  // ------------------------------------------------------------------
  // 5. Master 12-Row KPI Pass / Warn / Fail Gate Scorecard
  // ------------------------------------------------------------------
  const driverMargin = input.motorRatedW / Math.max(1, govPowerW);
  const gate = (id, label, valueText, targetText, status, formula, standardRef) => ({
    id,
    label,
    valueText,
    targetText,
    status,
    formula,
    standardRef,
  });

  const kpis = [
    gate(
      'npshMargin',
      'NPSH Margin',
      `${hyd.npshMarginM >= 0 ? '+' : ''}${hyd.npshMarginM.toFixed(2)} m (R=${hyd.npshRatio.toFixed(2)})`,
      `≥ 1.0 m (R ≥ 1.2)`,
      hyd.npshMarginM >= 1.0 && hyd.npshRatio >= 1.2 ? 'pass' : (hyd.npshMarginM >= 0.6 ? 'warn' : 'fail'),
      'NPSHA − NPSHR; R = NPSHA / NPSHR',
      std.label
    ),
    gate(
      'operatingRegion',
      'Operating Region',
      `${hyd.operatingZone} (${(hyd.qRatio * 100).toFixed(0)}% BEP)`,
      'POR 70–120% BEP',
      hyd.operatingZone === 'POR' ? 'pass' : (hyd.operatingZone === 'AOR' ? 'warn' : 'fail'),
      'Q_op / Q_BEP vs POR/AOR/MCSF',
      'API 610 / HI 9.6.3'
    ),
    gate(
      'suctionSpecificSpeed',
      'Suction Specific Speed',
      `${hyd.nssUS.toFixed(0)} US (${hyd.nssSI.toFixed(0)} SI)`,
      '≤ 11,000 US',
      hyd.nssUS <= 11000 ? 'pass' : (hyd.nssUS <= 13000 ? 'warn' : 'fail'),
      'Nss = N · Q_eye^0.5 / NPSHR^0.75',
      'Lobanoff & Ross Ch. 2'
    ),
    gate(
      'viscosityParamB',
      'Viscosity Parameter B',
      `B = ${hyd.vis.B.toFixed(2)} (Cη ${hyd.vis.cEta.toFixed(2)})`,
      '≤ 1.0 (warn ≤ 40)',
      hyd.vis.B <= 1.0 ? 'pass' : (hyd.vis.B <= 40 ? 'warn' : 'fail'),
      '16.5 · ν^0.5 · H^0.0625 / (Q^0.375 · N^0.25)',
      'ANSI/HI 9.6.7'
    ),
    gate(
      'driverMargin',
      'Driver Margin',
      `${driverMargin.toFixed(2)}× (${(govPowerW / 1000).toFixed(2)} / ${(input.motorRatedW / 1000).toFixed(1)} kW)`,
      '1.10–1.25×',
      driverMargin >= 1.10 ? 'pass' : (driverMargin >= 1.0 ? 'warn' : 'fail'),
      'P_motor / max(BHP, GHP)',
      std.label
    ),
    gate(
      'shaftDeflection',
      'Shaft Deflection (Seal)',
      `${ySealMm.toFixed(3)} mm (FoS ${soderbergFoS.toFixed(1)})`,
      `≤ ${std.maxShaftDeflectionMm.toFixed(2)} mm`,
      ySealMm <= std.maxShaftDeflectionMm ? 'pass' : (ySealMm <= 0.13 ? 'warn' : 'fail'),
      'y = F_r · a²(a+L) / (3 E I)',
      std.label
    ),
    gate(
      'bearingL10h',
      'Bearing L10h Life',
      `${l10h > 99999 ? '>100k' : Math.round(l10h).toLocaleString()} h (${oilCst.toFixed(1)} cSt)`,
      `≥ ${std.minL10h.toLocaleString()} h`,
      l10h >= 25000 && oilOk ? 'pass' : (l10h >= 17500 ? 'warn' : 'fail'),
      'L10h = (C/P)^p · 10⁶ / (60N)',
      'ISO 281 / API 610'
    ),
    gate(
      'sealPV',
      'Seal Face PV Limit',
      isSealless ? 'N/A — Sealless' : `${pvBarMs.toFixed(1)} bar·m/s (${pvUtilPct.toFixed(0)}%)`,
      '≤ 75% limit',
      isSealless ? 'na' : (pvUtilPct <= 75 ? 'pass' : (pvUtilPct <= 100 ? 'warn' : 'fail')),
      'PV = [ΔP(b−k) + P_sp] · V_m',
      'API 682 4th Ed.'
    ),
    gate(
      'sealVaporMargin',
      'Seal Vapor Margin',
      isSealless ? 'N/A — Sealless' : `${vaporMarginBar.toFixed(2)} bar`,
      '≥ 1.70 bar',
      isSealless ? 'na' : (vaporMarginBar >= 1.7 ? 'pass' : (vaporMarginBar >= 0.7 ? 'warn' : 'fail')),
      'P_chamber − P_v(T_seal)',
      'API 682 4th Ed.'
    ),
    gate(
      'slurryVelocityRatio',
      'Slurry Velocity Ratio',
      regimeRes.slurry ? `${regimeRes.slurry.velRatio.toFixed(2)}× (V/VL)` : 'N/A — Clear Liquid',
      '≥ 1.15×',
      !regimeRes.slurry ? 'na' : (regimeRes.slurry.velRatio >= 1.15 ? 'pass' : (regimeRes.slurry.velRatio >= 1.0 ? 'warn' : 'fail')),
      'V_pipe / [F_L √(2gD(Ss−1))]',
      'Durand / HI 12.1'
    ),
    gate(
      'criticalSpeedMargin',
      'Critical Speed Margin',
      `${critMarginPct.toFixed(0)}% (Nc≈${Math.round(nCritWetRpm).toLocaleString()} rpm)`,
      '≥ 20%',
      critMarginPct >= 20 ? 'pass' : (critMarginPct >= 15 ? 'warn' : 'fail'),
      '|N_crit − N_op| / N_op (w/ Lomakin)',
      'API 610 Rotordynamics'
    ),
    gate(
      'thermoParityDelta',
      'Thermo Parity Δ%',
      parity.available ? `${parity.maxDeltaPct.toFixed(2)}% (ρ ${parity.deltaRhoPct.toFixed(2)}%)` : 'TS Fast-Path Only',
      '≤ 2.0%',
      !parity.available ? 'na' : (parity.maxDeltaPct <= 2.0 ? 'pass' : (parity.maxDeltaPct <= 5.0 ? 'warn' : 'fail')),
      '|TS Fast Path − DWSIM| / DWSIM',
      'Hybrid Thermo Gate'
    ),
  ];

  const evaluated = kpis.filter((k) => k.status !== 'na');
  const passCount = evaluated.filter((k) => k.status === 'pass').length;
  const warnCount = evaluated.filter((k) => k.status === 'warn').length;
  const failCount = evaluated.filter((k) => k.status === 'fail').length;

  return {
    standard: std,
    shaft: {
      material: mat.name,
      diaSealM: dM,
      torqueNm,
      tauMPa,
      sigmaBendMPa,
      soderbergFoS,
      ySealMm,
    },
    bearings: {
      rRadialDE_N: rRadialDE,
      rAxialN,
      pEqN,
      l10h,
      oilIsoVg: vg40,
      oilCst,
      oilSus,
      oilOk,
    },
    seal: {
      isSealless,
      facePair: face.name,
      balanceB: b,
      pNetBar,
      vmMS,
      pvBarMs,
      pvUtilPct,
      heatSealW,
      startupPowerW: heatSealW * 5,
      vaporMarginBar,
      api682Plan,
    },
    rotordynamics: {
      freq1xHz,
      bpfHz,
      aAcousticMS,
      quarterWaveM,
      halfWaveM,
      nCritWetRpm,
      critMarginPct,
      lomakinBoost,
      logDec,
      unbalanceLimitGmm,
      maxVibrationMmS: std.maxVibrationMmS,
    },
    kpis,
    summary: {
      passCount,
      warnCount,
      failCount,
      totalActive: evaluated.length,
    },
  };
}
