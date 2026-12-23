/**
 * Phase 1 — Lossless SI <-> US Customary Unit Converters for ReactorRCP Pump Engine.
 * Internal calculations ALWAYS use strict SI (Pa, K, m3/s, kg/m3, Pa·s, J/kg, J/(kg·K), W, m, N).
 */

export const G_STD = 9.80665; // m/s^2
export const ATM_PA = 101325.0; // Pa
export const BAR_TO_PA = 1e5;
export const PSI_TO_PA = 6894.757293168;
export const FT_TO_M = 0.3048;
export const IN_TO_M = 0.0254;
export const GPM_TO_M3S = 0.0000630901964;
export const M3H_TO_M3S = 1 / 3600;
export const HP_TO_W = 745.6998715822702;
export const LBF_TO_N = 4.4482216152605;
export const R_GAS = 8.31446261815324; // J/(mol·K)

export const toSI = {
  cToK: (c) => c + 273.15,
  fToK: (f) => ((f - 32) * 5) / 9 + 273.15,
  barToPa: (bar) => bar * BAR_TO_PA,
  bargToPaAbs: (barg) => barg * BAR_TO_PA + ATM_PA,
  psiaToPa: (psia) => psia * PSI_TO_PA,
  psigToPaAbs: (psig) => psig * PSI_TO_PA + ATM_PA,
  m3hToM3s: (q) => q * M3H_TO_M3S,
  gpmToM3s: (gpm) => gpm * GPM_TO_M3S,
  ftToM: (ft) => ft * FT_TO_M,
  inToM: (inch) => inch * IN_TO_M,
  mmToM: (mm) => mm * 1e-3,
  cPToPaS: (cp) => cp * 1e-3,
  hpToW: (hp) => hp * HP_TO_W,
  kWToW: (kw) => kw * 1e3,
  lbfToN: (lbf) => lbf * LBF_TO_N,
};

export const fromSI = {
  kToC: (k) => k - 273.15,
  kToF: (k) => ((k - 273.15) * 9) / 5 + 32,
  paToBar: (pa) => pa / BAR_TO_PA,
  paToKpa: (pa) => pa / 1e3,
  paToBarg: (pa) => (pa - ATM_PA) / BAR_TO_PA,
  paToPsia: (pa) => pa / PSI_TO_PA,
  paToPsig: (pa) => (pa - ATM_PA) / PSI_TO_PA,
  m3sToM3h: (q) => q / M3H_TO_M3S,
  m3sToGpm: (q) => q / GPM_TO_M3S,
  mToFt: (m) => m / FT_TO_M,
  mToIn: (m) => m / IN_TO_M,
  mToMm: (m) => m * 1e3,
  mToMils: (m) => (m / IN_TO_M) * 1000,
  paSToCp: (pas) => pas * 1e3,
  paSToCst: (pas, rho) => (pas / Math.max(1e-6, rho)) * 1e6,
  cstToSus: (cst) => (cst < 2 ? 32.6 : cst * 4.632),
  wToKw: (w) => w / 1e3,
  wToHp: (w) => w / HP_TO_W,
  nToLbf: (n) => n / LBF_TO_N,
  kgM3ToSG: (rho) => rho / 999.0,
};

export function fmtUnit(valSI, kind, unitSystem = 'SI') {
  const us = unitSystem === 'US';
  switch (kind) {
    case 'flow':
      return us ? `${fromSI.m3sToGpm(valSI).toFixed(1)} GPM` : `${fromSI.m3sToM3h(valSI).toFixed(1)} m³/h`;
    case 'head':
      return us ? `${fromSI.mToFt(valSI).toFixed(1)} ft` : `${valSI.toFixed(1)} m`;
    case 'pressure_abs':
      return us ? `${fromSI.paToPsia(valSI).toFixed(1)} psia` : `${fromSI.paToBar(valSI).toFixed(2)} bar abs`;
    case 'pressure_g': {
      const v = us ? fromSI.paToPsig(valSI) : fromSI.paToBarg(valSI);
      return `${v >= 0 ? '+' : ''}${v.toFixed(us ? 1 : 2)} ${us ? 'psig' : 'bar g'}`;
    }
    case 'pressure_delta':
      return us ? `${(valSI / PSI_TO_PA).toFixed(1)} psi` : `${fromSI.paToBar(valSI).toFixed(2)} bar`;
    case 'temp':
      return us ? `${fromSI.kToF(valSI).toFixed(1)} °F` : `${fromSI.kToC(valSI).toFixed(1)} °C`;
    case 'delta_temp':
      return us ? `${(valSI * 1.8).toFixed(2)} °F` : `${valSI.toFixed(2)} °C`;
    case 'power':
      return us ? `${fromSI.wToHp(valSI).toFixed(2)} HP` : `${fromSI.wToKw(valSI).toFixed(2)} kW`;
    case 'length_mm':
      return us ? `${fromSI.mToIn(valSI).toFixed(3)} in` : `${fromSI.mToMm(valSI).toFixed(2)} mm`;
    case 'deflection':
      return us ? `${fromSI.mToMils(valSI).toFixed(2)} mils` : `${fromSI.mToMm(valSI).toFixed(3)} mm`;
    case 'velocity':
      return us ? `${fromSI.mToFt(valSI).toFixed(2)} ft/s` : `${valSI.toFixed(2)} m/s`;
    case 'force':
      return us ? `${fromSI.nToLbf(valSI).toFixed(0)} lbf` : `${valSI.toFixed(0)} N`;
    case 'density':
      return us ? `SG ${fromSI.kgM3ToSG(valSI).toFixed(3)}` : `${valSI.toFixed(1)} kg/m³`;
    case 'viscosity':
      return `${fromSI.paSToCp(valSI).toFixed(2)} cP`;
    default:
      return String(valSI);
  }
}
