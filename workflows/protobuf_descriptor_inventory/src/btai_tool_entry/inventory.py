"""protobuf_descriptor_inventory — single import-free .proto to inventory JSON."""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

IMPORT_RE = re.compile(r"^[ \t]*import[ \t]", re.MULTILINE)
IMPORT_REJECT_ERROR = (
    "out of scope: .proto files with import statements are not supported; "
    "provide a single self-contained .proto"
)

_FIELD_TYPE_ALIASES = {
    "TYPE_DOUBLE": "double",
    "TYPE_FLOAT": "float",
    "TYPE_INT64": "int64",
    "TYPE_UINT64": "uint64",
    "TYPE_INT32": "int32",
    "TYPE_FIXED64": "fixed64",
    "TYPE_FIXED32": "fixed32",
    "TYPE_BOOL": "bool",
    "TYPE_STRING": "string",
    "TYPE_GROUP": "group",
    "TYPE_MESSAGE": "message",
    "TYPE_BYTES": "bytes",
    "TYPE_UINT32": "uint32",
    "TYPE_ENUM": "enum",
    "TYPE_SFIXED32": "sfixed32",
    "TYPE_SFIXED64": "sfixed64",
    "TYPE_SINT32": "sint32",
    "TYPE_SINT64": "sint64",
}


def _resolve_protoc(explicit: str | None) -> list[str]:
    if explicit and explicit.strip():
        return [explicit.strip()]
    if shutil.which("protoc"):
        return ["protoc"]
    return [sys.executable, "-m", "grpc_tools.protoc"]


