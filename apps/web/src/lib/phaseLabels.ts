import type { Locale } from '../i18n';
import { t } from '../i18n';

/** Known machine phase values that map to human-readable one-liners. */
export type KnownPhase =
  | 'assemble_document'
  | 'generate_image'
  | 'process_audio'
  | 'generate_video'
  | 'extract';

/** Phase → i18n key map. Add new phases here with matching keys in i18n.ts. */
const PHASE_KEY_MAP: Record<string, string> = {
  assemble_document: 'run.phase.assemble_document',
  generate_image: 'run.phase.generate_image',
  process_audio: 'run.phase.process_audio',
  generate_video: 'run.phase.generate_video',
  extract: 'run.phase.extract',
};

/** Resolve a machine phase to a human-readable label. Falls back to null when unmapped. */
export function resolvePhaseLabel(
  phase: string | undefined | null,
  locale: Locale,
): string | null {
  if (!phase) return null;
  const key = PHASE_KEY_MAP[phase];
  if (!key) return null;
  const label = t(locale, key);
  // If t() returns the raw key, the i18n entry is missing → fall back
  return label === key ? null : label;
}

/**
 * Derive the k/N progress header string from worker statuses.
 * Returns { current, total } or null if no running/done workers exist.
 *
 * Strategy: current = index of first running worker + 1;
 * if none running, use count of done workers + 1 (next pending);
 * total = workers.length.
 */
export function computeProgressKN(
  workers: Array<{ status: string }>,
): { current: number; total: number } | null {
  const total = workers.length;
  if (total === 0) return null;

  const runningIdx = workers.findIndex((w) => w.status === 'running');
  if (runningIdx >= 0) {
    return { current: runningIdx + 1, total };
  }

  const doneCount = workers.filter((w) => w.status === 'done').length;
  // If all done, show total/total; if none started yet, no progress to show
  if (doneCount === total) {
    return { current: total, total };
  }
  if (doneCount === 0) return null;

  return { current: doneCount + 1, total };
}
