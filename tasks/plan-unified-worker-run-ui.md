# Plan: Unified Worker run progress + result UI

> **Status**: Phase 0 plan → implement (2026-07-30)  
> **Feedback**: Result card shows text blobs for PDF; download saves as `.bin`; Start flashes English “Preparing Crew…” instead of Step 1 loading with live row colors.

---

## 1. Showcase reference

### Components

| Piece | Path | Role |
|-------|------|------|
| `ChatWorkerSequence` | `apps/web/src/components/showcase/ChatWorkerSequence.tsx` | Per-step rows: avatar, name·role, prompt, status badge, step chip |
| `AiChatInteractiveDemo` | `apps/web/src/components/showcase/AiChatInteractiveDemo.tsx` | Fake timers advance statuses; on complete → result card + video + Download + confetti |
| `WorkerResultsPanel` | `apps/web/src/components/tasks/WorkerResultsPanel.tsx` | Mock Tasks progress + result (prototype) |
| `MyCrewDetailPanel` | `apps/web/src/components/mycrews/MyCrewDetailPanel.tsx` | Local test-run progress (not live Quote→Task) |
| `TaskPage` | `apps/web/src/pages/TaskPage.tsx` | Live poll but **progress bar only** — no per-step sequence |

### Status enum + colors (showcase)

| Status | Badge class (ref) | Row class | Meaning |
|--------|-------------------|-----------|---------|
| `waiting` | `ref-worker-waiting` | `ref-activity-worker-waiting` | Queued / not started |
| `running` | `ref-worker-running` | `ref-activity-worker-running` | Active step (pulse) |
| `done` | `ref-worker-done` | `ref-activity-worker-done` | Succeeded / skipped |
| `failed` | `ref-worker-failed` | (falls back waiting row) | Step failed |

Sequence **mode**: `plan` | `running` | `done`. In `plan`, all badges show Queued regardless of status.

Kicker logic (`workerKicker`): plan → “Ready to run”; running+has running step → “In progress: step N”; running+**no** running step → **`Preparing Crew…`** (hardcoded EN — bug).

### Live TaskStep → UI map (`crewRunHelpers.mapTaskStepStatus`)

`queued`/`pending` → `waiting`; `running` → `running`; `succeeded`/`skipped` → `done`; `failed` → `failed`.

---

## 2. Current ChatScreen / CrewPlanCard gaps

| Gap | Detail |
|-----|--------|
| Preparing Crew flash | `handleStart` sets `mode=running` but workers all `waiting` until `createTask` returns → kicker hits English fallback |
| No optimistic Step 1 | Showcase advances step 1 to running immediately; chat waits on quote+task network |
| Result PDF affordance | `isPdfMime` → plain `chat.pdfReady` text blob (“PDF 成品已就緒”), not file icon / open |
| Preview matrix incomplete | Text/md truncated in `<pre>`; PDF text-only; no image/video inline; no open-in-tab |
| Download `.bin` | See §3 |
| Hardcoded EN in sequence | Badges (“In progress”, “Done”…) + kicker not fully i18n’d when used from chat (queued/planKicker are i18n’d; status labels + preparing are not) |
| Not shared | Logic duplicated vs TaskPage / MyCrew mock panels |

---

## 3. Download `.bin` — root cause

### Observed

Client `api.downloadArtifact` → `filenameFromContentDisposition(...) ?? \`${artifactId}.bin\``.

### Root cause (confirmed)

1. **CORS**: `worker/src/app.ts` uses `hono/cors` with `credentials: true` but **no `exposeHeaders`**. Cross-origin fetch (`localhost:5173` → `localhost:8787`) only exposes CORS-safelisted headers. **`Content-Disposition` is not safelisted** → JS always gets `null` → client always falls back to `.bin`.
2. **Secondary hardening**: `artifacts/service.ts` `extensionFor` uses exact `mimeType === 'application/pdf'` and `artifactType === 'video_mp4'` while catalog path may store `artifact_type: 'video'` — would also yield `.bin` if headers *were* readable for those rows.
3. **Client fallback**: Never derives extension from `Content-Type` / blob type when Disposition is missing.

