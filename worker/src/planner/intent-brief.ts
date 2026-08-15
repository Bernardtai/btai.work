/**
 * IntentBrief — language-agnostic typed intent contract (Spec §2.A).
 * Projected from / to SessionBrief V2 for API compatibility.
 */

import {
  briefIsI2i,
  briefIsI2v,
  briefIsT2i,
  emptyBrief,
  emptyGoals,
  mergeBrief,
  type BriefConstraints,
  type BriefGoals,
  type SessionBrief,
} from './session-brief';

export type IntentDeliverableId =
  | 'pdf'
  | 'image'
  | 'video'
  | 'markdown'
  | 'text'
  | 'docx'
  | 'document'
  | string;

export type IntentInputArtifact = {
  kind: 'user_text' | 'asset' | 'artifact';
  asset_id?: string;
  mime?: string;
  role?: string;
  summary?: string;
};

export type IntentConfirmation = {
  ready: boolean;
  confirmed: boolean;
};

/** Typed, language-agnostic intent — never derived from locale keyword lists. */
export type IntentBrief = {
  version: 1;
  goal: string;
  deliverable: IntentDeliverableId | null;
  deliverables: IntentDeliverableId[];
  goals: BriefGoals;
  constraints: BriefConstraints;
  input_artifacts: IntentInputArtifact[];
  quality_bar: string | null;
  unknowns: string[];
  confirmation: IntentConfirmation;
  /** Display / Grill fields (compat with SessionBrief). */
  content_topic: string | null;
  style_media: string | null;
  scale: string | null;
  confidence: number | null;
};

export function emptyIntentBrief(): IntentBrief {
  return {
    version: 1,
    goal: '',
    deliverable: null,
    deliverables: [],
    goals: emptyGoals(),
    constraints: {},
    input_artifacts: [],
    quality_bar: null,
    unknowns: ['deliverable', 'content_topic', 'style_media', 'scale'],
    confirmation: { ready: false, confirmed: false },
    content_topic: null,
    style_media: null,
    scale: null,
    confidence: null,
  };
}

function asTrimmed(value: unknown, max = 500): string | null {
  if (typeof value !== 'string') return null;
  const t = value.trim();
  return t.length > 0 ? t.slice(0, max) : null;
}

function asStringArray(value: unknown, max = 8): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const t = asTrimmed(item, 80);
    if (!t || out.includes(t.toLowerCase())) continue;
    out.push(t.toLowerCase());
    if (out.length >= max) break;
  }
  return out;
}

function asGoals(raw: unknown, base: BriefGoals = emptyGoals()): BriefGoals {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...base };
  const g = raw as Record<string, unknown>;
  return {
    research: typeof g.research === 'boolean' ? g.research : base.research,
    text: typeof g.text === 'boolean' ? g.text : base.text,
    image: typeof g.image === 'boolean' ? g.image : base.image,
    video: typeof g.video === 'boolean' ? g.video : base.video,
    document: typeof g.document === 'boolean' ? g.document : base.document,
    transform: typeof g.transform === 'boolean' ? g.transform : base.transform,
  };
}

function asConstraints(raw: unknown, base: BriefConstraints = {}): BriefConstraints {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...base };
  const c = raw as Record<string, unknown>;
  return {
    word_count: asTrimmed(c.word_count, 40) ?? base.word_count ?? null,
    pages: asTrimmed(c.pages, 40) ?? base.pages ?? null,
    duration: asTrimmed(c.duration, 40) ?? base.duration ?? null,
    image_count: asTrimmed(c.image_count, 40) ?? base.image_count ?? null,
    format: asTrimmed(c.format, 40) ?? base.format ?? null,
    aspect: asTrimmed(c.aspect, 40) ?? base.aspect ?? null,
  };
}

function asInputArtifacts(raw: unknown): IntentInputArtifact[] {
  if (!Array.isArray(raw)) return [];
  const out: IntentInputArtifact[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const r = item as Record<string, unknown>;
    const kind = asTrimmed(r.kind, 32);
    if (kind !== 'user_text' && kind !== 'asset' && kind !== 'artifact') continue;
    out.push({
      kind,
      ...(asTrimmed(r.asset_id, 80) ? { asset_id: asTrimmed(r.asset_id, 80)! } : {}),
      ...(asTrimmed(r.mime, 80) ? { mime: asTrimmed(r.mime, 80)! } : {}),
      ...(asTrimmed(r.role, 80) ? { role: asTrimmed(r.role, 80)! } : {}),
      ...(asTrimmed(r.summary, 200) ? { summary: asTrimmed(r.summary, 200)! } : {}),
    });
    if (out.length >= 16) break;
  }
  return out;
}

/** Compute unknowns from filled fields + modality completeness. */
export function computeIntentUnknowns(brief: IntentBrief): string[] {
  const unknowns: string[] = [];
  if (!brief.deliverable && brief.deliverables.length === 0 && !hasAnyGoal(brief.goals)) {
    unknowns.push('deliverable');
  }
  if (!brief.content_topic?.trim() && !brief.goal.trim()) {
    unknowns.push('content_topic');
  }
  // Project goals into SessionBrief helpers (typed; no keyword routing).
  const asSession: SessionBrief = {
    ...emptyBrief(),
    deliverable: brief.deliverable,
    deliverables: brief.deliverables,
    goals: { ...brief.goals },
    content_topic: brief.content_topic,
    style_media: brief.style_media,
    scale: brief.scale,
    constraints: brief.constraints,
    confirmed: false,
    research_kind: null,
    source_refused: false,
  };
  const imageOrVideoModality =
    briefIsT2i(asSession) || briefIsI2i(asSession) || briefIsI2v(asSession);
  if (!brief.style_media?.trim() && !imageOrVideoModality) {
    unknowns.push('style_media');
  }
  if (!brief.scale?.trim() && !imageOrVideoModality) {
    unknowns.push('scale');
  }
  return unknowns;
}

