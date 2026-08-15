/**
 * Combined Workers AI binding surface: inference + optional toMarkdown.
 */

import type { AiToMarkdownBinding } from '../attachments/to-markdown-adapter';
import type { WorkersAiRunBinding } from './text/workers-ai';

export type WorkersAiBinding = WorkersAiRunBinding & Partial<AiToMarkdownBinding>;
