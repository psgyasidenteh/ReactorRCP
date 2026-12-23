/**
 * Phase 3 — Five Specialized Pump Regime Strategy Modules.
 *
 * 1. chemical-oh        : ASME B73.1 / ISO 5199 / API 610 OH1-OH6
 * 2. multistage-bb      : BB1-BB5 high-head & double-suction
 * 3. vertical-sealless  : ASME B73.3 / API 685 mag-drive eddy-current & ΔTmag
 * 4. slurry             : ANSI/HI 12.1-12.6 / Warman HR/ER & Durand settling velocity VL
 * 5. compressible-liquid: Lobanoff & Ross Ch. 10 5-step isentropic + PH flash (GHP vs BHP)
 */

import { G_STD } from '../units.js';
import { CONTAINMENT_SHELLS } from '../thermo/types.js';
import { FLUID_LIBRARY, flashPS, flashPH } from '../thermo/tsFastPath.js';

export function solveChemicalOH(input, stream, hyd) {
  const sg = stream.densityKgM3 / 999.0;
  const p2Bar = hyd.dischargePressPa / 1e5;
  const flangeRating = p2Bar > 19.0 ? 'ASME Class 300 / PN40' : 'ASME Class 150 / PN16';
  const waterTestRatio = hyd.waterTestBhpW > 0 ? hyd.bhpW / hyd.waterTestBhpW : 1.0;

  return {
    regime: 'chemical-oh',
    headEffectiveM: hyd.headTotalM,
    effEffectivePct: hyd.effPct,
    governingPowerW: hyd.bhpW,
    bhpW: hyd.bhpW,
    ghpW: null,
    waterTestBhpW: hyd.waterTestBhpW,
    dischargePressPa: hyd.dischargePressPa,
    dischargeTempK: stream.temperatureK + hyd.deltaTC,
    flangeRating,
    highlightLabel: 'OH Water-Test vs Field',
    highlightValue: `${(waterTestRatio * 100).toFixed(0)}% of H₂O BHP`,
    highlightSub: `${flangeRating} · SG ${sg.toFixed(3)}`,
    highlightStatus: hyd.npshMarginM < 0.9 ? 'warn' : 'ok',
    extraRows: [
      ['Shop Water-Test BHP (SG 1.0)', `${(hyd.waterTestBhpW / 1000).toFixed(2)} kW (${(hyd.waterTestBhpW / 745.7).toFixed(2)} HP)`],
      ['Recommended Flange Class', flangeRating],
    ],
  };
}

export function solveMultistageBB(input, stream, hyd) {
  const stages = Math.max(2, hyd.stages);
  const crossoverLossFrac = Math.min(0.14, (stages - 1) * 0.025);
  const headEffectiveM = hyd.headTotalM * (1 - crossoverLossFrac);
  const effEffectivePct = Math.max(18, hyd.effPct * (1 - crossoverLossFrac * 0.6));
  const balanceLeakFrac = stages >= 2 ? 0.032 : 0.0;
  const arrangement = stages % 2 === 0 ? 'Opposed Impellers (Self-Balanced)' : 'Inline + Balance Drum (3.2% leak-off)';
  const axialThrustPct = stages % 2 === 0 ? 12 : 100;
  const massFlowTot = hyd.massFlowKgS * (1 + balanceLeakFrac);
  const powerW = (massFlowTot * G_STD * headEffectiveM) / (effEffectivePct / 100);
  const dischargePressPa = stream.pressurePa + stream.densityKgM3 * G_STD * headEffectiveM;

  return {
    regime: 'multistage-bb',
    headEffectiveM,
    effEffectivePct,
    governingPowerW: powerW,
    bhpW: powerW,
    ghpW: null,
    dischargePressPa,
    dischargeTempK: stream.temperatureK + hyd.deltaTC * (1 + crossoverLossFrac),
    stages,
    balanceLeakFrac,
    arrangement,
    highlightLabel: `${stages}-Stage BB Balance`,
    highlightValue: `${(headEffectiveM / stages).toFixed(1)} m / stage`,
    highlightSub: stages % 2 === 0 ? 'Opposed · Low Thrust' : `Balance Drum (${(balanceLeakFrac * 100).toFixed(1)}%)`,
    highlightStatus: 'ok',
    extraRows: [
      ['Multistage Arrangement', arrangement],
      ['Interstage Crossover Loss', `${(crossoverLossFrac * 100).toFixed(1)}% (${stages - 1} diffusers)`],
      ['Balance-Line Leak-Off', `${(balanceLeakFrac * 100).toFixed(1)}% (${(hyd.qM3h * balanceLeakFrac).toFixed(2)} m³/h)`],
      ['Residual Axial Thrust Index', `${axialThrustPct}% unopposed`],
    ],
  };
}

