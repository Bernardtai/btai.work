#!/usr/bin/env npx tsx
/**
 * Offline document_proposal fixture benchmark (no network).
 * Latency fields are local deterministic proxies — not production live.
 * Usage: npx tsx scripts/document-proposal-benchmark.mts
 */
import { runDocumentProposalFixtureBenchmark } from '../worker/src/planner/task-contract/benchmark';
import type { PlannerWorkerContext } from '../worker/src/planner/types';

function allowlist(): PlannerWorkerContext[] {
  return [
    {
      worker_ref: 'wkr_writer00000000000000001',
      role_title: '中級文員',
      abilities: {},
      output_modalities: ['text'],
      io_contract: { input_mimes: ['text/plain'], output_mimes: ['text/markdown'] },
      search_tags: ['writing', 'pdf-body', 'planning:use-for-drafting'],
    },
    {
      worker_ref: 'wkr_designer000000000000001',
      role_title: '初級設計師',
      abilities: {},
      output_modalities: ['image'],
      io_contract: {
        input_mimes: ['text/plain', 'text/markdown'],
        output_mimes: ['image/png'],
      },
      search_tags: ['t2i', 'illustration'],
    },
    {
      worker_ref: 'wkr_assembler00000000000001',
      role_title: '文件組裝員',
      abilities: { local: true },
      output_modalities: ['document'],
      io_contract: {
        input_mimes: ['text/plain', 'text/markdown'],
        output_mimes: [
          'application/pdf',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        ],
      },
      search_tags: ['assemble', 'docx', 'planning:use-for-document-packaging'],
    },
  ];
}

const { rows, paired } = await runDocumentProposalFixtureBenchmark(allowlist());
console.log(JSON.stringify({ rows, paired, note: 'latency_is_local_proxy' }, null, 2));
const failed = rows.filter((r) => !r.capability_ok || !r.budget.ok || r.unnecessary_grill);
if (failed.length) {
  console.error('BENCHMARK_FAIL', failed.map((f) => f.fixture_id));
  process.exit(1);
}
if (paired.ok) {
  console.error('BENCHMARK_UNEXPECTED_WINNER_WITHOUT_POLICY — expected typed fail for text-only');
  process.exit(1);
}
console.error(
  'BENCHMARK_OK',
  rows.length,
  'fixtures; paired=',
  paired.ok ? 'ok' : paired.code,
  '(no fabricated winner)',
);
