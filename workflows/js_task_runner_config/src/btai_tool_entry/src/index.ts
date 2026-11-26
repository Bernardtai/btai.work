import { resolve } from 'node:path';
import process from 'node:process';
import { readTurboFile, sourceText } from './reader';
import { resolveGraph } from './graph';
import { deriveConfig } from './contract';
import { emitArtifacts } from './emit';

// 固定變換：本機讀 turbo.json，推導欄位，輸出 json + md 報告。不連線、不登入、不替 Agent 決策。
export function run(inputPath: string, outDir: string, languageHint?: string) {
  const source = readTurboFile(inputPath);
  const graph = resolveGraph(source);
  const config = deriveConfig(source, graph);
  return emitArtifacts({ config, dataText: sourceText(source), outDir, languageHint });
}

function main(): void {
  const args = process.argv.slice(2);
  const input = args.find((arg) => !arg.startsWith('--'));
  if (!input) {
    process.stderr.write('usage: tsx src/index.ts <turbo.json> [--out <dir>] [--lang <bcp47>]\n');
    process.exit(2);
  }
  const outIdx = args.indexOf('--out');
  const langIdx = args.indexOf('--lang');
  const outDir = outIdx > -1 ? resolve(args[outIdx + 1]) : resolve(process.cwd(), 'out');
  const languageHint = langIdx > -1 ? args[langIdx + 1] : process.env.BTAI_LANG;
  const result = run(resolve(input), outDir, languageHint);
  process.stdout.write(result.jsonPath + '\n' + result.reportPath + '\n');
}

if (process.argv[1] && /index\.(ts|js)$/.test(process.argv[1])) main();
