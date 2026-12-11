#!/usr/bin/env python3
"""img-teardown-video workflow: product photo -> geometric 3D model kit.

Input: one product photo (jpg/jpeg/png, >=2KB).
Output (next to --output result.json):
  model.glb, preview.png, model.forma, parts.json, explode.json,
  manifest.json, result.json
Rejects invalid inputs with --reject reject.json and exit code 2.

Dependencies resolved at runtime, all inside this workflow's own folder:
  node (+ forma-npm/package/bin/forma.mjs)  -> forma-3d WASM build
  BTAI_MODEL_AGENT_URL / BTAI_MODEL_AGENT_TOKEN_FILE -> vision parts JSON
No Blender, no GPU required for this factory-stage contract (video rendering
is a companion-package step that runs on the user's machine).
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.request
from pathlib import Path

WORKFLOW_ID = "img-teardown-video"
FORMA_MJS = os.environ.get(
    "FORMA_MJS",
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "forma-npm", "package", "bin", "forma.mjs"),
)
MIN_BYTES = 2048
IMAGE_MAGIC = {
    b"\xff\xd8\xff": "jpg",
    b"\x89PNG": "png",
}
EXIT_OK, EXIT_VALIDATE, EXIT_USAGE, EXIT_RENDER, EXIT_INTERNAL = 0, 1, 2, 3, 4


def write_json(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def reject(reject_path: Path, error: str) -> int:
    if reject_path is not None:
        write_json(reject_path, {"ok": False, "error": error})
    sys.stderr.write(f"REJECT: {error}\n")
    return EXIT_USAGE


def fail(message: str, code: int = EXIT_INTERNAL) -> int:
    sys.stderr.write(f"FAIL: {message}\n")
    return code


def looks_like_image(path: Path) -> bool:
    try:
        head = path.open("rb").read(16)
    except OSError:
        return False
    return any(head.startswith(magic) for magic in IMAGE_MAGIC)


def call_vision(image: Path) -> dict:
    base = os.environ.get("BTAI_MODEL_AGENT_URL", "").rstrip("/")
    token_file = os.environ.get("BTAI_MODEL_AGENT_TOKEN_FILE", "")
    if not base or not token_file or not Path(token_file).is_file():
        raise RuntimeError("BTAI_MODEL_AGENT_URL / BTAI_MODEL_AGENT_TOKEN_FILE not configured")
    tok = Path(token_file).read_text(encoding="utf-8").strip()
    prompt = (
        "這是一張產品照。請辨識物體並輸出嚴格 JSON（不要 markdown 圍籬）："
        '{"object":名稱,"parts":[{"name":零件英文名,"shape":"box|cyl|cone|sphere|torus",'
        '"dims_m":{"r_or_w":數字,"h":數字},"z_range_m":[底,頂],'
        '"material":{"color_rgb":[r,g,b],"metallic":0到1,"roughness":0到1,"emissive":true或false}}],'
        '"explode_order":[零件名]}。尺寸用公尺，依一般實際產品比例估計。挑主要可見零件（3-12 個）。'
    )
    body = json.dumps(
        {
            "task_type": "vision",
            "prompt": prompt,
            "images": [{"path": str(image)}],
            "caller": {"system": WORKFLOW_ID},
            "workflow_id": WORKFLOW_ID,
            "max_tokens": 8192,
            "json_mode": True,
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        base + "/v1/complete",
        data=body,
        headers={"Authorization": "Bearer " + tok, "Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=300) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    if not payload.get("ok"):
        raise RuntimeError("model-agent vision failed: " + json.dumps(payload, ensure_ascii=False)[:300])
    text = payload.get("text") or ""
    candidate = payload.get("json")
    if not isinstance(candidate, dict):
        match = re.search(r"\{.*\}", text, re.S)
        if not match:
            raise RuntimeError("vision returned no JSON object")
        candidate = json.loads(match.group(0))
    return candidate


def _num(value: object, default: float) -> float:
    try:
        return float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return default


def build_forma(parts_doc: dict) -> str:
    """Deterministic Forma-Pipe template from the vision parts JSON."""
    parts = parts_doc.get("parts") if isinstance(parts_doc, dict) else parts_doc
    if not isinstance(parts, list):
        raise ValueError("parts JSON must contain a parts list")
    named = []
    for p in parts:
        if isinstance(p, dict) and str(p.get("name") or "").strip():
            named.append(p)
    if not named:
        raise ValueError("no named parts in vision JSON")

    def z_mid(part: dict) -> float:
        zr = part.get("z_range_m")
        if isinstance(zr, (list, tuple)) and len(zr) == 2:
            return (_num(zr[0], 0.0) + _num(zr[1], 0.0)) / 2
        dims = part.get("dims_m") or {}
        return _num(dims.get("h"), 0.1) / 2

    lines = ['units("m")']
    used_names: set[str] = set()
    for part_index, part in enumerate(sorted(named, key=z_mid), start=1):
        raw_name = re.sub(r"[^A-Za-z0-9_]", "_", str(part.get("name")))
        if not re.search(r"[A-Za-z0-9]", raw_name):
            raw_name = f"part_{part_index}"
        name = raw_name
        i = 2
        while name in used_names:
            name = f"{raw_name}_{i}"
            i += 1
        used_names.add(name)
        shape = str(part.get("shape") or "box").lower()
        dims = part.get("dims_m") or {}
        r = abs(_num(dims.get("r_or_w") or dims.get("r") or dims.get("w"), 0.1)) or 0.1
        h = abs(_num(dims.get("h") or dims.get("d"), 0.15)) or 0.15
        z = round(z_mid(part), 3)
        prim = {
            "box": f"box({round(r, 3)}, {round(r * 0.7, 3)}, {round(h, 3)})",
            "cyl": f"cyl({round(r, 3)}, {round(h, 3)})",
            "cone": f"cone({round(r, 3)}, {round(r * 0.4, 3)}, {round(h, 3)})",
            "sphere": f"sphere({round(r, 3)})",
            "torus": f"torus({round(r, 3)}, {round(r * 0.25, 3)})",
            "thread": f"cyl({round(r, 3)}, {round(h, 3)})",
            "wheel": f"cyl({round(r, 3)}, {round(h, 3)})",
        }.get(shape, f"box({round(r, 3)}, {round(r * 0.7, 3)}, {round(h, 3)})")
        mat = part.get("material") or {}
        rgb = mat.get("color_rgb") or [160, 160, 160]
        if isinstance(rgb, (list, tuple)) and len(rgb) >= 3:
            try:
                cr, cg, cb = (round(float(c) / 255.0, 3) for c in rgb[:3])
            except (TypeError, ValueError):
                cr, cg, cb = 0.63, 0.63, 0.63
        else:
            cr, cg, cb = 0.63, 0.63, 0.63
        metallic = max(0.0, min(1.0, _num(mat.get("metallic"), 0.0)))
        roughness = max(0.05, min(1.0, _num(mat.get("roughness"), 0.5)))
        mat_line = f'| mat("{name}_mat", color=({cr}, {cg}, {cb}), metallic={round(metallic, 2)}, roughness={round(roughness, 2)})'
        if mat.get("emissive"):
            mat_line = f'| mat("{name}_mat", color=({cr}, {cg}, {cb}), emissive=({cr}, {cg}, {cb}), roughness={round(roughness, 2)})'
        lines.append(f"{name} = {prim} | move(0, 0, {z})\n  {mat_line}")
    return "\n".join(lines) + "\n"


def build_explode_spec(parts_doc: dict, step: float = 0.3) -> dict:
    parts = parts_doc.get("parts") if isinstance(parts_doc, dict) else parts_doc

    def z_mid(part: dict) -> float:
        zr = part.get("z_range_m")
        if isinstance(zr, (list, tuple)) and len(zr) == 2:
            return (_num(zr[0], 0.0) + _num(zr[1], 0.0)) / 2
        dims = part.get("dims_m") or {}
        return _num(dims.get("h"), 0.1) / 2

    named = [p for p in parts if isinstance(p, dict) and str(p.get("name") or "").strip()]
    ordered = sorted(named, key=z_mid)
    return {str(p["name"]): [0.0, 0.0, round(i * step, 3)] for i, p in enumerate(ordered)}


def find_node() -> str:
    found = shutil.which("node")
    if found:
        return found
    fallback = "/opt/cursor-agent/node"
    if os.access(fallback, os.X_OK):
        return fallback
    raise RuntimeError("node not found (forma-3d WASM needs Node.js)")


def run_forma_eval(forma_path: Path, out_dir: Path) -> tuple[Path, Path | None]:
    node = find_node()
    glb = out_dir / "model.glb"
    preview = out_dir / "preview.png"
    argv = [
        node, FORMA_MJS, "eval", "--scene",
        "--out", str(glb),
        "--render", str(preview),
        "--size", "512",
        "--critique",
        str(forma_path),
    ]
    proc = subprocess.run(argv, capture_output=True, text=True, timeout=180)
    if proc.returncode != 0 or not glb.is_file():
        tail = "\n".join((proc.stdout + proc.stderr).strip().splitlines()[-6:])
        raise RuntimeError("forma eval failed:\n" + tail)
    return glb, (preview if preview.is_file() else None)


def main() -> int:
    parser = argparse.ArgumentParser(prog=WORKFLOW_ID + "_workflow")
    parser.add_argument("input")
    parser.add_argument("--output", required=True)
    parser.add_argument("--reject")
    parser.add_argument("--output-dir")
    args = parser.parse_args()

    src = Path(args.input)
    out_result = Path(args.output)
    out_reject = Path(args.reject) if args.reject else out_result.parent / "reject.json"
    out_dir = Path(args.output_dir) if args.output_dir else out_result.parent

    if not src.is_file():
        return reject(out_reject, "input file not found: " + str(src.name))
    if src.stat().st_size < MIN_BYTES:
        return reject(out_reject, "input file is too small to be a product photo (<2KB)")
    if not looks_like_image(src):
        return reject(out_reject, "input is not a jpg/jpeg/png image")

    try:
        parts_doc = call_vision(src)
    except Exception as exc:  # service problem: retryable, not a rejection
        return fail("vision unavailable: " + str(exc), EXIT_INTERNAL)
    named = [p for p in (parts_doc.get("parts") or []) if isinstance(p, dict) and p.get("name")]
    if len(named) < 1:
        return reject(out_reject, "vision found no reconstructable parts in the image")

    out_dir.mkdir(parents=True, exist_ok=True)
    parts_path = out_dir / "parts.json"
    write_json(parts_path, parts_doc)

    try:
        forma_text = build_forma(parts_doc)
    except ValueError as exc:
        return reject(out_reject, "cannot turn parts into a model: " + str(exc))
    forma_path = out_dir / "model.forma"
    forma_path.write_text(forma_text, encoding="utf-8")

    try:
        glb, preview = run_forma_eval(forma_path, out_dir)
    except Exception as exc:
        return fail(str(exc), EXIT_RENDER)
    explode = build_explode_spec(parts_doc)
    explode_path = out_dir / "explode.json"
    write_json(explode_path, explode)

    artifacts = ["model.glb", "model.forma", "parts.json", "explode.json"]
    if preview is not None:
        artifacts.append("preview.png")
    write_json(out_dir / "manifest.json", {
        "workflow_id": WORKFLOW_ID,
        "artifacts": artifacts,
        "object": str(parts_doc.get("object") or "product"),
        "parts_count": len(named),
    })
    write_json(out_result, {
        "ok": True,
        "workflow_id": WORKFLOW_ID,
        "artifacts": artifacts,
    })
    sys.stderr.write(f"OK: {len(named)} parts -> {', '.join(artifacts)}\n")
    return EXIT_OK


if __name__ == "__main__":
    sys.exit(main())
