"""
CLI / library exporter for the De Dietrich OptiMix Reactor Catalog.
Generates STEP (Fusion 360 B-Rep), STL, and animated PBR GLB files across all series:
  - OPX AE 63 - 630
  - OPX CE 630 / OPX BE 1000 - 4000
  - OPX BE 6300 - 40000
"""

import argparse
import json
import time
from pathlib import Path
from typing import Iterable, List

import build123d as bd

from catalog.cad.opx_ae_builder import build_opx_ae_reactor
from catalog.cad.opx_ae_pro_builder import build_opx_ae_pro_reactor
from catalog.cad.opx_be_ce_pro_builder import build_opx_be_ce_pro_reactor
from catalog.exporter.glb_assembler import export_animated_glb
from catalog.specs import ALL_REACTORS_CATALOG, any_spec_to_dict
from catalog.specs.opx_ae_optimix import OPX_AE_CATALOG
from catalog.specs.opx_be_ce_optimix import (
    OPX_BE_CE_CATALOG,
    OPX_BE_LARGE_CATALOG,
    OPX_CE_BE_MID_CATALOG,
    MonoblocReactorSpec,
)


def export_reactor_model(
    model_id: str,
    out_root: Path = Path("SuperExport"),
    pro_fidelity: bool = True,
    export_step: bool = True,
    export_stl: bool = True,
    export_glb: bool = True,
) -> dict:
    """Build and export a single reactor model from ALL_REACTORS_CATALOG."""
    if model_id not in ALL_REACTORS_CATALOG:
        raise KeyError(f"Unknown model_id '{model_id}'. Available: {list(ALL_REACTORS_CATALOG.keys())}")

    t0 = time.perf_counter()
    spec = ALL_REACTORS_CATALOG[model_id]
    if isinstance(spec, MonoblocReactorSpec):
        parts = build_opx_be_ce_pro_reactor(spec)
    else:
        parts = build_opx_ae_pro_reactor(spec) if pro_fidelity else build_opx_ae_reactor(spec)

    lin_tol = 0.45 if pro_fidelity else 1.5
    ang_tol = 0.14 if pro_fidelity else 0.25

    out_dir = out_root / model_id
    out_dir.mkdir(parents=True, exist_ok=True)
    outputs = {}

    if export_step:
        step_path = out_dir / f"{model_id}.step"
        labeled_shapes = []
        for p in parts:
            s = p.shape
            s.label = p.name
            labeled_shapes.append(s)
        assembly = bd.Compound(label=spec.display_name, children=labeled_shapes)
        bd.export_step(assembly, str(step_path))
        outputs["step"] = str(step_path)

    if export_stl:
        stl_path = out_dir / f"{model_id}.stl"
        compound = bd.Compound(children=[p.shape for p in parts])
        bd.export_stl(compound, str(stl_path), tolerance=lin_tol, angular_tolerance=ang_tol)
        outputs["stl"] = str(stl_path)

    if export_glb:
        glb_path = out_dir / f"{model_id}.glb"
        export_animated_glb(
            parts,
            glb_path,
            linear_tol=lin_tol,
            angular_tol=ang_tol,
            assembly_name=f"{model_id}_Assembly",
        )
        outputs["glb"] = str(glb_path)

    meta_path = out_dir / "metadata.json"
    meta = any_spec_to_dict(spec)
    meta["pro_fidelity"] = pro_fidelity
    meta["tessellation"] = {"linear_tol_mm": lin_tol, "angular_tol_rad": ang_tol}
    meta["exports"] = outputs
    meta["parts"] = [{"name": p.name, "material": p.material, "group": p.group} for p in parts]
    meta_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")
    outputs["metadata"] = str(meta_path)

    dt = time.perf_counter() - t0
    return {"model_id": model_id, "seconds": round(dt, 2), "outputs": outputs}


def export_batch(model_ids: Iterable[str], out_root: Path = Path("SuperExport"), pro_fidelity: bool = True) -> List[dict]:
    results = []
    for mid in model_ids:
        res = export_reactor_model(mid, out_root=out_root, pro_fidelity=pro_fidelity)
        print(f"[OK] {mid} in {res['seconds']}s -> {list(res['outputs'].values())}", flush=True)
        results.append(res)
    return results


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Export De Dietrich OptiMix 3D CAD catalog.")
    parser.add_argument(
        "--models",
        nargs="+",
        default=["OPX_AE_160"],
        help="Model IDs to export, or 'ALL', 'AE', 'CE_BE', 'CE_BE_MID', 'BE_LARGE'.",
    )
    parser.add_argument("--out", default="SuperExport", help="Output root directory.")
    parser.add_argument("--legacy", action="store_true", help="Use legacy coarse builder (OPX AE only).")
    args = parser.parse_args()

    if "ALL" in args.models:
        targets = list(ALL_REACTORS_CATALOG.keys())
    elif "AE" in args.models:
        targets = list(OPX_AE_CATALOG.keys())
    elif "CE_BE" in args.models:
        targets = list(OPX_BE_CE_CATALOG.keys())
    elif "CE_BE_MID" in args.models:
        targets = list(OPX_CE_BE_MID_CATALOG.keys())
    elif "BE_LARGE" in args.models:
        targets = list(OPX_BE_LARGE_CATALOG.keys())
    else:
        targets = args.models

    export_batch(targets, Path(args.out), pro_fidelity=not args.legacy)
