# Research: Fast result vs best quality when Workers = models and Crew = workflow

> **Date:** 2026-08-08  
> **Status:** Research only — **no** code · **no** adaptive selector · **no** claim that `fast` / `highest_quality` are enforced  
> **Audience:** Parent synthesis (Bernard dual goals: *fast enough* + *production-quality fill-then-deliver*)  
> **Internal anchors:** `CONTEXT.md` · BAE [`README.md`](./README.md) · [`archive-decision-appendix-2026-08-06.md`](./archive-decision-appendix-2026-08-06.md) §C · ADR-0004／0008／0015 · `worker/src/planner/task-contract/contract.ts`  
> **Sibling papers (parallel research):** UX gap audit · OSS crews · memory／profile — see **§8 Synthesis stub**

---

## 0. Executive verdict

Industry “fast vs quality” tooling almost always assumes **one opaque chat completion** and **post-hoc or soft budgets**. btai is different: **Worker = one logical model**, **Crew = explicit multi-step workflow**, **Quote → Reserve → Capture ≤ ceiling** is fail-closed, and UI is Role-forward (no model IDs).

Therefore:

| Import blindly | Verdict for btai |
|----------------|------------------|
| RouteLLM / FrugalGPT-style **query → strong|weak model** | Useful as **Planner-time Worker tier selection** only if the chosen graph is **quoted up front**; not as post-Quote swap |
| Speculative parallel / MoA / best-of-N | Improves quality benchmarks; **breaks** fail-closed Quote unless every parallel branch is **pre-reserved** or run as **platform-paid** Assistant |
| Speculative decoding (draft–verify tokens) | Provider-internal latency win; **orthogonal** to Crew／Credits (do not confuse with “draft Crew”) |
| Geo／provider routing | Already in ADR-0008／0015 — **availability／SLO**, not quality preference |
| Progressive “skeleton → draft → fill missing → deliver” | Highest UX ROI; mostly **product／orchestration**, not a bigger model |

**Bottom line:** Enforce `optimize_for` as **Quote-time Crew composition policy** (which Workers／how many refine steps／whether QA step exists), never as silent mid-Task escalation. Cascades that spend before knowing the bill are incompatible with ADR-0004／0008.

---

## 1. btai starting point (facts, not aspirations)

### 1.1 Contract fields (present, deferred)

From `TaskContractLite.preferences` ([`contract.ts`](../../../worker/src/planner/task-contract/contract.ts)):

| Field | Values | Production |
|-------|--------|------------|
| `quality_tier` | `economy` \| `balanced` \| `premium` | Displayed on confirmation UI; **selector enforce deferred** |
| `optimize_for` | `lowest_cost` \| `balanced` \| `highest_quality` \| `fast` | Same — appendix §C |
| `max_credits` | optional number | Preference fact; not an automatic Quote clamp in adaptive selector |
| `latency_preference` | `normal` \| `fast` | Overlaps `optimize_for=fast`; deferred |

BAE README: Adaptive selector／`fast`／`highest_quality` = **deferred**; paired evidence must precede adaptive selector.

### 1.2 Dual goals mapped to layers

| Bernard goal | Natural layer in btai |
|--------------|------------------------|
| Fast result | TTFT／perceived wait · fewer Crew steps · lower-tier Workers · same-model **fastest** provider binding (ADR-0008 default) |
| Best quality | Higher tier Workers · extra QA／inspector steps · optional refine loops **inside a quoted ceiling** · better Grill／contract completeness |
| Fill missing parts then deliver | Grill + Task Contract + ConfirmationReceipt + capability-gap honesty — **not** silent model upgrades |

### 1.3 Pricing invariants that dominate any router paper

- Quote ceiling = `max_units × rate` per route; Capture ≤ ceiling or **fail closed** ([ADR-0008](../../../docs/adr/0008-multi-provider-routing-credit-rate-cards.md)).
- Fallback = **same logical model**, different provider; never silent cross-model paid recovery ([ADR-0008](../../../docs/adr/0008-multi-provider-routing-credit-rate-cards.md), [ADR-0015](../../../docs/adr/0015-geo-aware-assistant-worker-routing.md)).
- Assistant turn = platform cost; **execution** still Quote／Credits (`CONTEXT.md`).
- Paid recovery = **new Quote** (BAE hard invariants).