export function solveVerticalSealless(input, stream, hyd) {
  const shell = CONTAINMENT_SHELLS[input.containmentShell] || CONTAINMENT_SHELLS['Alloy C-276'];
  const eddyLossW = hyd.bhpW * shell.eddyLossFrac;
  const governingPowerW = hyd.bhpW + eddyLossW;
  const flushFrac = Math.max(0.015, Math.min(0.15, Number(input.magFlushFrac || 0.04)));
  const mFlush = Math.max(0.05, hyd.massFlowKgS * flushFrac);
  const deltaTMagC = eddyLossW / (mFlush * stream.specificHeatJKgK);
  const shroudTempK = stream.temperatureK + deltaTMagC;
  const marginBar = (stream.pressurePa - stream.vaporPressurePa) / 1e5;
  const decoupleRatio = input.motorRatedW / Math.max(1, governingPowerW);
  const thermalWarn = deltaTMagC > 12 || marginBar < 1.2;

  return {
    regime: 'vertical-sealless',
    headEffectiveM: hyd.headTotalM,
    effEffectivePct: hyd.effPct * (1 - shell.eddyLossFrac * 0.85),
    governingPowerW,
    bhpW: hyd.bhpW,
    ghpW: null,
    dischargePressPa: hyd.dischargePressPa,
    dischargeTempK: shroudTempK,
    eddyLossW,
    deltaTMagC,
    containmentShell: shell.name,
    isSealless: true,
    highlightLabel: 'Mag-Drive Eddy / ΔT',
    highlightValue: `${(eddyLossW / 1000).toFixed(2)} kW · +${deltaTMagC.toFixed(1)}°C`,
    highlightSub: `${input.containmentShell} (${(shell.eddyLossFrac * 100).toFixed(1)}%)`,
    highlightStatus: deltaTMagC > 18 ? 'danger' : (thermalWarn ? 'warn' : 'ok'),
    extraRows: [
      ['Containment Shell', shell.name],
      ['Eddy-Current Loss', `${(eddyLossW / 1000).toFixed(2)} kW (${(shell.eddyLossFrac * 100).toFixed(1)}% of BHP)`],
      ['Internal Flush ΔT_mag', `+${deltaTMagC.toFixed(2)} °C @ ${(flushFrac * 100).toFixed(1)}% flush`],
      ['Magnetic Torque Margin', `${decoupleRatio.toFixed(2)}× vs. rated driver`],
    ],
  };
}