### Backend PDF mime path (OK when headers readable)

- `document-assemble` skill → `mime: 'application/pdf'`
- Catalog execute → `createArtifact(..., artifactType='pdf', lastMime)`
- Download route sets `Content-Type: meta.mime_type` + `Content-Disposition: attachment; filename="{id}.pdf"`

Tests already assert PDF Content-Type; they do **not** assert filename / CORS expose.

### Fixes

| Layer | Change |
|-------|--------|
| CORS | `exposeHeaders: ['Content-Disposition', 'Content-Type']` |
| `extensionFor` | Normalize mime (strip params); treat `pdf` / `video` / markdown / text via includes; map `artifact_type === 'video'` → mp4 |
| Client | Fallback filename from Content-Type → `.pdf`/`.mp4`/`.md`/`.txt`; prefer blob type; never bare `.bin` when mime known |
| Optional | Friendly title-based filename later (out of scope) |

---

## 4. Artifact preview matrix

| Kind | Detect | In-reply preview | Open / Download |
|------|--------|------------------|-----------------|
| PDF | `application/pdf` | File icon + title + “Open” (blob URL `target=_blank`) | Download `.pdf` |
| Image | `image/*` | `<img>` | Download |
| Video | `video/*` | `<video controls>` | Download |
| Markdown / text | `text/*`, markdown, json | Rendered md (simple) or `<pre>` | Download |
| Multi | `output_artifact_ids.length > 1` | List each with type affordance | **Zip** download |

Blob URL lifecycle: create on success, revoke on unmount / new run.

---

## 5. Multi-file zip strategy

- **MVP**: client-side **store-only ZIP** (no new dependency) when `artifactIds.length > 1`.
- Fetch each artifact as ArrayBuffer; pack with local `buildStoreZip(files)`; download `crew-result.zip`.
- Single artifact → existing direct download.
- Server zip endpoint deferred.

---

## 6. Proposed shared API — `apps/web/src/components/run/`

```
run/
  types.ts              # WorkerRunStatus, WorkerRunStep, RunSequenceMode, RunArtifact
  workerStatus.ts       # mapTaskStepStatus, optimisticFirstRunning, kicker helpers
  WorkerRunSequence.tsx # extracted/shared sequence UI (wrap or re-export ChatWorkerSequence)
  RunResultPanel.tsx    # preview matrix + download/zip + optional confetti
  zipStore.ts           # store-only ZIP builder
  downloadArtifacts.ts  # single vs zip orchestration
  index.ts
```

### `WorkerRunSequence` props

```ts
type WorkerRunSequenceProps = {
  workers: WorkerRunStep[];
  mode: 'plan' | 'running' | 'done';
  estimatedCredits?: number;
  showActions?: boolean;
  startDisabled?: boolean;
  onEdit?: () => void;
  onStart?: () => void;
  /** i18n labels — no hardcoded EN */
  labels: {
    edit: string;
    start: string;
    queued: string;
    planKicker: string;      // e.g. readyToRun with {n}
    preparing?: string;      // fallback if needed — prefer optimistic running
    inProgress: string;      // template
    upNext: string;
    noPending: string;
    finished: string;
    failed: string;
    status: Record<WorkerRunStatus, string>;
  };
  skin?: 'showcase' | 'clay';
};
```

Implementation approach: **refactor `ChatWorkerSequence`** to accept optional `labels` (default EN for showcase demos) and use i18n from callers; re-export as `WorkerRunSequence` from `run/` for product surfaces. Showcase keeps working with defaults.

### `RunResultPanel` props

