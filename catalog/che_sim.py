"""
Chemical Engineering simulation & scale-up calculations for De Dietrich OPX AE OptiMix reactors.
Uses exact datasheet geometry (d1, d4, heating_area_m2, nominal_capacity_l, MAWP/Tmax)
combined with standard Rushton/OptiMix baffled-tank correlations and batch energy/mole balances.
"""

import math
from typing import Dict, List

import numpy as np

from catalog.specs import ALL_REACTORS_CATALOG, AnyReactorSpec

FLUID_PRESETS: Dict[str, dict] = {
    "water_20c": {
        "name": "Water (20 °C)",
        "rho": 998.2,       # kg/m3
        "mu": 0.001002,     # Pa.s
        "cp": 4184.0,       # J/(kg.K)
        "k": 0.598,         # W/(m.K)
        "antoine_a": 8.07131, "antoine_b": 1730.63, "antoine_c": 233.426,  # mmHg, degC
    },
    "toluene_25c": {
        "name": "Toluene (25 °C)",
        "rho": 862.3,
        "mu": 0.000560,
        "cp": 1710.0,
        "k": 0.131,
        "antoine_a": 6.95464, "antoine_b": 1344.8, "antoine_c": 219.482,
    },
    "glycerol_50pct": {
        "name": "50% Aqueous Glycerol (25 °C)",
        "rho": 1126.0,
        "mu": 0.0060,
        "cp": 3450.0,
        "k": 0.42,
        "antoine_a": 8.07131, "antoine_b": 1730.63, "antoine_c": 233.426,
    },
    "polymer_viscous": {
        "name": "Viscous Polymer Solution (200 cP)",
        "rho": 1040.0,
        "mu": 0.200,
        "cp": 2200.0,
        "k": 0.20,
        "antoine_a": 6.95464, "antoine_b": 1344.8, "antoine_c": 219.482,
    },
}

UTILITY_PRESETS: Dict[str, dict] = {
    "steam_140c": {"name": "LP Steam (140 °C)", "t_j": 140.0, "h_j": 3500.0},
    "thermal_oil_180c": {"name": "Thermal Oil (180 °C)", "t_j": 180.0, "h_j": 950.0},
    "cooling_water_15c": {"name": "Cooling Water (15 °C)", "t_j": 15.0, "h_j": 1800.0},
    "brine_glycol_m10c": {"name": "Chilled Glycol (-10 °C)", "t_j": -10.0, "h_j": 1100.0},
}


def _eff_d4(spec: AnyReactorSpec) -> float:
    return getattr(spec, "d4", None) or getattr(spec, "d5")


def compute_mixing(spec: AnyReactorSpec, rpm: float, fill_pct: float, fluid_key: str, baffled: bool = True) -> dict:
    """Compute impeller Reynolds number, power draw, P/V, tip speed, blend time, and vortex estimate."""
    fl = FLUID_PRESETS.get(fluid_key, FLUID_PRESETS["water_20c"])
    rho = fl["rho"]
    mu = fl["mu"]
    d4_val = _eff_d4(spec)
    d4_m = d4_val * 0.001
    d1_m = spec.d1 * 0.001
    n_rps = max(0.0, rpm) / 60.0
    vol_m3 = max(0.005, (spec.nominal_capacity_l * (fill_pct / 65.0)) * 0.001)
    vol_m3 = min(vol_m3, spec.total_capacity_l * 0.001)

    re = (rho * n_rps * (d4_m ** 2)) / mu if n_rps > 0 else 0.0
    if re < 10:
        regime = "Creeping / Laminar"
    elif re < 10000:
        regime = "Transitional"
    else:
        regime = "Turbulent"

    # Typical OptiMix pitched/retreat hydrofoil Power Number Np (~1.25 baffled, ~0.45 unbaffled) & Nq (~0.62)
    np_base = 1.25 if baffled else 0.45
    if re <= 0:
        np_eff = 0.0
    elif re < 100:
        np_eff = np_base + 48.0 / max(re, 1.0)
    else:
        np_eff = np_base

    power_w = np_eff * rho * (n_rps ** 3) * (d4_m ** 5)
    p_per_v_wl = (power_w / (vol_m3 * 1000.0)) if vol_m3 > 0 else 0.0
    tip_speed = math.pi * n_rps * d4_m
    pumping_lps = 0.62 * n_rps * (d4_m ** 3) * 1000.0
    # Correlation theta_95 ~ 5.2 * (d1/d4)^2 / N (baffled) or 2.4x slower unbaffled
    blend_time_s = (5.2 * ((d1_m / d4_m) ** 2) / n_rps) * (1.0 if baffled else 2.4) if n_rps > 0 else float("inf")

    # Froude number & vortex depression fraction (suppressed ~85% by OptiMix 3 wall baffles)
    fr = ((n_rps ** 2) * d4_m) / 9.81
    vortex_depth_mm = (fr * spec.d1 * (0.12 if baffled else 0.72))
    vortex_risk = (not baffled and vortex_depth_mm > spec.h1 * 0.30) or (fill_pct < 25 and rpm > 140)

    return {
        "fluid_name": fl["name"],
        "reynolds": round(re, 1),
        "regime": regime,
        "power_number_np": round(np_eff, 3),
        "shaft_power_w": round(power_w, 2),
        "power_per_vol_w_per_l": round(p_per_v_wl, 3),
        "tip_speed_m_s": round(tip_speed, 2),
        "pumping_l_per_s": round(pumping_lps, 2),
        "blend_time_s": None if math.isinf(blend_time_s) else round(blend_time_s, 1),
        "froude": round(fr, 4),
        "vortex_depth_mm": round(vortex_depth_mm, 1),
        "vortex_risk": vortex_risk,
        "volume_l": round(vol_m3 * 1000.0, 1),
    }


