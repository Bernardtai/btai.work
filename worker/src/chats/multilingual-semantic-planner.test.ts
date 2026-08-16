import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDatabase } from '../test/sqlite-db';
import type {
  BriefGoals,
  CrewDraftInput,
  PlannerResult,
  PlannerService,
  PlannerTurnInput,
  SessionBrief,
} from '../planner';
import { createChatSession, postChatMessage, buildCrewFromChat } from './service';

const OWNER = 'test-user-1';

type SemanticFixture = {
  deliverable: string;
  deliverables: string[];
  goals: BriefGoals;
  topic: string;
  style: string;
  scale: string;
};

const goals = (patch: Partial<BriefGoals>): BriefGoals => ({
  research: false,
  text: false,
  image: false,
  video: false,
  document: false,
  transform: false,
  ...patch,
});

const FIXTURES = new Map<string, SemanticFixture>([
  [
    'Create a concise launch brief for Aurora OS as an illustrated PDF with three editorial visuals.',
    {
      deliverable: 'pdf',
      deliverables: ['pdf'],
      goals: goals({ text: true, image: true, document: true }),
      topic: 'Aurora OS launch brief',
      style: 'clean editorial visuals',
      scale: '1200 words and 3 images',
    },
  ],
  [
    '新製品の比較レポートを、画像付きのPDFにしてください。図は3点、落ち着いた雑誌風で。',
    {
      deliverable: 'pdf',
      deliverables: ['pdf'],
      goals: goals({ text: true, image: true, document: true }),
      topic: '新製品の比較レポート',
      style: '落ち着いた雑誌風、画像付き',
      scale: '3点の図',
    },
  ],
  [
    '帮我做一份手机购买指南，里面有图画，最后输出 PDF，约 1000 字和 2 张图。',
    {
      deliverable: 'pdf',
      deliverables: ['pdf'],
      goals: goals({ text: true, image: true, document: true }),
      topic: '手机购买指南',
      style: '清晰的购买指南配图',
      scale: '约 1000 字和 2 张图',
    },
  ],
  [
    'Write a plain PDF incident report with no images, about 900 words.',
    {
      deliverable: 'pdf',
      deliverables: ['pdf'],
      goals: goals({ text: true, document: true }),
      topic: 'incident report',
      style: 'plain text, no images',
      scale: 'about 900 words',
    },
  ],
  [
    'キャンペーン用のキービジュアルを1枚作ってください。',
    {
      deliverable: 'image',
      deliverables: ['image'],
      goals: goals({ image: true }),
      topic: 'キャンペーン用のキービジュアル',
      style: 'campaign key visual',
      scale: '1 image',
    },
  ],
  [
    'Turn my uploaded photo into a short atmospheric video, under five seconds.',
    {
      deliverable: 'video',
      deliverables: ['video'],
      goals: goals({ video: true }),
      topic: 'atmospheric motion from the uploaded photo',
      style: 'subtle cinematic motion',
      scale: 'under five seconds',
    },
  ],
]);

const REMOVE_IMAGES =
  '画像は不要になりました。本文とPDFだけ残して、プレーンなレイアウトに変更してください。';

function semanticTurn(fixture: SemanticFixture): PlannerResult {
  const brief: Partial<SessionBrief> = {
    version: 2,
    deliverable: fixture.deliverable,
    deliverables: fixture.deliverables,
    goals: fixture.goals,
    content_topic: fixture.topic,
    style_media: fixture.style,
    scale: fixture.scale,
    constraints: {},
    confirmed: false,
  };
  return {
    kind: 'need_clarification',
    question: 'Confirm this brief?',
    recommendation: 'The semantic brief is complete.',
    options: [
      { id: 'confirm', label: 'Confirm' },
      { id: 'edit', label: 'Edit' },
    ],
    questions: ['Confirm this brief?'],
    brief_field: 'confirm',
    build_crew_cta: false,
    brief,
  };
}

function createSemanticFixturePlanner(): PlannerService {
  return {
    async runTurn(input: PlannerTurnInput): Promise<PlannerResult> {
      const fixture = FIXTURES.get(input.userText);
      if (fixture) return semanticTurn(fixture);
      if (input.userText === REMOVE_IMAGES) {
        return semanticTurn({
          deliverable: 'pdf',
          deliverables: ['pdf'],
          goals: goals({ text: true, document: true, image: false }),
          topic: input.sessionBrief?.content_topic ?? 'comparison report',
          style: 'プレーンなレイアウト、画像なし',
          scale: input.sessionBrief?.scale ?? '1200 words',
        });
      }
      return {
        kind: 'no_match',
        summary: 'Confirmed semantic brief.',
        build_crew_cta: true,
        brief: { confirmed: true },
      };
    },
    async draftCrew(input: CrewDraftInput) {
      const first = input.workerAllowlist[0];
      if (!first) return { kind: 'capability_gap' as const, message: 'No worker available.' };
      // The server compiler must not trust this intentionally incomplete topology.
      return {
        kind: 'crew_plan' as const,
        plan: {
          title: 'Semantic fixture crew',
          description: input.requirementSummary,
          steps: [
            {
              worker_ref: first.worker_ref,
              role_label: first.role_title,
              prompt: 'Incomplete LLM topology fixture.',
              reads: ['user_input'],
              writes: ['step_1_output'],
            },
          ],
        },
      };
    },
  };
}