function hasAnyGoal(g: BriefGoals): boolean {
  return g.research || g.text || g.image || g.video || g.document || g.transform;
}

export function isIntentReadyToConfirm(brief: IntentBrief): boolean {
  return computeIntentUnknowns(brief).length === 0;
}

/**
 * Parse / normalize unknown JSON into IntentBrief.
 * Rejects non-objects; never invents modalities from language keywords.
 */
export function parseIntentBrief(raw: unknown, prior?: IntentBrief | null): IntentBrief {
  const base = prior ? { ...prior, goals: { ...prior.goals }, constraints: { ...prior.constraints } } : emptyIntentBrief();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const r = raw as Record<string, unknown>;

  const deliverables = asStringArray(r.deliverables);
  const deliverable =
    asTrimmed(r.deliverable, 40)?.toLowerCase() ??
    deliverables[0] ??
    base.deliverable;
  if (deliverable && !deliverables.includes(deliverable)) {
    deliverables.unshift(deliverable);
  }

  const goals = asGoals(r.goals, base.goals);
  const content_topic = asTrimmed(r.content_topic) ?? base.content_topic;
  const style_media = asTrimmed(r.style_media) ?? base.style_media;
  const scale = asTrimmed(r.scale) ?? base.scale;
  const goal =
    asTrimmed(r.goal, 400) ??
    [content_topic, style_media, scale].filter(Boolean).join(' · ') ??
    base.goal;

  const confirmationRaw =
    r.confirmation && typeof r.confirmation === 'object' && !Array.isArray(r.confirmation)
      ? (r.confirmation as Record<string, unknown>)
      : null;
  const confirmed =
    typeof confirmationRaw?.confirmed === 'boolean'
      ? confirmationRaw.confirmed
      : typeof r.confirmed === 'boolean'
        ? r.confirmed
        : base.confirmation.confirmed;

  const draft: IntentBrief = {
    version: 1,
    goal: goal || '',
    deliverable,
    deliverables: deliverables.slice(0, 8),
    goals,
    constraints: asConstraints(r.constraints, base.constraints),
    input_artifacts:
      r.input_artifacts !== undefined ? asInputArtifacts(r.input_artifacts) : base.input_artifacts,
    quality_bar: asTrimmed(r.quality_bar, 300) ?? base.quality_bar,
    unknowns: [],
    confirmation: {
      ready: false,
      confirmed,
    },
    content_topic,
    style_media,
    scale,
    confidence:
      typeof r.confidence === 'number' && Number.isFinite(r.confidence)
        ? Math.min(1, Math.max(0, r.confidence))
        : base.confidence,
  };
  draft.unknowns =
    Array.isArray(r.unknowns) && r.unknowns.length
      ? asStringArray(r.unknowns, 12)
      : computeIntentUnknowns(draft);
  draft.confirmation.ready = draft.unknowns.length === 0;
  if (!draft.confirmation.ready) draft.confirmation.confirmed = false;
  return draft;
}

export function sessionBriefToIntentBrief(
  session: SessionBrief,
  extras?: Partial<Pick<IntentBrief, 'input_artifacts' | 'quality_bar' | 'confidence' | 'goal'>>,
): IntentBrief {
  const goal =
    extras?.goal ??
    [session.content_topic, session.style_media, session.scale].filter(Boolean).join(' · ');
  const draft: IntentBrief = {
    version: 1,
    goal: goal || '',
    deliverable: session.deliverable,
    deliverables: [...session.deliverables],
    goals: { ...session.goals },
    constraints: { ...session.constraints },
    input_artifacts: extras?.input_artifacts ?? [],
    quality_bar: extras?.quality_bar ?? null,
    unknowns: [],
    confirmation: {
      ready: false,
      confirmed: session.confirmed,
    },
    content_topic: session.content_topic,
    style_media: session.style_media,
    scale: session.scale,
    confidence: extras?.confidence ?? null,
  };
  draft.unknowns = computeIntentUnknowns(draft);
  draft.confirmation.ready = draft.unknowns.length === 0;
  if (!draft.confirmation.ready) draft.confirmation.confirmed = false;
  return draft;
}

export function intentBriefToSessionBrief(intent: IntentBrief): SessionBrief {
  return mergeBrief(emptyBrief(), {
    version: 2,
    deliverable: intent.deliverable,
    deliverables: intent.deliverables,
    goals: intent.goals,
    content_topic: intent.content_topic,
    style_media: intent.style_media,
    scale: intent.scale,
    constraints: intent.constraints,
    confirmed: intent.confirmation.confirmed && intent.confirmation.ready,
  });
}

/** GrillPolicy: next field to ask from unknowns (single question). */
export function nextGrillField(
  brief: IntentBrief,
): 'deliverable' | 'content_topic' | 'style_media' | 'scale' | 'confirm' | null {
  const unknowns = brief.unknowns.length ? brief.unknowns : computeIntentUnknowns(brief);
  if (unknowns.includes('deliverable')) return 'deliverable';
  if (unknowns.includes('content_topic')) return 'content_topic';
  if (unknowns.includes('style_media')) return 'style_media';
  if (unknowns.includes('scale')) return 'scale';
  if (brief.confirmation.ready && !brief.confirmation.confirmed) return 'confirm';
  return null;
}
