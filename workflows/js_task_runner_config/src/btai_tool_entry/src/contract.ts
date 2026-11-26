import { z } from 'zod';
import type { TurboSource } from './reader';
import type { ResolvedGraph } from './graph';

const strArray = (value: unknown): string[] => (Array.isArray(value) ? value.map((v) => String(v)) : []);
const boolOr = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback);
const strOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);

export const TaskConfigSchema = z.object({
  task: z.string(),
  dependsOn: z.array(z.string()),
  externalDependencies: z.array(z.string()),
  outputs: z.array(z.string()),
  cache: z.boolean(),
  persistent: z.boolean(),
  interactive: z.boolean(),
  env: z.array(z.string()),
  passThroughEnv: z.array(z.string()),
  inputs: z.array(z.string()),
  outputLogs: z.string().nullable()
});

export const JsTaskRunnerConfigSchema = z.object({
  schema_version: z.literal('js_task_runner_config/v1'),
  source: z.object({
    path: z.string(),
    surface: z.string().nullable(),
    task_count: z.number().int().nonnegative()
  }),
  globals: z.object({
    schema: z.string().nullable(),
    extends: z.array(z.string()),
    globalDependencies: z.array(z.string()),
    globalEnv: z.array(z.string()),
    globalPassThroughEnv: z.array(z.string()),
    ui: z.string().nullable(),
    concurrency: z.union([z.string(), z.number()]).nullable(),
    dangerKeys: z.array(z.string())
  }),
  executionOrder: z.array(z.string()),
  tasks: z.array(TaskConfigSchema),
  warnings: z.array(z.object({ code: z.string(), detail: z.string().nullable() }))
});

export type JsTaskRunnerConfig = z.infer<typeof JsTaskRunnerConfigSchema>;

// 依 approach-direction 契約推導輸出欄位；所有值皆來自本次輸入。
export function deriveConfig(source: TurboSource, graph: ResolvedGraph): JsTaskRunnerConfig {
  const raw = source.raw as Record<string, unknown>;
  const danger = (raw.danger ?? {}) as Record<string, unknown>;

  const tasks = graph.nodes.map((node) => {
    const spec = source.tasks.find((task) => task.name === node.name)?.raw ?? {};
    return {
      task: node.name,
      dependsOn: node.dependsOn,
      externalDependencies: node.externalDependencies,
      outputs: strArray(spec.outputs),
      cache: boolOr(spec.cache, true),
      persistent: boolOr(spec.persistent, false),
      interactive: boolOr(spec.interactive, false),
      env: strArray(spec.env),
      passThroughEnv: strArray(spec.passThroughEnv),
      inputs: strArray(spec.inputs),
      outputLogs: strOrNull(spec.outputLogs)
    };
  });

  const concurrency = raw.concurrency;
  const config: JsTaskRunnerConfig = {
    schema_version: 'js_task_runner_config/v1',
    source: { path: source.path, surface: source.surface, task_count: tasks.length },
    globals: {
      schema: strOrNull(raw.$schema),
      extends: strArray(raw.extends),
      globalDependencies: strArray(raw.globalDependencies),
      globalEnv: strArray(raw.globalEnv),
      globalPassThroughEnv: strArray(raw.globalPassThroughEnv),
      ui: strOrNull(raw.ui),
      concurrency: typeof concurrency === 'string' || typeof concurrency === 'number' ? concurrency : null,
      dangerKeys: Object.keys(danger).sort()
    },
    executionOrder: graph.order,
    tasks,
    warnings: [...source.warnings, ...graph.warnings].map((w) => ({ code: w.code, detail: w.detail }))
  };

  return JsTaskRunnerConfigSchema.parse(config);
}
