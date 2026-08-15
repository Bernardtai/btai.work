import {
  localeFromUserText,
  localizedOutputClarification,
} from './language';
import { extractBriefPatchFromLlmJson } from './session-brief';
import type {
  PlannerClarificationOption,
  PlannerMatchCrew,
  PlannerResult,
} from './types';

const MODEL_ID_LEAK =
  /\b(deepseek|gemini|moonshot|kimi|seedance|seedream|openrouter|runware|anthropic|openai|gpt-4|claude|glm-4\.7|glm-5\.2|workers-ai)[^\s,)]*/gi;
const CF_MODEL_PATH = /@cf\/[a-z0-9._\-]+\/[a-z0-9._\-]+/gi;

/** Strip provider / model tokens from user-facing planner strings. */
export function redactModelIds(text: string): string {
  return text
    .replace(CF_MODEL_PATH, 'assistant')
    .replace(MODEL_ID_LEAK, 'assistant')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asConfidence(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(1, value))
    : undefined;
}

function parseOptions(raw: unknown): PlannerClarificationOption[] {
  if (!Array.isArray(raw)) return [];
  const out: PlannerClarificationOption[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const id = asNonEmptyString(item.id);
    const label = asNonEmptyString(item.label);
    if (!id || !label) continue;
    out.push({ id: redactModelIds(id).slice(0, 64), label: redactModelIds(label).slice(0, 120) });
    if (out.length >= 6) break;
  }
  return out;
}

function normalizeMatchCrew(
  raw: unknown,
  allowlist: Map<string, PlannerMatchCrew>,
): PlannerMatchCrew | null {
  if (!isRecord(raw)) return null;
  const id = asNonEmptyString(raw.id);
  if (!id) return null;
  const allowed = allowlist.get(id);
  if (!allowed) return null;
  return {
    id: allowed.id,
    title: allowed.title,
    description: allowed.description,
    ...(allowed.source ? { source: allowed.source } : {}),
    ...(allowed.is_mine !== undefined ? { is_mine: allowed.is_mine } : {}),
  };
}

/**
 * Validate and normalize planner LLM JSON into {@link PlannerResult}.
 * Match crew IDs must be in the server allowlist (public index).
 * Grill: prefer single question + options + recommendation.
 */
export function parsePlannerResult(
  raw: unknown,
  publicCrewIndex: PlannerMatchCrew[] = [],
): PlannerResult | null {
  if (!isRecord(raw)) return null;
  const kind = asNonEmptyString(raw.kind);
  if (!kind) return null;

  const allowlist = new Map(publicCrewIndex.map((crew) => [crew.id, crew]));

  if (kind === 'need_clarification') {
    const question =
      asNonEmptyString(raw.question) ??
      (Array.isArray(raw.questions) ? asNonEmptyString(raw.questions[0]) : null);
    const questionsRaw = raw.questions;
    const questionsFromArray = Array.isArray(questionsRaw)
      ? questionsRaw
          .map((q) => asNonEmptyString(q))
          .filter((q): q is string => Boolean(q))
          .map(redactModelIds)
      : [];
    const questions = [
      ...(question ? [redactModelIds(question)] : []),
      ...questionsFromArray.filter((q) => q !== (question ? redactModelIds(question) : '')),
    ].slice(0, 1);
    if (questions.length === 0) return null;

    const recommendation = asNonEmptyString(raw.recommendation);
    const options = parseOptions(raw.options);
    const recommended_choice_id = asNonEmptyString(raw.recommended_choice_id);

    const brief = extractBriefPatchFromLlmJson(raw) ?? undefined;
    const confidence = asConfidence(raw.confidence);
    const briefFieldRaw = asNonEmptyString(raw.brief_field);
    const brief_field =
      briefFieldRaw === 'deliverable' ||
      briefFieldRaw === 'content_topic' ||
      briefFieldRaw === 'style_media' ||
      briefFieldRaw === 'scale' ||
      briefFieldRaw === 'research_kind' ||
      briefFieldRaw === 'source_asset' ||
      briefFieldRaw === 'confirm'
        ? briefFieldRaw
        : undefined;
    return {
      kind: 'need_clarification',
      questions,
      question: questions[0],
      ...(recommendation ? { recommendation: redactModelIds(recommendation) } : {}),
      ...(options.length ? { options } : {}),
      ...(recommended_choice_id ? { recommended_choice_id: recommended_choice_id.slice(0, 64) } : {}),
      ...(brief_field ? { brief_field } : {}),
      build_crew_cta: false,
      ...(brief ? { brief } : {}),
      ...(confidence !== undefined ? { confidence } : {}),
    };
  }

  if (kind === 'matches') {
    const crewsRaw = raw.crews;
    if (!Array.isArray(crewsRaw) || crewsRaw.length === 0) return null;
    const crews = crewsRaw
      .map((crew) => normalizeMatchCrew(crew, allowlist))
      .filter((crew): crew is PlannerMatchCrew => Boolean(crew))
      .slice(0, 5);
    if (crews.length === 0) return null;
    return {
      kind: 'matches',
      crews,
      build_crew_cta: false,
    };
  }

  if (kind === 'no_match') {
    const summary = asNonEmptyString(raw.summary);
    if (!summary) return null;
    const brief = extractBriefPatchFromLlmJson(raw) ?? undefined;
    const confidence = asConfidence(raw.confidence);
    return {
      kind: 'no_match',
      summary: redactModelIds(summary),
      build_crew_cta: true,
      ...(brief ? { brief } : {}),
      ...(confidence !== undefined ? { confidence } : {}),
    };
  }

  return null;
}

export function safeClarificationResult(
  userText = '',
  brief?: Partial<import('./session-brief').SessionBrief> | null,
): PlannerResult {
  const copy = localizedOutputClarification(localeFromUserText(userText));
  return {
    kind: 'need_clarification',
    question: copy.question,
    recommendation: copy.recommendation,
    options: copy.options,
    questions: [copy.question],
    build_crew_cta: false,
    brief_field: 'deliverable',
    ...(brief
      ? {
          brief: {
            deliverable: brief.deliverable ?? null,
            content_topic: brief.content_topic ?? null,
            style_media: brief.style_media ?? null,
            scale: brief.scale ?? null,
            confirmed: brief.confirmed ?? false,
          },
        }
      : {}),
  };
}

/** Extract JSON object from model text (raw or fenced). */
export function extractJsonObject(text: string): unknown | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fence?.[1]?.trim() ?? trimmed;

  try {
    return JSON.parse(candidate) as unknown;
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1)) as unknown;
      } catch {
        return null;
      }
    }
    return null;
  }
}
