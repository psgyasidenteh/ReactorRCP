"""
Assembles the Cloudflare Pages/Workers output directory `_cf_site/` using only the
Python standard library (no heavy CAD dependencies needed during Cloudflare CI builds).

Copies `docs/*` (Liquid-Glass 3D Studio, Google Sans font, icons, Three.js vendor,
and catalog.json) plus all `.glb` models (< 25 MiB) and `metadata.json` from `SuperExport/`.
Large `.stl` and `.step` files are omitted so every deployed asset stays under Cloudflare's
25 MiB per-file limit, while download buttons link to GitHub raw binaries.
"""

import os
import shutil
import stat
from pathlib import Path

CF_MAX_BYTES = 25 * 1024 * 1024


def _force_remove_readonly(func, path, _exc_info):
    os.chmod(path, stat.S_IWRITE)
    func(path)


def build_cf_site(root: Path = Path(".")) -> Path:
    docs_dir = root / "docs"
    super_dir = root / "SuperExport"
    out_dir = root / "_cf_site"

    if out_dir.exists():
        shutil.rmtree(out_dir, onexc=_force_remove_readonly)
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
            if not item.is_file():
                continue
            if item.suffix in (".glb", ".dwxmz") or item.name == "metadata.json":
                if item.stat().st_size > CF_MAX_BYTES:
                    print(
                        f"Skipping oversized Cloudflare asset ({item.stat().st_size} bytes): "
                        f"{model_dir.name}/{item.name}"
                    )
                    continue
                shutil.copy2(item, target_dir / item.name)
                if item.suffix == ".glb":
                    copied_glbs += 1

    print(f"Built _cf_site/ with {copied_glbs} GLB models ready for Cloudflare Workers.")
    return out_dir


if __name__ == "__main__":
    build_cf_site()
