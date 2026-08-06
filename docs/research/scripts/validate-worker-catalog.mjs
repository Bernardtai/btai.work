#!/usr/bin/env node
/**
 * Validate plan/worker-catalog.json for critical + soft empty fields.
 * Exit 1 if any non-deferred / non-local_tool worker is missing required data.
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const catalog = JSON.parse(readFileSync(resolve(root, 'plan/worker-catalog.json'), 'utf8'));

const issues = [];
const soft = [];

function isLocalTool(worker, route) {
  return (
    worker.worker_kind === 'local_tool' ||
    route?.kind === 'local_tool' ||
    route?.abilities?.local === true ||
    worker.model_route === 'tool.local' ||
    String(worker.model_route || '').startsWith('tool.') ||
    worker.model_route === 'lm.utility-local'
  );
}

function isDeferred(worker, route) {
  return (
    route?.deferred ||
    route?.abilities?.unbound ||
    isLocalTool(worker, route)
  );
}

for (const w of catalog.workers) {
  const route = catalog.model_routes?.[w.model_route];
  const deferred = isDeferred(w, route);
  const localTool = isLocalTool(w, route);
  const bindings = w.bindings?.length ? w.bindings : route?.bindings || [];
  const binding = bindings[0];
  const hasCost =
    bindings.some(
      (b) =>
        b.cost_basis_usd != null ||
        b.cost_basis_usd_per_m_prompt != null ||
        b.cost_basis_usd_per_unit != null ||
        b.cost_basis_provisional === true,
    ) || deferred;

  const miss = [];
  if (!w.person_names?.en || !w.person_names?.['zh-TW'] || !w.person_names?.['zh-CN']) {
    miss.push('person_names');
  }
  if (!w.display_name && !w.role_title) miss.push('title');
  if (localTool) {
    if (!(w.model_display_name || route?.display_name || route?.display_name_zh)) {
      miss.push('model_display');
    }
    if (w.logical_model_id != null && w.logical_model_id !== '') {
      miss.push('utility_should_not_have_logical_model_id');
    }
    if (bindings.length > 0) miss.push('utility_should_have_empty_bindings');
  } else if (!(w.model_display_name || route?.display_name || w.logical_model_id)) {
    miss.push('model_display');
  }
  if (!w.input_modalities?.length || !w.output_modalities?.length) miss.push('modalities');
  if (!w.rate_card_ids?.length) miss.push('rate_card_ids');
  for (const id of w.rate_card_ids || []) {
    if (!catalog.rate_cards?.[id]) miss.push(`unknown_rate_card:${id}`);
  }
  if (!deferred) {
    if (!binding?.provider || !binding?.provider_model_id) miss.push('binding');
    if (!hasCost) miss.push('cost_basis');
  }

  const softMiss = [];
  if (!w.description) softMiss.push('description');
  if (!w.base_prompt) softMiss.push('base_prompt');
  if (/You are\s+/i.test(w.base_prompt || '')) softMiss.push('base_prompt_roleplay');
  if (!w.search_tags?.length) softMiss.push('search_tags');
  if (!w.specialties?.length) softMiss.push('specialties');
  if (!w.model_route) softMiss.push('model_route');

  if (w.status !== 'disabled' && miss.length) {
    issues.push({ id: w.id, status: w.status, deferred: !!deferred, localTool, miss });
  }
  if (w.status !== 'disabled' && softMiss.length) {
    soft.push({ id: w.id, deferred: !!deferred, softMiss });
  }
}

// Dual-provider sanity: listed dual routes must have ≥2 distinct providers
const dualExpected = catalog.pricing_research?.dual_provider_routes || [];
const dualIssues = [];
for (const routeId of dualExpected) {
  const route = catalog.model_routes?.[routeId];
  if (!route) {
    dualIssues.push(`${routeId}: missing`);
    continue;
  }
  const providers = new Set((route.bindings || []).map((b) => b.provider));
  if (providers.size < 2) {
    dualIssues.push(`${routeId}: providers=${[...providers].join(',') || 'none'}`);
  }
}

// Fake utility-local AI model must be gone
if (catalog.model_routes?.['lm.utility-local']) {
  dualIssues.push('lm.utility-local still present — should be tool.local');
}
const requiredToolRoutes = [
  'tool.document_assembler',
  'tool.image_converter',
  'tool.video_processor',
];
for (const routeId of requiredToolRoutes) {
  if (!catalog.model_routes?.[routeId]) {
    dualIssues.push(`${routeId} missing`);
  } else if (catalog.model_routes[routeId].logical_model_id != null) {
    dualIssues.push(`${routeId} still has logical_model_id`);
  } else if (catalog.model_routes[routeId].kind !== 'local_tool') {
    dualIssues.push(`${routeId} kind must be local_tool`);
  }
}
const requiredToolWorkers = [
  'document_assembler.utility.local',
  'image_converter.utility.local',
  'video_processor.utility.local',
];
const workerIdSet = new Set((catalog.workers || []).map((w) => w.id));
for (const id of requiredToolWorkers) {
  if (!workerIdSet.has(id)) dualIssues.push(`missing local_tool worker: ${id}`);
}
for (const retired of [
  'format_converter.utility.utility-local',
  'document_compiler.utility.utility-local',
  'video_editor.utility.utility-local',
]) {
  if (workerIdSet.has(retired)) dualIssues.push(`retired worker still present: ${retired}`);
}

// Rate card formula sanity: token cards should be 2dp numbers from formula notes
const rateWarnings = [];
for (const [id, card] of Object.entries(catalog.rate_cards || {})) {
  if (card.basis === 'max_provider_cost_x2' && card.unit === 'token') {
    const n = Number(card.credits_per_unit_block);
    if (!Number.isFinite(n)) rateWarnings.push(`${id}: non-numeric credits`);
    else if (Math.round(n * 100) / 100 !== n) {
      rateWarnings.push(`${id}: credits not 2dp (${n})`);
    }
  }
}

console.log(
  JSON.stringify(
    {
      catalog_version: catalog.catalog_version,
      workers: catalog.workers.length,
      critical_issues: issues.length,
      soft_issues: soft.length,
      rate_warnings: rateWarnings.length,
      dual_issues: dualIssues.length,
      issues,
      soft,
      rateWarnings,
      dualIssues,
      deferred_ok: [
        'tool.document_assembler / tool.image_converter / tool.video_processor (+ P1/P2 tools; local_tool)',
      ],
    },
    null,
    2,
  ),
);

if (issues.length || soft.length || rateWarnings.length || dualIssues.length) process.exit(1);
