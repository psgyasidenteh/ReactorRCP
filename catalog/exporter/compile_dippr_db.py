"""
Compiles Technical_Papers/DATA.xlsx (ChemSep / DIPPR temperature-dependent correlations
in strict SI units) into a compact, validated browser JSON database:
    viewer/engine/thermo/dipprDb.json

Verified column offsets (Sheet "DATA"):
  Note: Liquid density, Vapour viscosity, Vapour thermal conductivity, and Antoine
  place coefficient E AFTER Tmax K.
"""

from __future__ import annotations

import json
import math
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import openpyxl

ROOT = Path(__file__).resolve().parents[2]
DATA_XLSX = ROOT / "Technical_Papers" / "DATA.xlsx"
OUT_JSON = ROOT / "viewer" / "engine" / "thermo" / "dipprDb.json"

# (key, eq_col, coeff_cols[A..E], tmin_col, tmax_col)
CORR_BLOCKS: List[Tuple[str, int, List[int], int, int]] = [
    ("rhoL", 21, [22, 23, 24, 25, 28], 26, 27),   # kmol/m3
    ("pv", 31, [32, 33, 34, 35, 36], 37, 38),     # Pa
    ("hvap", 41, [42, 43, 44, 45, 46], 47, 48),   # J/kmol
    ("cpL", 51, [52, 53, 54, 55, 56], 57, 58),    # J/(kmol*K)
    ("cpIG", 61, [62, 63, 64, 65, 66], 67, 68),   # J/(kmol*K)
    ("bVir", 71, [72, 73, 74, 75, 76], 77, 78),   # m3/kmol (signed!)
    ("muL", 81, [82, 83, 84, 85, 86], 87, 88),    # Pa*s
    ("muV", 91, [92, 93, 94, 95, 98], 96, 97),    # Pa*s (E7 after Tmax)
    ("kL", 101, [102, 103, 104, 105, 106], 107, 108),  # W/(m*K)
    ("kV", 111, [112, 113, 114, 115, 118], 116, 117),  # W/(m*K) (E9 after Tmax)
    ("ant", 121, [122, 123, 124, 127, 128], 125, 126), # Pa
    ("sigma", 132, [133, 134, 135, 136, 137], 138, 139),  # N/m
]


def _num(val: Any) -> Optional[float]:
    if val is None or val == "":
        return None
    try:
        x = float(val)
    except (TypeError, ValueError):
        return None
    return x if math.isfinite(x) else None


def _round_sig(x: float, sig: int = 7) -> Any:
    if x == 0.0:
        return 0
    if abs(x) >= 1e-3 and abs(x) < 1e7:
        return round(x, max(0, sig - 1 - int(math.floor(math.log10(abs(x))))))
    return float(f"{x:.{sig - 1}e}")


def slugify(name: str) -> str:
    s = name.strip().lower()
    s = re.sub(r"[^a-z0-9]+", "_", s)
    return s.strip("_")


