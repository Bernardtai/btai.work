#!/usr/bin/env npx tsx
/**
 * One-shot: reassemble official DOCX samples with styles.xml + numbering.xml.
 * Updates design/ + apps/web/public/crew-samples hashes in manifests.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assembleMarkdownToDocx } from '../worker/src/skills/handlers/docx-from-markdown.ts';
import { manifestFromMarkdown } from '../worker/src/skills/document-manifest.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

const proposalMd = `# Pulse Desk Launch Proposal

## Executive Summary

Northwind Analytics proposes the Q3 launch of Pulse Desk, a CRM add-on purpose-built for operations leaders at mid-market companies. Pulse Desk transforms routine customer data into actionable operational signals, reducing manual reporting time and improving response accuracy. This proposal outlines the market opportunity, solution architecture, pricing model, implementation timeline, and immediate next steps for a successful launch.

## Market Opportunity

Operations leaders at companies with 50–500 employees face a common challenge: customer data scattered across CRM, support, and billing tools creates blind spots. Pulse Desk addresses this by unifying those signals into a single operational view.

The mid-market SMB segment is underserved by enterprise-grade analytics tools that are too heavy and too costly.

Current solutions require dedicated data teams, which most mid-market operations groups do not have.

Pulse Desk fills the gap with a lightweight, configurable add-on that activates within days, not quarters.

Market research indicates strong demand for real-time operational alerts without the overhead of full-platform migrations.

## Solution Overview

Pulse Desk is a native CRM add-on that layers operational intelligence onto existing workflows. It is designed for operations leaders who need visibility without complexity.

### Key Capabilities

- Real-time operational alerts for anomalies in customer activity, support volume, and billing patterns.
- Pre-built operational dashboards covering ticket resolution, customer health, and revenue risk.
- Automated weekly digests delivered to ops leaders, summarizing key changes and recommended actions.
- No-code alert configuration so ops teams can set thresholds without engineering support.
- Seamless CRM integration with leading platforms, requiring minimal setup.

### Operational Impact

- Reduces manual reporting time by up to 70% through automated digests.
- Accelerates anomaly detection from days to minutes with real-time alerts.
- Improves cross-team alignment by standardizing operational metrics.
- Enables faster, data-informed decisions without adding headcount.

## Pricing and Packaging

Pulse Desk will launch with a transparent, usage-based pricing model designed for mid-market budgets.

- Base tier includes unlimited dashboards and up to 10 automated alerts.
- Growth tier adds unlimited alerts, advanced anomaly detection, and priority support.

## Timeline

- Week 1–2: Discovery and CRM integration setup
- Week 3–4: Pilot with selected ops teams
- Week 5–8: Iterate and prepare general availability

## Next Steps

- Confirm pilot cohort and CRM environment
- Align pricing with finance
- Schedule launch readiness review
`;

const draft = readFileSync(
  join(root, 'design/official-crews/qa-polished-brief-pack/draft-brief.md'),
  'utf8',
);
const checklist = readFileSync(
  join(root, 'design/official-crews/qa-polished-brief-pack/qa-checklist.md'),
  'utf8',
);
const qaPack = [
  '# QA-Polished Brief Pack',
  '',
  '> Pack includes the structured brief plus an observable QA checklist from a separate Quality Inspector step.',
  '',
  draft.trim(),
  '',
  '---',
  '',
  checklist.trim(),
].join('\n');

const proposalBytes = assembleMarkdownToDocx(
  manifestFromMarkdown(proposalMd, { title: 'Pulse Desk Launch Proposal', locale: 'en' }),
);
const qaBytes = assembleMarkdownToDocx(
  manifestFromMarkdown(qaPack, { title: 'QA-Polished Brief Pack', locale: 'en' }),
);

const proposalPath = join(root, 'design/official-crews/structured-pdf-studio/sample.docx');
const qaPath = join(root, 'design/official-crews/qa-polished-brief-pack/brief.docx');
writeFileSync(proposalPath, proposalBytes);
writeFileSync(qaPath, qaBytes);

const proposalHash = sha256(proposalBytes);
const qaHash = sha256(qaBytes);
console.log('proposal sample.docx', proposalHash);
console.log('qa brief.docx', qaHash);

const publicProposal = join(root, 'apps/web/public/crew-samples/proposal-sample.docx');
const publicQa = join(root, 'apps/web/public/crew-samples/qa-brief-sample.docx');
if (existsSync(dirname(publicProposal))) {
  writeFileSync(publicProposal, proposalBytes);
  writeFileSync(publicQa, qaBytes);
  console.log('updated public crew-samples copies');
}

function patchJson(path: string, mut: (j: any) => void) {
  if (!existsSync(path)) return;
  const j = JSON.parse(readFileSync(path, 'utf8'));
  mut(j);
  writeFileSync(path, JSON.stringify(j, null, 2) + '\n');
  console.log('patched', path);
}

patchJson(join(root, 'design/official-crews/structured-pdf-studio/manifest.json'), (j) => {
  if (j.artifact_hash) j.artifact_hash.sample_docx = proposalHash;
  if (j.preview_lineage) {
    j.preview_lineage.source_artifact_sha256 = proposalHash;
    j.preview_lineage.rendered_at = new Date().toISOString();
    j.preview_lineage.honesty_note_en =
      'Text extract from the exact downloadable DOCX (with styles.xml) — not a Word/LibreOffice page raster; download DOCX to view layout.';
  }
  if (Array.isArray(j.limitations)) {
    j.limitations = j.limitations.filter((x: string) => !/No native DOCX tables/i.test(x));
    if (!j.limitations.some((x: string) => /styles\.xml/i.test(x))) {
      j.limitations.push('DOCX includes word/styles.xml + numbering.xml (Heading styles resolve in Word/Google Docs)');
    }
  }
});

patchJson(join(root, 'design/official-crews/qa-polished-brief-pack/manifest.json'), (j) => {
  if (j.hashes) {
    j.hashes['brief.docx'] = qaHash;
    if (j.hashes['qa-brief-sample.docx']) j.hashes['qa-brief-sample.docx'] = qaHash;
  }
});

console.log('done');
