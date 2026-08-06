/**
 * Official Crew acceleration for Assistant — hint only.
 * Never replaces LLM planning; never bypasses verifyCrewPlan.
 * Consumer-safe evidence (no provider / model ids).
 */

import type { IntentBrief } from './intent-brief';
import { resolveOfficialCrewForIntent } from './official-crew-resolver';
import {
  assertInputMatchesMode,
  tryResolveOfficialCrewInputMode,
} from '../crew-lifecycle/input-mode';

export type OfficialCrewSelectionEvidence = {
  kind: 'official_crew_hint';
  crew_id: string;
  input_purpose: string;
  reason: string;
};

export type OfficialCrewAcceleration = {
  hint: OfficialCrewSelectionEvidence | null;
  /** False when a match exists but input modality is wrong — caller must keep grilling. */
  modality_rejected: boolean;
  modality_reason?: string;
  /** True when resolveOfficialCrewForIntent was invoked (for integration tests). */
  resolver_invoked: true;
};

export function accelerateOfficialCrewFromIntent(
  brief: IntentBrief,
): OfficialCrewAcceleration {
  const match = resolveOfficialCrewForIntent(brief);
  if (match.kind !== 'match') {
    return {
      hint: null,
      modality_rejected: false,
      resolver_invoked: true,
    };
  }

  const modeRes = tryResolveOfficialCrewInputMode(match.crew_id);
  if (!modeRes.ok) {
    return {
      hint: null,
      modality_rejected: true,
      modality_reason: modeRes.reason,
      resolver_invoked: true,
    };
  }

  const mimes = brief.input_artifacts.map((a) => (a.mime ?? '').toLowerCase());
  const provided = {
    hasText: Boolean(brief.content_topic || brief.goal || brief.goals.text),
    hasImage: mimes.some((m) => m.startsWith('image/')),
    hasDocument: mimes.some((m) => /pdf|wordprocessingml|docx/i.test(m)),
    hasVideo: mimes.some((m) => m.startsWith('video/')),
  };
  const mix = assertInputMatchesMode(modeRes.mode, provided);
  if (!mix.ok) {
    return {
      hint: null,
      modality_rejected: true,
      modality_reason: mix.reason,
      resolver_invoked: true,
    };
  }

  return {
    hint: {
      kind: 'official_crew_hint',
      crew_id: match.crew_id,
      input_purpose: match.input_purpose,
      reason: match.reason,
    },
    modality_rejected: false,
    resolver_invoked: true,
  };
}
