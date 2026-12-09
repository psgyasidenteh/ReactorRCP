// Client-side Chemical Engineering simulation engine for static GitHub Pages hosting.
// Mirrors catalog/che_sim.py formulas 1:1.

export const FLUID_PRESETS = {
  water_20c: {
    name: 'Water (20 °C)',
    rho: 998.2, mu: 0.001002, cp: 4184.0, k: 0.598,
    antoine_a: 8.07131, antoine_b: 1730.63, antoine_c: 233.426,
  },
  toluene_25c: {
    name: 'Toluene (25 °C)',
    rho: 862.3, mu: 0.000560, cp: 1710.0, k: 0.131,
    antoine_a: 6.95464, antoine_b: 1344.8, antoine_c: 219.482,
  },
  glycerol_50pct: {
    name: '50% Aqueous Glycerol (25 °C)',
    rho: 1126.0, mu: 0.0060, cp: 3450.0, k: 0.42,
    antoine_a: 8.07131, antoine_b: 1730.63, antoine_c: 233.426,
  },
  polymer_viscous: {
    name: 'Viscous Polymer Solution (200 cP)',
    rho: 1040.0, mu: 0.200, cp: 2200.0, k: 0.20,
    antoine_a: 6.95464, antoine_b: 1344.8, antoine_c: 219.482,
  },
};

export const UTILITY_PRESETS = {
  steam_140c: { name: 'LP Steam (140 °C)', t_j: 140.0, h_j: 3500.0 },
  thermal_oil_180c: { name: 'Thermal Oil (180 °C)', t_j: 180.0, h_j: 950.0 },
  cooling_water_15c: { name: 'Cooling Water (15 °C)', t_j: 15.0, h_j: 1800.0 },
  brine_glycol_m10c: { name: 'Chilled Glycol (-10 °C)', t_j: -10.0, h_j: 1100.0 },
};

function effD4(spec) {
  return spec.dimensions_mm.d4 || spec.dimensions_mm.d5;
}

export function computeMixing(spec, rpm, fillPct, fluidKey, baffled = true) {
  const fl = FLUID_PRESETS[fluidKey] || FLUID_PRESETS.water_20c;
  const d4m = effD4(spec) * 0.001;
  const d1m = spec.dimensions_mm.d1 * 0.001;
  const nRps = Math.max(0, rpm) / 60.0;
  let volM3 = Math.max(0.005, spec.nominal_capacity_l * (fillPct / 65.0) * 0.001);
  volM3 = Math.min(volM3, spec.total_capacity_l * 0.001);

  const re = nRps > 0 ? (fl.rho * nRps * d4m * d4m) / fl.mu : 0.0;
  let regime = 'Turbulent';
  if (re < 10) regime = 'Creeping / Laminar';
  else if (re < 10000) regime = 'Transitional';

  const npBase = baffled ? 1.25 : 0.45;
  let npEff = 0.0;
  if (re > 0) npEff = re < 100 ? npBase + 48.0 / Math.max(re, 1.0) : npBase;

  const powerW = npEff * fl.rho * (nRps ** 3) * (d4m ** 5);
  const pvWl = volM3 > 0 ? powerW / (volM3 * 1000.0) : 0.0;
  const tipSpeed = Math.PI * nRps * d4m;
  const pumpingLps = 0.62 * nRps * (d4m ** 3) * 1000.0;
  const blendTimeS = nRps > 0 ? (5.2 * ((d1m / d4m) ** 2) / nRps) * (baffled ? 1.0 : 2.4) : null;

  const fr = (nRps * nRps * d4m) / 9.81;
  const vortexDepthMm = fr * spec.dimensions_mm.d1 * (baffled ? 0.12 : 0.72);
  const vortexRisk = (!baffled && vortexDepthMm > spec.dimensions_mm.h1 * 0.30) || (fillPct < 25 && rpm > 140);

  return {
    fluid_name: fl.name,
    reynolds: Number(re.toFixed(1)),
    regime,
    power_number_np: Number(npEff.toFixed(3)),
    shaft_power_w: Number(powerW.toFixed(2)),
    power_per_vol_w_per_l: Number(pvWl.toFixed(3)),
    tip_speed_m_s: Number(tipSpeed.toFixed(2)),
    pumping_l_per_s: Number(pumpingLps.toFixed(2)),
    blend_time_s: blendTimeS === null ? null : Number(blendTimeS.toFixed(1)),
    froude: Number(fr.toFixed(4)),
    vortex_depth_mm: Number(vortexDepthMm.toFixed(1)),
    vortex_risk: vortexRisk,
    volume_l: Number((volM3 * 1000.0).toFixed(1)),
  };
}

function estimateOverallU(spec, rpm, fluidKey, utilityKey) {
  const fl = FLUID_PRESETS[fluidKey] || FLUID_PRESETS.water_20c;
  const ut = UTILITY_PRESETS[utilityKey] || UTILITY_PRESETS.steam_140c;
  const d1m = spec.dimensions_mm.d1 * 0.001;
  const d4m = effD4(spec) * 0.001;
  const nRps = Math.max(0.05, rpm / 60.0);
  const re = Math.max(10.0, (fl.rho * nRps * d4m * d4m) / fl.mu);
  const pr = (fl.cp * fl.mu) / fl.k;
  const nu = 0.54 * (re ** 0.67) * (pr ** 0.33);
  let hi = (nu * fl.k) / d1m;
  hi = Math.max(80.0, Math.min(hi, 4500.0));
  if (rpm < 1) hi = 95.0;
  const rWall = 0.0012 / 1.0 + 0.010 / 45.0 + 0.0002;
  return Number((1.0 / (1.0 / hi + rWall + 1.0 / ut.h_j)).toFixed(1));
}

