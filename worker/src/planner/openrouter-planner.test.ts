import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createAssistantPlanner,
  PLANNER_PRIMARY_MODEL,
  PLANNER_RUNWARE_MODEL,
  PlannerConfigError,
  PlannerUnavailableError,
} from './index';
import type { PlannerMatchCrew } from './types';
import type { TextInferenceProvider, TextProviderName } from '../providers/text/types';
import { TextProviderError } from '../providers/text/openrouter';
import type { WorkersAiRunBinding } from '../providers/text/workers-ai';

const SNOW: PlannerMatchCrew = {
  id: 'official.snow-scene-short',
  title: 'Snow Scene Short',
  description: 'Photo → 5s snow MP4 · roles: 動畫師',
  source: 'official',
};

const PDF: PlannerMatchCrew = {
  id: 'official.structured-pdf-studio',
  title: 'Structured PDF Studio',
  description: 'Text → illustrated PDF',
  source: 'official',
};

function runwareResponse(content: string, taskUUID: string) {
  return new Response(
    JSON.stringify({
      data: [
        {
          taskUUID,
          text: content,
          usage: { promptTokens: 8, completionTokens: 12 },
          cost: 0.00002,
        },
      ],
    }),
    { status: 200 },
  );
}

function mockOk(provider: TextProviderName, text: string): TextInferenceProvider {
  return {
    provider,
    async complete() {
      return {
        text,
        provider,
        model: provider === 'workers-ai' ? PLANNER_PRIMARY_MODEL : PLANNER_RUNWARE_MODEL,
      };
    },
  };
}

function mockWorkersAi(content: string | ((system: string) => string)): WorkersAiRunBinding {
  return {
    async run(_model, input) {
      const messages = (input as { messages?: Array<{ role: string; content: string }> }).messages ?? [];
      const system = messages.find((m) => m.role === 'system')?.content ?? '';
      const text = typeof content === 'function' ? content(system) : content;
      return {
        response: text,
        usage: { prompt_tokens: 10, completion_tokens: 20 },
      };
    },
  };
}

