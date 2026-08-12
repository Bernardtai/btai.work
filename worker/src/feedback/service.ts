/* D1Database is a global type (workers-types); no import needed. */

export type FeedbackScope = 'task' | 'chat' | 'crew';
export type FeedbackSentiment = 'positive' | 'negative' | 'neutral';

export const FEEDBACK_SCOPES: readonly FeedbackScope[] = ['task', 'chat', 'crew'];
export const FEEDBACK_SENTIMENTS: readonly FeedbackSentiment[] = [
  'positive',
  'negative',
  'neutral',
];

/**
 * Closed-set negative tags that map directly to the production pain points we
 * want to measure (R1–R5 in the UX diagnosis). Kept closed so telemetry stays
 * comparable and abuse-resistant.
 */
export const FEEDBACK_NEGATIVE_TAGS = [
  'wrong_deliverable',
  'bad_result',
  'too_slow',
  'geo_blocked',
  'credits_issue',
  'flow_broken',
  'other',
] as const;
export type FeedbackNegativeTag = (typeof FEEDBACK_NEGATIVE_TAGS)[number];

export const FEEDBACK_POSITIVE_TAGS = ['great_result', 'fast', 'easy', 'other'] as const;
export type FeedbackPositiveTag = (typeof FEEDBACK_POSITIVE_TAGS)[number];

export interface CreateFeedbackInput {
  scope: FeedbackScope;
  scope_id: string;
  sentiment: FeedbackSentiment;
  tags?: string[];
  comment?: string;
  source?: 'inline' | 'task_result';
}

export interface FeedbackRecord {
  id: string;
  user_id: string;
  scope: FeedbackScope;
  scope_id: string;
  sentiment: FeedbackSentiment;
  tags: string[] | null;
  comment: string | null;
  source: 'inline' | 'task_result';
  created_at: string;
}

export class FeedbackValidationError extends Error {
  readonly code = 'FEEDBACK_VALIDATION_ERROR';
  readonly details: Record<string, unknown>;

  constructor(message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.name = 'FeedbackValidationError';
    this.details = details;
  }
}

function assertValidInput(input: CreateFeedbackInput): void {
  if (!FEEDBACK_SCOPES.includes(input.scope)) {
    throw new FeedbackValidationError('Invalid feedback scope.', { scope: input.scope });
  }
  if (!FEEDBACK_SENTIMENTS.includes(input.sentiment)) {
    throw new FeedbackValidationError('Invalid feedback sentiment.', {
      sentiment: input.sentiment,
    });
  }
  if (typeof input.scope_id !== 'string' || input.scope_id.trim().length === 0) {
    throw new FeedbackValidationError('scope_id is required.');
  }
  if (input.scope_id.length > 128) {
    throw new FeedbackValidationError('scope_id too long.');
  }
  if (input.comment !== undefined && input.comment.length > 2000) {
    throw new FeedbackValidationError('comment too long (max 2000).');
  }
  const tags = input.tags ?? [];
  if (tags.length > 10) {
    throw new FeedbackValidationError('too many tags (max 10).');
  }
  for (const tag of tags) {
    if (typeof tag !== 'string' || tag.length > 40) {
      throw new FeedbackValidationError('invalid tag.', { tag });
    }
  }
}

/**
 * Persist one user-feedback record. Scope_id is scoped to the authenticated
 * user — we never trust a cross-user scope reference as ownership.
 */
export async function createFeedback(
  db: D1Database,
  userId: string,
  input: CreateFeedbackInput,
): Promise<FeedbackRecord> {
  assertValidInput(input);

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const tags = input.tags && input.tags.length > 0 ? JSON.stringify(input.tags) : null;
  const comment = input.comment?.trim() ? input.comment.trim() : null;

  await db
    .prepare(
      `INSERT INTO user_feedback
        (id, user_id, scope, scope_id, sentiment, tags, comment, source, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      userId,
      input.scope,
      input.scope_id,
      input.sentiment,
      tags,
      comment,
      input.source ?? 'inline',
      now,
    )
    .run();

  return {
    id,
    user_id: userId,
    scope: input.scope,
    scope_id: input.scope_id,
    sentiment: input.sentiment,
    tags: input.tags ?? null,
    comment,
    source: input.source ?? 'inline',
    created_at: now,
  };
}

export async function listFeedbackByUser(
  db: D1Database,
  userId: string,
  limit = 50,
): Promise<FeedbackRecord[]> {
  const { results } = await db
    .prepare(
      `SELECT id, user_id, scope, scope_id, sentiment, tags, comment, source, created_at
         FROM user_feedback
        WHERE user_id = ?
        ORDER BY created_at DESC
        LIMIT ?`,
    )
    .bind(userId, limit)
    .all<{
      id: string;
      user_id: string;
      scope: FeedbackScope;
      scope_id: string;
      sentiment: FeedbackSentiment;
      tags: string | null;
      comment: string | null;
      source: 'inline' | 'task_result';
      created_at: string;
    }>();

  return results.map((row) => ({
    ...row,
    tags: row.tags ? (JSON.parse(row.tags) as string[]) : null,
  }));
}