def eval_eq(eq: int, coeffs: List[float], T: float, tc_k: Optional[float] = None) -> Optional[float]:
    A, B, C, D, E = coeffs
    try:
        if eq == 1:
            return A
        if eq == 2:
            return A + B * T
        if eq == 3:
            return A + B * T + C * T * T
        if eq == 4:
            return A + B * T + C * T * T + D * (T ** 3)
        if eq == 10:
            denom = C + T
            if abs(denom) < 1e-9:
                return None
            return math.exp(A - B / denom)
        if eq == 16:
            return A + math.exp(B / T + C + D * T + E * T * T)
        if eq == 100:
            return A + B * T + C * (T ** 2) + D * (T ** 3) + E * (T ** 4)
        if eq == 101:
            return math.exp(A + B / T + C * math.log(T) + D * (T ** E))
        if eq == 102:
            return (A * (T ** B)) / (1.0 + C / T + D / (T * T))
        if eq == 104:
            return A + B / T + C * 1e6 / (T ** 3) + D * 1e16 / (T ** 8) + E * 1e18 / (T ** 9)
        if eq == 105:
            if C <= 0 or B <= 0:
                return None
            tr_rem = max(1e-6, 1.0 - T / C)
            return A / (B ** (1.0 + (tr_rem ** D)))
        if eq == 106:
            if not tc_k or tc_k <= 0:
                return None
            tr = max(0.01, min(0.999, T / tc_k))
            return A * ((1.0 - tr) ** (B + C * tr + D * tr * tr + E * (tr ** 3)))
        if eq == 107:
            return A + B * ((C / T) / math.sinh(C / T)) ** 2 + D * ((E / T) / math.cosh(E / T)) ** 2
        if eq == 118:
            return math.exp(A + B / (T ** E) + C * math.log(T) + D * T * T)
        if eq == 200:
            if not tc_k or tc_k <= 0:
                return None
            t = max(1e-5, min(0.99, 1.0 - T / tc_k))
            return E * math.exp((A * t + B * (t ** 1.5) + C * (t ** 2.5) + D * (t ** 5)) / (1.0 - t))
    except (ValueError, OverflowError, ZeroDivisionError):
        return None
    return None


def classify_category(name: str, formula: str) -> str:
    n = name.lower()
    f = (formula or "").strip()
    if not ("C" in f and any(ch.isalpha() for ch in f)):
        return "Inorganic & Gases"
    if any(k in n for k in ("chloro", "fluoro", "bromo", "iodo", "halon", "freon", "carbon tetrachloride", "methylene")):
        return "Halogenated & Refrigerants"
    if any(k in n for k in ("anhydride", " acid")):
        return "Organic Acids & Anhydrides"
    if any(k in n for k in ("amine", "amide", "nitrile", "nitro", "pyridine", "aniline", "hydrazine", "urea", "cyan")):
        return "Amines & Nitrogen"
    if any(k in n for k in ("benzene", "toluene", "xylene", "styrene", "phenol", "naphthalene", "cumene", "ethylbenzene", "cresol", "phenyl", "biphenyl", "cymene", "mesitylene", "anisole")):
        return "Aromatics"
    if any(k in n for k in ("glycol", "glycerol", "ol", "methanol", "ethanol", "propanol", "butanol", "pentanol", "hexanol", "octanol", "sorbitol")):
        if not any(k in n for k in ("toluene", "xylene", "glyoxal")):
            return "Alcohols & Glycols"
    if any(k in n for k in ("one", "acetate", "formate", "propionate", "butyrate", "benzoate", "ester", "ether", "oxide", "furan", "dioxane", "aldehyde", "acrolein", "ketone")):
        return "Ketones, Esters & Ethers"
    if any(k in n for k in ("ane", "ene", "yne", "butadiene", "isoprene", "cyclohex", "cyclopent", "pentane", "hexane", "heptane", "octane", "nonane", "decane", "propane", "butane", "ethane", "methane")):
        return "Alkanes & Olefins"
    return "Specialty Organics"


def classify_hazard(name: str, h_comb: Optional[float], tfp_k: Optional[float], tb_k: Optional[float]) -> str:
    n = name.lower()
    toxic_kw = (
        "cyan", "phosgene", "arsine", "chlorine", "fluorine", "bromine",
        "hydrazine", "benzene", "carbon tetrachloride", "chloroform", "aniline",
        "phenol", "formaldehyde", "acrolein", "hydrogen sulfide", "hydrogen fluoride",
        "hydrogen chloride", "mercury", "carbon monoxide", "sulfur dioxide",
        "nitrogen dioxide", "ethylene oxide", "dimethyl sulfate", "pyridine",
        "ammonia", "methyl bromide", "vinyl chloride", "carbon disulfide",
        "nitrobenzene", "toluene diisocyanate", "acrylonitrile",
    )
    if any(k in n for k in toxic_kw):
        return "toxic"
    if tfp_k is not None and tfp_k > 290.0:
        return "crystallizing"
    # Significant heat of combustion => flammable organic fuel/solvent
    if h_comb is not None and h_comb < -5e8:
        if tb_k is None or tb_k < 460.0:
            return "flammable"
    return "benign"


