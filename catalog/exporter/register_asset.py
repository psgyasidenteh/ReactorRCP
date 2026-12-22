"""
Registers SolidCraft / external equipment in `SuperExport/<Unit>/metadata.json`
into the unified multi-equipment `catalog.json` (and `docs/catalog.json`), while
validating Cloudflare Workers (25 MiB GLB) and GitHub (100 MB) size limits.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SUPER_DIR = ROOT / "SuperExport"
CF_MAX_BYTES = 25 * 1024 * 1024
GH_MAX_BYTES = 100 * 1024 * 1024

sys.path.insert(0, str(ROOT))
from catalog.specs import ALL_REACTORS_CATALOG, SERIES_INFO, any_spec_to_dict  # noqa: E402


CATEGORIES_META = [
    {
        "category_id": "reactors",
        "category_name": "Glass-Lined Reactors",
        "brand_tag": "Glass-Lined Process Systems",
        "brand_badge": "DIN 28136",
        "studio_subtitle": "3D Process Equipment Catalog",
        "studio_title": "OPX OptiMix® Studio",
        "selection_heading": "1. Reactor Series & Unit Selection",
        "size_label": "Nominal Reactor Capacity",
        "ref_label": "OEM Reference",
        "ref_name": "dedietrich.com/en ↗",
        "ref_url": "https://www.dedietrich.com/en",
    },
    {
        "category_id": "centrifugal_pumps",
        "category_name": "Centrifugal Pumps",
        "brand_tag": "Rotating Fluid Machinery",
        "brand_badge": "ANSI / NEMA JP",
        "studio_subtitle": "3D Process Equipment Catalog",
        "studio_title": "Process Pump Studio",
        "selection_heading": "1. Pump Series & Frame Selection",
        "size_label": "Pump Model & Motor Frame",
        "ref_label": "OEM Reference",
        "ref_name": "ebara.com ↗",
        "ref_url": "https://www.ebara.com/",
    },
]


def _check_exports(mdir: Path, asset_files: dict, model_id: str) -> dict:
    available = {}
    for fmt in ("glb", "step", "stl", "sc", "dwxmz"):
        fname = asset_files.get(fmt) or f"{model_id}.{fmt}"
        fpath = mdir / fname
        exists = fpath.is_file()
        available[fmt] = exists
        if exists:
            size = fpath.stat().st_size
            if fmt == "glb" and size > CF_MAX_BYTES:
                print(
                    f"[WARN] {model_id}/{fname} is {size / (1024 * 1024):.2f} MiB "
                    f"(exceeds 25 MiB Cloudflare limit)"
                )
            if fmt in ("step", "stl", "glb", "sc", "dwxmz") and size > GH_MAX_BYTES:
                print(
                    f"[WARN] {model_id}/{fname} is {size / (1024 * 1024):.2f} MiB "
                    f"(exceeds 100 MB GitHub limit)"
                )
    return available


def build_unified_catalog() -> dict:
    series_list = []
    for s in SERIES_INFO:
        s_copy = dict(s)
        s_copy.setdefault("category_id", "reactors")
        series_list.append(s_copy)

    models_list = []
    for mid, spec in ALL_REACTORS_CATALOG.items():
        d = any_spec_to_dict(spec)
        d["equipment_type"] = "reactor"
        d["category_id"] = "reactors"
        d["manufacturer"] = "De Dietrich"
        mdir = SUPER_DIR / mid
        glb_file = mdir / f"{mid}.glb"
        d["asset_dir"] = mid
        d["asset_files"] = {
            "glb": f"{mid}.glb",
            "step": f"{mid}.step",
            "stl": f"{mid}.stl",
        }
        d["export_tier"] = "SuperExport" if glb_file.is_file() else "exports"
        d["glb_version"] = str(glb_file.stat().st_mtime_ns) if glb_file.is_file() else "0"
        d["available_exports"] = _check_exports(mdir, d["asset_files"], mid)
        models_list.append(d)

    seen_series = {s["series_id"] for s in series_list}
    for sub in sorted(SUPER_DIR.iterdir()):
        if not sub.is_dir():
            continue
        meta_path = sub / "metadata.json"
        if not meta_path.is_file():
            continue
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        mid = meta.get("model_id")
        if not mid or any(m["model_id"] == mid for m in models_list):
            continue

        sid = meta["series_id"]
        if sid not in seen_series:
            series_list.append(
                {
                    "series_id": sid,
                    "series_name": meta.get("series_name", sid),
                    "subtitle": meta.get("series_subtitle", meta.get("subtitle", "")),
                    "category_id": meta.get("category_id", "centrifugal_pumps"),
                    "model_ids": [mid],
                }
            )
            seen_series.add(sid)
        else:
            for s in series_list:
                if s["series_id"] == sid and mid not in s["model_ids"]:
                    s["model_ids"].append(mid)

        asset_files = meta.get("asset_files", {})
        glb_name = asset_files.get("glb", f"{mid}.glb")
        glb_file = sub / glb_name
        meta["asset_dir"] = meta.get("asset_dir", sub.name)
        meta["export_tier"] = "SuperExport"
        meta["glb_version"] = str(glb_file.stat().st_mtime_ns) if glb_file.is_file() else "0"
        meta["available_exports"] = _check_exports(sub, asset_files, mid)
        models_list.append(meta)

    payload = {
        "family": "ReactorRCP · Process Equipment 3D Studio",
        "github_repo": "psgyasidenteh/ReactorRCP",
        "equipment_categories": CATEGORIES_META,
        "series": series_list,
        "models": models_list,
    }
    return payload


def main():
    payload = build_unified_catalog()
    text = json.dumps(payload, indent=2)
    (ROOT / "catalog.json").write_text(text, encoding="utf-8")
    (ROOT / "docs" / "catalog.json").write_text(text, encoding="utf-8")
    print(
        f"Registered {len(payload['models'])} models across "
        f"{len(payload['equipment_categories'])} equipment categories -> catalog.json & docs/catalog.json"
    )


if __name__ == "__main__":
    main()
