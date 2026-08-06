# ADR-0010: Official Markets — three executable crews

- **Status:** Superseded by [ADR-0011](0011-official-markets-staged-publication.md)
- **Date:** 2026-08-02

## Context

Markets (`/app/markets`) is the official Crew Catalog (not Phase 5 Marketplace). Research explored ten concepts; product must only publish crews that are executable with honest runtime gates.

## Decision

1. Markets shows exactly three run-only official crews:
   - `official.snow-scene-short` — reference photo → ~5s 480p MP4; no face-lock guarantee
   - `official.structured-pdf-studio` — Editable Business Proposal Studio; primary artifact editable DOCX; PDF reference only; ID kept for Quote/Task compatibility
   - `official.idea-to-video-concept` — text idea → brief/shot plan → style-frame → 5s I2V MP4 (not pure T2V; no multi-shot/narration/long-form)
2. Bootstrap / public projection remain executable-only. Research concepts stay out of UI.
3. Consumer marketing projection may include tri-locale description, IO labels, featured rank, scaffold samples — never prompts, providers, or model IDs.
4. `video_processor.utility.local` is not `runtime_ready`; snow mux may defer. Fail closed for bindings that require it.

## Consequences

CONTEXT.md MVP official crew count is 3. Live sample media still requires approved paid dry-run ceiling before provider calls.

## Supersession note

ADR-0011 replaces the hard “exactly three” cardinality with **staged publication**: any official crew may join Markets only after the Official Crew Launch Standard gates pass and `executable:true`. The original three remain the day-1 set; honesty and executable-only projection rules are unchanged.
