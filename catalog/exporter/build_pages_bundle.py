"""
Synchronizes the static GitHub Pages bundle in docs/ from viewer/ and catalog specs:
  - docs/index.html, docs/fonts/*, docs/icons/*, docs/vendor/*
  - docs/catalog.json (all 20 models across OPX AE, CE, BE + series metadata)
  - docs/.nojekyll
"""

import json
import shutil
from pathlib import Path

from catalog.specs import ALL_REACTORS_CATALOG, SERIES_INFO, any_spec_to_dict


def build_docs_bundle(root: Path = Path(".")) -> None:
    viewer_dir = root / "viewer"
    docs_dir = root / "docs"
    super_dir = root / "SuperExport"

    docs_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(viewer_dir / "index.html", docs_dir / "index.html")
    (docs_dir / ".nojekyll").write_text("", encoding="utf-8")

    for sub in ("fonts", "icons", "vendor"):
        src = viewer_dir / sub
        dst = docs_dir / sub
        if dst.exists():
            shutil.rmtree(dst)
        shutil.copytree(src, dst)

    models = []
    for mid, spec in ALL_REACTORS_CATALOG.items():
        d = any_spec_to_dict(spec)
        mdir = super_dir / mid
        glb_file = mdir / f"{mid}.glb"
        d["export_tier"] = "SuperExport" if mdir.exists() else "none"
        d["glb_version"] = str(glb_file.stat().st_mtime_ns) if glb_file.exists() else "0"
        d["available_exports"] = {
            "glb": glb_file.exists(),
            "step": (mdir / f"{mid}.step").exists(),
            "stl": (mdir / f"{mid}.stl").exists(),
        }
        models.append(d)

    payload = {
        "family": "De Dietrich OptiMix® Glass-Lined Reactors",
        "github_repo": "psgyasidenteh/ReactorRCP",
        "series": SERIES_INFO,
        "models": models,
    }
    (docs_dir / "catalog.json").write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"Wrote docs/ bundle and catalog.json with {len(models)} models across {len(SERIES_INFO)} series.")


if __name__ == "__main__":
    build_docs_bundle()