Any OSS pattern that **discovers cost after first call** is a misfit unless remapped.

---

## 2. Pattern catalog (models as Workers, workflow as Crew)

### 2.1 Cascade / sequential escalate (FrugalGPT-class)

**Idea:** Cheap model first; if confidence／verifier fails, call stronger model ([FrugalGPT](https://arxiv.org/abs/2305.05176)).

**Crew translation:** Step₁ junior writer → QA gate → (optional) mid／senior rewrite.

| Pros | Cons vs btai Quote |
|------|---------------------|
| Good cost／quality Pareto on open benchmarks | Escalation path length **unknown at Quote** unless max depth + max units baked in |
| Matches “quality escalation” intuition | Soft confidence thresholds → runaway steps if not capped |

**Compatible shape:** Quote the **worst-case cascade** (all rungs reserved); early exit **Release** unused. Incompatible: start Task on junior-only ceiling then silently escalate.

### 2.2 Router-first (RouteLLM, RouterArena, semantic routers)

**Idea:** Classifier／embedding／rules pick strong vs weak **before** generation ([RouteLLM](https://github.com/lm-sys/RouteLLM); survey／bench [RouterArena](https://arxiv.org/abs/2510.00202)).

Reported: up to ~85% cost cut while retaining ~95% strong-model quality on MT-Bench-class evals (RouteLLM README／ICLR narrative). RouterArena warns: embedding-API routers add **non-trivial routing latency** on the critical path; many routers stay &lt;100 ms when self-hosted.

**Crew translation:** At **plan／build-crew** time, pick Worker refs (tier／capability) from `optimize_for` + task_class — **not** mid-execution swap.

| Fits btai | Does not fit |
|-----------|--------------|
| Grill／planner chooses `writer.mid.*` vs `writer.junior.*` | Post-Quote “oops, route to GPT-class Worker” |
| Official Crew recipe variants (`*-fast` vs `*-quality`) as catalog products | User-visible model names |

**Latency note:** Router overhead is usually &lt;&lt; media Worker latency (I2V／T2I). For text-only Crews, embedding round-trips can hurt TTFT — prefer rules／tiny local classifier over remote embeddings if enforcing `fast`.

### 2.3 Speculative parallel (best-of-N / fusion)

**Idea:** Run N models in parallel; judge picks or synthesizes ([OrcaRouter Fusion](https://www.orcarouter.ai/blog/model-fusion-in-production-inside-orcarouter-fusion-and-the-routing-dsl); related speculative cascades [Faster Cascades via Speculative Decoding](https://arxiv.org/abs/2405.19261)).

**Crew translation:** Fan-out N Writers → Judge Worker → single artifact.

| UX | Cost |
|----|------|
| Wall-clock ≈ slowest branch (can feel “fast” if one finishes early **and** UI shows first draft) | ≈ **sum** of all branches + judge — Quote must reserve **all** |

**Fail-closed risk:** High. Parallelism without pre-reserve is Denial-of-Wallet. Only safe if: (a) ceiling includes all N, or (b) fan-out is Assistant／platform-paid, or (c) product sells an explicit “panel” SKU with known N.

### 2.4 Speculative decoding (token draft–verify)

**Idea:** Small draft model proposes tokens; large model verifies in parallel — **quality-neutral** speedup under acceptance ([Faster Cascades…](https://arxiv.org/abs/2405.19261); production serving work e.g. DeepSeek MTP／DSpark narratives).

**Crew translation:** None at product layer — belongs **inside** Runware／OpenRouter serving. Do **not** market as `optimize_for=fast` for Crews; users cannot choose it Role-forward.

### 2.5 Cheap draft → expensive refine

**Idea:** Fast draft artifact, then paid polish (common product pattern; academic cousins: AutoMix verify-then-escalate ([AutoMix](https://arxiv.org/abs/2310.12963)), CascadeDebate deliberation-before-bigger-tier ([CascadeDebate](https://aclanthology.org/2026.acl-industry.93.pdf))).

**Crew translation (recommended mental model for Bernard):**

1. **Phase A (fast):** Minimal Crew — e.g. writer junior → assembler; deliver “good enough” DOCX／preview.  
2. **Phase B (quality):** Optional second Quote — QA + senior rewrite + designer — user opt-in.

| Improves UX | Trap |
|-------------|------|
| Early tangible artifact; second Quote is honest | Calling Phase B automatically under Phase A ceiling |
| Aligns with ConfirmationReceipt scopes (`requirement` vs `crew` vs `quote`) | Treating refine as silent recovery |

### 2.6 Mixture-of-Agents (MoA)

**Idea:** Layered proposers + aggregators; quality &gt; single model ([MoA paper](https://arxiv.org/abs/2406.04692); [Together MoA](https://www.together.ai/blog/together-moa); [togethercomputer/moa](https://github.com/togethercomputer/moa)). Efficient variants (e.g. [RouteMoA](https://aclanthology.org/2026.acl-long.558.pdf)) add pre-inference routing to cut dense MoA cost／latency.

**Crew translation:** Multi-Worker layers with `reads[]`／`writes[]` handoff — structurally similar to btai Crews, but classical MoA **multiplies** inference.

| When to consider | When to reject |
|------------------|----------------|
| `highest_quality` Official Crew with **fixed** layer counts in Launch Standard | Default My Crew planner emitting open-ended MoA |
| Offline quality eval only | Any unbounded “until judge happy” loop |

### 2.7 Geo／provider routing (already shipped direction)

ADR-0008: same logical model → prefer **fastest and cheapest** binding; fallback cheaper／similar, never dearer for user Credits.  
ADR-0015: geo eligibility; Quote-after **no** cross-model silent swap; suggest + requote.

This is **availability + margin + region**, not quality preference. Mixing geo remap with `highest_quality` without UX consent is a product bug (appendix §F Owner blocker on auto-remap).

### 2.8 Confidence／verifier gates (AutoMix, Pyramid MoA)

**Idea:** Escalate only when agreement／self-check fails ([Pyramid MoA](https://arxiv.org/abs/2602.19509); AutoMix POMDP router).

**Crew translation:** Explicit `quality_inspector` step (already in Day-1 roster vocabulary) with **quoted** retry budget (`max_retries` in contract／ceiling), not soft loops.

---

## 3. What actually improves UX vs what mostly adds cost／latency

### 3.1 High UX ROI (prefer these before bigger models)

| Lever | Why users feel it | Cost to Credits |
|-------|-------------------|-----------------|
| **Time-to-first-meaningful-artifact** (outline, skeleton DOCX, style-frame, step checklist) | Perceived latency ≪ wall clock ([streaming／skeleton UX](https://ai-tldr.dev/learn/building-ai-apps/ai-ux-patterns/designing-for-llm-latency/); [latency perception](https://tianpan.co/blog/2026-04-20-latency-perception-gap-ai-interfaces)) | Often **platform** or early cheap Worker |
| **Honest progress** (TaskStep states, checkpoint count on NEEDS_REQUOTE) | Trust &gt; raw speed | Near zero |
| **Grill completeness** (must_include／avoid／deliverables) | Fewer paid retries | Assistant platform-paid |
| **Capability-gap Grill** (no silent PDF-without-images) | Avoids “fast wrong” | Saves Capture waste |
| **Same-model fast provider** | Real latency without quality claim change | Neutral／better margin |
| **Shorter Crew for `fast`** | Fewer serial polls | Lower ceiling |

### 3.2 Medium ROI — use under explicit preference

| Lever | UX | Cost／latency |
|-------|----|---------------|
| One QA／inspector step | Catches defects before Capture | +1 Worker + latency |
| Draft→refine **two Quotes** | Clear value ladder | Second purchase moment |
| Router-selected higher tier | Better first-pass | Higher rate card |

### 3.3 Low／negative ROI for consumer Studio (often research-only)

| Lever | Why it disappoints |
|-------|--------------------|
| Dense MoA (multi-proposer × layers) | Latency and Credits explode; Role-forward cannot explain “6 models debated” |
| Best-of-N fusion on media Workers | Parallel I2V／T2I is ruinously expensive vs quality gain |
| Embedding RouteLLM on every chat turn | Adds TTFT; Assistant already platform-paid — marginal |
| Speculative decoding marketing | User cannot perceive／control; provider concern |
| Post-failure automatic paid cascade | Violates NEEDS_REQUOTE／no silent recovery; feels like bill shock |

### 3.4 Dual-goal heuristic

```
fast  = minimize serial critical path + maximize early artifact + keep ceiling small
quality = maximize acceptance criteria coverage inside a known ceiling
both = two-phase Quote (draft SKU → refine SKU), not one elastic cascade
```

---

## 4. Quote ceilings／Credits — which OSS patterns break fail-closed pricing

### 4.1 Compatible patterns (with remapping)

| Pattern | Safe remapping |
|---------|----------------|
| RouteLLM binary strong／weak | Map to Worker **tier** at plan time; Quote that Worker only |
| FrugalGPT cascade | Quote **max rung**; early exit Release |
| AutoMix verify | Cap verify＋escalate units in `max_units`; fail closed if exceeded |
| ADR-0008 provider fallback | Already ceiling-safe (same rate basis／cheaper) |
| Platform-paid Assistant routing | Explore quality offline; user not charged |

Industry “reserve-then-reconcile”／pre-block budgets ([llm-cost-control](https://github.com/bytesbrains/llm-cost-control), [llm-spend-guard](https://github.com/Ali-Raza-Arain/llm-spend-guard), [cost-aware gateway](https://github.com/keith-leung/cost-aware-llm-gateway), [Router One metering](https://router.one/llm-cost-tracking)) rhyme with Quote→Reserve→Capture — adopt **ideas**, not their soft `degrade` defaults unless product defines degrade as a **new Quote**.

### 4.2 Patterns that break fail-closed (unless heavily redesigned)

| Pattern | Breakage mode |
|---------|----------------|
| Open-ended cascade “until good” | Unbounded `max_units`; Capture &gt; ceiling or silent overage |
| Speculative parallel without full reserve | Paid N−1 discarded winners; user pays for losers |
| MoA dense layers | Ceiling underestimated if planner omits aggregator tokens |
| Confidence soft-gate with paid retry | Retry storm; ledger surprise ([agent cost guardrails](https://how2.sh/posts/how-to-add-agent-cost-guardrails/)) |
| Cross-model region／quality fallback | Violates ADR-0008／0015; false Quote |
| “Degrade to cheapest on budget exceed” mid-Task | Changes deliverable quality without ConfirmationReceipt |
| Shadow／canary paid exploration on user Wallet | Explicitly forbidden in BAE appendix §C |

### 4.3 btai-specific gotchas

1. **Intern 0 Credits** is not a free cascade fuel — still burns platform／SLO; do not use as silent quality ladder without product intent.  
2. **`max_credits` preference** ≠ ledger ceiling until Quote computation clamps `max_reserved_credits = min(computed, preference)` **and** UX shows the clamp.  
3. **Media Workers** (Seedance／Seedream) dominate latency and Credits — text routers barely move the needle; `fast` for idea-to-video means **shorter／lower-res recipes**, not RouteLLM.  
4. **ADR-0013 Workflow sleep** is durability, not quality routing — do not conflate.

---

## 5. Recommendations for `fast` / `highest_quality` (research only)

> Not an implementation plan. Selector remains **deferred** until paired evidence exists (appendix §C).

### 5.1 Disambiguate overlapping fields

Today both `optimize_for=fast` and `latency_preference=fast` exist. Recommendation:

| Keep | Meaning |
|------|---------|
| `optimize_for` | **Pareto objective** over the Crew graph: cost vs quality vs latency |
| Deprecate or alias `latency_preference` | Collapse into `optimize_for=fast` to avoid contradictory facts invalidating ConfirmationReceipt |

`quality_tier` (`economy`／`balanced`／`premium`) should map to **default Worker tier bands**; `optimize_for` breaks ties and toggles optional steps.

### 5.2 Proposed semantics (Quote-time only)

| `optimize_for` | Planner／selector policy (target) | Forbidden |
|----------------|----------------------------------|-----------|
| `lowest_cost` | Quality **floor** from acceptance／must_include, then cheapest eligible Workers (appendix already states this) | Dropping required designer when images required |
| `balanced` | Default Official／My Crew recipes | — |
| `fast` | Prefer fewer steps, lower-latency bindings, skip optional polish／QA unless acceptance requires; prefer cached／official short recipes | Parallel best-of-N; silent quality downgrade of deliverable MIME |
| `highest_quality` | Prefer premium tier + inspector／refine step **inside quoted graph**; may suggest Official quality variant | Unlimited MoA; post-Quote upgrade |

### 5.3 Enforcement shape (when un-deferred)

1. **Paired offline evidence** per task_class: same fixtures, metrics `first_pass_success_rate`, `artifact_quality_pass_rate`, `cost_per_accepted_task`, p95 Task duration (appendix §E).  
2. **Emit Crew plan differences** as data (step count, worker_refs, estimated ceiling) — user confirms via existing Receipt／Quote.  
3. **No mid-Task retarget** of `optimize_for` without invalidating Receipt + new Quote.  
4. **Geo**: preference cannot override geo deny; suggestions stay user-driven requote.

### 5.4 Product SKUs vs invisible selector

Safer than invisible adaptive weights:

- Official Crew variants: `*.fast` vs `*.quality` (Launch Standard each).  
- Or single Crew + **Quote options** (“Draft 280 Credits／~40s” vs “Studio 900 Credits／~3min”) — still Role-forward.

Invisible RouteLLM behind one button fights Credits honesty.

### 5.5 What not to do in the next slice

- Enforce fields with heuristics and no paired evidence.  
- Wire `highest_quality` to MoA or paid shadow.  
- Use Cloudflare Computer for “faster agents” (already grilled **Watch only** — [`research-cloudflare-computer-2026-08-07.md`](./research-cloudflare-computer-2026-08-07.md)).

---

## 6. Gap vs production-level “fill missing parts then deliver”

### 6.1 What production systems mean by the phrase

Not “always call the smartest model.” Usually a **pipeline**:

1. **Slot-fill** — detect missing inputs／constraints (btai: Grill + Task Contract facts).  
2. **Confirm** — user authority over assumptions (btai: ConfirmationReceipt; message path must not auto-elevate).  
3. **Execute bounded graph** — fixed Workers／MIME handoff (btai: Crew + artifact-bus).  
4. **Progressive deliver** — partial artifacts／checkpoints while long steps run (industry UX pattern; btai Task UI partial).  
5. **Accept or requote** — defects → explicit recovery (btai: NEEDS_REQUOTE; no silent paid fix).

### 6.2 Where btai is already strong

- Contract lite + provenance／Receipt (vertical slice DONE).  
- Capability-gap honesty (e.g. no silent text-only when images required — `CONTEXT.md`).  
- Fail-closed Quote on hard dependency／geo／ceiling.  
- Role-forward + Credits vocabulary.

### 6.3 Gaps vs “production fill-then-deliver” (routing-relevant)

| Gap | Relation to fast／quality |
|-----|---------------------------|
| `optimize_for` **display-only** | Users confirm “優先速度／品質” with **no** Crew difference → trust debt |
| Weak **progressive artifact** for multi-step Crews | Fast goal unmet even with cheap Workers — wait feels dead |
| Dual-phase draft→refine **not productized** | Quality goal forces one fat Quote or under-quoted cascade temptation |
| No paired **latency** metrics in promotion gate | Cannot prove `fast` without p95 Task／step timings |
| Official coverage vs long-tail intents | Router cannot invent Workers; UX gap paper owns coverage |
| Personalization deferred | Memory can pre-fill slots (sibling) — must not spend Credits from stale prefs |
| Adaptive selector deferred | Correct sequencing; do not skip ahead |

### 6.4 Recommended sequencing (research opinion)

```
1) Make preferences honest: either hide optimize_for until enforced, or map to Quote options
2) Progressive deliverables / step-visible artifacts (UX ROI)
3) Explicit draft Quote → refine Quote ladder for document_proposal (quality without cascade)
4) Paired offline evidence for tier choices
5) Only then adaptive selector weights (still Quote-time composition)
```

---

## 7. Key external references (URLs)

| Topic | URL |
|-------|-----|
| RouteLLM | https://github.com/lm-sys/RouteLLM |
| RouterArena | https://arxiv.org/abs/2510.00202 |
| FrugalGPT | https://arxiv.org/abs/2305.05176 |
| AutoMix | https://arxiv.org/abs/2310.12963 |
| MoA paper | https://arxiv.org/abs/2406.04692 |
| Together MoA blog | https://www.together.ai/blog/together-moa |
| MoA code | https://github.com/togethercomputer/moa |
| RouteMoA | https://aclanthology.org/2026.acl-long.558.pdf |
| CascadeDebate | https://aclanthology.org/2026.acl-industry.93.pdf |
| Pyramid MoA | https://arxiv.org/abs/2602.19509 |
| Faster Cascades + speculative | https://arxiv.org/abs/2405.19261 |
| SpecRouter | https://arxiv.org/abs/2505.07680 |
| OrcaRouter Fusion (prod parallel+judge) | https://www.orcarouter.ai/blog/model-fusion-in-production-inside-orcarouter-fusion-and-the-routing-dsl |
| RouteLLM vs vLLM Semantic Router | https://gingerlabs.ai/blog/routellm-vs-vllm-semantic-router |
| LLM latency UX | https://ai-tldr.dev/learn/building-ai-apps/ai-ux-patterns/designing-for-llm-latency/ |
| Latency perception gap | https://tianpan.co/blog/2026-04-20-latency-perception-gap-ai-interfaces |
| Designing for AI latency | https://brainy.ink/paper/designing-for-ai-latency |
| Cost guardrails | https://how2.sh/posts/how-to-add-agent-cost-guardrails/ |
| llm-cost-control | https://github.com/bytesbrains/llm-cost-control |
| llm-spend-guard | https://github.com/Ali-Raza-Arain/llm-spend-guard |
| Cost-aware gateway | https://github.com/keith-leung/cost-aware-llm-gateway |
| Prepaid metering example | https://router.one/llm-cost-tracking |

---

## 8. Synthesis stub (for parent — combine later)

> Short hooks only; parent owns cross-paper synthesis.

| Sibling paper | How this paper should combine |
|---------------|-------------------------------|
| **UX gap audit** (`research-ux-gap-audit-2026-08-08.md`) | UX paper owns “is Studio solid?” and Grill／Quote／coverage gaps; **this** paper owns which fast／quality levers are real vs theater. Joint ask: stop showing unenforced `optimize_for`, or ship Quote options. Progressive artifact delivery is shared P0 UX. |
| **OSS crews** (parallel OSS orchestration research) | OSS paper maps CrewAI／AutoGen／etc. graphs; **this** paper says which multi-agent topologies (MoA, debate, best-of-N) are Credits-safe. Joint ask: fixed DAGs with quoted ceilings ≫ open agent loops. |
| **Memory／profile** (per-user prefs research) | Memory can default `optimize_for`／style slots; **this** paper forbids silent spend from prefs — defaults must still hit Grill／Receipt／Quote. Joint ask: preference memory as **hints**, never as Capture authority. |
| **Geo-aware** (existing ADR-0015 plan) | Geo is eligibility; fast／quality is preference. Do not merge auto-remap with `highest_quality`. |
| **Cloudflare Computer** (grilled Watch only) | Irrelevant to fast／quality Pareto for Crews; do not reopen via “agents need a computer to go faster.” |

**Parent synthesis one-liner candidate:**  
*Bernard’s dual goals resolve as two Quote-time products (draft／fast vs studio／quality) plus progressive delivery — not as an elastic mid-Task model cascade.*

---

## 9. Non-claims

- Does **not** implement or schedule adaptive selector.  
- Does **not** assert production already honors `fast`／`highest_quality`.  
- Does **not** recommend MoA／best-of-N for MVP consumer path.  
- Does **not** change ADR-0004／0008／0015／0013.