describe('createAssistantPlanner (Workers AI → Runware)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('throws PlannerConfigError when Workers AI and Runware are both missing', async () => {
    const planner = createAssistantPlanner({});
    await expect(
      planner.runTurn({ userText: 'hello world enough', history: [] }),
    ).rejects.toBeInstanceOf(PlannerConfigError);
  });

  it('plans without OpenRouter key when Workers AI binding is present', async () => {
    const planner = createAssistantPlanner({
      workersAi: mockWorkersAi(
        JSON.stringify({
          kind: 'need_clarification',
          question: 'How long should the clip be?',
          recommendation: '8 seconds is a solid default.',
          options: [
            { id: '5s', label: '5 seconds' },
            { id: '8s', label: '8 seconds' },
          ],
          questions: ['How long should the clip be?'],
          build_crew_cta: false,
        }),
      ),
    });
    const result = await planner.runTurn({
      userText: 'make a promo video',
      history: [],
      publicCrewIndex: [SNOW, PDF],
    });
    expect(result.kind).toBe('need_clarification');
  });

  it('system prompt prefers grill + brief fields (no matches schema)', async () => {
    const planner = createAssistantPlanner({
      workersAi: mockWorkersAi((system) => {
        expect(system).toMatch(/need_clarification/);
        expect(system).toMatch(/deliverable/);
        expect(system).toMatch(/content_topic/);
        expect(system).toMatch(/style_media/);
        expect(system).toMatch(/confirmed/);
        expect(system).not.toMatch(/"kind":"matches"/);
        expect(system).toMatch(/Never return kind "matches"/);
        expect(system).toMatch(/LANGUAGE \(critical\)/);
        expect(system).toMatch(/SAME language/);
        return JSON.stringify({
          kind: 'need_clarification',
          question: 'How long should the clip be?',
          recommendation: '8 seconds is a solid default.',
          options: [
            { id: '5s', label: '5 seconds' },
            { id: '8s', label: '8 seconds' },
          ],
          questions: ['How long should the clip be?'],
          build_crew_cta: false,
        });
      }),
      runwareApiKey: 'rw-key',
    });
    const result = await planner.runTurn({
      userText: 'make a promo video',
      history: [],
      publicCrewIndex: [SNOW, PDF],
    });

    expect(result.kind).toBe('need_clarification');
    if (result.kind === 'need_clarification') {
      expect(result.options?.length).toBe(2);
      expect(result.question).toMatch(/clip/i);
    }
  });

  it('falls back to Runware when Workers AI returns invalid JSON', async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '[]')) as Array<Record<string, unknown>>;
      expect(body[0]?.model).toBe(PLANNER_RUNWARE_MODEL);
      return runwareResponse(
        JSON.stringify({
          kind: 'no_match',
          summary: 'No public crew fits a drone montage yet.',
          build_crew_cta: true,
        }),
        String(body[0]?.taskUUID ?? 't'),
      );
    });
    vi.stubGlobal('fetch', fetchImpl);

    const planner = createAssistantPlanner({
      workersAi: mockWorkersAi('not-json'),
      runwareApiKey: 'rw-key',
      fetchImpl,
    });
    const result = await planner.runTurn({
      userText: 'Create a drone flight log montage with narration',
      history: [],
      publicCrewIndex: [SNOW, PDF],
    });

    expect(result).toEqual({
      kind: 'no_match',
      summary: expect.stringContaining('drone'),
      build_crew_cta: true,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('throws PlannerUnavailableError when both providers fail schema', async () => {
    const planner = createAssistantPlanner({
      workersAiProvider: mockOk(
        'workers-ai',
        '{"kind":"matches","crews":[],"build_crew_cta":false}',
      ),
      runwareProvider: mockOk('runware', '{"kind":"matches","crews":[],"build_crew_cta":false}'),
    });
    await expect(
      planner.runTurn({
        userText: 'anything concrete enough here',
        history: [],
        publicCrewIndex: [SNOW],
      }),
    ).rejects.toBeInstanceOf(PlannerUnavailableError);
  });

  it('redacts model ids from clarification questions', async () => {
    const planner = createAssistantPlanner({
      workersAiProvider: mockOk(
        'workers-ai',
        JSON.stringify({
          kind: 'need_clarification',
          questions: ['Do you want @cf/zai-org/glm-4.7-flash style writing?'],
          build_crew_cta: false,
        }),
      ),
      runwareProvider: {
        provider: 'runware',
        complete: async () => {
          throw new TextProviderError('network_error', 'unused');
        },
      },
    });
    const result = await planner.runTurn({
      userText: 'hi help me',
      history: [],
      publicCrewIndex: [],
    });

    expect(result.kind).toBe('need_clarification');
    if (result.kind === 'need_clarification') {
      expect(result.questions.join(' ')).not.toMatch(/@cf\/|glm-4\.7|deepseek/i);
    }
  });

  it('draftCrew returns allowlisted worker_ref steps', async () => {
    const allowlist = [
      {
        worker_ref: 'wkr_aaaaaaaaaaaaaaaaaaaaaaaa',
        role_title: '動畫師',
        tier: 'mid',
        abilities: { modality: 'i2v' },
        output_modalities: ['video'],
      },
    ];
    const planner = createAssistantPlanner({
      workersAiProvider: mockOk(
        'workers-ai',
        JSON.stringify({
          kind: 'draft',
          title: 'Custom video',
          description: 'photo to clip',
          steps: [
            {
              worker_ref: allowlist[0]!.worker_ref,
              role_label: '動畫師',
              prompt: 'Add motion',
            },
          ],
        }),
      ),
      runwareApiKey: 'rw',
    });
    const result = await planner.draftCrew({
      requirementSummary: 'Turn a photo into a short snow video',
      history: [],
      workerAllowlist: allowlist,
    });

    expect(result.kind).toBe('crew_plan');
    if (result.kind === 'crew_plan') {
      expect(result.plan.steps[0]?.worker_ref).toBe(allowlist[0]!.worker_ref);
    }
    expect(JSON.stringify(result)).not.toMatch(/deepseek|gemini|openrouter|@cf\//i);
  });

  it('draftCrew returns capability_gap without inventing workers', async () => {
    const planner = createAssistantPlanner({
      workersAiProvider: mockOk(
        'workers-ai',
        JSON.stringify({
          kind: 'capability_gap',
          message: 'No published role covers lidar fusion.',
        }),
      ),
      runwareApiKey: 'rw',
    });
    const result = await planner.draftCrew({
      requirementSummary: 'Lidar fusion drone map',
      history: [],
      workerAllowlist: [
        {
          worker_ref: 'wkr_aaaaaaaaaaaaaaaaaaaaaaaa',
          role_title: '作家',
          abilities: {},
        },
      ],
    });

    expect(result.kind).toBe('capability_gap');
  });

  it('document_proposal meters exact StructuredComplete payload; oversize skips provider', async () => {
    let providerCalls = 0;
    const provider: TextInferenceProvider = {
      provider: 'workers-ai',
      async complete(_request) {
        void _request;
        providerCalls += 1;
        return {
          text: JSON.stringify({ kind: 'capability_gap', message: 'should not run' }),
          provider: 'workers-ai',
          model: PLANNER_PRIMARY_MODEL,
          inputTokens: 1,
          outputTokens: 1,
        };
      },
    };
    const planner = createAssistantPlanner({
      workersAiProvider: provider,
      runwareApiKey: 'rw',
    });
    const hugeAllowlist = Array.from({ length: 120 }, (_, i) => ({
      worker_ref: `wkr_${String(i).padStart(24, 'a')}`,
      role_title: `作家${i}`,
      abilities: { blurb: '能力'.repeat(40) },
      output_modalities: ['text'],
      search_tags: ['writing', 'planning:use-for-drafting'],
    }));
    const result = await planner.draftCrew({
      requirementSummary: '商業提案'.repeat(200),
      history: Array.from({ length: 30 }, (_, i) => ({
        role: 'user' as const,
        content: '歷史'.repeat(500) + String(i),
      })),
      workerAllowlist: hugeAllowlist,
      confirmedBrief: {
        version: 2,
        deliverable: 'docx',
        deliverables: ['docx'],
        goals: {
          research: false,
          text: true,
          image: false,
          video: false,
          document: true,
          transform: false,
        },
        content_topic: '主題',
        style_media: null,
        scale: null,
        constraints: { format: 'docx' },
        confirmed: true,
        research_kind: null,
        source_refused: false,
      },
    });
    expect(providerCalls).toBe(0);
    expect(result.kind).toBe('need_clarification');
  });

  it('document_proposal clear skeleton path does not call provider', async () => {
    let providerCalls = 0;
    const provider: TextInferenceProvider = {
      provider: 'workers-ai',
      async complete(_request) {
        void _request;
        providerCalls += 1;
        return {
          text: '{}',
          provider: 'workers-ai',
          model: PLANNER_PRIMARY_MODEL,
          inputTokens: 1,
          outputTokens: 1,
        };
      },
    };
    const planner = createAssistantPlanner({
      workersAiProvider: provider,
      runwareApiKey: 'rw',
    });
    const allowlist = [
      {
        worker_ref: 'wkr_writer00000000000000001',
        role_title: '中級文員',
        abilities: {},
        output_modalities: ['text'],
        io_contract: { input_mimes: ['text/plain'], output_mimes: ['text/markdown'] },
        search_tags: ['writing', 'pdf-body', 'planning:use-for-drafting'],
      },
      {
        worker_ref: 'wkr_assembler00000000000001',
        role_title: '文件組裝員',
        abilities: { local: true },
        output_modalities: ['document'],
        io_contract: {
          input_mimes: ['text/plain', 'text/markdown'],
          output_mimes: [
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          ],
        },
        search_tags: ['assemble', 'docx', 'planning:use-for-document-packaging'],
      },
    ];
    const result = await planner.draftCrew({
      requirementSummary: 'Write a short DOCX proposal',
      history: [],
      workerAllowlist: allowlist,
      confirmedBrief: {
        version: 2,
        deliverable: 'docx',
        deliverables: ['docx'],
        goals: {
          research: false,
          text: true,
          image: false,
          video: false,
          document: true,
          transform: false,
        },
        content_topic: 'btai.work',
        style_media: null,
        scale: null,
        constraints: { format: 'docx' },
        confirmed: true,
        research_kind: null,
        source_refused: false,
      },
      semanticSkeleton: {
        title: 'Proposal',
        description: 'DOCX',
        steps: [
          {
            worker_ref: allowlist[0]!.worker_ref,
            role_label: 'writer',
            prompt: 'Draft body',
            reads: ['user_input'],
            writes: ['step_1_output'],
          },
          {
            worker_ref: allowlist[1]!.worker_ref,
            role_label: 'assembler',
            prompt: 'Assemble DOCX',
            reads: ['step_1_output'],
            writes: ['final_document'],
          },
        ],
      },
    });
    expect(providerCalls).toBe(0);
    expect(result.kind).toBe('crew_plan');
  });
});
