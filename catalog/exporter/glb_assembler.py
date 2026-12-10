"""
Self-contained binary glTF 2.0 (.glb) assembler with crease-aware CAD vertex normals,
pro PBR materials, grouped animation nodes, Y-up meter coordinates, and keyframe animations.
"""

import json
import math
import struct
from pathlib import Path
from typing import Any, Dict, List, Tuple

import numpy as np

PBR_MATERIALS: Dict[str, dict] = {
    "cobalt_glass_steel": {
        "name": "DeDietrich_Cobalt_Glass",
        "pbrMetallicRoughness": {
            "baseColorFactor": [0.045, 0.155, 0.48, 1.0],
            "metallicFactor": 0.35,
            "roughnessFactor": 0.16,
        },
        "doubleSided": True,
    },
    "jacket_steel_blue": {
        "name": "Jacket_Painted_Steel",
        "pbrMetallicRoughness": {
            "baseColorFactor": [0.18, 0.29, 0.41, 1.0],
            "metallicFactor": 0.48,
            "roughnessFactor": 0.40,
        },
        "doubleSided": True,
    },
    "stainless_steel": {
        "name": "SS316L_Brushed",
        "pbrMetallicRoughness": {
            "baseColorFactor": [0.78, 0.81, 0.84, 1.0],
            "metallicFactor": 0.90,
            "roughnessFactor": 0.26,
        },
        "doubleSided": True,
    },
    "stainless_316L": {
        "name": "SS316L_Machined",
        "pbrMetallicRoughness": {
            "baseColorFactor": [0.80, 0.83, 0.86, 1.0],
            "metallicFactor": 0.92,
            "roughnessFactor": 0.24,
        },
        "doubleSided": True,
    },
    "forged_steel_zinc": {
        "name": "Forged_Clamp_Steel",
        "pbrMetallicRoughness": {
            "baseColorFactor": [0.58, 0.61, 0.65, 1.0],
            "metallicFactor": 0.85,
            "roughnessFactor": 0.36,
        },
        "doubleSided": True,
    },
    "carbon_steel_grey": {
        "name": "Support_Carbon_Steel",
        "pbrMetallicRoughness": {
            "baseColorFactor": [0.27, 0.30, 0.34, 1.0],
            "metallicFactor": 0.58,
            "roughnessFactor": 0.50,
        },
        "doubleSided": True,
    },
    "carbon_steel_dark": {
        "name": "Support_Epoxy_DarkGrey",
        "pbrMetallicRoughness": {
            "baseColorFactor": [0.21, 0.24, 0.28, 1.0],
            "metallicFactor": 0.52,
            "roughnessFactor": 0.46,
        },
        "doubleSided": True,
    },
    "drive_slate_blue": {
        "name": "MDL_Drive_Finish",
        "pbrMetallicRoughness": {
            "baseColorFactor": [0.13, 0.23, 0.35, 1.0],
            "metallicFactor": 0.52,
            "roughnessFactor": 0.36,
        },
        "doubleSided": True,
    },
    "motor_cast_blue": {
        "name": "IEC_Motor_Cast_Blue",
        "pbrMetallicRoughness": {
            "baseColorFactor": [0.10, 0.21, 0.36, 1.0],
            "metallicFactor": 0.48,
            "roughnessFactor": 0.42,
        },
        "doubleSided": True,
    },
    "brass_fittings": {
        "name": "Brass_Instrument_Fittings",
        "pbrMetallicRoughness": {
            "baseColorFactor": [0.83, 0.66, 0.27, 1.0],
            "metallicFactor": 0.92,
            "roughnessFactor": 0.25,
        },
        "doubleSided": True,
    },
    "gauge_face_white": {
        "name": "Gauge_Dial_Face",
        "pbrMetallicRoughness": {
            "baseColorFactor": [0.97, 0.97, 0.96, 1.0],
            "metallicFactor": 0.0,
            "roughnessFactor": 0.25,
        },
        "doubleSided": True,
    },
    "gauge_needle_dark": {
        "name": "Gauge_Scale_Needle",
        "pbrMetallicRoughness": {
            "baseColorFactor": [0.06, 0.08, 0.11, 1.0],
            "metallicFactor": 0.2,
            "roughnessFactor": 0.32,
        },
        "doubleSided": True,
    },
    "borosilicate_glass": {
        "name": "Borosilicate_SightGlass",
        "pbrMetallicRoughness": {
            "baseColorFactor": [0.76, 0.90, 0.96, 0.42],
            "metallicFactor": 0.05,
            "roughnessFactor": 0.06,
        },
        "alphaMode": "BLEND",
        "doubleSided": True,
    },
    "ptfe_white": {
        "name": "PTFE_Gasket_Plug",
        "pbrMetallicRoughness": {
            "baseColorFactor": [0.93, 0.94, 0.96, 1.0],
            "metallicFactor": 0.0,
            "roughnessFactor": 0.35,
        },
        "doubleSided": True,
    },
}


