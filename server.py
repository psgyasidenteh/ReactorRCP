"""
Local Flask server for the Interactive 3D Reactor Catalog Studio.
Serves the Three.js WebGL studio, engineering specs API across all OptiMix series,
gzip-compressed cached GLBs, and SuperExport STEP/STL/GLB downloads.
"""

import json
import gzip
from collections import OrderedDict
from pathlib import Path

from flask import Flask, jsonify, make_response, request, send_file, send_from_directory

from catalog.exporter.register_asset import build_unified_catalog
from catalog.specs import ALL_REACTORS_CATALOG, any_spec_to_dict

ROOT_DIR = Path(__file__).resolve().parent
SUPER_DIR = ROOT_DIR / "SuperExport"
LEGACY_DIR = ROOT_DIR / "exports"
VIEWER_DIR = ROOT_DIR / "viewer"

app = Flask(__name__, static_folder=str(VIEWER_DIR))

# Bounded LRU cache for gzip-compressed static/GLB responses (keyed by path + mtime_ns)
_GZIP_CACHE: OrderedDict = OrderedDict()
_GZIP_CACHE_MAX_ENTRIES = 16


def _get_cached_gzip(cache_key, raw_bytes: bytes) -> bytes:
    if cache_key in _GZIP_CACHE:
        _GZIP_CACHE.move_to_end(cache_key)
        return _GZIP_CACHE[cache_key]
    gz = gzip.compress(raw_bytes, compresslevel=3)
    _GZIP_CACHE[cache_key] = gz
    while len(_GZIP_CACHE) > _GZIP_CACHE_MAX_ENTRIES:
        _GZIP_CACHE.popitem(last=False)
    return gz


def _resolve_model_dir(model_id: str) -> Path:
    sdir = SUPER_DIR / model_id
    if sdir.exists():
        return sdir
    return SUPER_DIR / model_id if not (LEGACY_DIR / model_id).exists() else LEGACY_DIR / model_id


def _serve_compressed_file(base_dir: Path, filename: str, max_age: int = 86400):
    target = (base_dir / filename).resolve()
    if not str(target).startswith(str(base_dir.resolve())) or not target.is_file():
        return send_from_directory(base_dir, filename)

    accept_enc = request.headers.get("Accept-Encoding", "")
    stat = target.stat()
    etag = f'"{stat.st_mtime_ns:x}-{stat.st_size:x}"'

    if request.headers.get("If-None-Match") == etag:
        resp = make_response("", 304)
        resp.headers["ETag"] = etag
        resp.headers["Cache-Control"] = "no-cache" if max_age <= 0 else f"public, max-age={max_age}"
        return resp

    if "gzip" in accept_enc and stat.st_size >= 1024:
        gz_bytes = _get_cached_gzip((str(target), stat.st_mtime_ns), target.read_bytes())
        resp = make_response(gz_bytes)
        resp.headers["Content-Encoding"] = "gzip"
        resp.headers["Vary"] = "Accept-Encoding"
        resp.headers["Content-Length"] = str(len(gz_bytes))
        if target.suffix == ".glb":
            resp.headers["Content-Type"] = "model/gltf-binary"
        elif target.suffix == ".js":
            resp.headers["Content-Type"] = "application/javascript; charset=utf-8"
        elif target.suffix == ".html":
            resp.headers["Content-Type"] = "text/html; charset=utf-8"
        elif target.suffix == ".ttf":
            resp.headers["Content-Type"] = "font/ttf"
        elif target.suffix == ".svg":
            resp.headers["Content-Type"] = "image/svg+xml"
        elif target.suffix == ".png":
            resp.headers["Content-Type"] = "image/png"
        elif target.suffix in (".jpg", ".jpeg"):
            resp.headers["Content-Type"] = "image/jpeg"
        resp.headers["ETag"] = etag
        resp.headers["Cache-Control"] = "no-cache" if max_age <= 0 else f"public, max-age={max_age}"
        return resp

    resp = send_from_directory(base_dir, filename, max_age=max_age)
    resp.headers["ETag"] = etag
    resp.headers["Cache-Control"] = "no-cache" if max_age <= 0 else f"public, max-age={max_age}"
    return resp


@app.route("/")
def index():
    return _serve_compressed_file(VIEWER_DIR, "index.html", max_age=0)


@app.route("/vendor/<path:filename>")
def vendor_files(filename):
    return _serve_compressed_file(VIEWER_DIR / "vendor", filename, max_age=604800)


@app.route("/engine/<path:filename>")
def engine_files(filename):
    return _serve_compressed_file(VIEWER_DIR / "engine", filename, max_age=0)


@app.route("/fonts/<path:filename>")
def font_files(filename):
    return _serve_compressed_file(VIEWER_DIR / "fonts", filename, max_age=604800)


@app.route("/icons/<path:filename>")
def icon_files(filename):
    return _serve_compressed_file(VIEWER_DIR / "icons", filename, max_age=604800)


@app.route("/exports/<path:filename>")
def export_files(filename):
    super_target = SUPER_DIR / filename
    if super_target.exists():
        return _serve_compressed_file(SUPER_DIR, filename, max_age=0)
    return _serve_compressed_file(LEGACY_DIR, filename, max_age=0)


@app.route("/api/catalog")
def api_catalog():
    return jsonify(build_unified_catalog())


