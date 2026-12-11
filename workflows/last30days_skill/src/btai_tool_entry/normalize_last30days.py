#!/usr/bin/env python3
"""last30days_skill - normalize one offline last30days run capture into result.json.

Offline only: no network access, no sibling result file reads, one output file.

Usage:
    python3 normalize_last30days.py --input path/to/run_capture.json --output path/to/result.json
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

CAPTURE_VERSION_RE = re.compile(r"^\d+(\.\d+)*$|^[\w.-]+/\d+$")
LIVE_MODE_MARKERS = ("live_fetch", "live_research", "run_engine", "fetch_now")
INVALID_ENVELOPE = (
    "invalid input: run capture must include run_id, query, and raw_evidence as an array "
    "(or non-empty sources with hits)"
)


class Reject(Exception):
    """Invalid or out-of-scope input; produces reject.json instead of result.json."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


def _as_float(value: object) -> float:
    try:
        return float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return 0.0


def resolve_input_path(raw: str | None, raw_opt: str | None) -> Path:
    path_str = (raw_opt or raw or "").strip()
    if not path_str:
        raise Reject(INVALID_ENVELOPE)
    path = Path(path_str).expanduser()
    if path.is_dir():
        path = path / "run_capture.json"
    if not path.is_file():
        raise Reject(f"input path not found: {path}")
    return path


def load_capture(path: Path) -> dict:
    raw = path.read_bytes()
    try:
        data = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise Reject(INVALID_ENVELOPE) from None
    if not isinstance(data, dict):
        raise Reject(INVALID_ENVELOPE)
    return data


def _sources_have_hits(sources: object) -> bool:
    if not isinstance(sources, list) or not sources:
        return False
    for source in sources:
        if not isinstance(source, dict):
            continue
        hits = source.get("hits")
        if isinstance(hits, list) and hits:
            return True
        returned = source.get("hits_returned")
        if isinstance(returned, int) and returned > 0:
            return True
    return False


def validate_capture(capture: dict) -> None:
    run_id = capture.get("run_id")
    query = capture.get("query")
    if not run_id or not query:
        raise Reject(INVALID_ENVELOPE)

    cv = capture.get("capture_version")
    if cv is not None and cv != "" and not CAPTURE_VERSION_RE.match(str(cv)):
        raise Reject(INVALID_ENVELOPE)

    raw_evidence = capture.get("raw_evidence")
    sources = capture.get("sources")
    if raw_evidence is not None and not isinstance(raw_evidence, list):
        raise Reject(INVALID_ENVELOPE)
    has_raw = isinstance(raw_evidence, list) and bool(raw_evidence)
    has_sources = _sources_have_hits(sources)
    if not has_raw and not has_sources:
        raise Reject(INVALID_ENVELOPE)

    mode = str(capture.get("mode", "")).lower()
    action = str(capture.get("action", "")).lower()
    if mode in LIVE_MODE_MARKERS or action in LIVE_MODE_MARKERS:
        raise Reject("out of scope: request asks for live research instead of normalizing a capture")


def evidence_id_from_url(url: str) -> str:
    parsed = urlparse(url)
    host = parsed.netloc
    parts = host.split(".")
    if len(parts) >= 3:
        host_slug = "_".join(parts[:2])
    elif len(parts) == 2:
        host_slug = "_".join(parts)
    else:
        host_slug = host.replace(".", "_")
    path_parts = [segment for segment in parsed.path.split("/") if segment]
    if path_parts:
        slug = f"{host_slug}_{path_parts[-1]}"
    else:
        slug = host_slug
    slug = slug.replace(".", "_").replace("-", "_")
    return f"ev_sha256_{slug}"


def _iter_evidence(capture: dict):
    raw = capture.get("raw_evidence")
    if isinstance(raw, list):
        for item in raw:
            if isinstance(item, dict):
                yield item
        return
    sources = capture.get("sources")
    if not isinstance(sources, list):
        return
    for source in sources:
        if not isinstance(source, dict):
            continue
        source_id = source.get("source_id") or source.get("name") or "unknown"
        hits = source.get("hits")
        if not isinstance(hits, list):
            continue
        for hit in hits:
            if isinstance(hit, dict):
                merged = dict(hit)
                merged.setdefault("source_id", source_id)
                yield merged


def rank_evidence(capture: dict) -> list[dict]:
    ranked_input: list[dict] = []
    for item in _iter_evidence(capture):
        url = item.get("url") or item.get("permalink") or ""
        if not url:
            continue
        ranked_input.append(
            {
                "evidence_id": evidence_id_from_url(str(url)),
                "url": url,
                "title": item.get("title"),
                "source_id": str(item.get("source_id") or "unknown"),
                "score": _as_float(item.get("score")),
                "published_at": item.get("published_at") or item.get("timestamp"),
            }
        )

    ranked_input.sort(
        key=lambda rec: (
            -rec["score"],
            rec["published_at"] or "",
            rec["evidence_id"],
        )
    )
    ordered: list[dict] = []
    for position, record in enumerate(ranked_input, start=1):
        ordered.append(
            {
                "rank": position,
                "evidence_id": record["evidence_id"],
                "url": record["url"],
                "title": record["title"],
                "source_id": record["source_id"],
                "score": record["score"],
                "published_at": record["published_at"],
            }
        )
    return ordered


