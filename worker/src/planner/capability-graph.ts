/**
 * Runtime-ready Worker/Tool modality graph for capability-aware Grill + skeleton lock.
 * Only workers that are active ∧ runtime_ready ∧ published ∧ ¬draft ∧ ¬hidden/internal,
 * with complete io_contract, appear as nodes. Config enums alone never create edges.
 */

import type { PlannerWorkerContext } from './types';
import { getRuntimeCapability } from '../skills/runtime-capabilities';
import { isPdfAssembler } from './deterministic-draft';

export type ModalityKind =
  | 'text'
  | 'image'
  | 'video'
  | 'document'
  | 'audio'
  | 'file'
  | 'unknown';

export type CapabilityNode = {
  worker_ref: string;
  role_title: string;
  modalities_in: ModalityKind[];
  modalities_out: ModalityKind[];
  input_mimes: string[];
  output_mimes: string[];
  is_document_assembler: boolean;
  is_image: boolean;
  is_video: boolean;
  is_text: boolean;
};

export type CapabilityEdge = {
  from_mime: string;
  to_mime: string;
  worker_ref: string;
  role_title: string;
};

export type CapabilityGraph = {
  nodes: CapabilityNode[];
  edges: CapabilityEdge[];
};

function mimeToModality(mime: string): ModalityKind {
  if (mime.startsWith('text/')) return 'text';
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime === 'application/pdf') return 'document';
  if (
    mime ===
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'document';
  }
  if (mime === 'application/json') return 'file';
  return 'unknown';
}

function modalitiesFrom(mimes: string[], fallback?: string[]): ModalityKind[] {
  const fromMimes = [...new Set(mimes.map(mimeToModality).filter((m) => m !== 'unknown'))];
  if (fromMimes.length) return fromMimes;
  return (fallback ?? []).map((m) => {
    if (m === 'document' || m === 'image' || m === 'video' || m === 'text' || m === 'audio') {
      return m;
    }
    return 'unknown' as ModalityKind;
  }).filter((m) => m !== 'unknown');
}

/**
 * Build graph from planner allowlist (already filtered to runtime_ready published).
 * Document assembler only exposes edges for runtime-supported output MIMEs.
 */
export function buildCapabilityGraph(workers: PlannerWorkerContext[]): CapabilityGraph {
  const nodes: CapabilityNode[] = [];
  const edges: CapabilityEdge[] = [];

  for (const w of workers) {
    const input_mimes = w.io_contract?.input_mimes ?? [];
    const output_mimes = [...(w.io_contract?.output_mimes ?? [])];

    // Honesty gate: document assembler cannot claim DOCX / embed until runtime registry says so.
    if (isPdfAssembler(w)) {
      const cap = getRuntimeCapability('skill.document.assemble');
      const allowed = new Set(cap?.supported_output_mimes ?? ['application/pdf']);
      for (let i = output_mimes.length - 1; i >= 0; i -= 1) {
        if (!allowed.has(output_mimes[i]!)) output_mimes.splice(i, 1);
      }
      if (!output_mimes.includes('application/pdf') && allowed.has('application/pdf')) {
        output_mimes.push('application/pdf');
      }
    }

    if (!input_mimes.length || !output_mimes.length) {
      // Missing io_contract → validation error for graph inclusion; skip.
      continue;
    }

    const modalities_in = modalitiesFrom(input_mimes, w.input_modalities);
    const modalities_out = modalitiesFrom(output_mimes, w.output_modalities);
    const node: CapabilityNode = {
      worker_ref: w.worker_ref,
      role_title: w.role_title,
      modalities_in,
      modalities_out,
      input_mimes,
      output_mimes,
      is_document_assembler: isPdfAssembler(w),
      is_image: modalities_out.includes('image'),
      is_video: modalities_out.includes('video'),
      is_text: modalities_out.includes('text') && !modalities_out.includes('document'),
    };
    nodes.push(node);

    for (const from of input_mimes) {
      for (const to of output_mimes) {
        edges.push({
          from_mime: from,
          to_mime: to,
          worker_ref: w.worker_ref,
          role_title: w.role_title,
        });
      }
    }
  }

  return { nodes, edges };
}

export function graphSupportsMime(graph: CapabilityGraph, mime: string): boolean {
  return graph.edges.some((e) => e.to_mime === mime);
}

export function graphHasIllustratedDocument(graph: CapabilityGraph): boolean {
  // Ready only when assembler accepts image inputs AND outputs document.
  return graph.nodes.some(
    (n) =>
      n.is_document_assembler &&
      n.input_mimes.some((m) => m.startsWith('image/')) &&
      n.output_mimes.some((m) => m === 'application/pdf' || m.includes('wordprocessingml')),
  );
}

export function deliverableOptionsFromGraph(graph: CapabilityGraph): Array<{ id: string; label: string }> {
  const opts: Array<{ id: string; label: string }> = [];
  if (graphSupportsMime(graph, 'application/pdf')) {
    opts.push({ id: 'pdf', label: 'PDF 文件' });
  }
  if (
    graphSupportsMime(
      graph,
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    )
  ) {
    opts.push({ id: 'docx', label: 'DOCX 文件' });
  }
  if (graph.nodes.some((n) => n.is_image)) {
    opts.push({ id: 'image', label: '靜幀圖／壁紙' });
  }
  if (graph.nodes.some((n) => n.is_video)) {
    opts.push({ id: 'video', label: '短影片' });
  }
  if (graph.nodes.some((n) => n.is_text) && !opts.some((o) => o.id === 'markdown')) {
    opts.push({ id: 'markdown', label: 'Markdown 純文字' });
  }
  return opts;
}
