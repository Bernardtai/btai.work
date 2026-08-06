# btai.work Desktop (Tauri 2)

macOS-only MVP shell loading the same React build as `apps/web`.

## Auth

1. `POST /v1/auth/desktop/start`
2. Open `auth_url` in system browser
3. Receive `btai://auth/callback?code=...&state=...`
4. `POST /v1/auth/desktop/exchange` with PKCE verifier

## Known limits

- Windows build deferred to Phase 2
- Requires Tauri CLI (`npm run dev` from `apps/desktop`)
