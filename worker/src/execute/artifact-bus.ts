/**
 * Artifact bus — typed step I/O handoff for sequential My Crew / catalog runs.
 * MIME set is closed; DeepSeek / clients cannot invent new types.
 */

/** Closed MIME vocabulary (base type; charset params ignored when matching). */
export const CLOSED_ARTIFACT_MIMES = [
  'text/plain',
  'text/markdown',
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'audio/mpeg',
  'audio/wav',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/json',
] as const;

export type ClosedArtifactMime = (typeof CLOSED_ARTIFACT_MIMES)[number];

/** Soft product guidance (prefer ≤4 including tools); hard abuse cap. */
export const SOFT_STEP_CAP = 4;
export const HARD_STEP_CAP = 20;

export const MAX_PROMPT_LENGTH = 8_000;

export type ArtifactRef = {
  id: string;
  mime: string;
  r2_key?: string;
  /** In-memory text for Lane B handoff when bytes are not yet needed. */
  text?: string;
  meta?: Record<string, unknown>;
};

export type ArtifactStepContract = {
  worker_ref: string;
  role_label?: string;
  prompt: string;
  reads: string[];
  writes: string[];
};

export type HandoffValidationIssue = {
  code:
    | 'UNKNOWN_MIME'
    | 'UNKNOWN_ARTIFACT'
    | 'READS_NOT_AVAILABLE'
    | 'DUPLICATE_WRITE'
    | 'EMPTY_PROMPT'
    | 'PROMPT_TOO_LONG'
    | 'PROMPT_INJECTION'
    | 'STEP_HARD_CAP'
    | 'MISSING_WORKER_REF'
    | 'EMPTY_WRITES'
    | 'ORPHAN_WRITE';
  message: string;
  step_index?: number;
  artifact_id?: string;
};

export type HandoffValidationResult =
  | { ok: true; soft_step_warning?: boolean }
  | { ok: false; issues: HandoffValidationIssue[] };

const CLOSED_MIME_SET = new Set<string>(CLOSED_ARTIFACT_MIMES);

const INJECTION_PATTERNS =
  /\b(model_route|provider_model_id|openrouter|runware|bindings?|logical_model)\b/i;

/** Strip optional `; charset=…` / parameters for closed-set checks. */
export function normalizeMime(mime: string): string {
  return mime.split(';')[0]!.trim().toLowerCase();
}

export function isClosedMime(mime: string): boolean {
  return CLOSED_MIME_SET.has(normalizeMime(mime));
}

export function assertClosedMime(mime: string): HandoffValidationIssue | null {
  if (!isClosedMime(mime)) {
    return {
      code: 'UNKNOWN_MIME',
      message: `MIME "${mime}" is not in the closed artifact vocabulary.`,
    };
  }
  return null;
}

/**
 * Validate a sequential plan's reads/writes against an evolving available set.
 * Initial `available` may include seed artifacts (e.g. `user_input`).
 */
