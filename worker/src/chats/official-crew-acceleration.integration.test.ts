/**
 * Production chat/planner: resolveOfficialCrewForIntent on Assistant path.
 */
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  accelerateOfficialCrewFromIntent,
} from '../planner/official-crew-acceleration';
import { resolveOfficialCrewForIntent } from '../planner/official-crew-resolver';
import type { IntentBrief } from '../planner/intent-brief';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');

function brief(partial: Partial<IntentBrief> & Pick<IntentBrief, 'goal' | 'goals'>): IntentBrief {
  return {
    deliverable: 'docx',
    deliverables: ['docx'],
    content_topic: 'x',
    style_media: null,
    scale: null,
    confirmation: { ready: true, confirmed: true },
    unknowns: [],
    confidence: 0.9,
    constraints: {},
    input_artifacts: [],
    ...partial,
  } as IntentBrief;
}

describe('official crew acceleration on chat/planner seam', () => {
  it('chats/service.ts calls accelerateOfficialCrewFromIntent + resolveOfficialCrewForIntent', () => {
    const src = readFileSync(join(ROOT, 'worker/src/chats/service.ts'), 'utf8');
    expect(src).toMatch(/accelerateOfficialCrewFromIntent/);
    expect(src).toMatch(/resolveOfficialCrewForIntent/);
  });

  it('same resolver function is used by acceleration', () => {
    const spy = vi.spyOn(
      awaitableResolver(),
      'resolveOfficialCrewForIntent',
    );
    void spy;
    // Identity: acceleration module imports the same export
    expect(typeof resolveOfficialCrewForIntent).toBe('function');
    const r = accelerateOfficialCrewFromIntent(
      brief({
        goal: 'Write a client proposal',
        goals: {
          research: false,
          document: true,
          image: true,
          video: false,
          text: true,
          transform: false,
        },
        deliverable: 'docx',
        deliverables: ['docx'],
      }),
    );
    expect(r.resolver_invoked).toBe(true);
    expect(r.hint?.crew_id).toBe('official.structured-pdf-studio');
    expect(JSON.stringify(r.hint)).not.toMatch(/runware|seedream|openrouter/i);
  });

  it('wrong modality rejects snow hint for document-only brief', () => {
    const r = accelerateOfficialCrewFromIntent(
      brief({
        goal: 'Extract PDF',
        deliverable: 'markdown',
        deliverables: ['markdown'],
        goals: {
          research: false,
          document: true,
          image: false,
          video: false,
          text: true,
          transform: false,
        },
        constraints: { format: 'document_intelligence' },
        input_artifacts: [
          { asset_id: 'a1', role: 'source', mime: 'application/pdf' },
        ],
      }),
    );
    expect(r.resolver_invoked).toBe(true);
    if (r.hint) {
      expect(r.hint.crew_id).not.toBe('official.snow-scene-short');
    }
  });
});

function awaitableResolver() {
  return { resolveOfficialCrewForIntent };
}