async function createAndConfirm(
  db: Awaited<ReturnType<typeof createTestDatabase>>,
  planner: PlannerService,
  userText: string,
  withSourceImage = false,
) {
  const assetId = withSourceImage ? `asset-${crypto.randomUUID()}` : null;
  if (assetId) {
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO assets (
           id, user_id, object_key, mime_type, byte_size, status, created_at, ready_at
         ) VALUES (?, ?, ?, 'image/jpeg', 12, 'ready', ?, ?)`,
      )
      .bind(assetId, OWNER, `uploads/${assetId}.jpg`, now, now)
      .run();
  }
  const session = await createChatSession(db, OWNER, { title: 'semantic regression' }, planner, {
    environment: 'test',
  });
  const first = await postChatMessage(
    db,
    OWNER,
    session.id,
    {
      content: userText,
      client_message_id: crypto.randomUUID(),
      ...(assetId ? { asset_ids: [assetId] } : {}),
    },
    planner,
    { environment: 'test' },
  );
  const firstPr = first?.planner_result;
  expect(['need_clarification', 'no_match']).toContain(firstPr?.kind);
  if (firstPr?.kind === 'need_clarification') {
    expect(firstPr.brief_field).toBe('confirm');
  } else {
    expect(firstPr?.build_crew_cta).toBe(true);
  }

  const built = await buildCrewFromChat(
    db,
    OWNER,
    session!.id,
    {},
    planner,
    { environment: 'test' },
  );
  expect(built?.crew).toBeTruthy();
  const confirmed = {
    planner_result: {
      kind: 'crew_plan' as const,
      crew_id: built!.crew_id,
      title: built!.crew.title,
      summary: built!.crew.description ?? '',
      steps: built!.crew.steps.map((s) => ({
        worker_ref: s.worker_ref,
        role_label: s.role_label,
        prompt: s.prompt,
        reads: s.reads,
        writes: s.writes,
      })),
      build_crew_cta: false as const,
    },
    crew: built!.crew,
    session: built!.session,
  };
  return { sessionId: session!.id, first: first!, confirmed };
}

describe('language-agnostic semantic Turn → service topology', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let planner: PlannerService;

  beforeEach(async () => {
    db = await createTestDatabase(true);
    planner = createSemanticFixturePlanner();
  });

  it.each([
    'Create a concise launch brief for Aurora OS as an illustrated PDF with three editorial visuals.',
    '新製品の比較レポートを、画像付きのPDFにしてください。図は3点、落ち着いた雑誌風で。',
    '帮我做一份手机购买指南，里面有图画，最后输出 PDF，约 1000 字和 2 张图。',
  ])('keeps semantic image=true and compiles writer → generative designer → assembler: %s', async (text) => {
    const { first, confirmed } = await createAndConfirm(db, planner, text);
    expect(first.session.brief?.goals).toMatchObject({
      text: true,
      image: true,
      document: true,
    });
    const steps = confirmed.crew!.steps;
    expect(steps).toHaveLength(3);
    expect(steps[0]?.role_label).toMatch(/writer|文員|文员|作家/i);
    expect(steps[1]?.role_label).toMatch(/designer|設計師|设计师|插圖|插图/i);
    expect(steps[1]?.role_label).not.toMatch(/converter|extender|轉檔|转档|延伸/i);
    expect(steps[1]?.reads).toContain('step_1_output');
    expect(steps[1]?.prompt).toMatch(/Aurora|新製品|手机购买指南|editorial|雑誌|购买指南/i);
    expect(steps[2]?.role_label).toMatch(/assembler|組裝|组装/i);
    expect(steps[2]?.reads).toEqual(['step_1_output', 'step_2_output']);
  });

  it('compiles a plain PDF without an image worker', async () => {
    const { first, confirmed } = await createAndConfirm(
      db,
      planner,
      'Write a plain PDF incident report with no images, about 900 words.',
    );
    expect(first.session.brief?.goals.image).toBe(false);
    expect(confirmed.crew!.steps).toHaveLength(2);
    expect(confirmed.crew!.steps.some((step) => /designer|設計師|设计师/i.test(step.role_label ?? ''))).toBe(false);
  });

  it('compiles image-only and video-only requests to the correct single worker family', async () => {
    const image = await createAndConfirm(
      db,
      planner,
      'キャンペーン用のキービジュアルを1枚作ってください。',
    );
    expect(image.confirmed.crew!.steps).toHaveLength(1);
    expect(image.confirmed.crew!.steps[0]?.role_label).toMatch(/designer|設計師|设计师/i);

    const video = await createAndConfirm(
      db,
      planner,
      'Turn my uploaded photo into a short atmospheric video, under five seconds.',
      true,
    );
    expect(video.confirmed.crew!.steps).toHaveLength(1);
    expect(video.confirmed.crew!.steps[0]?.role_label).toMatch(/animat|動畫|动画/i);
  });

  it('allows a later semantic image=false override to remove the designer', async () => {
    const initial = await createAndConfirm(
      db,
      planner,
      '新製品の比較レポートを、画像付きのPDFにしてください。図は3点、落ち着いた雑誌風で。',
    );
    const crewId = initial.confirmed.crew!.id;

    const revised = await postChatMessage(
      db,
      OWNER,
      initial.sessionId,
      { content: REMOVE_IMAGES, client_message_id: crypto.randomUUID() },
      planner,
      { environment: 'test' },
    );
    expect(revised?.crew?.id).toBe(crewId);
    expect(revised?.session.brief?.goals.image).toBe(false);
    expect(revised?.crew?.steps).toHaveLength(2);
    expect(revised?.crew?.steps.some((step) => /designer|設計師|设计师/i.test(step.role_label ?? ''))).toBe(false);
  });
});
