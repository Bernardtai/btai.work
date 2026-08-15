/**
 * Production official Crew resolver — shared by planner + Assistant eval.
 * Typed IntentBrief → official crew id (acceleration / regression). Not keyword routing.
 */

import type { IntentBrief } from './intent-brief';
import { isCropConvertOnly } from './capability-family';
import { emptyBrief } from './session-brief';
import { tryResolveOfficialCrewInputMode } from '../crew-lifecycle/input-mode';
import {
  OFFICIAL_DOCUMENT_INTELLIGENCE_CREW_ID,
  OFFICIAL_IDEA_TO_VIDEO_CREW_ID,
  OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID,
  OFFICIAL_PHOTO_RESTYLE_CREW_ID,
  OFFICIAL_PROPOSAL_CREW_ID,
  OFFICIAL_SHORT_VIDEO_MUX_CREW_ID,
  OFFICIAL_SNOW_CREW_ID,
  OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID,
} from '../catalog/official-crew-contract';

export type OfficialCrewResolveResult =
  | { kind: 'match'; crew_id: string; input_purpose: string; reason: string }
  | { kind: 'no_match'; reason: string };

function intentWantsPdf(brief: IntentBrief): boolean {
  const format = (brief.constraints.format ?? '').toLowerCase();
  return format === 'pdf' || brief.deliverable === 'pdf' || brief.deliverables.includes('pdf');
}

function intentIsCropConvertOnly(brief: IntentBrief): boolean {
  return isCropConvertOnly(
    {
      ...emptyBrief(),
      deliverable: brief.deliverable,
      deliverables: brief.deliverables,
      goals: brief.goals,
      content_topic: brief.content_topic,
      style_media: brief.style_media,
      scale: brief.scale,
      constraints: brief.constraints,
    },
    brief.goal,
  );
}

function mimeOf(brief: IntentBrief): string[] {
  return brief.input_artifacts
    .map((a) => (a.mime ?? '').toLowerCase())
    .filter(Boolean);
}

function withInputPurpose(
  crewId: string,
  reason: string,
): OfficialCrewResolveResult {
  const mode = tryResolveOfficialCrewInputMode(crewId);
  if (!mode.ok) {
    return { kind: 'no_match', reason: mode.reason };
  }
  return {
    kind: 'match',
    crew_id: crewId,
    input_purpose: mode.mode.purpose,
    reason,
  };
}

/**
 * Resolve official Crew for a typed intent. Used by production planner paths
 * and the deterministic Assistant official-tools eval (same seam).
 */
export function resolveOfficialCrewForIntent(
  brief: IntentBrief,
): OfficialCrewResolveResult {
  const format = (brief.constraints.format ?? '').toLowerCase();
  const mimes = mimeOf(brief);
  const hasImage = mimes.some((m) => m.startsWith('image/'));
  const hasVideo = mimes.some((m) => m.startsWith('video/'));
  const hasDoc = mimes.some(
    (m) => m.includes('pdf') || m.includes('wordprocessingml') || m.includes('docx'),
  );

  if (format === 'game_engine' || format === 'unsupported') {
    return { kind: 'no_match', reason: 'no official crew for requested format' };
  }

  if (format === 'mux' || (hasVideo && brief.goals.transform && !hasImage)) {
    return withInputPurpose(OFFICIAL_SHORT_VIDEO_MUX_CREW_ID, 'video mux / BGM');
  }

  if (
    format === 'snow' ||
    (hasImage && brief.goals.video && brief.goals.transform && !brief.goals.document)
  ) {
    if (brief.goals.video) {
      return withInputPurpose(
        OFFICIAL_SNOW_CREW_ID,
        'photo to snow atmosphere video',
      );
    }
  }

  if (
    format === 'document_intelligence' ||
    (hasDoc && !brief.goals.image && brief.goals.document)
  ) {
    return withInputPurpose(
      OFFICIAL_DOCUMENT_INTELLIGENCE_CREW_ID,
      'born-digital document extract',
    );
  }

  if (format === 'knowledge_brief' && !intentWantsPdf(brief)) {
    return withInputPurpose(OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID, 'honest knowledge brief');
  }

  if (format === 'wallpaper') {
    return withInputPurpose(
      OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID,
      'wallpaper + outpaint',
    );
  }

  if (brief.goals.transform && brief.goals.image && hasImage && !brief.goals.video) {
    if (!intentIsCropConvertOnly(brief)) {
      return withInputPurpose(OFFICIAL_PHOTO_RESTYLE_CREW_ID, 'image restyle / I2I');
    }
  }

  if (brief.goals.video && !hasImage && (brief.goals.text || brief.deliverable === 'video')) {
    return withInputPurpose(OFFICIAL_IDEA_TO_VIDEO_CREW_ID, 'idea to video concept');
  }

  if (brief.goals.research && intentWantsPdf(brief)) {
    return { kind: 'no_match', reason: 'research PDF uses generic 3/4-step skeleton' };
  }

  if (
    brief.goals.document ||
    brief.deliverable === 'docx' ||
    brief.deliverable === 'pdf' ||
    brief.deliverables.includes('docx')
  ) {
    return withInputPurpose(
      OFFICIAL_PROPOSAL_CREW_ID,
      'editable proposal / document crew',
    );
  }

  return { kind: 'no_match', reason: 'no official crew matched typed intent' };
}

/** @deprecated Use resolveOfficialCrewForIntent — kept as alias during migration. */
export const matchOfficialCrewForIntent = resolveOfficialCrewForIntent;
