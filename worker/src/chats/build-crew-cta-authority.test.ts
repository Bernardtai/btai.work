/**
 * buildCrewFromChat CTA must mint build_crew_cta ExplicitConfirmationAction
 * and dual-write ConfirmationReceipt — not merely set brief.confirmed.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDatabase, createTestEnv } from '../test/sqlite-db';
import { createPlannerStub } from '../planner/stub';
import {
  buildCrewFromChat,
  createChatSession,
  getChatSessionDetail,
} from './service';
import { serializeSessionBrief, emptyBrief, emptyGoals } from '../planner/session-brief';
import { parseRunContext } from './run-context';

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
    const run = detail!.run_context ?? parseRunContext(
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
});