export function solveSlurry(input, stream, hyd) {
  const solids = stream.solids || {
    massFractionCw: Math.max(0.01, Number(input.cwMassFrac || 0.25)),
    solidDensityKgM3: Math.max(1050, Number(input.solidDensityKgM3 || 2650)),
    solidSG: Number(input.solidDensityKgM3 || 2650) / 999.0,
    d50Microns: Math.max(20, Number(input.d50Microns || 220)),
    abrasionClass: Number(input.abrasionClass || 2),
  };
  const cw = solids.massFractionCw;
  const ss = solids.solidSG;
  const rhoL = stream.carrierDensityKgM3 || 997.0;
  const rhoM = 1 / (cw / solids.solidDensityKgM3 + (1 - cw) / rhoL);
  const cv = (cw * rhoM) / solids.solidDensityKgM3;
  const sm = rhoM / 999.0;

  // Warman / ANSI HI 12.1–12.6 HR & ER head/efficiency derating factors
  const dMm = Math.max(0.02, solids.d50Microns / 1000);
  const hr = Math.max(0.55, 1.0 - Math.min(0.45, 0.58 * cv * Math.pow(ss - 1, 0.55) * Math.pow(dMm / 0.25, 0.22)));
  const er = Math.max(0.50, 1.0 - Math.min(0.50, 0.72 * cv * Math.pow(ss - 1, 0.50) * Math.pow(dMm / 0.25, 0.20)));

  // Durand limiting settling velocity: VL = FL * sqrt(2 * g * D * (Ss - 1))
  const dPipeM = Math.max(0.025, Number(input.dischargePipeIdM || 0.050));
  const fL = Math.max(0.75, Math.min(1.42, 0.65 + 0.55 * Math.pow(cv, 0.35) + 0.18 * Math.log10(Math.max(1.0, solids.d50Microns / 25))));
  const vL = fL * Math.sqrt(2 * G_STD * dPipeM * Math.max(0.05, ss - 1));
  const vPipe = hyd.vDischargeMS;
  const velRatio = vL > 0 ? vPipe / vL : 99;

  const headEffectiveM = hyd.headTotalM * hr;
  const effEffectivePct = Math.max(12, hyd.effPct * er);
  const mDotSlurry = hyd.qM3s * rhoM;
  const powerW = (mDotSlurry * G_STD * headEffectiveM) / (effEffectivePct / 100);
  const dischargePressPa = stream.pressurePa + rhoM * G_STD * headEffectiveM;

  // Automatic wet-end metallurgy selection by abrasion class & pH
  const pH = Number(input.pH ?? 7.0);
  let metallurgy = 'High-Chrome A-532 Cl. III (26–28% Cr)';
  if (pH < 4.5 || pH > 11.0) {
    metallurgy = 'Natural / Bromobutyl Elastomer Liner (Acid/Alkali)';
  } else if (solids.abrasionClass <= 1 && solids.d50Microns < 150) {
    metallurgy = 'Elastomer-Lined (Natural Rubber) Wet End';
  } else if (solids.abrasionClass === 2) {
    metallurgy = 'Ni-Hard 4 / High-Chrome 27% Cr Iron';
  }

  return {
    regime: 'slurry',
    headEffectiveM,
    effEffectivePct,
    governingPowerW: powerW,
    bhpW: powerW,
    ghpW: null,
    dischargePressPa,
    dischargeTempK: stream.temperatureK + hyd.deltaTC,
    slurry: {
      cw,
      cv,
      sm,
      hr,
      er,
      fL,
      vL,
      vPipe,
      velRatio,
      metallurgy,
    },
    highlightLabel: 'Durand V / VL Ratio',
    highlightValue: `${velRatio.toFixed(2)}× (VL ${vL.toFixed(2)} m/s)`,
    highlightSub: `Sm ${sm.toFixed(2)} · HR ${hr.toFixed(2)} · ER ${er.toFixed(2)}`,
    highlightStatus: velRatio < 1.0 ? 'danger' : (velRatio < 1.15 ? 'warn' : 'ok'),
    extraRows: [
      ['Mixture SG (Sm) / Cv', `${sm.toFixed(3)} · Cv = ${(cv * 100).toFixed(1)}% (Cw ${(cw * 100).toFixed(0)}%)`],
      ['HI 12.1 Derating (HR / ER)', `HR = ${hr.toFixed(3)} · ER = ${er.toFixed(3)}`],
      ['Durand Settling VL / Pipe V', `VL = ${vL.toFixed(2)} m/s · V = ${vPipe.toFixed(2)} m/s (${velRatio.toFixed(2)}×)`],
      ['Recommended Wet-End Alloy', metallurgy],
    ],
  };
}

/**
 * Lobanoff & Ross Ch. 10 (pp. 168–172) — Exact 5-Step Compressible Liquid Procedure.
 */
