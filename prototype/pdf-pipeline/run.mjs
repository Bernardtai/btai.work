#!/usr/bin/env node
/**
 * PROTOTYPE — PDF 3-step pipeline (single sample)
 *
 * Usage:
 *   node prototype/pdf-pipeline/run.mjs                    # default: A1-long
 *   node prototype/pdf-pipeline/run.mjs --sample=short-2p  # 2-page, 3 images
 *   node prototype/pdf-pipeline/run.mjs --sample=short-md  # preserve mode, short MD
 *   node prototype/pdf-pipeline/run.mjs --sample=long-md    # preserve mode, long MD
 *   node prototype/pdf-pipeline/run.mjs --input=samples/sample-short.md --mode=preserve
 *   node prototype/pdf-pipeline/run.mjs --dry-run
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from '../shared/load-env.mjs';
import { chatCompletion, downloadToFile, generateImage } from '../shared/siliconflow.mjs';
import {
  WRITER_PROMPT,
  WRITER_PROMPT_SHORT,
  WRITER_PROMPT_STRUCTURE_ONLY,
  GRAPHIC_PROMPT_PREFIX,
  CONTENT_ILLUS_PROMPT_PREFIX,
  COVER_PROMPT_PREFIX,
} from './prompts.mjs';
import { parseOutline, validateOutline, validateOutlineShort } from './parse-outline.mjs';
import {
  parseMarkdown,
  computeIllustrationCount,
  distributeIllustrations,
  toOutlineMarkdown,
  verifyContentPreserved,
  validateOutlinePreserve,
} from './parse-md.mjs';
import { renderDocument, FORMAT_UTILITY } from './format-server.mjs';
import { validatePdfFile } from './validate-pdf.mjs';

loadEnv();

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const OUT_DIR = resolve(__dirname, 'output');
const SAMPLES_DIR = resolve(__dirname, 'samples');

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const inputArg = args.find((a) => a.startsWith('--input='))?.split('=')[1];
const modeArg = args.find((a) => a.startsWith('--mode='))?.split('=')[1];
const sampleId =
  args.find((a) => a.startsWith('--only='))?.split('=')[1] ||
  args.find((a) => a.startsWith('--sample='))?.split('=')[1] ||
  (inputArg ? basename(inputArg, '.md').replace(/\./g, '-') : null) ||
  'A1-long';

const cliImages = Number(args.find((a) => a.startsWith('--images='))?.split('=')[1]);
const cliPages = Number(args.find((a) => a.startsWith('--pages='))?.split('=')[1]);

const TEXT_MODEL =
  process.env.SILICONFLOW_MODEL_TEXT_TO_TEXT || 'deepseek-ai/DeepSeek-V4-Flash';

const CREDITS_PER_IMAGE = 15_000;

const SAMPLES = {
  'short-md': { label: '短版 MD（晨間儀式）', file: 'sample-short.md', type: 'markdown' },
  'long-md': { label: '長版 MD（居家植物）', file: 'sample-long.md', type: 'markdown' },
  'short-2p': { label: '短版 2 頁（城市單車通勤）', file: 'sample-short-2p.txt', type: 'text' },
  'B1-long': { label: '樣本 B 長文（居家植物）', file: 'sample-b1-long.txt', type: 'text' },
  'A1-long': { label: '樣本 A 長文（繁中）', file: 'sample-a-long.txt', type: 'text' },
  A1: { label: '樣本 A（繁中）', file: 'sample-a.txt', type: 'text' },
};

const MODES = {
  preserve: {
    mode: 'preserve',
    writerPrompt: WRITER_PROMPT_STRUCTURE_ONLY,
    writerMaxTokens: 4096,
    validateOutline: validateOutlinePreserve,
    skipWriter: true,
    perSectionImages: false,
    dynamicIllustrations: true,
    expectedPages: null,
  },
  'short-2p': {
    mode: 'short-2p',
    writerPrompt: WRITER_PROMPT_SHORT,
    writerMaxTokens: 512,
    validateOutline: validateOutlineShort,
    imageCount: 3,
    contentIllusCount: 2,
    expectedPages: 2,
    perSectionImages: false,
  },
  long: {
    mode: 'long',
    writerPrompt: WRITER_PROMPT,
    writerMaxTokens: 4096,
    validateOutline,
    imageCount: null,
    contentIllusCount: null,
    expectedPages: null,
    perSectionImages: true,
  },
};

function resolveMode(id, explicitMode) {
  if (explicitMode === 'preserve' || id === 'short-md' || id === 'long-md') {
    return MODES.preserve;
  }
  if (id === 'short-2p' || cliPages === 2 || cliImages === 3) {
    return { ...MODES['short-2p'], imageCount: cliImages || 3, expectedPages: cliPages || 2 };
  }
  return MODES.long;
}

const NO_TEXT_SUFFIX =
  '\n\nREMINDER: pure conceptual illustration only on creamy white #FAF8F5 background — absolutely no text, labels, letters, brand names, logos, or watermarks.';

function log(...parts) {
  console.log('[pdf-pipeline]', ...parts);
}

function estimateCredits({ writerTokens, imageCount }) {
  const total = writerTokens?.total ?? writerTokens?.total_tokens ?? 0;
  const writerCredits = total ? Math.ceil(total / 100) : 0;
  const imageCredits = imageCount * CREDITS_PER_IMAGE;
  return { writerCredits, imageCredits, totalCredits: writerCredits + imageCredits };
}

function hasMarkdownStructure(input) {
  return /^#+\s/m.test(input);
}

async function stepStructureEnhancer(input, runDir, modeConfig, { inputPath, sourceText }) {
  if (modeConfig.skipWriter || (inputPath?.endsWith('.md') && hasMarkdownStructure(input))) {
    const parsed = parseMarkdown(input);
    const outline = toOutlineMarkdown(parsed);
    writeFileSync(join(runDir, 'outline.md'), outline);
    const contentCheck = verifyContentPreserved(sourceText ?? input, parsed);
    return {
      content: outline,
      parsed,
      usage: null,
      model: null,
      preserveContent: true,
      contentCheck,
      structureSource: 'parse-md',
    };
  }

  if (dryRun) {
    const parsed = parseMarkdown(input);
    const outline = toOutlineMarkdown(parsed);
    writeFileSync(join(runDir, 'outline.md'), outline);
    return {
      content: outline,
      parsed,
      usage: null,
      model: TEXT_MODEL,
      preserveContent: true,
      contentCheck: verifyContentPreserved(sourceText ?? input, parsed),
      structureSource: 'dry-run',
    };
  }

  const result = await chatCompletion({
    model: TEXT_MODEL,
    messages: [
      { role: 'system', content: modeConfig.writerPrompt },
      { role: 'user', content: input },
    ],
    maxTokens: modeConfig.writerMaxTokens,
    returnMeta: true,
  });
  writeFileSync(join(runDir, 'outline.md'), result.content);
  const parsed = parseMarkdown(result.content);
  const contentCheck = verifyContentPreserved(sourceText ?? input, parsed);
  return {
    ...result,
    parsed,
    preserveContent: true,
    contentCheck,
    structureSource: 'llm-structure-enhancer',
  };
}

async function stepWriter(input, runDir, modeConfig, opts = {}) {
  if (modeConfig.mode === 'preserve') {
    return stepStructureEnhancer(input, runDir, modeConfig, opts);
  }

  if (dryRun) {
    const mock =
      sampleId === 'short-2p'
        ? `# 城市單車通勤入門\n\n兩輪穿梭街巷，讓通勤變成每日的小冒險。\n\n## 選對通勤車\n\n車架尺寸要合身上限，變速系統以實用為先。擋泥板與前後車燈是雨天與夜間的必備配件，別為了輕量化犧牲安全。\n\n## 出門前五秒鐘\n\n捏煞車確認制動力，目測胎壓是否飽滿。反光背帶與後燈開啟後再上路，養成肌肉記憶比臨時檢查更可靠。`
        : `# 居家植物照護入門\n\n在有限空間裡與綠意共處，讓植物成為日常節奏的溫柔錨點。\n\n## 依採光選對植物\n\n公寓常見的採光可分為明亮直射、明亮散射與低光三種。選錯位置是新手最常見的挫折來源。觀察窗戶朝向與遮簾材質，比只看植物標籤上的「耐陰」二字更可靠。\n\n多肉與仙人掌適合南向窗台；蔓綠絨、虎尾蘭能適應間接光；蕨類則需要穩定濕度與柔和光線。先確認環境，再挑品種，成功率會高很多。\n\n## 澆水的黃金法則\n\n澆水過多是室內植物死亡的主因。手指插入土表下兩公分，乾了再澆，濕了則等。盆底積水必須倒掉，否則根系會缺氧腐爛。\n\n不同季節澆水頻率會變：夏天蒸發快，冬天生長慢。同一盆植物在暖氣房與通風陽台的需水量也可能差一倍。養成「摸土再澆」的習慣，比固定每週一次更科學。`;
    writeFileSync(join(runDir, 'outline.md'), mock);
    return { content: mock, usage: null, model: TEXT_MODEL };
  }
  const result = await chatCompletion({
    model: TEXT_MODEL,
    messages: [
      { role: 'system', content: modeConfig.writerPrompt },
      { role: 'user', content: input },
    ],
    maxTokens: modeConfig.writerMaxTokens,
    returnMeta: true,
  });
  writeFileSync(join(runDir, 'outline.md'), result.content);
  return result;
}

async function stepGraphic(promptPrefix, subject, dest, promptFile, { imageSize = '1024x576' } = {}) {
  if (dryRun) return { path: null, ok: false, dryRun: true };
  const prompt = promptPrefix + subject.slice(0, 800) + NO_TEXT_SUFFIX;
  writeFileSync(promptFile, prompt);
  const url = await generateImage({ prompt, imageSize });
  await downloadToFile(url, dest);
  return { path: dest, ok: existsSync(dest) && readFileSync(dest).length > 1000, prompt };
}

async function main() {
  const modeConfig = resolveMode(sampleId, modeArg);
  const inputPath = inputArg
    ? resolve(__dirname, inputArg)
    : SAMPLES[sampleId]
      ? join(SAMPLES_DIR, SAMPLES[sampleId].file)
      : null;

  if (!inputPath || !existsSync(inputPath)) {
    throw new Error(
      `Input not found. Use --sample=${Object.keys(SAMPLES).join('|')} or --input=samples/xxx.md`,
    );
  }

  const sample = SAMPLES[sampleId] || {
    label: basename(inputPath),
    file: basename(inputPath),
    type: inputPath.endsWith('.md') ? 'markdown' : 'text',
  };

  const runDir = join(OUT_DIR, sampleId);
  mkdirSync(runDir, { recursive: true });
  const sourceText = readFileSync(inputPath, 'utf8');
  const input = sourceText;

  log(`Single-sample run: ${sampleId} — ${sample.label} [mode=${modeConfig.mode}]`);

  const result = {
    sampleId,
    label: sample.label,
    mode: modeConfig.mode,
    inputPath,
    utility: FORMAT_UTILITY,
    seamNote: 'PROTOTYPE: production → server format_converter crew; local pdfkit is adapter-only',
    step1Ok: false,
    step2Ok: false,
    step3Ok: false,
    sectionCount: 0,
    totalImages: 0,
    illustrationCount: null,
    imageGenerateCalls: 0,
    imagesOk: 0,
    coverImageOk: false,
    pdfPath: null,
    pageCount: null,
    pdfValidation: null,
    writerTokens: null,
    writerModel: null,
    creditsEstimate: null,
    preserveContent: modeConfig.mode === 'preserve',
    contentCheck: null,
    structureSource: null,
    error: null,
    outlineIssues: [],
  };

  try {
    const writerResult = await stepWriter(input, runDir, modeConfig, { inputPath, sourceText });
    result.writerTokens = writerResult.usage;
    result.writerModel = writerResult.model;
    result.structureSource = writerResult.structureSource ?? (modeConfig.mode === 'preserve' ? 'parse-md' : 'llm-writer');
    result.contentCheck = writerResult.contentCheck ?? null;

    const parsed = writerResult.parsed ?? parseOutline(writerResult.content);
    const validation = modeConfig.validateOutline(parsed);
    result.sectionCount = parsed.sections.length;
    result.step1Ok = validation.ok && (result.contentCheck?.ok ?? true);
    result.outlineIssues = validation.issues;
    writeFileSync(join(runDir, 'parsed.json'), JSON.stringify(parsed, null, 2));

    let illusConfig = null;
    let illustrationPlacements = [];
    if (modeConfig.dynamicIllustrations) {
      illusConfig = computeIllustrationCount(parsed);
      result.illustrationCount = illusConfig;
      illustrationPlacements = distributeIllustrations(
        parsed.sections.length,
        illusConfig.contentIllusCount,
      );
      log(
        `Illustration formula: ${illusConfig.totalImages} total (cover + ${illusConfig.contentIllusCount} body), placements=${illustrationPlacements.join(',')}`,
      );
    }

    log('Step 2a: cover illustration');
    const coverResult = await stepGraphic(
      COVER_PROMPT_PREFIX,
      `${parsed.title}. ${parsed.subtitle || parsed.title}`,
      join(runDir, 'cover.png'),
      join(runDir, 'cover-prompt.txt'),
      { imageSize: '1024x576' },
    );
    result.coverImageOk = coverResult.ok;
    result.imageGenerateCalls = dryRun ? 0 : 1;

    const imageResults = [];
    if (modeConfig.perSectionImages) {
      for (let i = 0; i < parsed.sections.length; i++) {
        log(`Step 2b: section illustration ${i + 1}/${parsed.sections.length}`);
        imageResults.push(
          await stepGraphic(
            GRAPHIC_PROMPT_PREFIX,
            parsed.sections[i].text,
            join(runDir, `section-${i + 1}.png`),
            join(runDir, `section-${i + 1}-prompt.txt`),
          ),
        );
        if (!dryRun) result.imageGenerateCalls++;
        if (imageResults.at(-1).ok) result.imagesOk++;
      }
      result.step2Ok =
        result.coverImageOk &&
        parsed.sections.length > 0 &&
        result.imagesOk / parsed.sections.length >= 0.7;
    } else {
      const illusCount =
        illusConfig?.contentIllusCount ?? modeConfig.contentIllusCount ?? 2;
      for (let i = 0; i < illusCount; i++) {
        const sectionIdx = illustrationPlacements[i] ?? i;
        const section = parsed.sections[sectionIdx] || parsed.sections.at(-1);
        const theme = section
          ? `${section.heading || parsed.title}: ${section.text.slice(0, 200)}`
          : parsed.title;
        log(`Step 2b: content illustration ${i + 1}/${illusCount}`);
        imageResults.push(
          await stepGraphic(
            CONTENT_ILLUS_PROMPT_PREFIX,
            theme,
            join(runDir, `illus-${i + 1}.png`),
            join(runDir, `illus-${i + 1}-prompt.txt`),
          ),
        );
        if (!dryRun) result.imageGenerateCalls++;
        if (imageResults.at(-1).ok) result.imagesOk++;
      }
      result.totalImages = 1 + illusCount;
      const minOk = modeConfig.mode === 'preserve' ? Math.max(1, Math.ceil(illusCount * 0.5)) : illusCount;
      result.step2Ok = result.coverImageOk && result.imagesOk >= minOk;
    }

    if (modeConfig.perSectionImages) {
      result.totalImages = 1 + parsed.sections.length;
    }

    log(`Step 3: render via ${FORMAT_UTILITY} (${modeConfig.mode})`);
    const pdfPath = join(runDir, 'output.pdf');
    const renderResult = await renderDocument({
      format: 'pdf',
      mode: modeConfig.mode,
      title: parsed.title,
      subtitle: parsed.subtitle,
      sections: parsed.sections,
      coverImagePath: coverResult.path,
      imagePaths: modeConfig.perSectionImages ? imageResults.map((r) => r.path).filter(Boolean) : undefined,
      contentImagePaths: modeConfig.perSectionImages
        ? undefined
        : imageResults.map((r) => r.path).filter(Boolean),
      illustrationPlacements: modeConfig.dynamicIllustrations ? illustrationPlacements : undefined,
      destPath: pdfPath,
    });
    result.pdfPath = pdfPath;
    result.fontSource = renderResult.fontSource;
    result.fontPath = renderResult.path;
    result.pageCount = renderResult.pageCount;
    result.formatRender = {
      utility: renderResult.utility,
      implementation: renderResult.implementation,
      seamNote: renderResult.seamNote,
    };
    result.coverImagePath = coverResult.path;
    result.contentImages = modeConfig.perSectionImages
      ? undefined
      : imageResults.map((r, i) => ({ index: i + 1, path: r.path, ok: r.ok }));
    result.sectionImages = modeConfig.perSectionImages
      ? parsed.sections.map((section, i) => ({
          index: i + 1,
          heading: section.heading,
          path: imageResults[i]?.path ?? null,
          ok: imageResults[i]?.ok ?? false,
        }))
      : undefined;

    const minPages = modeConfig.expectedPages ?? 1 + parsed.sections.length;
    const pdfValidation = validatePdfFile(pdfPath, {
      minPages: modeConfig.mode === 'preserve' ? 2 : minPages,
      expectedPages: modeConfig.expectedPages ?? null,
      maxBlankPages: 0,
    });
    result.pdfValidation = pdfValidation;
    result.step3Ok =
      existsSync(pdfPath) &&
      readFileSync(pdfPath).length > 3000 &&
      pdfValidation.ok &&
      (modeConfig.expectedPages ? renderResult.pageCount >= minPages : renderResult.pageCount >= 2);

    result.creditsEstimate = estimateCredits({
      writerTokens: result.writerTokens,
      imageCount: result.totalImages,
    });

    result.endToEndOk = result.step1Ok && result.step2Ok && result.step3Ok;
    result.acceptance = result.endToEndOk ? 'pending-human-review' : 'failed';
  } catch (err) {
    result.error = err.message;
    log('FAIL:', err.message);
  }

  writeFileSync(join(runDir, 'manifest.json'), JSON.stringify(result, null, 2));
  console.log('\n=== PDF SINGLE-SAMPLE SUMMARY ===');
  console.log(JSON.stringify(result, null, 2));
  if (!result.endToEndOk) process.exit(1);
}

main().catch((err) => {
  console.error('[pdf-pipeline] FATAL:', err.message);
  process.exit(1);
});