export function validateSequentialHandoff(
  steps: ArtifactStepContract[],
  initialAvailable: Iterable<string> = ['user_input'],
): HandoffValidationResult {
  const issues: HandoffValidationIssue[] = [];

  if (steps.length > HARD_STEP_CAP) {
    issues.push({
      code: 'STEP_HARD_CAP',
      message: `Step count ${steps.length} exceeds hard cap of ${HARD_STEP_CAP}.`,
    });
    return { ok: false, issues };
  }

  const available = new Set<string>(initialAvailable);

  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i]!;

    if (!step.worker_ref?.trim()) {
      issues.push({
        code: 'MISSING_WORKER_REF',
        message: `Step ${i + 1}: worker_ref is required.`,
        step_index: i,
      });
    }

    const prompt = (step.prompt ?? '').trim();
    if (!prompt) {
      issues.push({
        code: 'EMPTY_PROMPT',
        message: `Step ${i + 1}: prompt is required.`,
        step_index: i,
      });
    } else if (prompt.length > MAX_PROMPT_LENGTH) {
      issues.push({
        code: 'PROMPT_TOO_LONG',
        message: `Step ${i + 1}: prompt exceeds ${MAX_PROMPT_LENGTH} characters.`,
        step_index: i,
      });
    } else if (INJECTION_PATTERNS.test(prompt)) {
      issues.push({
        code: 'PROMPT_INJECTION',
        message: `Step ${i + 1}: prompt must not mention bindings / model / provider identifiers.`,
        step_index: i,
      });
    }

    const reads = Array.isArray(step.reads) ? step.reads : [];
    const writes = Array.isArray(step.writes) ? step.writes : [];

    if (writes.length === 0) {
      issues.push({
        code: 'EMPTY_WRITES',
        message: `Step ${i + 1}: writes[] must declare at least one artifact id.`,
        step_index: i,
      });
    }

    for (const id of reads) {
      if (!available.has(id)) {
        issues.push({
          code: 'READS_NOT_AVAILABLE',
          message: `Step ${i + 1}: reads references "${id}" which is not available yet.`,
          step_index: i,
          artifact_id: id,
        });
      }
    }

    for (const id of writes) {
      if (available.has(id)) {
        issues.push({
          code: 'DUPLICATE_WRITE',
          message: `Step ${i + 1}: writes "${id}" but it already exists on the bus.`,
          step_index: i,
          artifact_id: id,
        });
      }
      available.add(id);
    }
  }

  // Hard gate: every intermediate write must be consumed by a later read.
  // Final-step writes are the deliverable and need no further consumer.
  if (issues.length === 0 && steps.length > 0) {
    const producedByStep = new Map<string, number>();
    for (let i = 0; i < steps.length; i += 1) {
      for (const id of steps[i]!.writes ?? []) {
        if (!producedByStep.has(id)) producedByStep.set(id, i);
      }
    }
    const consumed = new Set<string>();
    for (let i = 0; i < steps.length; i += 1) {
      for (const id of steps[i]!.reads ?? []) {
        consumed.add(id);
      }
    }
    const lastIndex = steps.length - 1;
    for (const [id, producerIndex] of producedByStep) {
      if (producerIndex === lastIndex) continue; // final deliverable
      if (consumed.has(id)) continue;
      issues.push({
        code: 'ORPHAN_WRITE',
        message: `Step ${producerIndex + 1}: writes "${id}" but no later step reads it (orphan handoff).`,
        step_index: producerIndex,
        artifact_id: id,
      });
    }
  }

  if (issues.length > 0) return { ok: false, issues };

  return {
    ok: true,
    ...(steps.length > SOFT_STEP_CAP ? { soft_step_warning: true } : {}),
  };
}

/** In-memory bus for one Task run. */
export class ArtifactBus {
  private readonly byId = new Map<string, ArtifactRef>();

  constructor(seed: ArtifactRef[] = []) {
    for (const ref of seed) {
      this.put(ref);
    }
  }

  get(id: string): ArtifactRef | undefined {
    return this.byId.get(id);
  }

  has(id: string): boolean {
    return this.byId.has(id);
  }

  availableIds(): string[] {
    return [...this.byId.keys()];
  }

  put(ref: ArtifactRef): void {
    const mimeIssue = assertClosedMime(ref.mime);
    if (mimeIssue) {
      throw new Error(`${mimeIssue.code}:${mimeIssue.message}`);
    }
    this.byId.set(ref.id, {
      ...ref,
      mime: normalizeMime(ref.mime),
    });
  }

  /** Resolve reads into refs; throws if any missing. */
  resolveReads(reads: string[]): ArtifactRef[] {
    return reads.map((id) => {
      const ref = this.byId.get(id);
      if (!ref) {
        throw new Error(`READS_NOT_AVAILABLE:${id}`);
      }
      return ref;
    });
  }

  /**
   * Build Lane B / execute input text from prior artifacts + step prompt.
   * Prefers the latest text-bearing read; falls back to seed user_input.
   */
  composeStepText(prompt: string, reads: string[]): string {
    const parts: string[] = [];
    if (prompt.trim()) parts.push(prompt.trim());

    for (const id of reads) {
      const ref = this.byId.get(id);
      if (!ref) continue;
      if (ref.text?.trim()) {
        parts.push(ref.text.trim());
      }
    }

    return parts.join('\n\n').trim();
  }
}

/**
 * Default write id for step N when planner omitted writes (legacy drafts).
 * Prefer explicit writes from planner when present.
 */
export function defaultStepWriteId(stepOrder: number): string {
  return `step_${stepOrder}_output`;
}
