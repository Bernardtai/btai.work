import { readFileSync } from 'node:fs';
import { parse, printParseErrorCode, type ParseError } from 'jsonc-parser';
import { z } from 'zod';

export const TurboRawSchema = z
  .object({
    $schema: z.string().optional(),
    extends: z.array(z.string()).optional(),
    globalDependencies: z.array(z.string()).optional(),
    globalEnv: z.array(z.string()).optional(),
    globalPassThroughEnv: z.array(z.string()).optional(),
    ui: z.string().optional(),
    danger: z.record(z.unknown()).optional(),
    concurrency: z.union([z.string(), z.number()]).optional(),
    tasks: z.record(z.unknown()).optional(),
    pipeline: z.record(z.unknown()).optional()
  })
  .passthrough();

export type TurboRaw = z.infer<typeof TurboRawSchema>;
export type Surface = 'tasks' | 'pipeline';
export interface WarningEntry { code: string; detail: string | null }
export interface TaskSpec { name: string; raw: Record<string, unknown> }

export interface TurboSource {
  path: string;
  raw: TurboRaw;
  surface: Surface | null;
  tasks: TaskSpec[];
  keyOrder: string[];
  warnings: WarningEntry[];
}

// 只讀本機檔案；不連線、不登入。
export function readTurboFile(path: string): TurboSource {
  const text = readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
  const errors: ParseError[] = [];
  const json = parse(text, errors, { allowTrailingComma: true, disallowComments: false });
  const warnings: WarningEntry[] = errors.map((e) => ({
    code: 'parse_error',
    detail: printParseErrorCode(e.error) + '@' + e.offset
  }));
  const raw = TurboRawSchema.parse(json ?? {});
  const surface: Surface | null = raw.tasks ? 'tasks' : raw.pipeline ? 'pipeline' : null;
  const table = (raw.tasks ?? raw.pipeline ?? {}) as Record<string, Record<string, unknown>>;
  const keyOrder = Object.keys(table);
  const tasks: TaskSpec[] = keyOrder.map((name) => ({ name, raw: table[name] ?? {} }));
  return { path, raw, surface, tasks, keyOrder, warnings };
}

// 供語言偵測使用的資料文字：任務名稱、任務設定與來源路徑。
export function sourceText(source: TurboSource): string {
  return [
    source.path,
    source.surface ?? '',
    ...source.keyOrder,
    ...source.tasks.map((task) => JSON.stringify(task.raw))
  ].join('\n');
}