function vaporPressureBar(fl, tempC) {
  const tc = Math.max(-25.0, Math.min(tempC, 220.0));
  const log10P = fl.antoine_a - fl.antoine_b / (tc + fl.antoine_c);
  return (10 ** log10P) * 0.00133322;
}

export function simulateThermalReaction(
  spec, rpm, fillPct, fluidKey, utilityKey,
  t0C = 25.0, reactionEnabled = false, ca0MolL = 2.0, deltaHKjMol = -85.0, durationMin = 45.0
) {
  const fl = FLUID_PRESETS[fluidKey] || FLUID_PRESETS.water_20c;
  const ut = UTILITY_PRESETS[utilityKey] || UTILITY_PRESETS.steam_140c;
  const uVal = estimateOverallU(spec, rpm, fluidKey, utilityKey);

  const volL = Math.max(5.0, spec.nominal_capacity_l * (fillPct / 65.0));
  const massKg = volL * 0.001 * fl.rho;
  const areaM2 = spec.heating_area_m2 * Math.min(1.0, Math.max(0.25, fillPct / 65.0));
  const tJ = ut.t_j;

  const nSteps = 90;
  const dtS = (durationMin * 60.0) / nSteps;
  let tBatch = Number(t0C);
  let ca = reactionEnabled ? Number(ca0MolL) : 0.0;
  const eaOverR = 7200.0;
  const kRef = 0.0018;

  const timeMin = [], tempC = [], convPct = [], pressureBarg = [];

  for (let step = 0; step <= nSteps; step++) {
    const pGauge = Math.max(-0.5, vaporPressureBar(fl, tBatch) + (tBatch > t0C ? 0.2 : 0.0) - 1.013);
    timeMin.push(Number(((step * dtS) / 60.0).toFixed(2)));
    tempC.push(Number(tBatch.toFixed(2)));
    convPct.push(reactionEnabled && ca0MolL > 0 ? Number((((ca0MolL - ca) / ca0MolL) * 100.0).toFixed(1)) : 0.0);
    pressureBarg.push(Number(pGauge.toFixed(2)));

    if (step < nSteps) {
      const subDt = dtS / 5.0;
      for (let s = 0; s < 5; s++) {
        const tk = tBatch + 273.15;
        const kr = reactionEnabled ? kRef * Math.exp(-eaOverR * (1.0 / Math.max(tk, 220.0) - 1.0 / 333.15)) : 0.0;
        const rLs = kr * ca;
        const qr = reactionEnabled ? (-deltaHKjMol * 1000.0) * rLs * volL : 0.0;
        const qj = uVal * areaM2 * (tJ - tBatch);
        const dTemp = ((qj + qr) / (massKg * fl.cp)) * subDt;
        tBatch = Math.max(-35.0, Math.min(260.0, tBatch + dTemp));
        ca = Math.max(0.0, ca - rLs * subDt);
      }
    }
  }

  const peakT = Math.max(...tempC);
  const peakP = Math.max(...pressureBarg);
  return {
    u_overall_w_m2k: uVal,
    effective_area_m2: Number(areaM2.toFixed(3)),
    jacket_temp_c: tJ,
    utility_name: ut.name,
    peak_temp_c: peakT,
    peak_pressure_barg: peakP,
    mawp_alarm: peakP > 6.0 || peakT > 200.0,
    series: { time_min: timeMin, temp_c: tempC, conversion_pct: convPct, pressure_barg: pressureBarg },
  };
}

export function computeScaleUp(baseSpec, baseRpm, targetSpec, rule) {
  const d41 = effD4(baseSpec) * 0.001;
  const d42 = effD4(targetSpec) * 0.001;
  let targetRpm = baseRpm;
  let ruleLabel = 'Constant Reynolds Number (Re)';
  if (rule === 'const_pv') {
    targetRpm = baseRpm * ((d41 / d42) ** (2.0 / 3.0));
    ruleLabel = 'Constant Power / Volume (P/V)';
  } else if (rule === 'const_tip') {
    targetRpm = baseRpm * (d41 / d42);
    ruleLabel = 'Constant Tip Speed (πND)';
  } else {
    targetRpm = baseRpm * ((d41 / d42) ** 2.0);
  }
  const avBase = baseSpec.heating_area_m2 / (baseSpec.nominal_capacity_l * 0.001);
  const avTarget = targetSpec.heating_area_m2 / (targetSpec.nominal_capacity_l * 0.001);
  return {
    base_id: baseSpec.model_id,
    target_id: targetSpec.model_id,
    rule: ruleLabel,
    base_rpm: Number(baseRpm.toFixed(1)),
    target_rpm: Number(targetRpm.toFixed(1)),
    volume_ratio: Number((targetSpec.nominal_capacity_l / baseSpec.nominal_capacity_l).toFixed(2)),
    base_av_m2_per_m3: Number(avBase.toFixed(2)),
    target_av_m2_per_m3: Number(avTarget.toFixed(2)),
    av_drop_pct: Number(((1.0 - avTarget / avBase) * 100.0).toFixed(1)),
  };
}
