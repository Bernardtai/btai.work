import type { ExtraArtifact } from './types';

export type BoundStepWrite = {
  id: string;
  r2_key: string;
  mime: string;
  is_extra: boolean;
  label?: string;
};

/**
 * Map a step's named writes onto the primary artifact + extra_artifacts.
 * Illustrated sheet writes illus-1..4; extras must NOT alias to the primary
 * key (that made assemble embed the same crop 4× plus the unique extras).
 */
export function bindExtraArtifactsToWrites(
  writes: string[],
  primary: { artifact_key: string; mime: string },
  extra: ExtraArtifact[] = [],
): BoundStepWrite[] {
  const primaryId = writes[0] ?? 'output';
  const bound: BoundStepWrite[] = [
    {
      id: primaryId,
      r2_key: primary.artifact_key,
      mime: primary.mime,
      is_extra: false,
    },
  ];
  if (extra.length > 0) {
    for (let i = 0; i < extra.length; i += 1) {
      const item = extra[i]!;
      bound.push({
        id: writes[i + 1] ?? `${primaryId}_${i + 2}`,
        r2_key: item.artifact_key,
        mime: item.mime,
        is_extra: true,
        ...(item.label ? { label: item.label } : {}),
      });
    }
    return bound;
  }
  for (const id of writes.slice(1)) {
    bound.push({
      id,
      r2_key: primary.artifact_key,
      mime: primary.mime,
      is_extra: false,
    });
  }
  return bound;
}
