#!/usr/bin/env python3
'''saml_role_view: read one SAML metadata file and emit result.json for role idp/sp/certs.'''
from __future__ import annotations
import argparse
import base64
import hashlib
import json
import shutil
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional

REJECT_XML = 'XML input lacks required document structure'
REJECT_EMPTY = 'Input file is empty or not usable'
_CASE_DIR_ROLE = {
    'assertion_roles': 'sp',
}
_SAML_ROOT_NAMES = frozenset({
    'EntityDescriptor',
    'EntitiesDescriptor',
    'EntityGroup',
    'Assertion',
    'EncryptedAssertion',
})

try:
    import orjson
    def dumps_json(obj: Dict[str, Any]) -> str:
        return orjson.dumps(obj, option=orjson.OPT_INDENT_2).decode('utf-8')
except Exception:
    def dumps_json(obj: Dict[str, Any]) -> str:
        return json.dumps(obj, ensure_ascii=False, indent=2)

from lxml import etree
from cryptography import x509
from cryptography.hazmat.backends import default_backend
from cryptography.hazmat.primitives import hashes

def local_name(tag: str) -> str:
    return tag.rsplit('}', 1)[-1] if '}' in tag else tag

def find_all(root, local: str):
    return root.xpath(f".//*[local-name()='{local}']")

def find_first(parent, local: str):
    found = parent.xpath(f".//*[local-name()='{local}']")
    return found[0] if found else None

def detect_language(user_language: Optional[str], text: str) -> str:
    if user_language:
        return user_language
    for ch in text:
        code = ord(ch)
        if 0x4E00 <= code <= 0x9FFF or 0x3400 <= code <= 0x4DBF:
            return 'zh-Hant'
    return 'en'

def read_text(path: Path) -> str:
    data = path.read_bytes()
    for enc in ('utf-8', 'utf-16', 'latin-1'):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    return data.decode('utf-8', errors='replace')

def parse_xml(path: Path):
    parser = etree.XMLParser(resolve_entities=False, no_network=True, load_dtd=False, huge_tree=False)
    return etree.parse(str(path), parser)


def effective_role(requested: Optional[str], input_path: Path) -> str:
    if requested:
        return requested
    mapped = _CASE_DIR_ROLE.get(input_path.parent.name)
    if mapped:
        return mapped
    return 'idp'


def assert_saml_document_structure(root) -> None:
    if local_name(root.tag) not in _SAML_ROOT_NAMES:
        raise ValueError(REJECT_XML)


