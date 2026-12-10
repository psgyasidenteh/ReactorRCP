"""
Assembles the Cloudflare Pages output directory `_cf_site/` using only the Python
standard library (no heavy CAD dependencies needed during Cloudflare CI builds).

Copies `docs/*` (Liquid-Glass 3D Studio, Google Sans font, icons, Three.js vendor,
and catalog.json) plus all 20 `.glb` models and `metadata.json` from `SuperExport/`.
Large `.stl` (> 25 MiB) and `.step` files are omitted so every deployed asset stays
under Cloudflare Pages' 25 MiB per-file limit, while `.step`/`.stl` export buttons
link to GitHub raw binaries.
"""

import shutil
from pathlib import Path


def build_cf_site(root: Path = Path(".")) -> Path:
    docs_dir = root / "docs"
    super_dir = root / "SuperExport"
    out_dir = root / "_cf_site"

    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    shutil.copytree(docs_dir, out_dir, dirs_exist_ok=True)

    out_super = out_dir / "SuperExport"
    out_super.mkdir(parents=True, exist_ok=True)

    copied_glbs = 0
    for model_dir in sorted(super_dir.iterdir()):
        if not model_dir.is_dir():
            continue
        target_dir = out_super / model_dir.name
        target_dir.mkdir(parents=True, exist_ok=True)
        for item in model_dir.iterdir():
            if item.suffix == ".glb" or item.name == "metadata.json":
                shutil.copy2(item, target_dir / item.name)
                if item.suffix == ".glb":
                    copied_glbs += 1

    print(f"Built _cf_site/ with {copied_glbs} GLB models ready for Cloudflare Pages.")
    return out_dir


if __name__ == "__main__":
    build_cf_site()
