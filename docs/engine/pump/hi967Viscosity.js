/**
 * Phase 3 — ANSI/HI 9.6.7 Viscosity Correction (Parameter B Method).
 *
 * Benchmarks (Campbell Tip of the Month / ANSI/HI 9.6.7):
 *   B <= 1.0 : C_Q = C_H = C_eta = 1.00 (water-like, no derating)
 *   B = 3.0  : C_Q ~ 0.98, C_H ~ 0.98, C_eta ~ 0.88
 *   B = 7.0  : C_Q ~ 0.91, C_H ~ 0.91, C_eta ~ 0.67 (>30% efficiency drop)
 *   B > 40   : Evaluate Positive-Displacement (PD) pump alternative
 */

export function computeHI967Correction({
  nuCst,
  qBepM3h,
  hBepStageM,
  speedRpm,
  qRatio = 1.0,
}) {
  const nu = Math.max(0.1, nuCst);
  const qBep = Math.max(0.5, qBepM3h);
  const hBep = Math.max(1.0, hBepStageM);
  const n = Math.max(100, speedRpm);

  // Dimensionless Parameter B (SI metric form, ANSI/HI 9.6.7)
  const B = 16.5 * (Math.pow(nu, 0.5) * Math.pow(hBep, 0.0625)) / (Math.pow(qBep, 0.375) * Math.pow(n, 0.25));

  if (B <= 1.0) {
    return {
      B,
      cQ: 1.0,
      cH: 1.0,
      cEta: 1.0,
      cHBep: 1.0,
      pdPumpRecommended: false,
      active: false,
    };
  }

  const logB = Math.log10(Math.min(120, B));
  const cQ = Math.max(0.35, Math.pow(2.71, -0.165 * Math.pow(logB, 3.15)));
  const cHBep = Math.max(0.35, cQ);
  const qr = Math.max(0.0, Math.min(1.4, qRatio));
  const cH = Math.max(0.30, 1.0 - (1.0 - cHBep) * Math.pow(qr, 0.75));
  const bClamped = Math.min(45, B);
  const cEta = Math.max(0.12, Math.pow(bClamped, -(0.0547 * Math.pow(bClamped, 0.69))));

  return {
    B,
    cQ,
    cH,
    cEta,
    cHBep,
    pdPumpRecommended: B > 40.0,
    active: true,
  };
}
