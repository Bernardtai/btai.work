# Prime Deploy vs State — btai.work versioning & deployment reality

> Date: 2026-08-10 · Author: prime-agent · Purpose: document how versioning works today, the current git/deploy reality, and recommend a safe versioning + deployment discipline. **No deploy, no commit performed.**

---

## 1. How versioning works today (verified)

There are **three** places a "version" lives; they are **not** programmatically synced:

| Source | Value (now) | Surfaces where |
|--------|-------------|----------------|
| `app-version.ts` (`APP_VERSION`) | `'1.0.0'` | `/v1/health` (`worker/src/app.ts:57`), Profile UI (`apps/web/src/pages/ProfilePage.tsx` via `@btai/app-version`) |
| `package.json` (`version`) | `1.0.0` | npm metadata; several scripts invoke via `npm run` (no semver logic) |
| `wrangler.jsonc` `env.production.vars` | env switches (ENVIRONMENT=production, URLs, TASK_QUEUE_MODE=cloudflare, flags) | runtime config — **no** `version` var here |

- `/v1/health` returns `{ ok, version: APP_VERSION, environment }`.
- Production health (baseline, already reported by Hermes): `{"ok":true,"version":"1.0.0","environment":"production"}` (`UNVERIFIED by re-hit` — cited from brief/checklist).
- The product-visible version is **`APP_VERSION`**; `package.json` version is not consumed by the API but is a natural home for a Git tag/CI gate.

**Risk:** `APP_VERSION` and `package.json` version can drift silently (two hand-edited strings). Recommend one source + a guard (below).

---

## 2. Current git / deploy reality (verified)

- **Git:** `origin/main`, branch `main`.
- **History:** exactly **one** commit — `e4f68d5 "Initial commit: btai.work MVP tree from btai_v2."`.
- **Working tree:** dirty — `git status --porcelain` shows **53 entries**: **30 modified** + **23 untracked**.
  - Modified: worker chat/planner files (`chats/service.ts`, `routes.ts`, `consumer-task-contract.ts`, `session-brief.ts`, `planner/language.ts`, `stub.ts` …), `wrangler.jsonc`, `package.json`, web chat UI, e2e helpers, plan docs.
  - Untracked: `btai/` (Obsidian vault), new web components (`CrewBuildSkeleton.tsx`, `buildCrewCtaVisibility.ts` + tests), live/mock Playwright specs (`bounded-assistant-*.spec.ts`), and the entire `plan/enhncement/bounded-assistant-evolution/` research + five-pillar + roadmap docs.
- **Deploy command:** `npm run deploy` → `wrangler deploy --env production --config wrangler.jsonc`. `npm run secrets:prod` → `bash scripts/setup-secrets.sh`.
- **btai/ vault:** untracked. `.gitignore` does **not** ignore `btai/` nor `btai/.obsidian/workspace.json`.

**The gap:** "production is live at 1.0.0" while effectively *nothing of the current implementation or vault is committed* — the single commit predates the whole vertical slice. This is the highest-risk ops state: no revert point, no diff baseline, no tagged release.

---

## 3. Recommended versioning + deployment discipline (safe, minimal)

### 3.1 Branch strategy
- Keep `main` protected as the integration branch; never deploy from a dirty tree.
- Use short feature branches off `main`: `feat/p0-zh-pdf-cjk`, `fix/p0-cta-projection`, etc. Open PR → focused vitest + the two baseline checkers → merge to `main`.
- Tag releases: `v1.0.1`, `v1.1.0` …

### 3.2 Version bump flow (single source, guarded)
1. **Decide the single product-version source = `app-version.ts` `APP_VERSION`** (it's what `/v1/health` and Profile show).
2. At release time bump **both** `APP_VERSION` and `package.json.version` to the same string.
3. **Add a cheap drift guard** (optional, small): a unit test that reads `package.json` version and asserts it equals `APP_VERSION` (either import `APP_VERSION` into a small node script, or parse both in a test). This prevents the two from diverging.
4. Optional but recommended: keep `wrangler.jsonc` env.production.vars for **infra** switches, and let `APP_VERSION` be the only product version.

### 3.3 Shipping to production (repeatable)
```
# 1) bump version
#    - edit app-version.ts APP_VERSION
#    - edit package.json version  (keep equal to APP_VERSION)
# 2) baseline checks (local)
npx tsx scripts/official-crew-lifecycle-check.mts   # expect 12/12 PASS
npx tsx scripts/assistant-official-tools-eval.mts   # expect 9/9
npx vitest run                                      # BAE focused set (README §4)
# 3) commit + tag on main
git add -A && git commit -m "release: v1.0.1 ..."
git tag v1.0.1 && git push origin main --tags
# 4) deploy
npm run deploy            # = wrangler deploy --env production --config wrangler.jsonc
npm run secrets:prod      # only when env secrets change (bash scripts/setup-secrets.sh)
# 5) verify
curl -s https://api.btai.work/v1/health   # version matches
```
> Do NOT deploy directly from a feature branch or a dirty tree. Ship from a tagged, clean `main`.

### 3.4 First concrete step (resolve the 1-commit debt)
Split the current dirty tree into **logical, reviewable commits** rather than one giant "everything":
1. Commit the **vertical-slice code** (worker/web/e2e) that is already verified + the baseline checkers green.
2. Commit the **plan/research docs** (`plan/enhncement/bounded-assistant-evolution/`, five-pillar, roadmap).
3. Commit the **btai/ vault notes** (after adding `.gitignore` for Obsidian state — §4).
4. Then make release tags from there.

---

## 4. Should the `btai/` Obsidian vault be committed to git?

**Recommendation: YES, track the notes; NO, exclude Obsidian machine-state.**

- **Track:** the markdown SSOT — `btai/CONTEXT.md`, `AGENTS.md`, `Home.md`, `final-plan-five-pillars-2026-08-10.md`, `Research/`, `Decisions/`, `Memory/`, `Progress/` — these are the project's durable memory and belong in version control (they currently exist only as untracked files on one machine = single point of failure).
- **Exclude (add to `.gitignore`):**
  ```
  # Obsidian machine state — never commit (per-workspace UI state, has cached file list)
  btai/.obsidian/workspace.json
  ```
  Optionally also ignore per-devider clutter if it appears: `.obsidian/cache`, `.obsidian/plugins/…/data.json` if they contain editor-local state, but keep `.obsidian/*.json` (app/appearance/core-plugins/graph) which are small and stable. Simplest safe rule: **ignore `btai/.obsidian/workspace.json`, track everything else**.
- **Why track notes:** `CONTEXT.md` is duplicated at repo root and inside `btai/` — I verified they are **byte-identical today**. That duplication is itself a drift risk; committing the vault (with root as canonical, or a documented mirror) gives a diffable history and a second source of truth. Pick ONE canonical location and mirror deliberately.
- **Do NOT commit:** leftover machine-specific state like `.obsidian/workspace.json` (holds open-file/workspace layout and tab-session data that churns every session) and any local caches.

---

## 5. Summary guardrails

- Version = `APP_VERSION` (+ `package.json` kept in sync, guarded by a test).
- Release = clean `main` + tag + `npm run deploy` + `/v1/health` verify.
- Land work in small PRs, each preserving the two baseline checkers + focused vitest.
- Commit the vault notes; gitignore `btai/.obsidian/workspace.json`.
- Never deploy from a dirty tree (today's 53-entry dirty tree is the exact condition to avoid).
