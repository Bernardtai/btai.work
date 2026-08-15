import { describe, expect, it } from 'vitest';
import {
  expectedOutputFromExecutionSnapshot,
  resolveSessionOutputTypeFields,
} from './session-output-type';
import type { SessionBrief } from '../planner/session-brief';

const briefPdf: SessionBrief = {
  version: 2,
  deliverable: 'pdf',
  deliverables: ['pdf'],
  goals: {
    research: false,
    text: true,
    image: false,
    video: false,
    document: true,
    transform: false,
  },
  content_topic: 'report',
  style_media: null,
  scale: null,
  constraints: {},
  confirmed: true,
  research_kind: null,
  source_refused: false,
};

describe('resolveSessionOutputTypeFields', () => {
  it('uses final checkpoint mime (succeeded artifact)', () => {
    const fields = resolveSessionOutputTypeFields({
      runContext: {
        version: 1,
        checkpoints: [
          { step_order: 1, worker_ref: 'w1', artifact_id: 'a1', mime: 'text/markdown' },
          { step_order: 2, worker_ref: 'w2', artifact_id: 'a2', mime: 'application/pdf' },
        ],
        step_summaries: [],
      },
      brief: briefPdf,
      taskExpectedOutput: 'video',
      crewSteps: [{ step_order: 1, config: { expected_output: 'image' } }],
    });
    expect(fields.output_mime_type).toBe('application/pdf');
    expect(fields.expected_output_type).toBe('pdf');
  });

  it('uses task expected output when no checkpoints', () => {
    const fields = resolveSessionOutputTypeFields({
      taskExpectedOutput: 'video/mp4',
      brief: briefPdf,
    });
    expect(fields.output_mime_type).toBe('video/mp4');
    expect(fields.expected_output_type).toMatch(/video|mp4/);
  });

  it('uses crew plan final step before brief', () => {
    const fields = resolveSessionOutputTypeFields({
      brief: briefPdf,
      crewSteps: [
        { step_order: 1, config: { expected_output: 'text' } },
        { step_order: 2, config: { expected_output: 'image' }, writes: ['step_2_output'] },
      ],
    });
    expect(fields.expected_output_type).toMatch(/image|png/);
    expect(fields.output_mime_type).toBe('image/png');
  });

  it('falls back to brief then md', () => {
    expect(
      resolveSessionOutputTypeFields({ brief: briefPdf }).output_mime_type,
    ).toBe('application/pdf');
    expect(resolveSessionOutputTypeFields({}).expected_output_type).toBeNull();
    expect(resolveSessionOutputTypeFields({}).output_mime_type).toBeNull();
  });
});

describe('expectedOutputFromExecutionSnapshot', () => {
  it('reads final step expected_output from step_plans', () => {
    expect(
      expectedOutputFromExecutionSnapshot({
        step_plans: [
          { step_order: 1, config: { expected_output: 'text' } },
          { step_order: 2, config: { expected_output: 'pdf' } },
        ],
      }),
    ).toBe('pdf');
  });

  it('returns null when snapshot lacks structured expected_output', () => {
    expect(expectedOutputFromExecutionSnapshot({ crew_steps: [{ step_order: 1 }] })).toBeNull();
    expect(expectedOutputFromExecutionSnapshot(null)).toBeNull();
  });
});
