"""
Generates static GitHub Pages assets in docs/:
  - docs/catalog.json (all 20 models across OPX AE, CE, BE + series metadata)
  - docs/vendor/* (Three.js, OrbitControls, GLTFLoader, BufferGeometryUtils)
"""

import json
import shutil
from pathlib import Path

from catalog.che_sim import FLUID_PRESETS, UTILITY_PRESETS
from catalog.specs import ALL_REACTORS_CATALOG, SERIES_INFO, any_spec_to_dict


def build_docs_bundle(root: Path = Path(".")) -> None:
    docs_dir = root / "docs"
    vendor_dst = docs_dir / "vendor"
    vendor_src = root / "viewer" / "vendor"
    super_dir = root / "SuperExport"

    docs_dir.mkdir(parents=True, exist_ok=True)
    vendor_dst.mkdir(parents=True, exist_ok=True)

    for f in vendor_src.iterdir():
        if f.is_file():
            shutil.copy2(f, vendor_dst / f.name)

    models = []
    for mid, spec in ALL_REACTORS_CATALOG.items():
        d = any_spec_to_dict(spec)
        mdir = super_dir / mid
        d["export_tier"] = "SuperExport" if mdir.exists() else "none"
        d["available_exports"] = {
            "glb": (mdir / f"{mid}.glb").exists(),
            "step": (mdir / f"{mid}.step").exists(),
            "stl": (mdir / f"{mid}.stl").exists(),
        }
        models.append(d)

    payload = {
        "family": "De Dietrich OptiMix Reactor Catalog",
        "github_repo": "psgyasidenteh/ReactorRCP",
        "series": SERIES_INFO,
        "models": models,
        "fluids": {k: {"name": v["name"], "rho": v["rho"], "mu": v["mu"], "cp": v["cp"]} for k, v in FLUID_PRESETS.items()},
        "utilities": {k: {"name": v["name"], "t_j": v["t_j"]} for k, v in UTILITY_PRESETS.items()},
    }
    (docs_dir / "catalog.json").write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"Wrote docs/catalog.json with {len(models)} models across {len(SERIES_INFO)} series.")


if __name__ == "__main__":
    build_docs_bundle()
