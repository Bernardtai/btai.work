import { Command } from 'commander';
import { NodeIO } from '@gltf-transform/core';
import fs from 'fs-extra';
import path from 'path';

type View = 'nodes' | 'meshes' | 'materials' | 'animations';
const VIEWS: View[] = ['nodes', 'meshes', 'materials', 'animations'];

function requireView(value: string): View {
  if (!VIEWS.includes(value as View)) {
    throw new Error('Unsupported view: ' + value);
  }
  return value as View;
}

async function main() {
  const program = new Command();
  program
    .requiredOption('--input <path>', 'single glTF JSON text file')
    .requiredOption('--view <view>', 'nodes|meshes|materials|animations')
    .option('--output <path>', 'result.json path')
    .option('--output-dir <dir>', 'output directory')
    .option('--language <lang>', 'user language override');
  program.parse(process.argv);
  const opts = program.opts();
  const view = requireView(opts.view);
  const inputPath = path.resolve(opts.input);
  const raw = await fs.readFile(inputPath, 'utf8');
  const io = new NodeIO();
  const doc = await io.readJSON({ json: JSON.parse(raw), resources: {} });
  const root = doc.getRoot();
  let names: string[] = [];
  if (view === 'nodes') names = root.listNodes().map((x) => x.getName() || '');
  if (view === 'meshes') names = root.listMeshes().map((x) => x.getName() || '');
  if (view === 'materials') names = root.listMaterials().map((x) => x.getName() || '');
  if (view === 'animations') names = root.listAnimations().map((x) => x.getName() || '');
  const result = {
    input: inputPath,
    view,
    count: names.length,
    names,
    language: opts.language || 'und',
    warnings: [] as string[],
  };
  const outPath = opts.output
    ? path.resolve(opts.output)
    : path.join(opts.outputDir ? path.resolve(opts.outputDir) : path.dirname(inputPath), 'result.json');
  await fs.ensureDir(path.dirname(outPath));
  await fs.writeJson(outPath, result, { spaces: 2 });
  const mdPath = outPath.endsWith('.json') ? outPath.slice(0, -5) + '.md' : outPath + '.md';
  const nl = String.fromCharCode(10);
  const md = [
    '# glTF root view: ' + view,
    '',
    '- input: ' + inputPath,
    '- count: ' + result.count,
    '',
    ...names.map((n) => '- ' + n),
    '',
  ].join(nl);
  await fs.writeFile(mdPath, md, 'utf8');
  console.log('Wrote ' + outPath + ' and ' + mdPath);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
