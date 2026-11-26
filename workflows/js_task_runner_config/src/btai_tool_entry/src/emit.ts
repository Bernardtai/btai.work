import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import stringify from 'json-stable-stringify';
import type { JsTaskRunnerConfig } from './contract';
import { resolveLanguageChain, t, type LangChain } from './lang';

export interface EmitInput {
  config: JsTaskRunnerConfig;
  dataText: string;
  outDir: string;
  languageHint?: string;
}

const cell = (value: string[] | string | number | boolean | null): string => {
  const text = Array.isArray(value)
    ? (value.length ? value.join(', ') : '-')
    : String(value);
  return text.split('|').join('\\|');
};

// 報告標題、欄位說明與警示文字皆依語言鏈結輸出，不寫死單一語言。
export function buildReport(config: JsTaskRunnerConfig, chain: LangChain): string {
  const lines: string[] = [];
  lines.push('# ' + t('title', chain));
  lines.push('');
  lines.push('- ' + t('source', chain) + ': ' + config.source.path);
  lines.push('- ' + t('surface', chain) + ': ' + (config.source.surface ?? t('none', chain)));
  lines.push('- ' + t('task_count', chain) + ': ' + String(config.source.task_count));
  lines.push('- ' + t('language', chain) + ': ' + chain.join(' > '));
  lines.push('');

  lines.push('## ' + t('globals', chain));
  lines.push('');
  lines.push('| ' + t('field', chain) + ' | ' + t('value', chain) + ' |');
  lines.push('| --- | --- |');
  for (const key of Object.keys(config.globals)) {
    const value = (config.globals as Record<string, unknown>)[key];
    lines.push('| ' + key + ' | ' + cell(value as string[] | string | number | boolean | null) + ' |');
  }
  lines.push('');

  lines.push('## ' + t('tasks', chain));
  lines.push('');
  lines.push(['| ' + t('task', chain), t('depends_on', chain), t('outputs', chain), t('cache', chain), t('persistent', chain), t('env', chain) + ' |'].join(' | '));
  lines.push('| --- | --- | --- | --- | --- | --- |');
  for (const task of config.tasks) {
    lines.push([
      '| ' + task.task,
      cell(task.dependsOn),
      cell(task.outputs),
      cell(task.cache),
      cell(task.persistent),
      cell(task.env) + ' |'
    ].join(' | '));
  }
  lines.push('');

  lines.push('## ' + t('execution_order', chain));
  lines.push('');
  config.executionOrder.forEach((name, index) => lines.push(String(index + 1) + '. ' + name));
  lines.push('');

  if (config.warnings.length > 0) {
    lines.push('## ' + t('warnings', chain));
    lines.push('');
    for (const warning of config.warnings) {
      lines.push('- ' + t(warning.code, chain) + (warning.detail ? ': ' + warning.detail : ''));
    }
    lines.push('');
  }

  return lines.join('\n') + '\n';
}

export function emitArtifacts(input: EmitInput): {
  jsonPath: string;
  reportPath: string;
  json: string;
  report: string;
  chain: LangChain;
} {
  const chain = resolveLanguageChain(input.dataText, input.languageHint);
  const json = stringify(input.config, { space: 2 }) + '\n';
  const report = buildReport(input.config, chain);
  const jsonPath = join(input.outDir, 'js_task_runner_config.json');
  const reportPath = join(input.outDir, 'report.md');
  if (!process.env.BTAI_DRY_RUN) {
    mkdirSync(input.outDir, { recursive: true });
    writeFileSync(jsonPath, json, 'utf8');
    writeFileSync(reportPath, report, 'utf8');
  }
  return { jsonPath, reportPath, json, report, chain };
}
