import { optimize } from 'svgo';
import fs from 'node:fs';
import path from 'node:path';
import { Command } from 'commander';

type CliOptions = {
  output?: string;
  outputDir?: string;
  outputStem?: string;
};

function looksLikeSvg(text: string): boolean {
  const trimmed = text.trimStart();
  return trimmed.startsWith('<svg') || (trimmed.startsWith('<?xml') && /<svg[\s>]/.test(trimmed));
}

function resolveOutputPath(input: string, options: CliOptions): string {
  if (options.output) return path.resolve(options.output);
  const dir = options.outputDir ? path.resolve(options.outputDir) : path.dirname(path.resolve(input));
  const stem = options.outputStem ?? path.basename(input, path.extname(input));
  return path.join(dir, `${stem}.svg`);
}

async function main() {
  const program = new Command();

  program
    .name('svg-optimize')
    .description('Optimize one SVG with SVGO default preset, aligned with SVGOMG default behavior.')
    .argument('<input>', 'single local .svg path')
    .option('-o, --output <path>', 'output .svg path')
    .option('--output-dir <path>', 'output directory')
    .option('--output-stem <stem>', 'output file stem')
    .action(async (input: string, options: CliOptions) => {
      const absInput = path.resolve(input);

      if (path.extname(absInput).toLowerCase() !== '.svg') {
        throw new Error('Input must be a single .svg file.');
      }
      if (!fs.existsSync(absInput) || !fs.statSync(absInput).isFile()) {
        throw new Error('Input .svg file does not exist or is not a regular file.');
      }

      const svg = fs.readFileSync(absInput, 'utf8');
      if (!looksLikeSvg(svg)) {
        throw new Error('Input file is not a recognizable SVG.');
      }

      const result = optimize(svg, {
        path: absInput
      });

      const outPath = resolveOutputPath(absInput, options);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, result.data, 'utf8');
      process.stdout.write(`${outPath}\n`);
    });

  await program.parseAsync(process.argv);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