def _estimate_overall_u(spec: AnyReactorSpec, rpm: float, fluid_key: str, utility_key: str) -> float:
    """
    Estimate overall heat-transfer coefficient U (W/m2.K) using glass-lined steel
    wall resistance (1.2 mm enamel k=1.0 W/m.K + 10 mm steel k=45 W/m.K) + Seider-Tate internal h_i.
    """
    fl = FLUID_PRESETS.get(fluid_key, FLUID_PRESETS["water_20c"])
    ut = UTILITY_PRESETS.get(utility_key, UTILITY_PRESETS["steam_140c"])
    d1_m = spec.d1 * 0.001
    d4_m = _eff_d4(spec) * 0.001
    n_rps = max(0.05, rpm / 60.0)
    re = max(10.0, (fl["rho"] * n_rps * (d4_m ** 2)) / fl["mu"])
    pr = (fl["cp"] * fl["mu"]) / fl["k"]
    nu = 0.54 * (re ** 0.67) * (pr ** 0.33)
    h_i = (nu * fl["k"]) / d1_m
    h_i = max(80.0, min(h_i, 4500.0))
    if rpm < 1:
        h_i = 95.0  # Natural convection only if agitator tripped!

    r_wall = (0.0012 / 1.0) + (0.010 / 45.0) + 0.0002  # glass + steel + fouling
    u = 1.0 / ((1.0 / h_i) + r_wall + (1.0 / ut["h_j"]))
    return round(u, 1)


def _vapor_pressure_bar(fl: dict, temp_c: float) -> float:
    """Antoine equation -> vapor pressure (bar abs) + 1.013 bar N2 blanket."""
    t_clamped = max(-25.0, min(temp_c, 220.0))
    log10_p_mmhg = fl["antoine_a"] - fl["antoine_b"] / (t_clamped + fl["antoine_c"])
    p_bar = (10 ** log10_p_mmhg) * 0.00133322
    return p_bar