def _deduplicate_mesh_buffers(
    tri_pos: np.ndarray,
    tri_norm: np.ndarray,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Losslessly weld identical (position, crease-normal) vertices while preserving
    sharp crease splits, and pack indices as uint16 when vertex count <= 65535.
    """
    if len(tri_pos) == 0:
        return tri_pos, tri_norm, np.zeros((0,), dtype=np.uint16)

    kp = np.round(tri_pos * 1e5).astype(np.int64)
    kn = np.round(tri_norm * 1e3).astype(np.int64)
    keys = np.ascontiguousarray(np.hstack([kp, kn]))
    dt = np.dtype((np.void, keys.dtype.itemsize * keys.shape[1]))
    _, first_idx, inv = np.unique(keys.view(dt).ravel(), return_index=True, return_inverse=True)

    # Preserve original vertex ordering for deterministic buffers
    order = np.argsort(first_idx)
    remap = np.empty_like(order)
    remap[order] = np.arange(len(order), dtype=order.dtype)
    unique_idx = first_idx[order]

    out_pos = np.ascontiguousarray(tri_pos[unique_idx], dtype=np.float32)
    out_norm = np.ascontiguousarray(tri_norm[unique_idx], dtype=np.float32)
    idx_dtype = np.uint16 if len(out_pos) <= 65535 else np.uint32
    out_idx = np.ascontiguousarray(remap[inv], dtype=idx_dtype)
    return out_pos, out_norm, out_idx


def _tessellate_part_yup(part: Any, linear_tol: float = 0.45, angular_tol: float = 0.14) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Tessellate a NamedPart into indexed (positions_f32, normals_f32, indices_u16_or_u32)
    in glTF Y-up meters with crease-aware CAD normals.
    """
    verts, tris = part.shape.tessellate(linear_tol, angular_tol)
    if not verts or not tris:
        return np.zeros((0, 3), dtype=np.float32), np.zeros((0, 3), dtype=np.float32), np.zeros((0,), dtype=np.uint16)

    v_arr = np.array([[v.X * 0.001, v.Z * 0.001, -v.Y * 0.001] for v in verts], dtype=np.float32)
    t_arr = np.array(tris, dtype=np.uint32)

    p0 = v_arr[t_arr[:, 0]]
    p1 = v_arr[t_arr[:, 1]]
    p2 = v_arr[t_arr[:, 2]]
    fn = np.cross(p1 - p0, p2 - p0)
    fn_len = np.linalg.norm(fn, axis=1, keepdims=True)
    fn_unit = fn / np.maximum(fn_len, 1e-12)

    v_norm_accum = np.zeros_like(v_arr)
    np.add.at(v_norm_accum, t_arr[:, 0], fn)
    np.add.at(v_norm_accum, t_arr[:, 1], fn)
    np.add.at(v_norm_accum, t_arr[:, 2], fn)
    vn_len = np.linalg.norm(v_norm_accum, axis=1, keepdims=True)
    v_norm_smooth = v_norm_accum / np.maximum(vn_len, 1e-12)

    tri_pos = v_arr[t_arr].reshape(-1, 3)
    tri_smooth = v_norm_smooth[t_arr].reshape(-1, 3)
    tri_face = np.repeat(fn_unit, 3, axis=0)
    dots = np.sum(tri_smooth * tri_face, axis=1, keepdims=True)
    tri_norm = np.where(dots >= 0.788, tri_smooth, tri_face).astype(np.float32)
    tri_norm_len = np.linalg.norm(tri_norm, axis=1, keepdims=True)
    tri_norm = (tri_norm / np.maximum(tri_norm_len, 1e-12)).astype(np.float32)
    return _deduplicate_mesh_buffers(tri_pos.astype(np.float32), tri_norm)


def _pad4(data: bytes, pad_byte: bytes = b"\x00") -> bytes:
    rem = len(data) % 4
    return data if rem == 0 else data + pad_byte * (4 - rem)


def export_animated_glb(
    parts: List[Any],
    output_path: Path,
    linear_tol: float = 0.45,
    angular_tol: float = 0.14,
    assembly_name: str = "OPX_Reactor_Assembly",
) -> Path:
    """
    Assemble NamedParts into a standards-compliant binary glTF 2.0 (.glb)
    with PBR materials, grouped animation nodes, and embedded keyframe animations.
    """
    output_path.parent.mkdir(parents=True, exist_ok=True)

    bin_chunks: List[bytes] = []
    byte_offset = 0

    def append_buffer(raw: bytes) -> Tuple[int, int]:
        nonlocal byte_offset
        padded = _pad4(raw, b"\x00")
        offset = byte_offset
        bin_chunks.append(padded)
        byte_offset += len(padded)
        return offset, len(raw)

    buffer_views: List[dict] = []
    accessors: List[dict] = []
    materials: List[dict] = []
    mat_index_map: Dict[str, int] = {}
    meshes: List[dict] = []
    nodes: List[dict] = []

    def get_mat_idx(mat_key: str) -> int:
        if mat_key not in mat_index_map:
            mat_def = PBR_MATERIALS.get(mat_key, PBR_MATERIALS["stainless_316L"])
            mat_index_map[mat_key] = len(materials)
            materials.append(mat_def)
        return mat_index_map[mat_key]

    root_children: List[int] = []
    agitator_children: List[int] = []
    valve_children: List[int] = []

    for part in parts:
        pos, norm, idx = _tessellate_part_yup(part, linear_tol=linear_tol, angular_tol=angular_tol)
        if len(pos) == 0:
            continue

        pos_min = pos.min(axis=0).tolist()
        pos_max = pos.max(axis=0).tolist()

        pos_off, pos_len = append_buffer(pos.tobytes())
        bv_pos = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": pos_off, "byteLength": pos_len, "target": 34962})
        acc_pos = len(accessors)
        accessors.append({
            "bufferView": bv_pos,
            "componentType": 5126,
            "count": len(pos),
            "type": "VEC3",
            "min": pos_min,
            "max": pos_max,
        })

        norm_off, norm_len = append_buffer(norm.tobytes())
        bv_norm = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": norm_off, "byteLength": norm_len, "target": 34962})
        acc_norm = len(accessors)
        accessors.append({"bufferView": bv_norm, "componentType": 5126, "count": len(norm), "type": "VEC3"})

        idx_off, idx_len = append_buffer(idx.tobytes())
        bv_idx = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": idx_off, "byteLength": idx_len, "target": 34963})
        acc_idx = len(accessors)
        idx_comp_type = 5123 if idx.dtype == np.uint16 else 5125
        accessors.append({"bufferView": bv_idx, "componentType": idx_comp_type, "count": len(idx), "type": "SCALAR"})

        mesh_idx = len(meshes)
        meshes.append({
            "name": part.name,
            "primitives": [{
                "attributes": {"POSITION": acc_pos, "NORMAL": acc_norm},
                "indices": acc_idx,
                "material": get_mat_idx(part.material),
            }],
        })

        node_idx = len(nodes)
        nodes.append({"name": part.name, "mesh": mesh_idx})

        if part.group == "Agitator_Rotor":
            agitator_children.append(node_idx)
        elif part.group == "Bottom_Valve_Plug":
            valve_children.append(node_idx)
        else:
            root_children.append(node_idx)

    agitator_node_idx = None
    if agitator_children:
        agitator_node_idx = len(nodes)
        nodes.append({"name": "Agitator_Rotor", "children": agitator_children})
        root_children.append(agitator_node_idx)

    valve_node_idx = None
    if valve_children:
        valve_node_idx = len(nodes)
        nodes.append({"name": "Bottom_Valve_Plug", "children": valve_children})
        root_children.append(valve_node_idx)

    root_idx = len(nodes)
    nodes.append({"name": assembly_name, "children": root_children})

    animations: List[dict] = []

    if agitator_node_idx is not None:
        times = np.array([0.0, 0.5, 1.0, 1.5, 2.0], dtype=np.float32)
        quats = np.array([
            [0.0, 0.0, 0.0, 1.0],
            [0.0, math.sin(math.pi / 4), 0.0, math.cos(math.pi / 4)],
            [0.0, 1.0, 0.0, 0.0],
            [0.0, math.sin(3 * math.pi / 4), 0.0, math.cos(3 * math.pi / 4)],
            [0.0, 0.0, 0.0, -1.0],
        ], dtype=np.float32)

        t_off, t_len = append_buffer(times.tobytes())
        bv_t = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": t_off, "byteLength": t_len})
        acc_t = len(accessors)
        accessors.append({"bufferView": bv_t, "componentType": 5126, "count": 5, "type": "SCALAR", "min": [0.0], "max": [2.0]})

        q_off, q_len = append_buffer(quats.tobytes())
        bv_q = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": q_off, "byteLength": q_len})
        acc_q = len(accessors)
        accessors.append({"bufferView": bv_q, "componentType": 5126, "count": 5, "type": "VEC4"})

        animations.append({
            "name": "Agitator_Spin",
            "samplers": [{"input": acc_t, "interpolation": "LINEAR", "output": acc_q}],
            "channels": [{"sampler": 0, "target": {"node": agitator_node_idx, "path": "rotation"}}],
        })

    if valve_node_idx is not None:
        v_times = np.array([0.0, 1.0, 2.5, 4.0], dtype=np.float32)
        v_trans = np.array([
            [0.0, 0.0, 0.0],
            [0.0, -0.042, 0.0],
            [0.0, -0.042, 0.0],
            [0.0, 0.0, 0.0],
        ], dtype=np.float32)

        vt_off, vt_len = append_buffer(v_times.tobytes())
        bv_vt = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": vt_off, "byteLength": vt_len})
        acc_vt = len(accessors)
        accessors.append({"bufferView": bv_vt, "componentType": 5126, "count": 4, "type": "SCALAR", "min": [0.0], "max": [4.0]})

        vp_off, vp_len = append_buffer(v_trans.tobytes())
        bv_vp = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": vp_off, "byteLength": vp_len})
        acc_vp = len(accessors)
        accessors.append({"bufferView": bv_vp, "componentType": 5126, "count": 4, "type": "VEC3"})

        animations.append({
            "name": "Bottom_Valve_Cycle",
            "samplers": [{"input": acc_vt, "interpolation": "LINEAR", "output": acc_vp}],
            "channels": [{"sampler": 0, "target": {"node": valve_node_idx, "path": "translation"}}],
        })

    gltf = {
        "asset": {"version": "2.0", "generator": "ReactorRecipe-ProCAD-GLB"},
        "scene": 0,
        "scenes": [{"name": "Reactor_Scene", "nodes": [root_idx]}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": materials,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": byte_offset}],
    }
    if animations:
        gltf["animations"] = animations

    json_bytes = _pad4(json.dumps(gltf, separators=(",", ":")).encode("utf-8"), b" ")
    bin_bytes = b"".join(bin_chunks)
    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_bytes)

    with open(output_path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_len))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(bin_bytes), 0x004E4942))
        f.write(bin_bytes)

    return output_path
