/**
 * Canonical Run input modes — SSOT: input-modes-data.ts + plan/official-crew-input-modes.json
 * (JSON for web; TS data for Workers-safe resolve). Unknown ids fail closed.
 */

import { OFFICIAL_CREW_INPUT_MODES_DOC } from './input-modes-data';
import type { CrewInputMode, CrewRunInputPurpose } from './types';
import { OFFICIAL_MARKETS_CREW_IDS } from '../catalog/official-crew-contract';

type InputModesDoc = {
  modes: Record<string, CrewInputMode>;
  by_crew_id: Record<string, string>;
};

const DOC: InputModesDoc = {
  modes: OFFICIAL_CREW_INPUT_MODES_DOC.modes as unknown as Record<string, CrewInputMode>,
  by_crew_id: { ...OFFICIAL_CREW_INPUT_MODES_DOC.by_crew_id },
};

export function loadOfficialCrewInputModesDoc(): InputModesDoc {
  return DOC;
}

export function getOfficialCrewInputModes(): Record<string, CrewInputMode> {
  const out: Record<string, CrewInputMode> = {};
  for (const [crewId, modeKey] of Object.entries(DOC.by_crew_id)) {
    const mode = DOC.modes[modeKey];
    if (!mode) throw new Error(`Unknown mode key ${modeKey} for ${crewId}`);
    out[crewId] = mode;
  }
  return out;
}

export const OFFICIAL_CREW_INPUT_MODES: Record<string, CrewInputMode> =
  getOfficialCrewInputModes();

export type ResolveInputModeResult =
  | { ok: true; mode: CrewInputMode }
  | { ok: false; reason: string };

export function tryResolveOfficialCrewInputMode(crewId: string): ResolveInputModeResult {
  const key = DOC.by_crew_id[crewId];
  if (!key) {
    return {
      ok: false,
      reason: `unknown crew input mode for ${crewId} — fail closed (no snow_photo fallback)`,
    };
  }
  const mode = DOC.modes[key];
  if (!mode) return { ok: false, reason: `mode key ${key} missing` };
  return { ok: true, mode };
}

export function resolveOfficialCrewInputMode(crewId: string): CrewInputMode {
  const r = tryResolveOfficialCrewInputMode(crewId);
  if (!r.ok) throw new Error(r.reason);
  return r.mode;
}

export function assertAllMarketsCrewsHaveInputMode(): void {
  for (const id of OFFICIAL_MARKETS_CREW_IDS) {
    const r = tryResolveOfficialCrewInputMode(id);
    if (!r.ok) throw new Error(r.reason);
  }
}

export function inputModePurpose(crewId: string): CrewRunInputPurpose {
  return resolveOfficialCrewInputMode(crewId).purpose;
}

export function assertInputMatchesMode(
  mode: CrewInputMode,
  provided: {
    hasText?: boolean;
    hasImage?: boolean;
    hasDocument?: boolean;
    hasVideo?: boolean;
    hasAudio?: boolean;
  },
): { ok: true } | { ok: false; reason: string } {
  if (mode.needsText && !provided.hasText && !mode.needsImage && !mode.needsDocument && !mode.needsVideo) {
    return { ok: false, reason: 'text_brief required but no text provided' };
  }
  if (mode.needsImage && !provided.hasImage) {
    return { ok: false, reason: 'image required but missing' };
  }
  if (mode.needsDocument && !provided.hasDocument) {
    return { ok: false, reason: 'document required but missing' };
  }
  if (mode.needsVideo && !provided.hasVideo) {
    return { ok: false, reason: 'video required but missing' };
  }
  if (mode.purpose === 'text_brief' && provided.hasVideo && !provided.hasText) {
    return { ok: false, reason: 'text_brief crew cannot run on video-only input' };
  }
  if (mode.purpose === 'snow_photo' && provided.hasDocument && !provided.hasImage) {
    return { ok: false, reason: 'snow_photo crew cannot run on document-only input' };
  }
  if (mode.purpose === 'document_upload' && provided.hasImage && !provided.hasDocument) {
    return { ok: false, reason: 'document_upload crew cannot run on image-only input' };
  }
  if (mode.purpose === 'video_audio_mux' && provided.hasImage && !provided.hasVideo) {
    return { ok: false, reason: 'video_audio_mux crew cannot run on image-only input' };
  }
  return { ok: true };
}