def write_reject(output_dir: Path, message: str) -> dict:
    output_dir.mkdir(parents=True, exist_ok=True)
    payload = {"ok": False, "error": message}
    (output_dir / "reject.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    inv = output_dir / "protobuf_descriptor_inventory.json"
    if inv.is_file():
        inv.unlink()
    return payload


def validate_input(proto_path: Path) -> str | None:
    if not proto_path.exists():
        return f"input path does not exist: {proto_path}"
    if not proto_path.is_file():
        return f"input path is not a regular file: {proto_path}"
    if proto_path.suffix != ".proto":
        return f"input path must use the .proto extension: {proto_path}"
    return None


def scan_imports(proto_path: Path) -> str | None:
    text = proto_path.read_text(encoding="utf-8", errors="replace")
    if IMPORT_RE.search(text):
        return IMPORT_REJECT_ERROR
    return None


def compile_descriptor(proto_path: Path, protoc_argv: list[str], work_dir: Path) -> bytes:
    out = work_dir / "descriptor_set.pb"
    cmd = [
        *protoc_argv,
        f"--proto_path={proto_path.parent}",
        f"--descriptor_set_out={out}",
        proto_path.name,
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout or "").strip()
        raise RuntimeError(
            f"protoc exited with {proc.returncode}: {detail or 'no stderr'}"
        )
    return out.read_bytes()


def _descriptor_pb2():
    from google.protobuf import descriptor_pb2

    return descriptor_pb2


def field_type_name(field) -> str:
    descriptor_pb2 = _descriptor_pb2()
    raw = descriptor_pb2.FieldDescriptorProto.Type.Name(field.type)
    return _FIELD_TYPE_ALIASES.get(raw, raw.removeprefix("TYPE_").lower())


def field_label_name(field) -> str:
    descriptor_pb2 = _descriptor_pb2()
    try:
        raw = descriptor_pb2.FieldDescriptorProto.Label.Name(field.label)
        return raw.removeprefix("LABEL_").lower()
    except Exception:
        return "optional"


def _qualify(package: str, name: str) -> str:
    name = name.lstrip(".")
    if not name:
        return package
    if package and (name == package or name.startswith(f"{package}.")):
        return name
    if not package:
        return name
    return f"{package}.{name}"


def build_field_dict(field, package: str) -> dict:
    descriptor_pb2 = _descriptor_pb2()
    entry: dict = {
        "name": field.name,
        "number": field.number,
        "type": field_type_name(field),
        "label": field_label_name(field),
    }
    type_name = field.type_name.lstrip(".")
    if type_name and field.type in (
        descriptor_pb2.FieldDescriptorProto.TYPE_ENUM,
        descriptor_pb2.FieldDescriptorProto.TYPE_MESSAGE,
    ):
        entry["type_name"] = _qualify(package, type_name)
    return entry


def build_messages(message_types, package: str) -> list[dict]:
    out: list[dict] = []
    for msg in message_types:
        out.append(
            {
                "name": msg.name,
                "full_name": _qualify(package, msg.name),
                "fields": [build_field_dict(f, package) for f in msg.field],
            }
        )
    return out


def build_enums(enum_types, package: str) -> list[dict]:
    out: list[dict] = []
    for enum in enum_types:
        out.append(
            {
                "name": enum.name,
                "full_name": _qualify(package, enum.name),
                "values": [{"name": v.name, "number": v.number} for v in enum.value],
            }
        )
    return out


def build_services(services, package: str) -> list[dict]:
    out: list[dict] = []
    for svc in services:
        methods = []
        for me in svc.method:
            methods.append(
                {
                    "name": me.name,
                    "input_type": _qualify(package, me.input_type.lstrip(".")),
                    "output_type": _qualify(package, me.output_type.lstrip(".")),
                }
            )
        out.append(
            {
                "name": svc.name,
                "full_name": _qualify(package, svc.name),
                "methods": methods,
            }
        )
    return out


def build_inventory(descriptor_set: bytes, proto_basename: str) -> dict:
    descriptor_pb2 = _descriptor_pb2()
    fds = descriptor_pb2.FileDescriptorSet()
    fds.ParseFromString(descriptor_set)
    target = None
    for fd in fds.file:
        if fd.name == proto_basename or fd.name.endswith(f"/{proto_basename}"):
            target = fd
            break
    if target is None and fds.file:
        target = fds.file[0]
    if target is None:
        raise RuntimeError("descriptor set contains no file descriptors")
    package = target.package or ""
    syntax = target.syntax if target.syntax else "proto2"
    return {
        "ok": True,
        "proto_file": proto_basename,
        "syntax": syntax,
        "package": package,
        "messages": build_messages(list(target.message_type), package),
        "enums": build_enums(list(target.enum_type), package),
        "services": build_services(list(target.service), package),
    }


def run(proto_path: Path, protoc_argv: list[str], output_dir: Path) -> tuple[dict, int]:
    output_dir.mkdir(parents=True, exist_ok=True)
    err = validate_input(proto_path)
    if err:
        return write_reject(output_dir, err), 2
    err = scan_imports(proto_path)
    if err:
        return write_reject(output_dir, err), 2
    try:
        with tempfile.TemporaryDirectory() as tmp:
            payload_bytes = compile_descriptor(proto_path, protoc_argv, Path(tmp))
        inventory = build_inventory(payload_bytes, proto_path.name)
    except Exception as exc:
        return write_reject(output_dir, str(exc)), 2
    out_path = output_dir / "protobuf_descriptor_inventory.json"
    out_path.write_text(
        json.dumps(inventory, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    reject_path = output_dir / "reject.json"
    if reject_path.is_file():
        reject_path.unlink()
    return inventory, 0


def _parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Inventory a single import-free .proto file.",
    )
    parser.add_argument(
        "proto_path",
        nargs="?",
        help="Path to a .proto file",
    )
    parser.add_argument(
        "--input",
        dest="proto_path_opt",
        metavar="PROTO",
        help="Path to a .proto file (alias for positional)",
    )
    parser.add_argument("--protoc", default=None, help="protoc binary (default: PATH or grpc_tools)")
    parser.add_argument(
        "--output-dir",
        default=".",
        help="Directory for protobuf_descriptor_inventory.json or reject.json",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = _parse_args(argv)
    proto_raw = args.proto_path_opt or args.proto_path
    if not proto_raw:
        print("missing proto input path", file=sys.stderr)
        return 2
    proto_path = Path(proto_raw)
    protoc_argv = _resolve_protoc(args.protoc)
    inventory, code = run(proto_path, protoc_argv, Path(args.output_dir))
    print(json.dumps(inventory, ensure_ascii=False))
    return code


if __name__ == "__main__":
    raise SystemExit(main())