# OSS Crew／Multi-agent Orchestration Landscape — Research（2026-08-08）

> **Date:** 2026-08-08  
> **Scope:** Research only — **no** code changes in btai  
> **Stance:** Pattern mine for Bernard’s product goal; **do not** adopt a framework as btai’s runtime  
> **Internal anchors (light touch):** `CONTEXT.md`（Worker／Crew／Credits／Role-forward／Official Launch）、BAE README（bounded assistant、fail-closed、adaptive selector **deferred**）  
> **Stars／metadata:** `gh api` snapshot **2026-08-08**（approximate; churn expected）

---

## 0. Bernard’s goal → evaluation lens

| Goal | Research question |
|------|-------------------|
| User forgets models; each model is a **Worker** | Who separates **role／capability** from **provider model ID**? |
| System builds best **Crew** from request | Who plans／routes a workflow vs who only runs a fixed graph? |
| Optimize **(1) fast** and **(2) best quality** | Who exposes explicit process／lane knobs without silent model swaps? |
| Fill user’s missing parts | Who does structured clarification／HITL without elevating untrusted input? |
| Production-level | Durable steps, observability, fail-closed billing／gates — or demo-only autonomy? |

**btai baseline (known, not rewritten):** Role-forward + opaque `worker_ref`; Official Crews under Launch Standard (ADR-0011／0012); Quote→Reserve→Capture／Release fail-closed; Assistant Grill→`crew_plan` (platform-cost); adaptive `fast`／`highest_quality` **deferred**; Cloudflare Workers + ADR-0013 durable generation **pilot-only**.

---

## 1. Landscape map

```text
                    ┌─────────────────────────────────────────────┐
                    │  Product UX / Studio metaphor                │
                    │  (closest mental model to btai Crews)        │
                    │  CrewAI · Dify · Flowise · (n8n AI nodes)    │
                    └──────────────────┬──────────────────────────┘
                                       │
         ┌─────────────────────────────┼─────────────────────────────┐
         ▼                             ▼                             ▼
┌─────────────────┐         ┌─────────────────┐         ┌─────────────────┐
│ Role / Crew DSL │         │ Graph / State   │         │ Handoff / Swarm │
│ Agent+Task+Crew │         │ Checkpointed    │         │ Triage→specialist│
│ CrewAI          │         │ LangGraph       │         │ OpenAI Agents   │
│                 │         │ LlamaIndex WF   │         │ (ex-Swarm)      │
│                 │         │ Haystack Pipe   │         │ AG2 / MAF       │
└────────┬────────┘         └────────┬────────┘         └────────┬────────┘
         │                           │                           │
         └───────────────────────────┼───────────────────────────┘
                                     ▼
                    ┌─────────────────────────────────────────────┐
                    │  Durable execution substrate (agent-agnostic)│
                    │  Temporal · Prefect · CF Workflows/Agents    │
                    │  (btai already: ADR-0013 pilot; CF Agents SDK)│
                    └─────────────────────────────────────────────┘
```

### Tiers

