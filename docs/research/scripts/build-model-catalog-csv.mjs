#!/usr/bin/env node
/**
 * @deprecated Use refresh-model-catalog.mjs — CSV is canonical.
 *
 * Legacy script parsed markdown tables. The catalog is now generated directly
 * from OpenRouter + Runware APIs:
 *
 *   source .env
 *   node docs/research/scripts/refresh-model-catalog.mjs
 *
 * Curated picks: docs/research/scripts/catalog-curated-picks.json
 * Output: docs/research/ai-model-catalog-openrouter-runware.csv
 */
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const script = join(dirname(fileURLToPath(import.meta.url)), "refresh-model-catalog.mjs");
const result = spawnSync(process.execPath, [script], { stdio: "inherit", env: process.env });
process.exit(result.status ?? 1);