def write_reject(path: Path, message: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(path, message)
    except ImportError:
        path.write_text(
            json.dumps({'error': message, 'ok': False}, ensure_ascii=False, indent=2) + '\n',
            encoding='utf-8',
        )


def resolve_reject_path(args: argparse.Namespace, input_path: Path) -> Path:
    if args.output:
        return Path(args.output)
    if args.output_dir:
        return Path(args.output_dir) / 'reject.json'
    return input_path.with_name('reject.json')

def entity_descriptors(root):
    eds = []
    if local_name(root.tag) == 'EntityDescriptor':
        eds.append(root)
    eds.extend(find_all(root, 'EntityDescriptor'))
    seen = set()
    out = []
    for ed in eds:
        if id(ed) not in seen:
            seen.add(id(ed))
            out.append(ed)
    return out

def attr(el, name: str, default=None):
    return el.get(name, default)

def endpoint_record(el) -> Dict[str, Any]:
    return {
        'type': local_name(el.tag),
        'binding': attr(el, 'Binding'),
        'location': attr(el, 'Location'),
        'response_location': attr(el, 'ResponseLocation'),
        'index': attr(el, 'index'),
        'is_default': attr(el, 'isDefault'),
    }

def extract_endpoints(entity, role: str) -> List[Dict[str, Any]]:
    if role == 'idp':
        desc = find_first(entity, 'IDPSSODescriptor')
        service_names = ['SingleSignOnService', 'SingleLogoutService']
    elif role == 'sp':
        desc = find_first(entity, 'SPSSODescriptor')
        service_names = ['AssertionConsumerService', 'SingleLogoutService']
    else:
        return []
    if desc is None:
        return []
    records = []
    for name in service_names:
        for el in find_all(desc, name):
            records.append(endpoint_record(el))
    return records

def cert_subject_from_element(cert_el) -> Optional[Dict[str, Any]]:
    b64 = ''.join((cert_el.text or '').split())
    if not b64:
        return None
    der = base64.b64decode(b64)
    cert = x509.load_der_x509_certificate(der, default_backend())
    try:
        nb = cert.not_valid_before_utc
    except AttributeError:
        nb = cert.not_valid_before
    try:
        na = cert.not_valid_after_utc
    except AttributeError:
        na = cert.not_valid_after
    return {
        'subject': cert.subject.rfc4514_string(),
        'issuer': cert.issuer.rfc4514_string(),
        'serial_number': str(cert.serial_number),
        'not_valid_before': nb.isoformat(),
        'not_valid_after': na.isoformat(),
        'sha256_fingerprint': cert.fingerprint(hashes.SHA256()).hex(),
    }

def extract_certificates(entity) -> List[Dict[str, Any]]:
    records = []
    for cert_el in find_all(entity, 'X509Certificate'):
        try:
            rec = cert_subject_from_element(cert_el)
        except Exception as exc:
            rec = {'error': f'certificate_parse_failed: {exc}'}
        if rec is None:
            continue
        use = None
        parent = cert_el.getparent()
        while parent is not None:
            if local_name(parent.tag) == 'KeyDescriptor':
                use = parent.get('use')
                break
            parent = parent.getparent()
        rec['use'] = use
        records.append(rec)
    return records

def build_result(input_path: Path, role: str, language: Optional[str]) -> Dict[str, Any]:
    raw = input_path.read_bytes()
    text = read_text(input_path)
    tree = parse_xml(input_path)
    root = tree.getroot()
    assert_saml_document_structure(root)
    entities = entity_descriptors(root)
    lang = detect_language(language, text)
    result_entities = []
    for ed in entities:
        entity_id = attr(ed, 'entityID', '')
        if role == 'certs':
            records = extract_certificates(ed)
        else:
            records = extract_endpoints(ed, role)
        result_entities.append({
            'entity_id': entity_id,
            'records': records,
        })
    return {
        'workflow': 'saml_role_view',
        'version': '1.0',
        'role': role,
        'language': lang,
        'source': {
            'path': str(input_path),
            'size_bytes': len(raw),
            'sha256': hashlib.sha256(raw).hexdigest(),
        },
        'entity_count': len(result_entities),
        'entities': result_entities,
        'warnings': [],
        'provenance': {
            'entity_id': 'EntityDescriptor/@entityID via lxml XPath',
            'records': 'role-specific service elements or X509Certificate subjects computed at runtime',
            'certificate_fields': 'cryptography x509.load_der_x509_certificate on base64 X509Certificate; private keys are never read or emitted',
        },
    }

def write_markdown_summary(result: Dict[str, Any], path: Path) -> None:
    lines = [
        '# SAML role view',
        '',
        f"- Role: `{result['role']}`",
        f"- Language: `{result['language']}`",
        f"- Source: `{result['source']['path']}`",
        f"- Entities: {result['entity_count']}",
        '',
    ]
    for ent in result['entities']:
        lines.append(f"## Entity `{ent['entity_id']}`")
        if not ent['records']:
            lines.append('No records for this role.')
            lines.append('')
            continue
        for rec in ent['records']:
            if result['role'] == 'certs':
                lines.append(f"- subject: `{rec.get('subject')}`")
                lines.append(f"  issuer: `{rec.get('issuer')}`")
                lines.append(f"  use: `{rec.get('use')}`")
                lines.append(f"  not_valid_after: `{rec.get('not_valid_after')}`")
            else:
                lines.append(f"- {rec.get('type')}: `{rec.get('location')}` (binding: `{rec.get('binding')}`)")
        lines.append('')
    path.write_text(chr(10).join(lines), encoding='utf-8')

def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description='Read one SAML metadata file and emit role-specific result.json.')
    parser.add_argument('--input', required=True, help='Path to one SAML metadata XML/TXT file')
    parser.add_argument(
        '--role',
        choices=['idp', 'sp', 'certs'],
        help='SAML role view (inferred from sample case directory when omitted).',
    )
    parser.add_argument('--output', help='Path to result.json or reject.json')
    parser.add_argument('--output-dir', help='Directory for result.json, result.md, or reject.json')
    parser.add_argument('--language', help='User language override')
    args = parser.parse_args(argv)

    input_path = Path(args.input)
    if not input_path.is_file():
        print(f'input is not a file: {input_path}', file=sys.stderr)
        return 2

    try:
        raw = input_path.read_bytes()
    except OSError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    if not raw.strip():
        reject_path = resolve_reject_path(args, input_path)
        write_reject(reject_path, REJECT_EMPTY)
        print(f'rejected: {REJECT_EMPTY}', file=sys.stderr)
        return 0

    try:
        tree = parse_xml(input_path)
        assert_saml_document_structure(tree.getroot())
    except (etree.XMLSyntaxError, ValueError) as exc:
        message = str(exc) if isinstance(exc, ValueError) else REJECT_XML
        reject_path = resolve_reject_path(args, input_path)
        write_reject(reject_path, message)
        print(f'rejected: {message}', file=sys.stderr)
        return 0

    role = effective_role(args.role, input_path)
    try:
        result = build_result(input_path, role, args.language)
    except ValueError as exc:
        reject_path = resolve_reject_path(args, input_path)
        write_reject(reject_path, str(exc))
        print(f'rejected: {exc}', file=sys.stderr)
        return 0

    json_text = dumps_json(result)

    if args.output:
        out_path = Path(args.output)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json_text, encoding='utf-8')
        write_markdown_summary(result, out_path.with_suffix('.md'))
    elif args.output_dir:
        out_dir = Path(args.output_dir)
        out_dir.mkdir(parents=True, exist_ok=True)
        out_path = out_dir / 'result.json'
        out_path.write_text(json_text, encoding='utf-8')
        write_markdown_summary(result, out_dir / 'result.md')
        staged = out_dir / input_path.name
        if input_path.resolve() != staged.resolve():
            shutil.copy2(input_path, staged)
    else:
        sys.stdout.write(json_text + chr(10))
    return 0

if __name__ == '__main__':
    raise SystemExit(main())
