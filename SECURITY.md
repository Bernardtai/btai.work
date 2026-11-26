# Security policy

## Reporting a vulnerability

Email **info@btai.work** with a description, impact, and steps to reproduce. Please allow reasonable time for investigation before public disclosure.

## Please do not

- Post API keys, cookies, bearer tokens, or live credentials in GitHub Issues or pull requests.
- Attach other people’s private documents or unpublished customer data.

## Scope of this repository

This public repository contains **readable workflow source** that mirrors published packages. It does **not** hold signing private keys, internal job ledgers, or the private build factory.

If a published zip’s sha256 does not match the catalog row, or signature verification fails for a distributed package, treat it as a **distribution incident**: stop using that package, and report to info@btai.work. Do not merge unaudited script changes here as a substitute for the publish gate.

## Supported versions

Only workflow versions currently listed on `GET https://api.btai.work/v1/workflows` with a matching `sha256` and zip URL are considered supported for execution.