def parse_block(row: Tuple[Any, ...], eq_col: int, coeff_cols: List[int], tmin_col: int, tmax_col: int) -> Optional[List[Any]]:
    eq_raw = _num(row[eq_col])
    tmin = _num(row[tmin_col])
    tmax = _num(row[tmax_col])
    if eq_raw is None or tmin is None or tmax is None or tmax <= tmin:
        return None
    eq = int(round(eq_raw))
    coeffs: List[float] = []
    for c in coeff_cols:
        v = _num(row[c])
        coeffs.append(v if v is not None else 0.0)
    if all(v == 0.0 for v in coeffs):
        return None
    return [eq, _round_sig(coeffs[0]), _round_sig(coeffs[1]), _round_sig(coeffs[2]), _round_sig(coeffs[3]), _round_sig(coeffs[4]), round(tmin, 2), round(tmax, 2)]


def main() -> None:
    wb = openpyxl.load_workbook(DATA_XLSX, read_only=True, data_only=True)
    ws = wb["DATA"]
    rows = iter(ws.iter_rows(values_only=True))
    _hdr = next(rows)

    seen_names: Dict[str, Tuple[Any, ...]] = {}
    total_rows = 0
    for r in rows:
        total_rows += 1
        name = (r[0] or "").strip() if isinstance(r[0], str) else ""
        if name and name not in seen_names:
            seen_names[name] = r

    compounds: Dict[str, Dict[str, Any]] = {}
    skipped: List[Tuple[str, str]] = []
    used_ids: set[str] = set()

    for name, r in sorted(seen_names.items()):
        tc_k = _num(r[2])
        pc_pa = _num(r[3])
        mw = _num(r[10])
        if not tc_k or tc_k <= 0 or not pc_pa or pc_pa <= 0 or not mw or mw <= 0:
            skipped.append((name, "missing Tc/Pc/MW"))
            continue

        corr: Dict[str, List[Any]] = {}
        for key, eq_c, c_cols, tmin_c, tmax_c in CORR_BLOCKS:
            blk = parse_block(r, eq_c, c_cols, tmin_c, tmax_c)
            if blk is not None:
                corr[key] = blk

        required_keys = ("rhoL", "muL", "cpL")
        if any(k not in corr for k in required_keys) or ("pv" not in corr and "ant" not in corr):
            skipped.append((name, f"missing corr ({[k for k in required_keys if k not in corr]})"))
            continue

        # Safe reference temperature in valid liquid overlap
        lo = max(corr[k][6] for k in ("rhoL", "muL", "cpL"))
        hi = min(corr[k][7] for k in ("rhoL", "muL", "cpL"))
        if lo > hi:
            t_ref_k = max(corr["rhoL"][6], min(corr["rhoL"][7], 298.15))
        elif lo <= 298.15 <= hi:
            t_ref_k = 298.15
        else:
            t_ref_k = 0.5 * (lo + hi)

        # Validate required correlations at t_ref_k
        rho_mol = eval_eq(corr["rhoL"][0], corr["rhoL"][1:6], max(corr["rhoL"][6], min(corr["rhoL"][7], t_ref_k)), tc_k)
        mu_ref = eval_eq(corr["muL"][0], corr["muL"][1:6], max(corr["muL"][6], min(corr["muL"][7], t_ref_k)), tc_k)
        cp_mol = eval_eq(corr["cpL"][0], corr["cpL"][1:6], max(corr["cpL"][6], min(corr["cpL"][7], t_ref_k)), tc_k)
        pv_key = "pv" if "pv" in corr else "ant"
        pv_ref = eval_eq(corr[pv_key][0], corr[pv_key][1:6], max(corr[pv_key][6], min(corr[pv_key][7], t_ref_k)), tc_k)

        if (
            rho_mol is None or rho_mol <= 0 or not math.isfinite(rho_mol)
            or mu_ref is None or mu_ref <= 0 or not math.isfinite(mu_ref)
            or cp_mol is None or cp_mol <= 0 or not math.isfinite(cp_mol)
            or pv_ref is None or pv_ref < 0 or not math.isfinite(pv_ref)
        ):
            skipped.append((name, "non-finite/non-positive at tRef"))
            continue

        # Ensure optional kL/muV/kV are positive & finite at t_ref_k; bVir can be negative (just finite)
        for opt_k in ("kL", "muV", "kV"):
            if opt_k in corr:
                tk = max(corr[opt_k][6], min(corr[opt_k][7], t_ref_k))
                ov = eval_eq(corr[opt_k][0], corr[opt_k][1:6], tk, tc_k)
                if ov is None or ov <= 0 or not math.isfinite(ov):
                    del corr[opt_k]
        if "bVir" in corr:
            tbv = max(corr["bVir"][6], min(corr["bVir"][7], t_ref_k))
            bvv = eval_eq(corr["bVir"][0], corr["bVir"][1:6], tbv, tc_k)
            if bvv is None or not math.isfinite(bvv):
                del corr["bVir"]

        # Unique stable slug ID
        base_id = f"dippr:{slugify(name)}"
        cid = base_id
        idx = 2
        while cid in used_ids:
            cid = f"{base_id}_{idx}"
            idx += 1
        used_ids.add(cid)

        formula = (r[1] or "").strip() if isinstance(r[1], str) else ""
        tb_k = _num(r[6])
        tfp_k = _num(r[7])
        vc = _num(r[4])
        zc = _num(r[5])
        omega = _num(r[11])
        sol_param = _num(r[12])
        dipole_cm = _num(r[13])
        del_hf = _num(r[14])
        del_gf = _num(r[15])
        h_comb = _num(r[18])

        rec: Dict[str, Any] = {
            "id": cid,
            "name": name,
            "formula": formula,
            "cat": classify_category(name, formula),
            "haz": classify_hazard(name, h_comb, tfp_k, tb_k),
            "mw": round(mw, 4),
            "tc": round(tc_k, 3),
            "pc": round(pc_pa, 1),
            "om": round(omega, 5) if omega is not None else 0.0,
            "tb": round(tb_k, 2) if tb_k is not None else None,
            "tfp": round(tfp_k, 2) if tfp_k is not None else None,
            "tRef": round(t_ref_k, 2),
            "rhoRef": round(rho_mol * mw, 2),
            "muRefCp": _round_sig(mu_ref * 1000.0, 5),
            "c": corr,
        }
        if vc is not None and vc > 0:
            rec["vc"] = round(vc, 5)
        if zc is not None and zc > 0:
            rec["zc"] = round(zc, 4)
        if sol_param is not None and sol_param > 0:
            rec["sp"] = round(sol_param, 1)
        if dipole_cm is not None and dipole_cm > 0:
            rec["dip"] = round(dipole_cm / 3.33564e-30, 3)
        if del_hf is not None:
            rec["dhf"] = round(del_hf, 0)
        if del_gf is not None:
            rec["dgf"] = round(del_gf, 0)
        if h_comb is not None and h_comb != 0:
            rec["hcomb"] = round(h_comb, 0)

        compounds[cid] = rec

    payload = {
        "schema": "dippr-chemsep-v1",
        "source": "DATA.xlsx (ChemSep / DIPPR SI Correlations)",
        "totalRows": total_rows,
        "uniqueCount": len(seen_names),
        "compiledCount": len(compounds),
        "skippedCount": len(skipped),
        "compounds": list(compounds.values()),
    }

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    size_kb = OUT_JSON.stat().st_size / 1024.0
    print(f"Compiled {len(compounds)}/{len(seen_names)} compounds from {total_rows} rows -> {OUT_JSON} ({size_kb:.1f} KB)")
    if skipped:
        print(f"Skipped {len(skipped)} compounds:")
        for nm, reason in skipped[:20]:
            print(f"  - {nm}: {reason}")


if __name__ == "__main__":
    main()