| Tier | What it is | Examples |
|------|------------|----------|
| **A. Role-crew frameworks** | Agent≈employee, Crew≈team, Task≈assignment | [crewAIInc/crewAI](https://github.com/crewAIInc/crewAI) |
| **B. Graph / workflow runtimes** | Explicit nodes, edges, checkpoints, interrupts | [langchain-ai/langgraph](https://github.com/langchain-ai/langgraph), [run-llama/llama_index](https://github.com/run-llama/llama_index) Workflows, [deepset-ai/haystack](https://github.com/deepset-ai/haystack) |
| **C. Conversation / handoff SDKs** | Triage, handoffs, agents-as-tools | [openai/openai-agents-python](https://github.com/openai/openai-agents-python), [openai/openai-agents-js](https://github.com/openai/openai-agents-js), [ag2ai/ag2](https://github.com/ag2ai/ag2), [microsoft/agent-framework](https://github.com/microsoft/agent-framework) |
| **D. Low-code AI platforms** | Visual DAG + RAG + publish | [langgenius/dify](https://github.com/langgenius/dify), [FlowiseAI/Flowise](https://github.com/FlowiseAI/Flowise) |
| **E. Automation + AI nodes** | Triggers, retries, 400+ integrations | [n8n-io/n8n](https://github.com/n8n-io/n8n) |
| **F. Durable substrate** | Crash-safe long runs (not “crew” UX) | [temporalio/temporal](https://github.com/temporalio/temporal), [PrefectHQ/prefect](https://github.com/PrefectHQ/prefect), [cloudflare/agents](https://github.com/cloudflare/agents) + CF Workflows |
| **G. Typed single-agent / skills** | Strong typing, tools, optional Temporal | [pydantic/pydantic-ai](https://github.com/pydantic/pydantic-ai) |
| **Legacy / migrate** | Maintenance or successor pointed | [microsoft/autogen](https://github.com/microsoft/autogen) → MAF／AG2; [openai/swarm](https://github.com/openai/swarm) → Agents SDK; [microsoft/semantic-kernel](https://github.com/semantic-kernel) → MAF |

---

## 2. Project cards（OSS／self-host／study）

Stars ≈ GitHub `stargazers_count` on 2026-08-08.

### 2.1 CrewAI — [crewAIInc/crewAI](https://github.com/crewAIInc/crewAI)

| Field | Detail |
|-------|--------|
| **License** | MIT |
| **Stars** | ~56.8k |
| **Core abstraction** | `Agent` (role, goal, backstory, LLM, tools) → `Task` → `Crew` + `Process` (`sequential`｜`hierarchical`)；另有 Flows for structured orchestration |
| **Routing speed vs quality** | Sequential = lower latency／tokens；hierarchical = manager LLM delegates／validates（**+latency／+cost**）。No first-class “fast lane vs quality lane” product knob — process choice is the proxy |
| **Hide models from users** | **Dev-facing:** `llm=` still model strings. Product can wrap role labels; framework itself does **not** enforce Role-forward |
| **Memory** | Short／long／entity memory modules (crew-scoped); not a billing ledger |
| **Production caveats** | Python-centric; autonomy loops can explode tokens; cloud／enterprise optional; anonymized case studies common — treat as **prototype-fast**, harden yourself |

**Closest to btai vocabulary:** Worker≈Agent role, Crew≈Crew, Task≈Task — but **without** Credits／Official Launch／geo gates.

### 2.2 LangGraph — [langchain-ai/langgraph](https://github.com/langchain-ai/langgraph)

| Field | Detail |
|-------|--------|
| **License** | MIT |
| **Stars** | ~39.2k |
| **Core abstraction** | StateGraph: nodes + edges + shared state; checkpoint／durable execution; `interrupt()` HITL |
| **Routing** | Conditional edges = explicit routers (you implement speed／quality policy). Strong for **deterministic** recovery |
| **Hide models** | Not built-in; you inject model choice in nodes |
| **Memory** | Checkpoint store + short／long-term memory patterns; LangSmith for traces (commercial adjacency) |
| **Production** | Widely cited for production stateful agents; learning curve medium–high; JS twin [langgraphjs](https://github.com/langchain-ai/langgraphjs) |

**Steal for btai:** interrupt／resume semantics mapped to NEEDS_REQUOTE／HITL — **not** the Python runtime.

### 2.3 AutoGen → AG2／MAF

| Project | License | Stars | Notes |
|---------|---------|-------|-------|
| [microsoft/autogen](https://github.com/microsoft/autogen) | GitHub lists **CC-BY-4.0** on repo metadata（treat as **legacy／maintenance**; verify before reuse） | ~60.3k | Conversation／group-chat agents; **do not start new work here** |
| [ag2ai/ag2](https://github.com/ag2ai/ag2) | Apache-2.0 | ~4.8k | Community fork “AgentOS”; API lineage from AutoGen |
| [microsoft/agent-framework](https://github.com/microsoft/agent-framework) (**MAF**) | MIT | ~12.7k | Official successor: sequential／concurrent／handoff／group; checkpointing; OpenTelemetry; YAML declarative agents; Python + .NET |

| Field | Detail |
|-------|--------|
| **Routing** | Handoff／group patterns; conversation-heavy → **token overhead** often worse than graph pipelines (third-party benchmarks claim ~5–6× vs LangGraph on some tasks — treat as directional) |
| **Hide models** | Provider plugins; not Role-forward product UX |
| **Caveat** | Split ecosystem (AutoGen／AG2／MAF) = migration tax |

### 2.4 OpenAI Agents SDK（ex-Swarm）

| Project | License | Stars |
|---------|---------|-------|
| [openai/openai-agents-python](https://github.com/openai/openai-agents-python) | MIT | ~28.5k |
| [openai/openai-agents-js](https://github.com/openai/openai-agents-js) | MIT | ~3.5k |
| [openai/swarm](https://github.com/openai/swarm) | MIT | ~21.9k — **educational; superseded** |

| Field | Detail |
|-------|--------|
| **Core abstraction** | `Agent` + tools + **handoffs** vs **agents-as-tools** (manager keeps control) |
| **Routing** | Triage agent hands off; or manager calls specialists as tools. Explicit pattern docs: [multi_agent.md](https://github.com/openai/openai-agents-python/blob/main/docs/multi_agent.md) |
| **Hide models** | Provider-agnostic API surface; still model IDs at config |
| **Memory** | Run／session state; not durable media generation |
| **Production** | Positioned as production evolution of Swarm; OpenAI-adjacent gravity; thin vs full studio platform |

**Steal:** *Agents-as-tools* ≈ btai Official Crew as callable tools from Assistant **without** ceding control to unbounded handoff loops.

### 2.5 LlamaIndex Workflows — [run-llama/llama_index](https://github.com/run-llama/llama_index) (+ [run-llama/llama-agents](https://github.com/run-llama/llama-agents))

| Field | Detail |
|-------|--------|
| **License** | MIT |
| **Stars** | llama_index ~51.4k; llama-agents smaller |
| **Core abstraction** | Event-driven steps (`async` emit／consume); `AgentWorkflow`／orchestrator／custom planner patterns |
| **Routing** | Custom planner when built-ins insufficient; strong document／RAG gravity |
| **Hide models** | Config-level; product UX not enforced |
| **Memory／prod** | Context object + optional deploy (`llama-agents-server`／llamactl); LlamaParse commercial adjacency |

### 2.6 Semantic Kernel → MAF — [microsoft/semantic-kernel](https://github.com/microsoft/semantic-kernel)

| Field | Detail |
|-------|--------|
| **License** | MIT |
| **Stars** | ~28.4k |
| **Status** | README points new work to **Microsoft Agent Framework** |
| **Abstractions** | Plugins／process framework／multi-agent — enterprise Azure gravity |
| **Relevance** | Study Process Framework mental model; prefer MAF docs for 2026 greenfield |

### 2.7 Dify — [langgenius/dify](https://github.com/langgenius/dify)

| Field | Detail |
|-------|--------|
| **License** | **Apache-2.0 + additional conditions**（multi-tenant SaaS restriction; console LOGO／copyright）— **not** plain Apache for a multi-tenant product like btai |
| **Stars** | ~151.7k |
| **Core abstraction** | Visual Workflow／Chatflow, Agents, Knowledge／RAG, tools, publish as app／API |
| **Routing** | Graph editor; model providers in admin — can hide models from end users at **app** layer |
| **Memory** | Conversation + knowledge base |
| **Production** | Strong self-host platform story; heavy Docker stack; **license blocks operating Dify-as-multi-tenant** without commercial deal |

### 2.8 Flowise — [FlowiseAI/Flowise](https://github.com/FlowiseAI/Flowise)

| Field | Detail |
|-------|--------|
| **License** | Apache-2.0 for core; **enterprise** tree under commercial license |
| **Stars** | ~55.2k |
| **Core abstraction** | Chatflow vs **Agentflow** (multi-agent visual); LangChain／LlamaIndex nodes |
| **Routing** | Visual; good for prototypes |
| **Caveat** | Prototype velocity ≫ production governance; not Credits／Launch Standard |

### 2.9 n8n — [n8n-io/n8n](https://github.com/n8n-io/n8n)

| Field | Detail |
|-------|--------|
| **License** | **Sustainable Use License** (+ Enterprise `.ee` files) — **not** OSI-friendly for competing SaaS; internal／non-commercial self-host OK under SUL terms |
| **Stars** | ~199.7k |
| **Core abstraction** | Workflow automation + AI Agent nodes; triggers, retries, 400+ integrations |
| **Relevance** | Excellent for **ops glue** around agents; wrong as btai’s consumer Crew runtime／license |

### 2.10 Haystack — [deepset-ai/haystack](https://github.com/deepset-ai/haystack)

| Field | Detail |
|-------|--------|
| **License** | Apache-2.0 |
| **Stars** | ~26.1k |
| **Core abstraction** | Pipelines + `Agent`; multi-agent = **coordinator + specialists-as-tools**; `SearchableToolset` for large tool catalogs; loop limits (`max_runs_per_component`) |
| **Routing** | ConditionalRouter／BranchJoiner; concurrent tool calls with `max_workers` |
| **Hide models** | Generator components; YAML serialize pipelines |
| **Steal:** Lean context return from specialists; hard loop caps; searchable tool discovery for large Worker catalogs |

### 2.11 Cloudflare Agents SDK — [cloudflare/agents](https://github.com/cloudflare/agents)

| Field | Detail |
|-------|--------|
| **License** | MIT |
| **Stars** | ~5.4k |
| **Core abstraction** | Agent = Durable Object; sub-agents／facets; queue／schedule；**AgentWorkflow** ↔ CF Workflows; HITL approval |
| **Routing** | Parent／child composition; not CrewAI-style role DSL |
| **Memory** | Per-agent SQLite; real-time WebSocket sync (btai MVP: **no** WebSocket — C-hybrid focus pull) |
| **Production** | Aligns with CF stack; overlaps ADR-0013 territory — **do not** expand durable generation without pilot discipline; Computer already **Watch only** (separate research) |

### 2.12 Temporal／Prefect（agent-relevant substrate only）

| Project | License | Stars | Agent relevance |
|---------|---------|-------|-----------------|
| [temporalio/temporal](https://github.com/temporalio/temporal) | MIT | ~22.2k | Durable Workflows + Activities; wraps **any** agent SDK; human waits parked without burning compute ([Temporal multi-agent post](https://temporal.io/blog/durable-flexible-multi-agent-systems)) |
| [PrefectHQ/prefect](https://github.com/PrefectHQ/prefect) | Apache-2.0 | ~23.6k | Data／ML pipelines; weaker “crew” metaphor; use if treating Crew as batch DAG |

**vs btai:** CF Workflows already chosen for long media pilot — Temporal is **pattern reference** (activity = provider call, workflow = Crew steps), not a migration target for MVP.

### 2.13 Pydantic AI — [pydantic/pydantic-ai](https://github.com/pydantic/pydantic-ai)

| Field | Detail |
|-------|--------|
| **License** | MIT |
| **Stars** | ~19.1k |
| **Core abstraction** | Typed agents, tools, structured outputs; Temporal integration stories in ecosystem |
| **Relevance** | Strong for **planner／contract** typing (adjacent to Task Contract Lite); not a multi-crew studio |

---

## 3. Comparison matrix vs btai

Legend for Bernard’s goal: **+** better／ahead · **=** similar · **−** worse／misaligned · **Δ** different (steal pattern, not product)

| Dimension | btai | CrewAI | LangGraph | OpenAI Agents | MAF／AG2 | Dify／Flowise | Haystack | CF Agents | Temporal |
|-----------|------|--------|-----------|---------------|---------|--------------|----------|-----------|----------|
| Role／Worker metaphor | **Product** Role-forward | + Role DSL | Δ Graph nodes | Δ Agent | Δ Agent | = App nodes | Δ Agent／tool | Δ DO Agent | − Generic WF |
| Hide models from end users | **Enforced** | − Dev sees LLM | − | − | − | + Can hide in published app | − | − | n／a |
| Build Crew from request | Grill→`crew_plan` + Official match | + Hierarchical manager | Δ Custom planner node | + Triage／handoff | + Orchestration patterns | + Visual／agent | + Coordinator | Δ Sub-agents | − You build it |
| Fast vs quality knobs | Deferred adaptive lanes | Δ Process type | + Conditional routes | Δ Agent choice | Δ | Model picker in builder | Δ Routers | Δ | Retry／timeouts only |
| Fill missing parts | Grill + options | Weak／prompt | + interrupt HITL | + | + HITL | + Chatflow | + HITL tools | + waitForApproval | + Signals |
| Credits fail-closed | **Native** | − | − | − | − | Usage logs ≠ ledger | − | − | − |
| Official Launch／catalog | **Native** | − | − | − | Declarative YAML Δ | App publish Δ | YAML pipelines Δ | − | − |
| Durable long media | ADR-0013 pilot | Weak | + Checkpoints | Weak | + | Platform deps | Weak | + CF Workflows | **+** Gold standard |
| Geo／circuit／runtime_ready | **Native** | − | DIY | − | DIY | DIY | DIY | DIY | DIY |
| Production readiness for **btai’s** product | In-house | Proto | Orchestration lib | SDK | Enterprise SDK | Platform／license traps | RAG／agent lib | Stack-aligned | Ops-heavy |
| Fit as **drop-in** Crew runtime | — | − | − | − | − | − (license) | − | Watch／overlap | − |

### What they do **better** than btai (today)

1. **CrewAI / Dify / Flowise:** Faster time-to-demo for “role team runs a goal.”
2. **LangGraph / Temporal / CF Workflows patterns:** Richer public vocabulary for durable resume／HITL interrupts.
3. **OpenAI Agents / Haystack:** Clean **handoff vs tools** and **coordinator＋lean specialist return** docs.
4. **MAF:** Declarative agent YAML + OpenTelemetry story in one MIT multi-language SDK.
5. **Haystack `SearchableToolset`:** Scaling tool／Worker discovery when catalogs grow large.

### What they do **differently**

- Treat “agent” as LLM loop; btai treats Worker as **catalogued, rate-carded, geo-gated capability unit**.
- Optimize for open-ended autonomy; btai optimizes for **quotable artifacts** and Official Launch evidence.
- Memory = chat／vector; btai memory for paid path = Task／Artifact／Wallet — Assistant trajectory **non-durable** by design (BAE).

### What they do **worse** for Bernard’s goal

- Almost none enforce **Role-forward** or **Credits fail-closed**.
- Hierarchical／group-chat autonomy **burns tokens** — hostile to Quote ceilings if copied naïvely.
- Low-code platforms tempt replacing Official Crew engineering with canvas spaghetti.
- n8n／Dify licenses are **hostile or constrained** for a multi-tenant commercial studio.
- Conversation-first AutoGen lineage poorly matches **media Crews** (I2V／PDF／mux) with hard MIME handoffs.

---

## 4. Steal-worthy ideas（patterns only — no implementation）

1. **Process as explicit cost／latency mode** (CrewAI sequential vs hierarchical)  
   Map to product language: *fixed Official recipe* vs *manager-planned My Crew* — never silent; always Quote-visible overhead.

2. **Handoff vs agents-as-tools** (OpenAI Agents SDK)  
   Assistant keeps authority; Official／My Crews are tools that return structured results — aligns with “message path does not auto-draft.”

3. **Coordinator + specialists with lean returns** (Haystack)  
   Planner sees final specialist text／artifact refs, not full tool traces — cheaper context, clearer Artifact `reads`／`writes`.

4. **Hard loop caps** (Haystack `max_runs_per_component`)  
   Mirror circuit-open／step budgets; fail closed to NEEDS_REQUOTE instead of infinite manager re-asks.

5. **Searchable capability catalog** (Haystack SearchableToolset)  
   When Worker roster grows: retrieve by capability class, not dump all model IDs into planner context.

6. **Interrupt／resume as first-class** (LangGraph interrupt, CF `waitForApproval`, Temporal signals)  
   Pattern-match to Grill／HITL／NEEDS_REQUOTE — park without silent paid recovery.

7. **Declarative crew snapshots** (MAF YAML, Haystack／Dify export)  
   Version Official Crew definitions as reviewable artifacts under Launch Standard — not freestyle runtime mutation.

8. **Durable substrate ≠ intelligence layer** (Temporal wrapping any agent SDK)  
   Keep Quotes／Artifacts／Lane A as SSOT; durability only for approved long waits (ADR-0013 discipline).

9. **Published app hides provider** (Dify／Flowise pattern)  
   Reinforces Role-forward: end user sees job title／Credits, builder／Admin sees bindings.

10. **Typed structured contracts** (Pydantic AI／Task Contract Lite kinship)  
    Keep planner outputs machine-validated; unknown eligibility → explicit error codes.

---

## 5. Anti-patterns（Credits fail-closed + Official Launch Standard）

| Anti-pattern | Why it breaks btai |
|--------------|-------------------|
| **Silent model／Worker swap** on failure | Violates geo／Credits／user consent; CONTEXT forbids silent recovery |
| **Unbounded hierarchical manager loops** on paid path | Token／time unbounded → Quote ceiling lie |
| **Conversation group-chat as media Crew executor** | Opaque steps, weak Artifact MIME／handoff proofs |
| **Adopt Dify／n8n as multi-tenant control plane** | License + dual ledger risk |
| **Replace Launch Standard with canvas-only Crews** | Markets executable claims lose lifecycle／sample evidence |
| **Expand ADR-0013 via “LangGraph／Temporal everywhere”** | Pilot-only invariant; durability without rate-card model = fail-open |
| **CF Agents WebSocket realtime as MVP sync** | Conflicts with C-hybrid／no WebSocket decision |
| **Planner emits `build_crew_cta` when unavailable** | Already forbidden in BAE slice — keep |
| **Attachment elevates to control** | BAE invariant |
| **Framework memory as billing／provenance SSOT** | Wallet／Task／Receipt remain authoritative |
| **Star-chasing rewrite** (CrewAI／LangGraph as core runtime) | Python／ops mismatch; loses Role-forward＋Credits＋geo in one move |

---

## 6. Ranked suggestions for btai（research only）

| Rank | Suggestion | Why | Effort／risk |
|------|------------|-----|-------------|
| **1** | **Codify process modes in product language** (`fixed_recipe`｜`planned_sequential`｜`planned_with_review`) with **explicit Credits／latency expectations** — inspired by CrewAI Process, without adopting CrewAI | Unblocks Bernard’s fast vs quality **without** adaptive selector ML | Low doc／contract; medium product |
| **2** | **Assistant = tools-not-handoff-owner** pattern doc + eval cases | Matches OpenAI Agents best practice + existing authority boundary | Low |
| **3** | **Lean specialist returns + searchable Worker catalog** for planner context | Haystack patterns; scales roster | Low–medium |
| **4** | **Hard step／replan budgets** → NEEDS_REQUOTE／Grill | Loop-cap pattern; protects Credits | Low |
| **5** | **Interrupt vocabulary** aligned to HITL／requote (study LangGraph／CF approval) | Better “fill missing parts” UX | Medium; keep no-WS |
| **6** | **Official Crew declarative snapshot** in lifecycle (YAML／JSON already-ish) + human diff in Launch Standard | MAF／Dify publish pattern without their runtime | Medium governance |
| **7** | **Watch MAF + OpenAI Agents JS** for TS-shaped ideas only | Stack-friendlier than Python CrewAI | Watch |
| **8** | **Watch CF Agents sub-agent／AgentWorkflow** only where it strengthens ADR-0013 pilot evidence — **not** Assistant rewrite | Same stack; high dual-owner risk | Watch; Computer remains Watch-only |
| **9** | **Do not** schedule Temporal／Prefect migration | CF Workflows already the durable bet | Reject for MVP |
| **10** | **Do not** self-host Dify／Flowise／n8n as Markets backend | License + product mismatch | Reject |
| **11** | Defer **adaptive selector／`fast`｜`highest_quality`** until Rank 1 process modes + paired eval exist | Matches BAE deferred list | Stay deferred |
| **12** | Optional **offline prototype** of CrewAI／LangGraph **outside** repo to teach PMs vocabulary — never on Credits path | Education only | Optional sandbox |

**Non-goals confirmed:** No framework adoption; no Credits／Launch／ADR-0013／Role-forward changes from this research.

---

## 7. Primary GitHub citations

| Project | URL |
|---------|-----|
| CrewAI | https://github.com/crewAIInc/crewAI |
| LangGraph | https://github.com/langchain-ai/langgraph |
| AutoGen (legacy) | https://github.com/microsoft/autogen |
| AG2 | https://github.com/ag2ai/ag2 |
| Microsoft Agent Framework | https://github.com/microsoft/agent-framework |
| Semantic Kernel | https://github.com/microsoft/semantic-kernel |
| OpenAI Agents (Python) | https://github.com/openai/openai-agents-python |
| OpenAI Agents (JS) | https://github.com/openai/openai-agents-js |
| OpenAI Swarm (superseded) | https://github.com/openai/swarm |
| LlamaIndex | https://github.com/run-llama/llama_index |
| Llama Agents | https://github.com/run-llama/llama-agents |
| Dify | https://github.com/langgenius/dify |
| Flowise | https://github.com/FlowiseAI/Flowise |
| n8n | https://github.com/n8n-io/n8n |
| Haystack | https://github.com/deepset-ai/haystack |
| Cloudflare Agents | https://github.com/cloudflare/agents |
| Temporal | https://github.com/temporalio/temporal |
| Prefect | https://github.com/PrefectHQ/prefect |
| Pydantic AI | https://github.com/pydantic/pydantic-ai |

Secondary reading (non-GitHub): CrewAI process docs; OpenAI Agents multi-agent docs; Temporal “durable flexible multi-agent”; BAE README + `CONTEXT.md`.

---

## 8. One-line verdict

**OSS gives excellent vocabulary for roles, handoffs, graph durability, and HITL — none replace btai’s Worker catalog + Credits fail-closed + Official Launch; steal patterns, keep the studio ledger.**