```ts
type RunArtifactView = {
  id: string;
  mime: string | null;
  title?: string;
  previewText?: string | null;
  objectUrl?: string | null; // blob URL for open/preview
};

type RunResultPanelProps = {
  title?: string;
  artifacts: RunArtifactView[];
  downloading?: boolean;
  downloadStatus?: string | null;
  onDownload: () => void;
  confetti?: boolean;
  onConfettiComplete?: () => void;
  labels: { /* crewResult, finalReady, download, openPdf, … */ };
};
```

---

## 7. Adoption plan

| Surface | Action |
|---------|--------|
| **Chat `CrewPlanCard`** | Must: optimistic Step 1 running; poll updates; `WorkerRunSequence` + `RunResultPanel`; no Preparing flash |
| **TaskPage** | Wire `WorkerRunSequence` from `task.steps` + `RunResultPanel` for artifacts (replace progress-only card) |
| **My Crew** | Keep local test-run for builder; if live run exists later, same components. Optionally align result footer visually with `RunResultPanel` when test-run done (light touch — mock download stays) |
| Showcase | Keep `ChatWorkerSequence` / demo; pass through shared labels or defaults |

---

## 8. i18n keys (en / zh-TW / zh-CN)

Add under `chat.*` / `tasks.*` / `run.*`:

| Key | Purpose |
|-----|---------|
| `run.preparing` | Rare fallback (prefer unused) |
| `run.inProgress` | `In progress: step {n} · {upNext}` |
| `run.upNext` / `run.noPending` / `run.finished` / `run.failedCrew` | Kickers |
| `run.status.*` | waiting / running / done / failed (reuse `tasks.workerStatus` where possible) |
| `run.openFile` | Open PDF / file externally |
| `run.pdfFile` | PDF file label |
| `run.downloadZip` | Download zip |
| `run.previewImage` / `run.previewVideo` | a11y |

**Remove** hardcoded `Preparing Crew…` from product path; showcase may keep EN defaults via optional labels.

---

## 9. Phased execution

### Phase 1 — Download MIME/filename

- [x] CORS `exposeHeaders`
- [x] Harden `extensionFor` + tests (PDF/video/md filename)
- [x] Client filename from Content-Type fallback + test

### Phase 2 — Shared UI

- [x] `components/run/*` — sequence labels + `RunResultPanel` + zip helper
- [x] Align with showcase / PixelButton / ref-panel tokens

### Phase 3 — Wire

- [x] Chat: optimistic running + shared panels
- [x] TaskPage: shared sequence + result
- [ ] MyCrew: visual align result if cheap; no break of test-run

### Phase 4 — Tests

- [x] Artifact download Content-Disposition + Content-Type for PDF
- [x] `extensionFor` / filename helpers
- [x] Zip store unit test
- [x] `crewRunHelpers` optimistic first-running
- [x] Existing chat/download tests still green

---

## 10. Diagnosis log (updated after implement)

| When | Note |
|------|------|
| 2026-07-30 17:28 | User screenshot: PDF text blob + Download started; `.bin` filename |
| 2026-07-30 | **RC1**: CORS missing `exposeHeaders` → CD unreadable → `.bin` fallback |
| 2026-07-30 | **RC2**: Start → all `waiting` + mode `running` → hardcoded “Preparing Crew…” |
| 2026-07-30 | **RC3**: Result panel treats PDF as copy string, not file affordance |
| 2026-07-30 17:41 | Fixed: CORS expose + mime-derived filename fallback; optimistic Step 1; `RunResultPanel` + `WorkerRunSequence`; TaskPage wired; tests green (28) |

---

## 11. Acceptance

- [x] Plan doc exists and updated with RCs
- [x] No “Preparing Crew” flash; Step 1 shows running/loading immediately
- [x] Live step colors/status from poll
- [x] PDF: icon + open external + `.pdf` download
- [x] Image/video/md preview in result
- [x] Shared component used by chat + TaskPage (at least)
- [x] Tests green
- [ ] My Crew live Quote→Task (still mock test-run; visual parity deferred)
