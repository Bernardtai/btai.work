/**
 * Shared optional wiring for official pipeline text steps (Wave 3).
 * When textBindings / writerBindings / … are provided, use completeCatalogText;
 * otherwise keep legacy hardcoded Runware/OpenRouter paths for backward compat.
 */

import type { WorkersAiRunBinding } from './workers-ai';
import type { CatalogTextBinding } from './catalog-text';
import type { WorkersAiInferenceMode } from '../workers-ai-mode';

export type PipelineTextProviderOptions = {
  openRouterApiKey?: string;
  runwareApiKey?: string;
  fetchImpl?: typeof fetch;
  referer?: string;
  workersAi?: WorkersAiRunBinding;
  workersAiInferenceMode?: WorkersAiInferenceMode | string;
  /** Single-author pipelines (proposal / social / brand / illustrated). */
  textBindings?: CatalogTextBinding[];
  /** Multi-role pipelines. */
  writerBindings?: CatalogTextBinding[];
  researcherBindings?: CatalogTextBinding[];
  qiBindings?: CatalogTextBinding[];
};

export type { CatalogTextBinding };
