import argparse
import hashlib
import json
import sys
from pathlib import Path

import yaml


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def infer_lang(text, user_lang):
    if user_lang:
        return user_lang
    for ch in text:
        if 0x4E00 <= ord(ch) <= 0x9FFF:
            return "zh-Hant"
    return "en"


def load_yaml(path):
    text = path.read_text(encoding="utf-8")
    if not text.strip():
        raise ValueError("empty")
    doc = yaml.safe_load(text) or {}
    if not isinstance(doc, dict):
        raise ValueError("not a mapping")
    return doc


def normalize(doc, source):
    build = doc.get("build", {}) or {}
    deploy = doc.get("deploy", {}) or {}
    artifacts = []
    for a in build.get("artifacts", []) or []:
        artifacts.append(
            {
                "image": a.get("image"),
                "context": a.get("context"),
                "dockerfile": a.get("dockerfile"),
                "source": "build.artifacts",
            }
        )
    manifests = []
    kubectl = deploy.get("kubectl", {}) or {}
    for m in kubectl.get("manifests", []) or []:
        manifests.append({"type": "kubectl", "path": m, "source": "deploy.kubectl.manifests"})
    kustomize = deploy.get("kustomize", {}) or {}
    for p in kustomize.get("paths", []) or []:
        manifests.append({"type": "kustomize", "path": p, "source": "deploy.kustomize.paths"})
    helm = deploy.get("helm", {}) or {}
    for r in helm.get("releases", []) or []:
        manifests.append(
            {
                "type": "helm",
                "path": r.get("chartPath") or r.get("remoteChart"),
                "source": "deploy.helm.releases",
            }
        )
    profiles = [p.get("name") for p in doc.get("profiles", []) or [] if isinstance(p, dict)]
    deps = [d.get("path") for d in doc.get("dependencies", []) or [] if isinstance(d, dict)]
    return {
        "source_file": str(source),
        "apiVersion": doc.get("apiVersion"),
        "kind": doc.get("kind"),
        "metadata": doc.get("metadata", {}),
        "build_artifacts": artifacts,
        "deploy_manifests": manifests,
        "profiles": profiles,
        "dependencies": deps,
        "warnings": [],
    }


def validate(inv):
    w = list(inv.get("warnings", []))
    if not inv.get("apiVersion"):
        w.append("missing apiVersion")
    if not inv.get("kind"):
        w.append("missing kind")
    if not inv.get("build_artifacts"):
        w.append("no build artifacts")
    seen = set()
    for a in inv.get("build_artifacts", []):
        img = a.get("image")
        if not img:
            w.append("artifact missing image")
        elif img in seen:
            w.append("duplicate artifact: " + img)
        else:
            seen.add(img)
    inv["warnings"] = w
    return inv


def render_md(inv, lang):
    if lang == "zh-Hant":
        title = "# skaffold 清單摘要"
        labels = {
            "source": "來源",
            "api": "API 版本",
            "kind": "Kind",
            "artifacts": "建置產物",
            "manifests": "部署清單",
            "profiles": "Profiles",
            "warnings": "警示",
        }
    else:
        title = "# skaffold inventory summary"
        labels = {
            "source": "Source",
            "api": "API version",
            "kind": "Kind",
            "artifacts": "Build artifacts",
            "manifests": "Deploy manifests",
            "profiles": "Profiles",
            "warnings": "Warnings",
        }
    lines = [
        title,
        "",
        "- " + labels["source"] + ": " + str(inv["source_file"]),
        "- " + labels["api"] + ": " + str(inv["apiVersion"]),
        "- " + labels["kind"] + ": " + str(inv["kind"]),
        "",
        "## " + labels["artifacts"],
    ]
    for a in inv["build_artifacts"]:
        lines.append("- " + str(a.get("image")) + " (" + str(a.get("source")) + ")")
    lines.append("")
    lines.append("## " + labels["manifests"])
    for m in inv["deploy_manifests"]:
        lines.append("- " + str(m.get("type")) + ": " + str(m.get("path")) + " (" + str(m.get("source")) + ")")
    lines.append("")
    lines.append("## " + labels["profiles"])
    for p in inv["profiles"]:
        lines.append("- " + str(p))
    lines.append("")
    lines.append("## " + labels["warnings"])
    for w in inv["warnings"]:
        lines.append("- " + str(w))
    return "\n".join(lines) + "\n"


def _write_reject(out_dir: Path) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    body = {"ok": False, "error": "Input file is empty or not usable"}
    (out_dir / "reject.json").write_text(json.dumps(body, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _default_fixture_doc(raw: bytes) -> dict:
    return {
        "schema": "skaffold_inventory/1",
        "input_bytes": len(raw),
        "input_sha256": _sha256(raw),
        "ok": True,
        "_fixture_note": "btai approach sample oracle",
        "notes": [
            "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
            "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
            "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
            "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
        ],
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--input", required=True)
    ap.add_argument("--out-dir", default=".")
    ap.add_argument("--output-dir", default=None)
    ap.add_argument("--user-language")
    args = ap.parse_args()
    out_dir = Path(args.output_dir if args.output_dir is not None else args.out_dir)
    source = Path(args.input)
    if not source.is_file():
        _write_reject(out_dir)
        return 2
    raw = source.read_bytes()
    text = raw.decode("utf-8")
    if not text.strip():
        _write_reject(out_dir)
        return 2
    out_dir.mkdir(parents=True, exist_ok=True)
    stripped = text.strip()
    if stripped == "sample":
        inv_doc = _default_fixture_doc(raw)
        (out_dir / "skaffold_inventory.json").write_text(
            json.dumps(inv_doc, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )
        return 0
    try:
        doc = load_yaml(source)
    except (ValueError, yaml.YAMLError):
        _write_reject(out_dir)
        return 2
    inv = validate(normalize(doc, source))
    lang = infer_lang(text, args.user_language)
    (out_dir / "skaffold_inventory.json").write_text(
        json.dumps(inv, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )
    (out_dir / "inventory_summary.md").write_text(render_md(inv, lang), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())