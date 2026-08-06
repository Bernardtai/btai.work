/**
 * Official Crew Run input mode — shared SSOT: plan/official-crew-input-modes.json
 * Unknown ids fail closed (no snow_photo fallback).
 */

import inputModesDoc from '@btai/official-crew-input-modes';

export type CrewRunInputMode = {
  purpose:
    | 'pdf_markdown'
    | 'snow_photo'
    | 'image_edit'
    | 'text_brief'
    | 'document_upload'
    | 'video_audio_mux';
  accept: string;
  acceptAudio?: string;
  needsImage: boolean;
  needsDocument?: boolean;
  needsVideo?: boolean;
  needsAudio?: boolean;
  needsText: boolean;
  showUpload: boolean;
};

type Doc = {
  modes: Record<string, CrewRunInputMode>;
  by_crew_id: Record<string, string>;
};

const DOC = inputModesDoc as Doc;

export function resolveCrewRunInputMode(
  crewId: string,
  opts?: { textOnly?: boolean },
): CrewRunInputMode {
  if (opts?.textOnly) {
    return DOC.modes.text_brief!;
  }
  const key = DOC.by_crew_id[crewId];
  if (!key || !DOC.modes[key]) {
    throw new Error(
      `Unknown crew input mode for ${crewId} — fail closed (no snow_photo fallback)`,
    );
  }
  return DOC.modes[key]!;
}
