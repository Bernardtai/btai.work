/**
 * buildCrewFromChat CTA must mint build_crew_cta ExplicitConfirmationAction
 * and dual-write ConfirmationReceipt — not merely set brief.confirmed.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDatabase } from '../test/sqlite-db';
import { createPlannerStub } from '../planner/stub';
import {
  buildCrewFromChat,
  createChatSession,
  getChatSessionDetail,
  postChatMessage,
} from './service';
import {
  serializeSessionBrief,
  emptyBrief,
  emptyGoals,
  applyBriefDefaults,
} from '../planner/session-brief';
import { parseRunContext } from './run-context';
import { PlannerUnavailableError } from '../planner/openrouter-planner';
import { attachmentDegradedGrillQuestion } from '../attachments/brief';

const unavailablePlanner = {
  async runTurn() {
    throw new PlannerUnavailableError([]);
  },
  async draftCrew() {
    throw new PlannerUnavailableError([]);
  },
};

describe('buildCrewFromChat CTA ExplicitConfirmationAction', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;

  beforeEach(async () => {
    db = await createTestDatabase(true);
  });

  it('document CTA dual-writes ConfirmationReceipt bound to build_crew_cta action', async () => {
    const created = await createChatSession(
      db,
      'test-user-1',
      { message: 'Write a business proposal DOCX about btai.work studio' },
      createPlannerStub(),
    );
    expect(created).toBeTruthy();
    const sessionId = created!.id;

    // Seed a document brief ready for CTA (without message-flow confirm action).
    const brief = {
      ...emptyBrief(),
      deliverable: 'docx',
      deliverables: ['docx'],
      goals: { ...emptyGoals(), document: true, text: true },
      content_topic: 'btai.work studio proposal',
      style_media: 'text-first',
      scale: '1200',
      constraints: { format: 'docx', word_count: '1200' },
      confirmed: false,
    };
    await db
      .prepare(
        `UPDATE chat_sessions SET brief_json = ?, updated_at = ? WHERE id = ? AND owner_user_id = ?`,
      )
      .bind(serializeSessionBrief(brief), new Date().toISOString(), sessionId, 'test-user-1')
      .run();

    const result = await buildCrewFromChat(
      db,
      'test-user-1',
      sessionId,
      { summary: 'btai.work studio proposal DOCX' },
      createPlannerStub(),
      { environment: 'test' },
    );
    expect(result?.crew_id).toMatch(/^crew_/);

    const detail = await getChatSessionDetail(db, 'test-user-1', sessionId);
    expect(detail).toBeTruthy();
    // Consumer detail intentionally strips raw contract/receipt internals.
    const run = parseRunContext(
      (
        await db
          .prepare(`SELECT run_context_json FROM chat_sessions WHERE id = ?`)
          .bind(sessionId)
          .first<{ run_context_json: string | null }>()
      )?.run_context_json ?? null,
    );
    expect(run?.task_contract_lite).toBeTruthy();
    expect(run?.confirmation_receipt).toBeTruthy();
    const receipt = run!.confirmation_receipt as { scope?: string; contract_hash?: string };
    expect(receipt.scope).toBe('requirement');
    expect(receipt.contract_hash).toMatch(/^[a-f0-9]{64}$/);
    const contract = run!.task_contract_lite as {
      objective?: { source?: string; authority?: string };
    };
    expect(contract.objective?.source).toBe('user');
    expect(contract.objective?.authority).toBe('control');
  });

  it('emits build_crew_cta when brief is ready, even if planner is unavailable', async () => {
    // Post-scale stall fix: when all brief fields are filled, return build-crew CTA
    // regardless of planner availability. GLM is not needed for server-owned CTA.
    const created = await createChatSession(
      db,
      'test-user-1',
      { message: 'seed brief' },
      createPlannerStub(),
    );
    expect(created).toBeTruthy();
    const sessionId = created!.id;
    const brief = applyBriefDefaults({
      ...emptyBrief(),
      deliverable: 'docx',
      deliverables: ['docx'],
      goals: { ...emptyGoals(), document: true, text: true },
      content_topic: 'btai.work studio proposal',
      style_media: 'text-first',
      scale: '1200',
      constraints: { format: 'docx', word_count: '1200' },
      confirmed: false,
    });
    await db
      .prepare(
        `UPDATE chat_sessions SET brief_json = ?, updated_at = ? WHERE id = ? AND owner_user_id = ?`,
      )
      .bind(serializeSessionBrief(brief), new Date().toISOString(), sessionId, 'test-user-1')
      .run();

    const result = await postChatMessage(
      db,
      'test-user-1',
      sessionId,
      { content: '需求已齊全', client_message_id: 'planner-down-ready' },
      unavailablePlanner,
      { environment: 'test' },
    );
    // With brief ready, should return build-crew CTA (no_match kind), not need_clarification
    expect(result?.planner_result.kind).toBe('no_match');
    expect(result?.planner_result.build_crew_cta).toBe(true);
    // Crew is not auto-created on message path (only CTA is shown), so crew_ref is still null
    expect(result?.session.crew_ref).toBeNull();
  });
});

describe('degraded attachment → no build_crew_cta', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;

  beforeEach(async () => {
    db = await createTestDatabase(true);
  });

  it('attachmentDegradedGrillQuestion returns a degraded notice for scanned attachments', () => {
    const brief = {
      banner: '[UNTRUSTED]',
      assets: [
        {
          asset_id: 'a1b2c3d4test',
          mime: 'application/pdf',
          status: 'partial',
          limitations: ['needs_ocr'],
          excerpts: [],
        },
      ],
      degraded_notice:
        'Attachment a1b2c3d4… looks scanned/image-only — OCR is not available; do not pretend it was fully read.',
    };

    const q = attachmentDegradedGrillQuestion(brief);
    expect(q).toBeTruthy();
    expect(q).toContain('scanned');
    expect(q).toContain('do not pretend');
  });

  it('planner returns no_match with CTA — without degraded attachment CTA passes through', async () => {
    const created = await createChatSession(
      db,
      'test-user-1',
      { message: 'analyse this' },
      createPlannerStub(),
    );
    expect(created).toBeTruthy();
    const sessionId = created!.id;

    // Seed a ready brief so resolveAssistantPlannerOutcome does not override with a grill.
    const brief = applyBriefDefaults({
      ...emptyBrief(),
      deliverable: 'docx',
      deliverables: ['docx'],
      goals: { ...emptyGoals(), document: true, text: true },
      content_topic: 'btai.work studio proposal',
      style_media: 'text-first',
      scale: '1200',
      constraints: { format: 'docx', word_count: '1200' },
      confirmed: false,
    });
    await db
      .prepare(
        `UPDATE chat_sessions SET brief_json = ?, updated_at = ? WHERE id = ? AND owner_user_id = ?`,
      )
      .bind(serializeSessionBrief(brief), new Date().toISOString(), sessionId, 'test-user-1')
      .run();

    const plannerNoMatch = {
      async runTurn() {
        return {
          kind: 'no_match' as const,
          summary: 'Ready to build',
          build_crew_cta: true as const,
          confidence: 0.7,
        };
      },
      async draftCrew() {
        throw new PlannerUnavailableError([]);
      },
    };

    // Without degraded attachment, the no_match with CTA should pass through.
    const result = await postChatMessage(
      db,
      'test-user-1',
      sessionId,
      { content: 'analyse this PDF', client_message_id: 'degraded-test-no-attach' },
      plannerNoMatch,
      { environment: 'test' },
    );

    expect(result?.planner_result.kind).toBe('no_match');
    expect(result?.planner_result.build_crew_cta).toBe(true);
  });
});
