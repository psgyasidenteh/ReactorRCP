"""
Synchronizes static web deployment files for both root GitHub Pages (main / root)
and docs/ (GitHub Actions / /docs):
  - index.html, catalog.json, .nojekyll at repo root (referencing ./viewer/* and ./SuperExport/*)
  - docs/index.html, docs/catalog.json, docs/.nojekyll, docs/fonts/*, docs/icons/*, docs/vendor/*
"""

import json
import shutil
from pathlib import Path

from catalog.specs import ALL_REACTORS_CATALOG, SERIES_INFO, any_spec_to_dict


def build_docs_bundle(root: Path = Path(".")) -> None:
    viewer_dir = root / "viewer"
    docs_dir = root / "docs"
    super_dir = root / "SuperExport"

    src_html = (viewer_dir / "index.html").read_text(encoding="utf-8")

    # Root entrypoint (used by GitHub Pages main / root and local static servers)
    root_html = (
        src_html
        .replace("./fonts/", "./viewer/fonts/")
        .replace("./icons/", "./viewer/icons/")
        .replace("./vendor/", "./viewer/vendor/")
        .replace(
            "https://reactrcp.psgyasi.workers.dev/icons/og-preview.jpg",
            "https://psgyasidenteh.github.io/ReactorRCP/viewer/icons/og-preview.jpg",
        )
        .replace(
            'content="https://reactrcp.psgyasi.workers.dev/"',
            'content="https://psgyasidenteh.github.io/ReactorRCP/"',
        )
    )
    (root / "index.html").write_text(root_html, encoding="utf-8")
    (root / ".nojekyll").write_text("", encoding="utf-8")

    # docs/ bundle (used by GitHub Actions pages.yml and /docs fallback)
    docs_dir.mkdir(parents=True, exist_ok=True)
    (docs_dir / "index.html").write_text(src_html, encoding="utf-8")
    (docs_dir / ".nojekyll").write_text("", encoding="utf-8")

    for sub in ("fonts", "icons", "vendor"):
        src = viewer_dir / sub
        dst = docs_dir / sub
        shutil.copytree(src, dst, dirs_exist_ok=True)
        src_names = {p.name for p in src.iterdir()}
        for existing in list(dst.iterdir()):
            if existing.name not in src_names and existing.is_file():
                existing.unlink()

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
    catalog_text = json.dumps(payload, indent=2)
    (root / "catalog.json").write_text(catalog_text, encoding="utf-8")
    (docs_dir / "catalog.json").write_text(catalog_text, encoding="utf-8")
    print(f"Wrote root index.html + catalog.json and docs/ bundle with {len(models)} models across {len(SERIES_INFO)} series.")


if __name__ == "__main__":
    build_docs_bundle()