def simulate_thermal_reaction(
    spec: AnyReactorSpec,
    rpm: float,
    fill_pct: float,
    fluid_key: str,
    utility_key: str,
    t0_c: float = 25.0,
    reaction_enabled: bool = False,
    ca0_mol_l: float = 2.0,
    delta_h_kj_mol: float = -85.0,
    duration_min: float = 45.0,
) -> dict:
    """
    Integrate transient batch energy & mole balance over `duration_min` minutes:
      m*Cp * dT/dt = U*A*(Tj - T) + (-dH_r)*r_A*V
      dCa/dt = -k(T)*Ca,  k(T) = k_ref * exp(-Ea/R * (1/T - 1/T_ref))
    """
    fl = FLUID_PRESETS.get(fluid_key, FLUID_PRESETS["water_20c"])
    ut = UTILITY_PRESETS.get(utility_key, UTILITY_PRESETS["steam_140c"])
    u_val = _estimate_overall_u(spec, rpm, fluid_key, utility_key)

    vol_l = max(5.0, spec.nominal_capacity_l * (fill_pct / 65.0))
    vol_m3 = vol_l * 0.001
    mass_kg = vol_m3 * fl["rho"]
    area_m2 = spec.heating_area_m2 * min(1.0, max(0.25, fill_pct / 65.0))
    t_j = ut["t_j"]

    n_steps = 90
    dt_s = (duration_min * 60.0) / n_steps
    t_batch = float(t0_c)
    ca = float(ca0_mol_l) if reaction_enabled else 0.0
    ea_over_r = 7200.0  # K (~60 kJ/mol activation energy)
    k_ref = 0.0018      # 1/s at 333 K (60 C)

    times_min: List[float] = []
    temps_c: List[float] = []
    conv_pct: List[float] = []
    pressures_bar: List[float] = []
    q_rxn_kw: List[float] = []
    q_jacket_kw: List[float] = []

    for step in range(n_steps + 1):
        t_k = t_batch + 273.15
        k_rate = k_ref * math.exp(-ea_over_r * ((1.0 / max(t_k, 220.0)) - (1.0 / 333.15))) if reaction_enabled else 0.0
        rate_mol_ls = k_rate * ca
        q_rxn_w = (-delta_h_kj_mol * 1000.0) * rate_mol_ls * vol_l if reaction_enabled else 0.0
        q_jack_w = u_val * area_m2 * (t_j - t_batch)
        p_gauge = max(-0.5, _vapor_pressure_bar(fl, t_batch) + (0.2 if t_batch > t0_c else 0.0) - 1.013)

        times_min.append(round((step * dt_s) / 60.0, 2))
        temps_c.append(round(t_batch, 2))
        conv_pct.append(round(((ca0_mol_l - ca) / ca0_mol_l) * 100.0, 1) if (reaction_enabled and ca0_mol_l > 0) else 0.0)
        pressures_bar.append(round(p_gauge, 2))
        q_rxn_kw.append(round(q_rxn_w / 1000.0, 2))
        q_jacket_kw.append(round(q_jack_w / 1000.0, 2))

        if step < n_steps:
            # Sub-step 5x for stability
            sub_dt = dt_s / 5.0
            for _ in range(5):
                tk = t_batch + 273.15
                kr = k_ref * math.exp(-ea_over_r * ((1.0 / max(tk, 220.0)) - (1.0 / 333.15))) if reaction_enabled else 0.0
                r_ls = kr * ca
                qr = (-delta_h_kj_mol * 1000.0) * r_ls * vol_l if reaction_enabled else 0.0
                qj = u_val * area_m2 * (t_j - t_batch)
                d_temp = ((qj + qr) / (mass_kg * fl["cp"])) * sub_dt
                t_batch = max(-35.0, min(260.0, t_batch + d_temp))
                ca = max(0.0, ca - r_ls * sub_dt)

    peak_t = max(temps_c)
    peak_p = max(pressures_bar)
    mawp_alarm = peak_p > 6.0 or peak_t > 200.0

    return {
        "u_overall_w_m2k": u_val,
        "effective_area_m2": round(area_m2, 3),
        "jacket_temp_c": t_j,
        "utility_name": ut["name"],
        "peak_temp_c": peak_t,
        "peak_pressure_barg": peak_p,
        "mawp_alarm": mawp_alarm,
        "series": {
            "time_min": times_min,
            "temp_c": temps_c,
            "conversion_pct": conv_pct,
            "pressure_barg": pressures_bar,
            "q_rxn_kw": q_rxn_kw,
            "q_jacket_kw": q_jacket_kw,
        },
    }


def compute_scale_up(base_spec: AnyReactorSpec, base_rpm: float, target_id: str, rule: str) -> dict:
    """Compare heat-transfer A/V ratio and compute scaled RPM under P/V, Tip Speed, or Reynolds rules."""
    target = ALL_REACTORS_CATALOG[target_id]
    d4_1 = _eff_d4(base_spec) * 0.001
    d4_2 = _eff_d4(target) * 0.001

    if rule == "const_pv":
        # N2 = N1 * (D1/D2)^(2/3)
        target_rpm = base_rpm * ((d4_1 / d4_2) ** (2.0 / 3.0))
        rule_label = "Constant Power / Volume (P/V)"
    elif rule == "const_tip":
        # N2 = N1 * (D1/D2)
        target_rpm = base_rpm * (d4_1 / d4_2)
        rule_label = "Constant Tip Speed (πND)"
    else:
        # Constant Reynolds: N2 = N1 * (D1/D2)^2
        target_rpm = base_rpm * ((d4_1 / d4_2) ** 2.0)
        rule_label = "Constant Reynolds Number (Re)"

    av_base = base_spec.heating_area_m2 / (base_spec.nominal_capacity_l * 0.001)
    av_target = target.heating_area_m2 / (target.nominal_capacity_l * 0.001)

    return {
        "base_id": base_spec.model_id,
        "target_id": target.model_id,
        "rule": rule_label,
        "base_rpm": round(base_rpm, 1),
        "target_rpm": round(target_rpm, 1),
        "volume_ratio": round(target.nominal_capacity_l / base_spec.nominal_capacity_l, 2),
        "base_av_m2_per_m3": round(av_base, 2),
        "target_av_m2_per_m3": round(av_target, 2),
        "av_drop_pct": round((1.0 - av_target / av_base) * 100.0, 1),
    }