export function solveCompressibleLiquid(input, stream, hyd) {
  const fluid = FLUID_LIBRARY[input.fluidId]?.isCompressibleEOS
    ? FLUID_LIBRARY[input.fluidId]
    : FLUID_LIBRARY.dense_co2;
  const p1Pa = stream.pressurePa;
  const t1K = stream.temperatureK;
  const p2Pa = Number(input.dischargeTargetPressPa || Math.max(p1Pa + 35e5, p1Pa + hyd.deltaPPa * 8));
  const etaP = Math.max(0.25, hyd.effPct / 100);
  const mDot = hyd.massFlowKgS;

  // Step 1: Suction state (H1, v1, S1)
  const h1 = stream.enthalpyJKg;
  const s1 = stream.entropyJKgK;
  const v1 = 1 / stream.densityKgM3;

  // Step 2: Isentropic flash at (P2, S2 = S1)
  const st2s = flashPS(p2Pa, s1, fluid, t1K + 6);
  const deltaHs = Math.max(100, st2s.enthalpyJKg - h1);

  // Step 3: Efficiency-corrected Hc and PH flash at (P2, Hc)
  const hC = h1 + deltaHs / etaP;
  const st2c = flashPH(p2Pa, hC, fluid, st2s.temperatureK + 4);
  const deltaTc = st2c.temperatureK - t1K;
  const v2 = 1 / st2c.densityKgM3;
  const q2M3h = (mDot * v2) * 3600;

  // Step 4: GHP (isentropic/PH enthalpy rise) vs incompressible BHP
  const ghpW = mDot * (hC - h1);
  const incompHeadM = (p2Pa - p1Pa) / (stream.densityKgM3 * G_STD);
  const bhpIncompW = (mDot * G_STD * incompHeadM) / etaP;

  // Step 5: Size shaft & driver for max(GHP, BHP)
  const governingPowerW = Math.max(ghpW, bhpIncompW);
  const ghpOverBhpPct = bhpIncompW > 0 ? ((ghpW - bhpIncompW) / bhpIncompW) * 100 : 0;

  return {
    regime: 'compressible-liquid',
    headEffectiveM: deltaHs / G_STD,
    effEffectivePct: hyd.effPct,
    governingPowerW,
    bhpW: bhpIncompW,
    ghpW,
    dischargePressPa: p2Pa,
    dischargeTempK: st2c.temperatureK,
    compressible: {
      p1Bar: p1Pa / 1e5,
      p2Bar: p2Pa / 1e5,
      t1C: t1K - 273.15,
      t2sC: st2s.temperatureK - 273.15,
      t2cC: st2c.temperatureK - 273.15,
      deltaTc,
      v1,
      v2,
      q2M3h,
      deltaHsKJkg: deltaHs / 1000,
      deltaHcKJkg: (hC - h1) / 1000,
      ghpW,
      bhpIncompW,
      ghpOverBhpPct,
      zIn: stream.compressibilityZ,
      zOut: st2c.compressibilityZ,
    },
    highlightLabel: 'Ch. 10 GHP vs BHP',
    highlightValue: `${(ghpW / 1000).toFixed(1)} vs ${(bhpIncompW / 1000).toFixed(1)} kW`,
    highlightSub: `ΔTc +${deltaTc.toFixed(1)}°C · ${(p1Pa / 1e5).toFixed(0)}→${(p2Pa / 1e5).toFixed(0)} bar`,
    highlightStatus: deltaTc > 15 ? 'warn' : 'ok',
    extraRows: [
      ['EOS Flash (P₁→P₂)', `${(p1Pa / 1e5).toFixed(1)} → ${(p2Pa / 1e5).toFixed(1)} bar (PR-Peneloux)`],
      ['Isentropic / Real ΔT', `+${(st2s.temperatureK - t1K).toFixed(2)} °C (s) / +${deltaTc.toFixed(2)} °C (real)`],
      ['GHP vs Incomp. BHP', `${(ghpW / 1000).toFixed(2)} vs ${(bhpIncompW / 1000).toFixed(2)} kW (${ghpOverBhpPct >= 0 ? '+' : ''}${ghpOverBhpPct.toFixed(1)}%)`],
      ['Density / Z (In → Out)', `${stream.densityKgM3.toFixed(0)}→${st2c.densityKgM3.toFixed(0)} kg/m³ · Z ${stream.compressibilityZ.toFixed(3)}→${st2c.compressibilityZ.toFixed(3)}`],
    ],
  };
}