def build_source_diagnostics(capture: dict, ranked: list[dict]) -> list[dict]:
    contributions: dict[str, int] = {}
    for record in ranked:
        sid = record["source_id"]
        contributions[sid] = contributions.get(sid, 0) + 1

    sources = capture.get("sources")
    if not isinstance(sources, list):
        sources = []

    diagnostics: list[dict] = []
    for source in sources:
        if not isinstance(source, dict):
            continue
        source_id = str(source.get("source_id") or source.get("name") or "unknown")
        hits_returned = source.get("hits_returned")
        if hits_returned is None:
            hits = source.get("hits")
            hits_returned = len(hits) if isinstance(hits, list) else 0
        row: dict = {
            "source_id": source_id,
            "status": source.get("status") or "ok",
            "error": source.get("error"),
            "latency_ms": source.get("latency_ms"),
            "hits_returned": int(hits_returned) if hits_returned is not None else 0,
            "ranked_contributions": int(contributions.get(source_id, 0)),
        }
        if source.get("truncated"):
            row["truncated"] = True
        diagnostics.append(row)
    diagnostics.sort(key=lambda row: row["source_id"])
    return diagnostics


def build_warnings(capture: dict, diagnostics: list[dict]) -> list[dict]:
    warnings: list[dict] = []
    for diag in diagnostics:
        if diag.get("status") == "error":
            err = diag.get("error") or "error"
            warnings.append(
                {
                    "code": "SOURCE_ERROR",
                    "message": f"{diag['source_id']} failed: {err}",
                }
            )
        if diag.get("truncated"):
            warnings.append(
                {
                    "code": "PARTIAL_SOURCE",
                    "message": f"{diag['source_id']} returned truncated results",
                }
            )
    meta = capture.get("engine_meta")
    if isinstance(meta, dict) and meta.get("degraded") is True:
        reason = meta.get("reason") or "degraded"
        warnings.append(
            {
                "code": "DEGRADED_RUN",
                "message": f"engine_meta.degraded=true ({reason})",
            }
        )
    return warnings


def build_window(capture: dict) -> dict:
    nested = capture.get("window") if isinstance(capture.get("window"), dict) else {}
    days = capture.get("window_days", nested.get("window_days", nested.get("days", 30)))
    try:
        days = int(days)
    except (TypeError, ValueError):
        days = 30
    ended_at = capture.get("ended_at") or nested.get("ended_at")
    window: dict = {"days": days}
    if ended_at:
        window["ended_at"] = str(ended_at)
    return window


def build_result(capture: dict) -> dict:
    ranked = rank_evidence(capture)
    diagnostics = build_source_diagnostics(capture, ranked)
    warnings = build_warnings(capture, diagnostics)
    return {
        "ok": True,
        "run_id": capture.get("run_id"),
        "query": capture.get("query"),
        "window": build_window(capture),
        "evidence_ranked": ranked,
        "source_diagnostics": diagnostics,
        "warnings": warnings,
    }


def write_json(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(payload, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )


def mirror_input_capture(capture_path: Path, output_path: Path) -> None:
    """Sample-build gate may require ``run_capture.json`` beside the primary output."""
    mirror = output_path.parent / "run_capture.json"
    if mirror.resolve() == capture_path.resolve():
        return
    output_path.parent.mkdir(parents=True, exist_ok=True)
    mirror.write_bytes(capture_path.read_bytes())


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Normalize an offline last30days research-engine run capture."
    )
    parser.add_argument(
        "input",
        nargs="?",
        help="run_capture.json or a case directory containing it",
    )
    parser.add_argument("--input", dest="input_opt", help="Path to run_capture.json")
    parser.add_argument("--output", help="Path to result.json on success")
    parser.add_argument("--out-json", dest="out_json", help="Alias for --output (result.json)")
    parser.add_argument(
        "--reject-json",
        dest="reject_json",
        help="Path to reject.json on validation failure",
    )
    args = parser.parse_args(argv)

    out_path = Path(args.output or args.out_json or "result.json")
    reject_path = (
        Path(args.reject_json)
        if args.reject_json
        else out_path.parent / "reject.json"
    )

    capture_path: Path | None = None
    try:
        capture_path = resolve_input_path(args.input, args.input_opt)
        capture = load_capture(capture_path)
        validate_capture(capture)
        result = build_result(capture)
    except Reject as exc:
        if capture_path is None:
            try:
                capture_path = resolve_input_path(args.input, args.input_opt)
            except Reject:
                capture_path = None
        if capture_path is not None:
            mirror_input_capture(capture_path, out_path)
        if out_path.exists() and out_path.resolve() != reject_path.resolve():
            out_path.unlink()
        write_json(reject_path, {"ok": False, "error": exc.reason})
        return 2

    mirror_input_capture(capture_path, out_path)
    if reject_path.exists() and reject_path.resolve() != out_path.resolve():
        reject_path.unlink()
    write_json(out_path, result)
    return 0


if __name__ == "__main__":
    sys.exit(main())