# jwks_pub_field planning draft

Status: planning only. Do not advance to building or evaluating from this draft.

## Setup
- Python 3.9 or newer.
- No third-party packages.

## Run
- Single output file:
  python jwks_pub_field.py --input input.json --field kid --output result.json
- Output directory:
  python jwks_pub_field.py --input input.json --field alg --output-dir out

## Behavior
- Reads exactly one input file.
- Accepts a JSON JWKS object with keys array, a single JWK object, or an array of JWKs.
- Also accepts markdown containing one fenced JSON block or one JSON object.
- Supported field values: kid, kty, alg, crv.
- Writes result.json with field, count, values, and entries.
- Only the requested public field value is emitted; private JWK parameters d, p, q, dp, dq, qi, oth, k are never copied.
- No network, no directory scan, no multi-file input, no Agent rewrite.

## Language policy
Runtime messages follow --lang when supplied, then user environment locale, then input script (CJK means zh, otherwise en). Stable result.json schema keys stay in English so downstream tools can parse them.

## Existing work note
data/work/jwks_pub_field/ is marked existing. Update that existing script in place rather than assuming the old file is complete or replacing it wholesale.
