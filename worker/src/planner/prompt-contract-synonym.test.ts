/**
 * Adapter-level semantic synonym tests — NOT exact fixture Map hits.
 * Proves structured IntentBrief → same topology across synonym topics.
 */
import { describe, expect, it } from 'vitest';
import { compileSemanticSkeleton } from './modality-compiler';
import { mergeBrief, emptyBrief } from './session-brief';
import type { PlannerWorkerContext } from './types';

function allowlist(): PlannerWorkerContext[] {
  return [
    {
      worker_ref: 'wkr_writer',
      role_title: 'Writer',
      abilities: {},
      search_tags: ['planning:use-for-drafting', 'writing'],
      input_modalities: ['text'],
      output_modalities: ['text'],
      io_contract: { output_mimes: ['text/markdown'] },
    },
    {
      worker_ref: 'wkr_designer',
      role_title: 'Designer',
      abilities: {},
      search_tags: ['planning:use-for-still-art', 't2i', 'illustration'],
      input_modalities: ['text'],
      output_modalities: ['image'],
      io_contract: { output_mimes: ['image/png'] },
    },
    {
      worker_ref: 'wkr_assembler',
      role_title: 'Assembler',
      abilities: {},
      search_tags: ['planning:use-for-document-packaging'],
      output_modalities: ['document'],
      io_contract: { output_mimes: ['application/pdf'] },
    },
  ];
}

describe('prompt-contract synonym semantic (structured brief)', () => {
  const synonyms = [
    '社區咖啡店週末活動',
    'community cafe weekend event',
    '社區咖啡店週末搞嘢',
    'コミュニティカフェ週末イベント',
  ];

  it('same typed goals → same skeleton topology across synonym topics', () => {
    const topologies: string[] = [];
    for (const topic of synonyms) {
      const brief = mergeBrief(emptyBrief(), {
        deliverable: 'pdf',
        deliverables: ['pdf'],
        goals: {
          research: false,
          text: true,
          image: true,
          video: false,
          document: true,
          transform: false,
        },
        content_topic: topic,
        style_media: 'illustrated',
        scale: '2 pages',
        confirmed: true,
      });
      const compiled = compileSemanticSkeleton(brief, allowlist());
      expect(compiled.kind, topic).toBe('skeleton');
      if (compiled.kind !== 'skeleton') continue;
      topologies.push(compiled.plan.steps.map((s) => s.worker_ref).join('>'));
    }
    expect(new Set(topologies).size).toBe(1);
    expect(topologies[0]).toContain('wkr_writer');
    expect(topologies[0]).toContain('wkr_designer');
    expect(topologies[0]).toContain('wkr_assembler');
  });
});
