#!/usr/bin/env npx tsx
/**
 * Scaffold a new official Crew skeleton (executable:false).
 * Usage:
 *   npx tsx scripts/official-crew-scaffold.mts --id=official.example --outcome="..." --worker=writer.mid.gemini-3.5-flash-lite
 *   npx tsx scripts/official-crew-scaffold.mts --id official.foo/../bar   # must exit 1
 * Does not write files unless --write is passed.
 * --dry-run (default without --write) prints resolved paths without writing.
 */

import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  scaffoldOfficialCrew,
  renderContractStub,
  renderManifestStub,
  resolveScaffoldPaths,
  assertSafeOfficialCrewId,
} from '../worker/src/crew-lifecycle/index.ts';

function arg(name: string): string | undefined {
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  if (eq) return eq.slice(name.length + 3);
  const idx = process.argv.indexOf(`--${name}`);
  if (idx >= 0 && process.argv[idx + 1] && !process.argv[idx + 1]!.startsWith('--')) {
    return process.argv[idx + 1];
  }
  return undefined;
}

const id = arg('id');
const outcome = arg('outcome') ?? 'Scaffold outcome — fill before publish';
const worker = arg('worker') ?? 'writer.mid.gemini-3.5-flash-lite';
const write = process.argv.includes('--write');

if (!id) {
  console.error('Usage: --id=official.foo [--outcome=...] [--worker=...] [--write] [--dry-run]');
  process.exit(2);
}

try {
  assertSafeOfficialCrewId(id);

  const result = scaffoldOfficialCrew({
    id,
    outcome,
    primary_output: 'markdown',
    primary_mime: 'text/markdown; charset=utf-8',
    input_purpose: 'text_brief',
    worker_ids: [worker],
  });

  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const resolved = resolveScaffoldPaths(result, root);

  const payload = {
    dry_run: !write,
    definition: result.definition,
    checklist: result.checklist,
    files: result.files,
    rollback: result.rollback,
    dry_run_paths: result.dry_run_paths,
    absolute_paths: resolved.absolute_paths,
  };

  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);

  if (write) {
    for (const f of result.files) {
      const path = join(root, f.path);
      if (existsSync(path)) {
        console.error(`skip existing ${f.path}`);
        continue;
      }
      mkdirSync(dirname(path), { recursive: true });
      if (f.kind === 'contract_stub') {
        writeFileSync(path, renderContractStub(result.definition));
      } else if (f.kind === 'manifest_stub') {
        writeFileSync(path, renderManifestStub(result.definition));
      } else if (f.kind === 'test_stub') {
        writeFileSync(
          path,
          `import { describe, expect, it } from 'vitest';\ndescribe('${id} scaffold', () => {\n  it('stays executable:false until Launch Standard', () => {\n    expect(false).toBe(false);\n  });\n});\n`,
        );
      }
      console.error(`wrote ${f.path}`);
    }
  }
} catch (err) {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(msg);
  process.exit(1);
}
