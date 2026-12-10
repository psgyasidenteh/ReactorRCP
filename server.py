"""
Local Flask server for the Interactive 3D Reactor Catalog Studio & ChE Learning Lab.
Serves the Three.js WebGL studio, all-series engineering specs API, ChE simulation API,
and SuperExport STEP/STL/GLB downloads across all 20 OPX AE / CE / BE models.
"""

from pathlib import Path

from flask import Flask, Response, jsonify, request, send_file, send_from_directory

from catalog.che_sim import (
    FLUID_PRESETS,
    UTILITY_PRESETS,
    compute_mixing,
    compute_scale_up,
    simulate_thermal_reaction,
)
from catalog.specs import ALL_REACTORS_CATALOG, SERIES_INFO, any_spec_to_dict

ROOT_DIR = Path(__file__).resolve().parent
SUPER_DIR = ROOT_DIR / "SuperExport"
LEGACY_DIR = ROOT_DIR / "exports"
VIEWER_DIR = ROOT_DIR / "docs"

app = Flask(__name__, static_folder=str(VIEWER_DIR))


def _resolve_model_dir(model_id: str) -> Path:
    sdir = SUPER_DIR / model_id
    if sdir.exists():
        return sdir
    return LEGACY_DIR / model_id if (LEGACY_DIR / model_id).exists() else sdir


@app.route("/")
def index():
    html_bytes = (VIEWER_DIR / "index.html").read_bytes()
    return Response(
        html_bytes,
        status=200,
        mimetype="text/html; charset=utf-8",
        headers={
            "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
            "Pragma": "no-cache",
            "Expires": "0",
        },
    )


@app.route("/favicon.ico")
def favicon():
    return ("", 204)


@app.route("/vendor/<path:filename>")
def vendor_files(filename):
    return send_from_directory(VIEWER_DIR / "vendor", filename)


@app.route("/fonts/<path:filename>")
def font_files(filename):
    return send_from_directory(VIEWER_DIR / "fonts", filename, mimetype="font/ttf")


@app.route("/che_sim.js")
def che_sim_js():
    return send_from_directory(VIEWER_DIR, "che_sim.js", mimetype="text/javascript; charset=utf-8")


@app.route("/catalog.json")
def catalog_json():
    return send_from_directory(VIEWER_DIR, "catalog.json", mimetype="application/json")


@app.route("/exports/<path:filename>")
def export_files(filename):
    super_target = SUPER_DIR / filename
    if super_target.exists():
        return send_from_directory(SUPER_DIR, filename)
    return send_from_directory(LEGACY_DIR, filename)


@app.route("/SuperExport/<path:filename>")
def superexport_files(filename):
    return send_from_directory(SUPER_DIR, filename)


@app.route("/api/catalog")
def api_catalog():
    models = []
    for mid, spec in ALL_REACTORS_CATALOG.items():
        d = any_spec_to_dict(spec)
        mdir = _resolve_model_dir(mid)
        d["export_tier"] = "SuperExport" if mdir.parent == SUPER_DIR and mdir.exists() else "exports"
        d["available_exports"] = {
            "glb": (mdir / f"{mid}.glb").exists(),
            "step": (mdir / f"{mid}.step").exists(),
            "stl": (mdir / f"{mid}.stl").exists(),
        }
        models.append(d)
    return jsonify({
        "family": "De Dietrich OptiMix Reactor Catalog",
        "series": SERIES_INFO,
        "models": models,
    })


@app.route("/api/che/presets")
def api_che_presets():
    return jsonify({
        "fluids": {k: {"name": v["name"], "rho": v["rho"], "mu": v["mu"], "cp": v["cp"]} for k, v in FLUID_PRESETS.items()},
        "utilities": {k: {"name": v["name"], "t_j": v["t_j"]} for k, v in UTILITY_PRESETS.items()},
    })


@app.route("/api/che/simulate", methods=["POST"])
def api_che_simulate():
    payload = request.get_json(force=True, silent=True) or {}
    model_id = payload.get("model_id", "OPX_AE_160")
    if model_id not in ALL_REACTORS_CATALOG:
        return jsonify({"error": f"Unknown model {model_id}"}), 404
    spec = ALL_REACTORS_CATALOG[model_id]

    rpm = float(payload.get("rpm", 95.0))
    fill_pct = float(payload.get("fill_pct", 65.0))
    fluid_key = payload.get("fluid", "water_20c")
    utility_key = payload.get("utility", "steam_140c")
    baffled = bool(payload.get("baffled", True))
    t0_c = float(payload.get("t0_c", 25.0))
    reaction_enabled = bool(payload.get("reaction_enabled", False))
    delta_h = float(payload.get("delta_h", -85.0))
    target_id = payload.get("scale_target", "OPX_AE_630")
    if target_id not in ALL_REACTORS_CATALOG:
        target_id = "OPX_AE_630"
    scale_rule = payload.get("scale_rule", "const_pv")

    mixing = compute_mixing(spec, rpm=rpm, fill_pct=fill_pct, fluid_key=fluid_key, baffled=baffled)
    thermal = simulate_thermal_reaction(
        spec,
        rpm=rpm,
        fill_pct=fill_pct,
        fluid_key=fluid_key,
        utility_key=utility_key,
        t0_c=t0_c,
        reaction_enabled=reaction_enabled,
        delta_h_kj_mol=delta_h,
    )
    scale_up = compute_scale_up(spec, base_rpm=rpm, target_id=target_id, rule=scale_rule)

    return jsonify({
        "model_id": model_id,
        "mixing": mixing,
        "thermal": thermal,
        "scale_up": scale_up,
    })


@app.route("/api/generate/<model_id>", methods=["POST"])
def api_generate(model_id: str):
    if model_id not in ALL_REACTORS_CATALOG:
        return jsonify({"error": f"Unknown model {model_id}"}), 404
    from catalog.exporter.export_all import export_reactor_model

    res = export_reactor_model(model_id, out_root=SUPER_DIR, pro_fidelity=True)
    return jsonify(res)


@app.route("/api/download/<model_id>/<fmt>")
def api_download(model_id: str, fmt: str):
    if model_id not in ALL_REACTORS_CATALOG or fmt not in ("step", "stl", "glb"):
        return jsonify({"error": "Invalid model or format"}), 400
    target = SUPER_DIR / model_id / f"{model_id}.{fmt}"
    if not target.exists():
        from catalog.exporter.export_all import export_reactor_model

        export_reactor_model(model_id, out_root=SUPER_DIR, pro_fidelity=True)
    return send_file(target, as_attachment=True, download_name=target.name)


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=5055)
    args = parser.parse_args()
    SUPER_DIR.mkdir(parents=True, exist_ok=True)
    app.run(host="127.0.0.1", port=args.port, debug=False)
