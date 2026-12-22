"""
Generates real DWSIM-solved thermodynamic fluid sweeps, reaction recipe envelopes,
and downloadable `.dwxmz` DWSIM flowsheets for ReactorRCP v2 (Hybrid Live + Static).

Outputs:
  - SuperExport/Ebara/Ebara_TH50-200_Process.dwxmz
  - SuperExport/DWSIM_Recipes/<recipe_id>.dwxmz
  - process_recipes.json & docs/process_recipes.json
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from catalog.dwsim_bridge import DWSIMBridge  # noqa: E402

SUPER_DIR = ROOT / "SuperExport"
RECIPES_DIR = SUPER_DIR / "DWSIM_Recipes"

PUMP_FLUID_CONFIGS = [
    {
        "fluid_id": "water",
        "name": "Process Water (H₂O)",
        "compound": "Water",
        "property_package": "Steam Tables (IAPWS-IF97)",
        "temps_c": [20.0, 40.0, 60.0, 80.0],
        "suction_p_bar_abs": 1.5,
        "viscosity_cP_25C": 0.89,
        "notes": "Standard aqueous transfer & jacket utility service",
    },
    {
        "fluid_id": "methanol",
        "name": "Methanol (CH₃OH)",
        "compound": "Methanol",
        "property_package": "NRTL",
        "temps_c": [20.0, 35.0, 50.0, 60.0],
        "suction_p_bar_abs": 1.5,
        "viscosity_cP_25C": 0.54,
        "notes": "Volatile alcohol solvent; monitor NPSH margin above 50 °C",
    },
    {
        "fluid_id": "ethanol",
        "name": "Ethanol (C₂H₅OH)",
        "compound": "Ethanol",
        "property_package": "NRTL",
        "temps_c": [20.0, 40.0, 60.0, 72.0],
        "suction_p_bar_abs": 1.5,
        "viscosity_cP_25C": 1.07,
        "notes": "Esterification & pharma extraction solvent transfer",
    },
    {
        "fluid_id": "toluene",
        "name": "Toluene (C₇H₈)",
        "compound": "Toluene",
        "property_package": "Peng-Robinson (PR)",
        "temps_c": [20.0, 40.0, 60.0, 80.0],
        "suction_p_bar_abs": 1.5,
        "viscosity_cP_25C": 0.56,
        "notes": "Aromatic process solvent; low specific gravity reduces shaft kW",
    },
    {
        "fluid_id": "acetone",
        "name": "Acetone (C₃H₆O)",
        "compound": "Acetone",
        "property_package": "NRTL",
        "temps_c": [15.0, 25.0, 40.0, 50.0],
        "suction_p_bar_abs": 1.5,
        "viscosity_cP_25C": 0.31,
        "notes": "Low boiling point (56 °C atm) — ideal cavitation/NPSH stress test",
    },
]

REACTOR_RECIPE_CONFIGS = [
    {
        "recipe_id": "acetic_anhydride_hydrolysis",
        "name": "Acetic Anhydride Hydrolysis",
        "equation": "Ac₂O + H₂O → 2 CH₃COOH",
        "category": "Strongly Exothermic · Cooling-Limited",
        "description": "Acid-catalyzed liquid hydrolysis in glass-lined steel (DD 3009). Strong exotherm governs jacket heat-transfer area sizing.",
        "compounds": ["Acetic anhydride", "Water", "Acetic acid"],
        "property_package": "NRTL",
        "feed_mass_fractions": {"Acetic anhydride": 0.85, "Water": 0.15},
        "stoichiometry": {"Acetic anhydride": -1, "Water": -1, "Acetic acid": 2},
        "base_compound": "Acetic anhydride",
        "default_conversion_pct": 95.0,
        "reacting_phase": "Liquid",
        "feed_T_C": 25.0,
        "reactor_T_C": 55.0,
        "pressure_bar_abs": 1.5,
        "ref_mass_flow_kg_s": 0.5,
        "default_batch_L": 1000,
        "default_cycle_hr": 1.5,
        "default_jacket_T_C": 15.0,
        "jacket_utility": "Chilled Water / Brine (15 °C)",
        "U_W_m2K": 410.0,
        "recommended_rpm": 110,
        "dwxmz_filename": "OPX_Acetic_Anhydride_Hydrolysis.dwxmz",
    },
    {
        "recipe_id": "ethyl_acetate_esterification",
        "name": "Ethyl Acetate Esterification",
        "equation": "CH₃COOH + C₂H₅OH → CH₃COOC₂H₅ + H₂O",
        "category": "Corrosive Acid Batch · Heating/Reflux",
        "description": "Fischer esterification of acetic acid with ethanol. Glass-lined OPX vessel required for organic acid corrosion resistance.",
        "compounds": ["Acetic acid", "Ethanol", "Ethyl acetate", "Water"],
        "property_package": "NRTL",
        "feed_mass_fractions": {"Acetic acid": 0.566, "Ethanol": 0.434},
        "stoichiometry": {"Acetic acid": -1, "Ethanol": -1, "Ethyl acetate": 1, "Water": 1},
        "base_compound": "Acetic acid",
        "default_conversion_pct": 85.0,
        "reacting_phase": "Liquid",
        "feed_T_C": 25.0,
        "reactor_T_C": 75.0,
        "pressure_bar_abs": 1.5,
        "ref_mass_flow_kg_s": 0.5,
        "default_batch_L": 630,
        "default_cycle_hr": 2.0,
        "default_jacket_T_C": 135.0,
        "jacket_utility": "LP Steam / Thermal Fluid (135 °C)",
        "U_W_m2K": 390.0,
        "recommended_rpm": 95,
        "dwxmz_filename": "OPX_Ethyl_Acetate_Esterification.dwxmz",
    },
    {
        "recipe_id": "methyl_acetate_esterification",
        "name": "Methyl Acetate Synthesis",
        "equation": "CH₃COOH + CH₃OH → CH₃COOCH₃ + H₂O",
        "category": "Fine-Chem Batch · Mild Thermal Load",
        "description": "Liquid-phase esterification of methanol and acetic acid at 60 °C under slight positive N₂ blanket pressure.",
        "compounds": ["Acetic acid", "Methanol", "Methyl acetate", "Water"],
        "property_package": "NRTL",
        "feed_mass_fractions": {"Acetic acid": 0.652, "Methanol": 0.348},
        "stoichiometry": {"Acetic acid": -1, "Methanol": -1, "Methyl acetate": 1, "Water": 1},
        "base_compound": "Acetic acid",
        "default_conversion_pct": 88.0,
        "reacting_phase": "Liquid",
        "feed_T_C": 25.0,
        "reactor_T_C": 60.0,
        "pressure_bar_abs": 2.0,
        "ref_mass_flow_kg_s": 0.5,
        "default_batch_L": 250,
        "default_cycle_hr": 1.8,
        "default_jacket_T_C": 120.0,
        "jacket_utility": "Hot Water / LP Steam (120 °C)",
        "U_W_m2K": 400.0,
        "recommended_rpm": 100,
        "dwxmz_filename": "OPX_Methyl_Acetate_Synthesis.dwxmz",
    },
    {
        "recipe_id": "benzene_hydrogenation",
        "name": "Benzene Hydrogenation",
        "equation": "C₆H₆ + 3 H₂ → C₆H₁₂",
        "category": "High-P / High-Exotherm · Half-Coil Duty",
        "description": "High-exotherm catalytic hydrogenation at 5 bar / 160 °C demanding large heat-transfer surface and high-speed OptiMix® dispersion.",
        "compounds": ["Benzene", "Hydrogen", "Cyclohexane"],
        "property_package": "Peng-Robinson (PR)",
        "feed_mass_fractions": {"Benzene": 0.928, "Hydrogen": 0.072},
        "stoichiometry": {"Benzene": -1, "Hydrogen": -3, "Cyclohexane": 1},
        "base_compound": "Benzene",
        "default_conversion_pct": 92.0,
        "reacting_phase": "Mixture",
        "feed_T_C": 40.0,
        "reactor_T_C": 160.0,
        "pressure_bar_abs": 5.0,
        "ref_mass_flow_kg_s": 0.4,
        "default_batch_L": 4000,
        "default_cycle_hr": 3.0,
        "default_jacket_T_C": 45.0,
        "jacket_utility": "Tempered Cooling Oil (45 °C)",
        "U_W_m2K": 360.0,
        "recommended_rpm": 130,
        "dwxmz_filename": "OPX_Benzene_Hydrogenation.dwxmz",
    },
]


def main() -> None:
    bridge = DWSIMBridge()
    if not bridge.is_installed:
        raise SystemExit("DWSIM.MCPServer.exe is required to generate thermodynamic envelopes.")

    RECIPES_DIR.mkdir(parents=True, exist_ok=True)

    pump_fluids_out = []
    pump_dwxmz = SUPER_DIR / "Ebara" / "Ebara_TH50-200_Process.dwxmz"

    print("=== Running DWSIM Pump Fluid Thermodynamic Sweeps ===")
    for fcfg in PUMP_FLUID_CONFIGS:
        points = []
        for idx, t_c in enumerate(fcfg["temps_c"]):
            save_path = str(pump_dwxmz) if (fcfg["fluid_id"] == "water" and idx == 0) else None
            res = bridge.simulate_pump(
                compound=fcfg["compound"],
                property_package=fcfg["property_package"],
                temperature_c=t_c,
                suction_pressure_bar_abs=fcfg["suction_p_bar_abs"],
                mass_flow_kg_s=9.5,
                delta_p_bar=3.5,
                efficiency_pct=74.0,
                save_dwxmz=save_path,
            )
            points.append(
                {
                    "T_C": t_c,
                    "density_kg_m3": res["density_kg_m3"],
                    "vapor_pressure_kPa": res["vapor_pressure_kPa"],
                    "enthalpy_kJ_kg": res["enthalpy_in_kJ_kg"],
                    "ref_head_m": res["head_m"],
                    "ref_npsha_m": res["npsha_m"],
                    "ref_power_kW": res["power_kW"],
                    "ref_delta_T_C": res["delta_T_C"],
                }
            )
            print(
                f"  [{fcfg['fluid_id']:9s}] T={t_c:4.1f} C -> rho={res['density_kg_m3']:7.2f} kg/m3, "
                f"Pv={res['vapor_pressure_kPa']:6.2f} kPa, NPSHa={res['npsha_m']:5.2f} m"
            )
        pump_fluids_out.append(
            {
                "fluid_id": fcfg["fluid_id"],
                "name": fcfg["name"],
                "compound": fcfg["compound"],
                "property_package": fcfg["property_package"],
                "viscosity_cP_25C": fcfg["viscosity_cP_25C"],
                "notes": fcfg["notes"],
                "sweep": points,
            }
        )

    recipes_out = []
    print("\n=== Running DWSIM ConversionReactor Chemical Recipes ===")
    for rcfg in REACTOR_RECIPE_CONFIGS:
        save_path = RECIPES_DIR / rcfg["dwxmz_filename"]
        res = bridge.simulate_reactor(
            compounds=rcfg["compounds"],
            property_package=rcfg["property_package"],
            feed_mass_fractions=rcfg["feed_mass_fractions"],
            stoichiometry=rcfg["stoichiometry"],
            base_compound=rcfg["base_compound"],
            conversion_pct=rcfg["default_conversion_pct"],
            reacting_phase=rcfg["reacting_phase"],
            feed_T_C=rcfg["feed_T_C"],
            reactor_T_C=rcfg["reactor_T_C"],
            pressure_bar_abs=rcfg["pressure_bar_abs"],
            mass_flow_kg_s=rcfg["ref_mass_flow_kg_s"],
            reaction_name=rcfg["recipe_id"],
            save_dwxmz=str(save_path),
        )
        # Also run a sensitivity point at lower conversion (50%) to separate reaction heat vs sensible heat
        res_50 = bridge.simulate_reactor(
            compounds=rcfg["compounds"],
            property_package=rcfg["property_package"],
            feed_mass_fractions=rcfg["feed_mass_fractions"],
            stoichiometry=rcfg["stoichiometry"],
            base_compound=rcfg["base_compound"],
            conversion_pct=50.0,
            reacting_phase=rcfg["reacting_phase"],
            feed_T_C=rcfg["feed_T_C"],
            reactor_T_C=rcfg["reactor_T_C"],
            pressure_bar_abs=rcfg["pressure_bar_abs"],
            mass_flow_kg_s=rcfg["ref_mass_flow_kg_s"],
            reaction_name=rcfg["recipe_id"],
        )
        # Linear decomposition: duty_per_kg_s(X) = sensible_kJ_kg + rxn_kJ_kg_100pct * (X/100)
        x1 = rcfg["default_conversion_pct"] / 100.0
        q1 = res["duty_kW_per_kg_s"]
        q0 = res_50["duty_kW_per_kg_s"]
        rxn_100 = (q1 - q0) / (x1 - 0.5) if abs(x1 - 0.5) > 1e-6 else 0.0
        sensible = q1 - rxn_100 * x1

        print(
            f"  [{rcfg['recipe_id']:28s}] Q({rcfg['default_conversion_pct']:.0f}%)={res['heat_duty_kW']:8.2f} kW "
            f"(rxn100={rxn_100:7.1f} kJ/kg, sens={sensible:6.1f} kJ/kg) rho={res['feed_density_kg_m3']:6.1f} -> saved {save_path.name}"
        )
        recipes_out.append(
            {
                "recipe_id": rcfg["recipe_id"],
                "name": rcfg["name"],
                "equation": rcfg["equation"],
                "category": rcfg["category"],
                "description": rcfg["description"],
                "compounds": rcfg["compounds"],
                "property_package": rcfg["property_package"],
                "feed_mass_fractions": rcfg["feed_mass_fractions"],
                "stoichiometry": rcfg["stoichiometry"],
                "base_compound": rcfg["base_compound"],
                "reacting_phase": rcfg["reacting_phase"],
                "default_conversion_pct": rcfg["default_conversion_pct"],
                "feed_T_C": rcfg["feed_T_C"],
                "reactor_T_C": rcfg["reactor_T_C"],
                "pressure_bar_abs": rcfg["pressure_bar_abs"],
                "default_batch_L": rcfg["default_batch_L"],
                "default_cycle_hr": rcfg["default_cycle_hr"],
                "default_jacket_T_C": rcfg["default_jacket_T_C"],
                "jacket_utility": rcfg["jacket_utility"],
                "U_W_m2K": rcfg["U_W_m2K"],
                "recommended_rpm": rcfg["recommended_rpm"],
                "dwxmz_relpath": f"SuperExport/DWSIM_Recipes/{rcfg['dwxmz_filename']}",
                "dwsim_solution": {
                    "ref_mass_flow_kg_s": rcfg["ref_mass_flow_kg_s"],
                    "ref_heat_duty_kW": res["heat_duty_kW"],
                    "duty_kJ_per_kg_at_default": res["duty_kW_per_kg_s"],
                    "reaction_heat_kJ_per_kg_100pct": round(rxn_100, 3),
                    "sensible_heat_kJ_per_kg": round(sensible, 3),
                    "feed_density_kg_m3": res["feed_density_kg_m3"],
                    "product_density_kg_m3": res["product_density_kg_m3"],
                    "liquid_product_mass_frac": res["liquid_product_mass_frac"],
                    "vapor_flow_frac": round(
                        res["vapor_flow_kg_s"] / max(1e-9, rcfg["ref_mass_flow_kg_s"]), 4
                    ),
                },
            }
        )

    bridge.close()

    payload = {
        "schema_version": "2.0",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "solver_engine": "DWSIM MCP Server v1.0.0 (Headless Automation)",
        "pump_curve_ebara_th50_200": {
            "model_id": "EBARA_TH50_200",
            "rated_rpm": 3500.0,
            "impeller_mm": 200.0,
            "motor_kw": 7.5,
            "motor_hp": 10.0,
            "q_bep_m3_h": 36.0,
            "q_max_m3_h": 54.0,
            "h_shutoff_m": 44.5,
            "h_bep_m": 36.0,
            "eta_bep_pct": 74.0,
            "npshr_min_m": 1.8,
            "npshr_bep_m": 3.1,
            "npshr_max_m": 6.4,
            "dwxmz_relpath": "SuperExport/Ebara/Ebara_TH50-200_Process.dwxmz",
        },
        "pump_fluids": pump_fluids_out,
        "reactor_recipes": recipes_out,
    }

    for dest in (ROOT / "process_recipes.json", ROOT / "docs" / "process_recipes.json"):
        dest.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        print(f"\nWrote {dest} ({dest.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
