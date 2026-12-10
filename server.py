"""
Local Flask server for the Interactive 3D Reactor Catalog Studio.
Serves the Three.js WebGL studio, engineering specs API across all OptiMix series,
gzip-compressed cached GLBs, and SuperExport STEP/STL/GLB downloads.
"""

import gzip
from collections import OrderedDict
from pathlib import Path

from flask import Flask, jsonify, make_response, request, send_file, send_from_directory

from catalog.specs import ALL_REACTORS_CATALOG, SERIES_INFO, any_spec_to_dict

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
    models = []
    for mid, spec in ALL_REACTORS_CATALOG.items():
        d = any_spec_to_dict(spec)
        mdir = _resolve_model_dir(mid)
        glb_file = mdir / f"{mid}.glb"
        d["export_tier"] = "SuperExport" if mdir.parent == SUPER_DIR and mdir.exists() else "exports"
        d["glb_version"] = str(glb_file.stat().st_mtime_ns) if glb_file.exists() else "0"
        d["available_exports"] = {
            "glb": glb_file.exists(),
            "step": (mdir / f"{mid}.step").exists(),
            "stl": (mdir / f"{mid}.stl").exists(),
        }
        models.append(d)
    return jsonify({
        "family": "De Dietrich OptiMix® Glass-Lined Reactors",
        "series": SERIES_INFO,
        "models": models,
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
    SUPER_DIR.mkdir(parents=True, exist_ok=True)
    app.run(host="127.0.0.1", port=5055, debug=False, threaded=True)