@app.route("/process_recipes.json")
@app.route("/api/recipes")
def api_recipes():
    target = ROOT_DIR / "process_recipes.json"
    if not target.is_file():
        return jsonify({"error": "process_recipes.json not generated yet"}), 404
    return _serve_compressed_file(ROOT_DIR, "process_recipes.json", max_age=0)


@app.route("/api/dwsim/status")
def api_dwsim_status():
    from catalog.dwsim_bridge import get_shared_bridge

    return jsonify(get_shared_bridge().status())


@app.route("/api/simulate/pump", methods=["POST"])
def api_simulate_pump():
    from catalog.dwsim_bridge import get_shared_bridge

    bridge = get_shared_bridge()
    if not bridge.is_installed:
        return jsonify({"error": "Local DWSIM engine unavailable; use static DWSIM mode."}), 503

    body = request.get_json(silent=True) or {}
    try:
        res = bridge.simulate_pump(
            compound=str(body.get("compound", "Water")),
            property_package=str(body.get("property_package", "Steam Tables (IAPWS-IF97)")),
            temperature_c=float(body.get("temperature_c", 25.0)),
            suction_pressure_bar_abs=float(body.get("suction_pressure_bar_abs", 1.01325)),
            mass_flow_kg_s=float(body.get("mass_flow_kg_s", 8.0)),
            delta_p_bar=float(body.get("delta_p_bar", 3.5)),
            efficiency_pct=float(body.get("efficiency_pct", 72.0)),
        )
        return jsonify(res)
    except Exception as exc:
        return jsonify({"error": str(exc)}), 400


@app.route("/api/simulate/reactor", methods=["POST"])
def api_simulate_reactor():
    from catalog.dwsim_bridge import get_shared_bridge

    bridge = get_shared_bridge()
    if not bridge.is_installed:
        return jsonify({"error": "Local DWSIM engine unavailable; use static DWSIM mode."}), 503

    body = request.get_json(silent=True) or {}
    recipe_id = body.get("recipe_id")
    recipes_file = ROOT_DIR / "process_recipes.json"
    recipe_cfg = None
    if recipe_id and recipes_file.is_file():
        data = json.loads(recipes_file.read_text(encoding="utf-8"))
        recipe_cfg = next((r for r in data.get("reactor_recipes", []) if r.get("recipe_id") == recipe_id), None)

    if not recipe_cfg:
        return jsonify({"error": f"Unknown recipe_id: {recipe_id}"}), 400

    try:
        res = bridge.simulate_reactor(
            compounds=recipe_cfg["compounds"],
            property_package=recipe_cfg["property_package"],
            feed_mass_fractions=recipe_cfg["feed_mass_fractions"],
            stoichiometry=recipe_cfg["stoichiometry"],
            base_compound=recipe_cfg["base_compound"],
            conversion_pct=float(body.get("conversion_pct", recipe_cfg["default_conversion_pct"])),
            reacting_phase=recipe_cfg.get("reacting_phase", "Liquid"),
            feed_T_C=float(body.get("feed_T_C", recipe_cfg["feed_T_C"])),
            reactor_T_C=float(body.get("reactor_T_C", recipe_cfg["reactor_T_C"])),
            pressure_bar_abs=float(body.get("pressure_bar_abs", recipe_cfg["pressure_bar_abs"])),
            mass_flow_kg_s=float(body.get("mass_flow_kg_s", recipe_cfg["dwsim_solution"]["ref_mass_flow_kg_s"])),
            reaction_name=recipe_cfg["recipe_id"],
        )
        return jsonify(res)
    except Exception as exc:
        return jsonify({"error": str(exc)}), 400


@app.route("/api/generate/<model_id>", methods=["POST"])
def api_generate(model_id: str):
    if model_id not in ALL_REACTORS_CATALOG:
        return jsonify({"error": f"Unknown model {model_id}"}), 404
    from catalog.exporter.export_all import export_reactor_model

    res = export_reactor_model(model_id, out_root=SUPER_DIR, pro_fidelity=True)
    return jsonify(res)


@app.route("/api/download/<model_id>/<fmt>")
def api_download(model_id: str, fmt: str):
    if fmt not in ("step", "stl", "glb", "sc", "dwxmz"):
        return jsonify({"error": "Invalid format"}), 400
    payload = build_unified_catalog()
    spec = next((m for m in payload["models"] if m["model_id"] == model_id), None)
    if not spec:
        return jsonify({"error": "Invalid model"}), 400
    asset_dir = spec.get("asset_dir") or model_id
    asset_name = (spec.get("asset_files") or {}).get(fmt) or f"{model_id}.{fmt}"
    target = SUPER_DIR / asset_dir / asset_name
    if not target.exists() and model_id in ALL_REACTORS_CATALOG and fmt not in ("sc", "dwxmz"):
        from catalog.exporter.export_all import export_reactor_model

        export_reactor_model(model_id, out_root=SUPER_DIR, pro_fidelity=True)
    if not target.exists():
        return jsonify({"error": f"Asset not found: {target.name}"}), 404
    return send_file(target, as_attachment=True, download_name=target.name)


if __name__ == "__main__":
    SUPER_DIR.mkdir(parents=True, exist_ok=True)
    app.run(host="127.0.0.1", port=5055, debug=False, threaded=True)
