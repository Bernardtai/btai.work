import { useSyncExternalStore } from 'react';
import type { CrewSummary } from '../lib/api';

export type MockVisibility = 'public' | 'private';
export type MockCrewStatus = 'draft' | 'ready' | 'published';

export type WorkerCategory = 'text' | '2d' | '3d' | 'document' | 'basic';

export type MediaFormat = 'text' | 'image' | 'audio' | 'video';

export type CreditRate = {
  kind: 'token' | 'image' | 'audio' | 'video' | 'unit';
  amount: number;
  unitLabel?: string;
};

/** Model-specific rate tiers (e.g. resolution) for client mock pricing. */
export type RateTier = {
  id: string;
  label: string;
  appliesTo: MediaFormat;
  credits: number;
  unit: string;
};

/** Ability / model tiers shown on the worker rate card (not selection-driven). */
export type AbilityTier = {
  id: string;
  /** i18n key, e.g. `myCrews.builder.tier.standard`. */
  labelKey: string;
  credits: number;
  rateKind: CreditRate['kind'];
  unitLabel?: string;
};

export type StepOutputConfig = {
  resolution?: string;
};

export type MockBaseWorker = {
  id: string;
  name: string;
  icon: string;
  /** DiceBear miniavs seed for persona avatar. */
  avatarSeed: string;
  /** i18n key for persona display name, e.g. Mr Ben. */
  personaNameKey: string;
  /** i18n key for best-for blurb. */
  bestForKey: string;
  /** i18n key for first-person personal description. */
  personalDescKey: string;
  category: WorkerCategory;
  ability: string;
  /** @deprecated Prefer bestForKey + i18n; kept as zh-TW fallback. */
  bestFor: string;
  creditRate: CreditRate;
  /** Worker memory / context window label, e.g. `128k` (mentioned in personalDesc). */
  contextWindow?: string;
  /** Full ability-tier catalog for the rate card (always shown, not filtered). */
  tierRates: AbilityTier[];
  /** Optional resolution / quality tiers for step outputConfig UI. */
  rateTiers?: RateTier[];
  defaultInputFormats: MediaFormat[];
  defaultOutputFormats: MediaFormat[];
  /** False for document / basic utility workers (non-LLM). */
  llm: boolean;
  defaultPrompt: string;
};

export type MockCrewStep = {
  id: string;
  order: number;
  workerId: string;
  workerName: string;
  workerIcon?: string;
  prompt: string;
  inputFormats: MediaFormat[];
  outputFormats: MediaFormat[];
  outputConfig?: StepOutputConfig;
};

export type StepConfigPatch = {
  prompt?: string;
  inputFormats?: MediaFormat[];
  outputFormats?: MediaFormat[];
  outputConfig?: StepOutputConfig;
};

export type MockUserCrew = {
  id: string;
  slug: string;
  name: string;
  desc: string;
  icon: string;
  visibility: MockVisibility;
  status: MockCrewStatus;
  steps: MockCrewStep[];
  isFavorite?: boolean;
  favoritedAt?: string | null;
};

export type AddCrewInput = {
  icon: string;
  name: string;
  desc: string;
  visibility?: MockVisibility;
};

export type MockStepProcessStatus = 'idle' | 'waiting' | 'running' | 'done';
export type MockTestRunStatus = 'idle' | 'running' | 'done';

export type MockStepProcess = {
  stepId: string;
  status: MockStepProcessStatus;
  result?: string;
};

export type MockCrewTestRun = {
  status: MockTestRunStatus;
  steps: MockStepProcess[];
  /** Index of the step currently running / next to advance (0-based). */
  cursor: number;
  runInput: string;
  inputLocked: boolean;
};

export type CrewMetaPatch = {
  icon?: string;
  name?: string;
  desc?: string;
  visibility?: MockVisibility;
};

export type MyCrewsUiMode = 'browse' | 'edit';
export type MyCrewDetailMode = 'view' | 'edit';

export const WORKER_CATEGORIES: WorkerCategory[] = [
  'text',
  '2d',
  '3d',
  'document',
  'basic',
];

export const MEDIA_FORMATS: MediaFormat[] = ['text', 'image', 'audio', 'video'];

const RATE_TOKEN: CreditRate = { kind: 'token', amount: 12 };
const RATE_IMAGE: CreditRate = { kind: 'image', amount: 80 };
const RATE_VIDEO: CreditRate = { kind: 'video', amount: 200 };
const RATE_FILE: CreditRate = { kind: 'unit', amount: 5, unitLabel: 'file' };
const RATE_CALL: CreditRate = { kind: 'unit', amount: 1, unitLabel: 'call' };

const TIERS_VIDEO: RateTier[] = [
  { id: 'video-1.5k', label: '1.5K', appliesTo: 'video', credits: 200, unit: 'video' },
  { id: 'video-2k', label: '2K', appliesTo: 'video', credits: 320, unit: 'video' },
];

const TIERS_IMAGE: RateTier[] = [
  { id: 'image-1k', label: '1K', appliesTo: 'image', credits: 80, unit: 'image' },
  { id: 'image-2k', label: '2K', appliesTo: 'image', credits: 120, unit: 'image' },
];

const TIERS_TEXT: RateTier[] = [
  { id: 'text-standard', label: 'Standard', appliesTo: 'text', credits: 12, unit: '1k token' },
  { id: 'text-pro', label: 'Pro', appliesTo: 'text', credits: 28, unit: '1k token' },
];

const TIERS_AUDIO: RateTier[] = [
  { id: 'audio-24k', label: '24kHz', appliesTo: 'audio', credits: 40, unit: 'audio' },
  { id: 'audio-48k', label: '48kHz', appliesTo: 'audio', credits: 65, unit: 'audio' },
];

const RATE_TIERS_BY_FORMAT: Record<MediaFormat, RateTier[]> = {
  text: TIERS_TEXT,
  image: TIERS_IMAGE,
  audio: TIERS_AUDIO,
  video: TIERS_VIDEO,
};

const ABILITY_TEXT: AbilityTier[] = [
  {
    id: 'standard',
    labelKey: 'myCrews.builder.tier.standard',
    credits: 12,
    rateKind: 'token',
  },
  {
    id: 'thinking',
    labelKey: 'myCrews.builder.tier.thinking',
    credits: 28,
    rateKind: 'token',
  },
  {
    id: 'max',
    labelKey: 'myCrews.builder.tier.max',
    credits: 48,
    rateKind: 'token',
  },
];

const ABILITY_IMAGE: AbilityTier[] = [
  {
    id: 'standard',
    labelKey: 'myCrews.builder.tier.standard',
    credits: 80,
    rateKind: 'image',
  },
  {
    id: 'hd',
    labelKey: 'myCrews.builder.tier.hd',
    credits: 120,
    rateKind: 'image',
  },
  {
    id: 'max',
    labelKey: 'myCrews.builder.tier.max',
    credits: 180,
    rateKind: 'image',
  },
];

const ABILITY_VIDEO: AbilityTier[] = [
  {
    id: 'standard',
    labelKey: 'myCrews.builder.tier.standard',
    credits: 200,
    rateKind: 'video',
  },
  {
    id: 'cinema',
    labelKey: 'myCrews.builder.tier.cinema',
    credits: 320,
    rateKind: 'video',
  },
  {
    id: 'max',
    labelKey: 'myCrews.builder.tier.max',
    credits: 480,
    rateKind: 'video',
  },
];

const ABILITY_FILE: AbilityTier[] = [
  {
    id: 'standard',
    labelKey: 'myCrews.builder.tier.standard',
    credits: 5,
    rateKind: 'unit',
    unitLabel: 'file',
  },
  {
    id: 'boost',
    labelKey: 'myCrews.builder.tier.boost',
    credits: 12,
    rateKind: 'unit',
    unitLabel: 'file',
  },
];

const ABILITY_CALL: AbilityTier[] = [
  {
    id: 'standard',
    labelKey: 'myCrews.builder.tier.standard',
    credits: 1,
    rateKind: 'unit',
    unitLabel: 'call',
  },
  {
    id: 'priority',
    labelKey: 'myCrews.builder.tier.priority',
    credits: 3,
    rateKind: 'unit',
    unitLabel: 'call',
  },
];

function personaKeys(slug: string) {
  return {
    personaNameKey: `myCrews.workerPersona.${slug}.name`,
    bestForKey: `myCrews.workerPersona.${slug}.bestFor`,
    personalDescKey: `myCrews.workerPersona.${slug}.personalDesc`,
  };
}

/** Summary credit rate from the worker's base (first) ability tier. */
export function resolveDefaultAbilityRate(
  worker: MockBaseWorker | undefined,
): CreditRate {
  if (!worker) return RATE_CALL;
  const tier = worker.tierRates[0];
  if (!tier) return worker.creditRate;
  return {
    kind: tier.rateKind,
    amount: tier.credits,
    unitLabel: tier.unitLabel,
  };
}

/** Full ability-tier catalog for the rate card (never filtered by selection). */
export function getWorkerAbilityTiers(
  worker: MockBaseWorker | undefined,
): AbilityTier[] {
  return worker?.tierRates ?? [];
}

/** Default resolution tier id for a worker given its default output formats. */
export function defaultResolutionForWorker(
  worker: MockBaseWorker,
): string | undefined {
  const tiers = worker.rateTiers;
  if (!tiers?.length) return undefined;
  for (const format of worker.defaultOutputFormats) {
    const match = tiers.find((tier) => tier.appliesTo === format);
    if (match) return match.id;
  }
  return tiers[0]?.id;
}

/** Resolve the active rate tier from output formats + selected resolution. */
export function resolveActiveRateTiers(
  worker: MockBaseWorker | undefined,
  outputFormats: MediaFormat[],
): RateTier[] {
  const fromWorker = worker?.rateTiers ?? [];
  const result: RateTier[] = [];
  for (const format of outputFormats) {
    const workerTiers = fromWorker.filter((tier) => tier.appliesTo === format);
    if (workerTiers.length > 0) {
      result.push(...workerTiers);
    } else if (worker?.llm) {
      result.push(...RATE_TIERS_BY_FORMAT[format]);
    }
  }
  return result;
}

export function resolveRateFromConfig(
  worker: MockBaseWorker | undefined,
  outputFormats: MediaFormat[],
  outputConfig?: StepOutputConfig,
): CreditRate {
  if (!worker) return RATE_CALL;
  const tiers = resolveActiveRateTiers(worker, outputFormats);
  if (tiers.length > 0) {
    const selected =
      tiers.find((tier) => tier.id === outputConfig?.resolution) ?? tiers[0];
    const kind: CreditRate['kind'] =
      selected.appliesTo === 'video' ||
      selected.appliesTo === 'image' ||
      selected.appliesTo === 'audio'
        ? selected.appliesTo
        : selected.unit.includes('token')
          ? 'token'
          : 'unit';
    return {
      kind,
      amount: selected.credits,
      unitLabel: kind === 'unit' ? selected.unit : undefined,
    };
  }
  return worker.creditRate;
}

/** Seed catalog of base workers for the builder palette (client-only). */
export const MOCK_BASE_WORKERS: MockBaseWorker[] = [
  {
    id: 'writer.standard',
    name: '作家',
    icon: '✍️',
    avatarSeed: 'mr-ben-writer',
    ...personaKeys('writerStandard'),
    category: 'text',
    ability: '撰寫與改寫長短文案',
    bestFor: '長文草稿、改寫與語氣統一',
    creditRate: RATE_TOKEN,
    contextWindow: '128k',
    tierRates: ABILITY_TEXT,
    rateTiers: TIERS_TEXT,
    defaultInputFormats: ['text'],
    defaultOutputFormats: ['text'],
    llm: true,
    defaultPrompt: '根據輸入主題撰寫清楚、可直接使用的文案草稿。',
  },
  {
    id: 'copywriter.social',
    name: '社群文案',
    icon: '💬',
    avatarSeed: 'ms-lexi-social',
    ...personaKeys('copywriterSocial'),
    category: 'text',
    ability: '產出短帖與限時動態文案',
    bestFor: '短帖、限時動態與 hashtag',
    creditRate: RATE_TOKEN,
    contextWindow: '64k',
    tierRates: ABILITY_TEXT,
    rateTiers: TIERS_TEXT,
    defaultInputFormats: ['text'],
    defaultOutputFormats: ['text'],
    llm: true,
    defaultPrompt: '寫成適合社群貼文的短句，附 1–2 組 hashtag。',
  },
  {
    id: 'translator.standard',
    name: '翻譯員',
    icon: '🌐',
    avatarSeed: 'mr-kai-translator',
    ...personaKeys('translatorStandard'),
    category: 'text',
    ability: '多語系文案翻譯',
    bestFor: '保留語氣的多語翻譯',
    creditRate: RATE_TOKEN,
    contextWindow: '128k',
    tierRates: ABILITY_TEXT,
    rateTiers: TIERS_TEXT,
    defaultInputFormats: ['text'],
    defaultOutputFormats: ['text'],
    llm: true,
    defaultPrompt: '將輸入內容翻譯成目標語言，保留語氣與專有名詞。',
  },
  {
    id: 'graphic_designer.standard',
    name: '平面設計師',
    icon: '🎨',
    avatarSeed: 'ms-aria-designer',
    ...personaKeys('graphicDesigner'),
    category: '2d',
    ability: '生成主視覺與插圖',
    bestFor: '主視覺、插圖與色票建議',
    creditRate: RATE_IMAGE,
    contextWindow: '32k',
    tierRates: ABILITY_IMAGE,
    rateTiers: TIERS_IMAGE,
    defaultInputFormats: ['text'],
    defaultOutputFormats: ['image'],
    llm: true,
    defaultPrompt: '依品牌訴求產出主視覺構圖說明與色票建議。',
  },
  {
    id: 'animator.standard',
    name: '動畫師',
    icon: '🎞️',
    avatarSeed: 'mr-flick-animator',
    ...personaKeys('animatorStandard'),
    category: '2d',
    ability: '把靜態圖變成短動畫',
    bestFor: '靜態圖轉 5 秒短動畫',
    creditRate: RATE_VIDEO,
    contextWindow: '128k',
    tierRates: ABILITY_VIDEO,
    rateTiers: TIERS_VIDEO,
    defaultInputFormats: ['text', 'image'],
    defaultOutputFormats: ['video'],
    llm: true,
    defaultPrompt: '把靜態圖轉成 5 秒短動畫，保留主體清晰。',
  },
  {
    id: 'thumbnail.maker',
    name: '縮圖製作',
    icon: '🖼️',
    avatarSeed: 'ms-frame-thumbnail',
    ...personaKeys('thumbnailMaker'),
    category: '2d',
    ability: '產出封面與縮圖',
    bestFor: '社群封面與縮圖構圖',
    creditRate: RATE_IMAGE,
    contextWindow: '32k',
    tierRates: ABILITY_IMAGE,
    rateTiers: TIERS_IMAGE,
    defaultInputFormats: ['text'],
    defaultOutputFormats: ['image'],
    llm: true,
    defaultPrompt: '產出適合社群封面的縮圖構圖與標題區塊。',
  },
  {
    id: 'sculptor.preview',
    name: '3D 預覽師',
    icon: '🧊',
    avatarSeed: 'mr-clay-sculptor',
    ...personaKeys('sculptorPreview'),
    category: '3d',
    ability: '產出簡單 3D 預覽圖',
    bestFor: '簡易 3D 物件預覽角度',
    creditRate: RATE_IMAGE,
    contextWindow: '32k',
    tierRates: ABILITY_IMAGE,
    rateTiers: TIERS_IMAGE,
    defaultInputFormats: ['text'],
    defaultOutputFormats: ['image'],
    llm: true,
    defaultPrompt: '生成簡易 3D 物件預覽角度與材質說明。',
  },
  {
    id: 'scene_builder.room',
    name: '場景搭建',
    icon: '🏠',
    avatarSeed: 'ms-luna-scene',
    ...personaKeys('sceneBuilder'),
    category: '3d',
    ability: '組合簡易 3D 場景',
    bestFor: '室內場景物件層級與燈光',
    creditRate: RATE_IMAGE,
    contextWindow: '64k',
    tierRates: ABILITY_IMAGE,
    rateTiers: TIERS_IMAGE,
    defaultInputFormats: ['text'],
    defaultOutputFormats: ['image'],
    llm: true,
    defaultPrompt: '組合簡易室內場景，列出物件層級與燈光。',
  },
  {
    id: 'format_converter.standard',
    name: '格式轉換員',
    icon: '📄',
    avatarSeed: 'mr-doc-converter',
    ...personaKeys('formatConverter'),
    category: 'document',
    ability: '轉換 PDF / Markdown',
    bestFor: 'PDF ↔ Markdown 格式轉換',
    creditRate: RATE_FILE,
    contextWindow: '8k',
    tierRates: ABILITY_FILE,
    defaultInputFormats: ['text'],
    defaultOutputFormats: ['text'],
    llm: false,
    defaultPrompt: '將輸入文件轉換為指定格式並整理標題層級。',
  },
  {
    id: 'pdf_merger.basic',
    name: 'PDF 合併',
    icon: '📎',
    avatarSeed: 'ms-bind-merger',
    ...personaKeys('pdfMerger'),
    category: 'document',
    ability: '合併多份 PDF',
    bestFor: '依序合併多份 PDF',
    creditRate: RATE_FILE,
    contextWindow: '4k',
    tierRates: ABILITY_FILE,
    defaultInputFormats: ['text'],
    defaultOutputFormats: ['text'],
    llm: false,
    defaultPrompt: '依順序合併 PDF，保留書籤與頁碼。',
  },
  {
    id: 'file_uploader.basic',
    name: '上傳助手',
    icon: '⬆️',
    avatarSeed: 'mr-up-uploader',
    ...personaKeys('fileUploader'),
    category: 'basic',
    ability: '整理並上傳素材',
    bestFor: '素材命名與上傳整理',
    creditRate: RATE_CALL,
    contextWindow: '4k',
    tierRates: ABILITY_CALL,
    defaultInputFormats: ['text', 'image'],
    defaultOutputFormats: ['text'],
    llm: false,
    defaultPrompt: '整理素材命名並標記上傳目標資料夾。',
  },
  {
    id: 'delay.timer',
    name: '等待計時',
    icon: '⏱️',
    avatarSeed: 'ms-pause-timer',
    ...personaKeys('delayTimer'),
    category: 'basic',
    ability: '在流程中插入短暫停頓',
    bestFor: '流程中插入短暫停頓',
    creditRate: RATE_CALL,
    contextWindow: '1k',
    tierRates: ABILITY_CALL,
    defaultInputFormats: ['text'],
    defaultOutputFormats: ['text'],
    llm: false,
    defaultPrompt: '在流程中暫停指定秒數後繼續。',
  },
];

function stepFromWorker(
  worker: MockBaseWorker,
  order: number,
  id: string,
): MockCrewStep {
  const resolution = defaultResolutionForWorker(worker);
  return {
    id,
    order,
    workerId: worker.id,
    workerName: worker.name,
    workerIcon: worker.icon,
    prompt: worker.defaultPrompt,
    inputFormats: [...worker.defaultInputFormats],
    outputFormats: [...worker.defaultOutputFormats],
    ...(resolution ? { outputConfig: { resolution } } : {}),
  };
}

function workerOrThrow(workerId: string): MockBaseWorker {
  const worker = MOCK_BASE_WORKERS.find((item) => item.id === workerId);
  if (!worker) throw new Error(`Unknown worker: ${workerId}`);
  return worker;
}

const SEED_CREWS: MockUserCrew[] = [
  {
    id: 'crew-snow-remix',
    slug: 'user.demo.snow-remix',
    name: '雪景 Remix',
    desc: '把日常照片變成帶音樂的短雪景動畫，適合社群限時動態。',
    icon: '❄️',
    visibility: 'public',
    status: 'ready',
    steps: [stepFromWorker(workerOrThrow('animator.standard'), 1, 's1')],
  },
  {
    id: 'crew-brand-pack',
    slug: 'user.demo.brand-pack',
    name: '品牌視覺包',
    desc: '從一句品牌訴求產出主視覺與短文案草稿。',
    icon: '🎨',
    visibility: 'private',
    status: 'ready',
    steps: [
      stepFromWorker(workerOrThrow('writer.standard'), 1, 's1'),
      stepFromWorker(workerOrThrow('graphic_designer.standard'), 2, 's2'),
    ],
  },
  {
    id: 'crew-pdf-notes',
    slug: 'user.demo.pdf-notes',
    name: '筆記轉 PDF',
    desc: '把 Markdown 筆記整理成可分享的插圖 PDF。',
    icon: '📄',
    visibility: 'public',
    status: 'published',
    steps: [
      stepFromWorker(workerOrThrow('writer.standard'), 1, 's1'),
      stepFromWorker(workerOrThrow('graphic_designer.standard'), 2, 's2'),
      stepFromWorker(workerOrThrow('format_converter.standard'), 3, 's3'),
    ],
  },
  {
    id: 'crew-draft-idea',
    slug: 'user.demo.idea-lab',
    name: '靈感實驗室',
    desc: '還在規劃中的私人 Crew，步驟尚未設定。',
    icon: '✨',
    visibility: 'private',
    status: 'draft',
    steps: [],
  },
];

export const defaultMockCrewId = SEED_CREWS[0]?.id ?? 'crew-snow-remix';

/** API My Crew ids use `crew_` prefix; local demo seeds use `crew-…` (hyphen). */
export function isApiMyCrewId(crewId: string): boolean {
  return crewId.startsWith('crew_');
}

/** Local UX prototype seeds — never fetch via `/v1/my-crews/:id`. */
export function isLocalDemoCrewId(crewId: string): boolean {
  if (!crewId) return false;
  if (isApiMyCrewId(crewId)) return false;
  return (
    crewId === 'crew-snow-remix' ||
    crewId.startsWith('crew-') ||
    SEED_CREWS.some((c) => c.id === crewId)
  );
}

const IDLE_TEST_RUN: MockCrewTestRun = {
  status: 'idle',
  steps: [],
  cursor: 0,
  runInput: '',
  inputLocked: false,
};

const listeners = new Set<() => void>();
/** Start empty — demo seeds must not drive API hydrate (avoids GET …/crew-snow-remix 404). */
let crews: MockUserCrew[] = [];
let testRuns: Record<string, MockCrewTestRun> = {};
const testRunTimers = new Map<string, ReturnType<typeof setTimeout>[]>();
let selectedCrewId: string | null = null;
let uiMode: MyCrewsUiMode = 'browse';
let selectedStepId: string | null = null;

function notify(): void {
  listeners.forEach((listener) => listener());
}

export function subscribeMyCrews(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getMyCrews(): MockUserCrew[] {
  return crews;
}

export function getMyCrew(id: string): MockUserCrew | undefined {
  return crews.find((crew) => crew.id === id);
}

export function getMyCrewBySlug(slug: string): MockUserCrew | undefined {
  return crews.find((crew) => crew.slug === slug || crew.id === slug);
}

export function getBaseWorker(workerId: string): MockBaseWorker | undefined {
  return MOCK_BASE_WORKERS.find((worker) => worker.id === workerId);
}

export function getWorkersByCategory(category: WorkerCategory): MockBaseWorker[] {
  return MOCK_BASE_WORKERS.filter((worker) => worker.category === category);
}

export function getSelectedCrewId(): string | null {
  return selectedCrewId;
}

export function getMyCrewsUiMode(): MyCrewsUiMode {
  return uiMode;
}

export function getSelectedStepId(): string | null {
  return selectedStepId;
}

export function selectCrew(id: string | null): void {
  if (selectedCrewId === id) return;
  selectedCrewId = id;
  selectedStepId = null;
  if (uiMode === 'edit') uiMode = 'browse';
  notify();
}

export function setMyCrewsUiMode(mode: MyCrewsUiMode): void {
  if (uiMode === mode) return;
  uiMode = mode;
  if (mode === 'browse') selectedStepId = null;
  notify();
}

export function selectStep(stepId: string | null): void {
  if (selectedStepId === stepId) return;
  selectedStepId = stepId;
  notify();
}

function slugifyName(name: string): string {
  const ascii = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return ascii || `crew-${Date.now().toString(36)}`;
}

function uniqueSlug(base: string): string {
  const root = `user.demo.${base}`;
  if (!crews.some((crew) => crew.slug === root)) return root;
  let n = 2;
  while (crews.some((crew) => crew.slug === `${root}-${n}`)) n += 1;
  return `${root}-${n}`;
}

function renumberSteps(steps: MockCrewStep[]): MockCrewStep[] {
  return steps.map((step, index) => ({ ...step, order: index + 1 }));
}

function patchCrew(
  id: string,
  updater: (crew: MockUserCrew) => MockUserCrew,
): MockUserCrew | undefined {
  const index = crews.findIndex((crew) => crew.id === id);
  if (index < 0) return undefined;
  const next = updater(crews[index]);
  crews = [...crews.slice(0, index), next, ...crews.slice(index + 1)];
  notify();
  return next;
}

function clearTestTimers(crewId: string): void {
  const timers = testRunTimers.get(crewId) ?? [];
  timers.forEach((timer) => clearTimeout(timer));
  testRunTimers.delete(crewId);
}

function setTestRun(crewId: string, run: MockCrewTestRun): void {
  const prev = testRuns[crewId];
  testRuns = {
    ...testRuns,
    [crewId]: {
      ...run,
      runInput: run.runInput ?? prev?.runInput ?? '',
      inputLocked: run.inputLocked ?? prev?.inputLocked ?? false,
    },
  };
  notify();
}

function withSession(
  crewId: string,
  patch: Partial<MockCrewTestRun>,
): MockCrewTestRun {
  return { ...getCrewTestRun(crewId), ...patch };
}

function fakeStepResult(step: MockCrewStep): string {
  const formats =
    step.outputFormats.length > 0 ? step.outputFormats.join('→') : 'text';
  return `模擬輸出 · ${step.workerName}（${formats}）`;
}

export function addCrew(input: AddCrewInput): MockUserCrew {
  const id = `crew-${crypto.randomUUID().slice(0, 8)}`;
  const crew: MockUserCrew = {
    id,
    slug: uniqueSlug(slugifyName(input.name)),
    name: input.name.trim(),
    desc: input.desc.trim(),
    icon: input.icon.trim() || '🎬',
    visibility: input.visibility ?? 'private',
    status: 'draft',
    steps: [],
  };
  crews = [crew, ...crews];
  selectedCrewId = crew.id;
  uiMode = 'browse';
  selectedStepId = null;
  notify();
  return crew;
}

export function updateCrew(
  id: string,
  patch: Partial<Omit<MockUserCrew, 'id' | 'slug'>>,
): MockUserCrew | undefined {
  return patchCrew(id, (crew) => ({ ...crew, ...patch }));
}

/** Auto-save crew icon / name / desc / visibility (client mock). */
export function updateCrewMeta(
  id: string,
  meta: CrewMetaPatch,
): MockUserCrew | undefined {
  return updateCrew(id, {
    ...(meta.icon !== undefined ? { icon: meta.icon.trim() || '🎬' } : {}),
    ...(meta.name !== undefined ? { name: meta.name.trim() } : {}),
    ...(meta.desc !== undefined ? { desc: meta.desc.trim() } : {}),
    ...(meta.visibility !== undefined ? { visibility: meta.visibility } : {}),
  });
}

export function addStep(crewId: string, workerId: string): MockCrewStep | undefined {
  const worker = getBaseWorker(workerId);
  if (!worker) return undefined;

  let created: MockCrewStep | undefined;
  patchCrew(crewId, (crew) => {
    const step = stepFromWorker(
      worker,
      crew.steps.length + 1,
      `step-${crypto.randomUUID().slice(0, 8)}`,
    );
    created = step;
    const steps = [...crew.steps, step];
    return {
      ...crew,
      steps,
      status: crew.status === 'draft' ? 'ready' : crew.status,
    };
  });

  if (created) selectedStepId = created.id;
  clearTestTimers(crewId);
  setTestRun(crewId, IDLE_TEST_RUN);
  return created;
}

export function removeStep(crewId: string, stepId: string): void {
  patchCrew(crewId, (crew) => {
    const steps = renumberSteps(crew.steps.filter((step) => step.id !== stepId));
    return {
      ...crew,
      steps,
      status: steps.length === 0 && crew.status !== 'published' ? 'draft' : crew.status,
    };
  });
  if (selectedStepId === stepId) selectedStepId = null;
  clearTestTimers(crewId);
  setTestRun(crewId, IDLE_TEST_RUN);
}

export function moveStep(
  crewId: string,
  stepId: string,
  direction: 'up' | 'down',
): void {
  patchCrew(crewId, (crew) => {
    const index = crew.steps.findIndex((step) => step.id === stepId);
    if (index < 0) return crew;
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= crew.steps.length) return crew;
    const steps = [...crew.steps];
    const [item] = steps.splice(index, 1);
    steps.splice(target, 0, item);
    return { ...crew, steps: renumberSteps(steps) };
  });
  clearTestTimers(crewId);
  setTestRun(crewId, IDLE_TEST_RUN);
}

export function updateStepPrompt(
  crewId: string,
  stepId: string,
  prompt: string,
): void {
  updateStepConfig(crewId, stepId, { prompt });
}

export function updateStepConfig(
  crewId: string,
  stepId: string,
  patch: StepConfigPatch,
): void {
  patchCrew(crewId, (crew) => ({
    ...crew,
    steps: crew.steps.map((step) =>
      step.id === stepId
        ? {
            ...step,
            ...(patch.prompt !== undefined ? { prompt: patch.prompt } : {}),
            ...(patch.inputFormats !== undefined
              ? { inputFormats: [...patch.inputFormats] }
              : {}),
            ...(patch.outputFormats !== undefined
              ? { outputFormats: [...patch.outputFormats] }
              : {}),
            ...(patch.outputConfig !== undefined
              ? {
                  outputConfig: {
                    ...step.outputConfig,
                    ...patch.outputConfig,
                  },
                }
              : {}),
          }
        : step,
    ),
  }));
}

export function setVisibility(
  crewId: string,
  visibility: MockVisibility,
): MockUserCrew | undefined {
  return updateCrew(crewId, { visibility });
}

/** Client-only publish: public + published. */
export function publishCrew(crewId: string): MockUserCrew | undefined {
  return updateCrew(crewId, { visibility: 'public', status: 'published' });
}

export function getCrewTestRun(crewId: string): MockCrewTestRun {
  return testRuns[crewId] ?? IDLE_TEST_RUN;
}

export function resetTest(crewId: string): void {
  clearTestTimers(crewId);
  const current = getCrewTestRun(crewId);
  setTestRun(crewId, {
    ...IDLE_TEST_RUN,
    runInput: current.runInput,
    inputLocked: false,
  });
}

/** Alias — clears step statuses, unlocks input, keeps draft text. */
export function resetProcess(crewId: string): void {
  resetTest(crewId);
}

export function setRunInput(crewId: string, runInput: string): void {
  const current = getCrewTestRun(crewId);
  if (current.inputLocked) return;
  setTestRun(crewId, withSession(crewId, { runInput }));
}

/**
 * Sequential full test: each step waiting → running → done with visible status.
 */
export function runTest(crewId: string): boolean {
  const crew = getMyCrew(crewId);
  if (!crew || crew.steps.length === 0) return false;

  clearTestTimers(crewId);

  const initialSteps: MockStepProcess[] = crew.steps.map((step) => ({
    stepId: step.id,
    status: 'waiting',
  }));
  setTestRun(
    crewId,
    withSession(crewId, {
      status: 'running',
      steps: initialSteps,
      cursor: 0,
      inputLocked: true,
    }),
  );

  const timers: ReturnType<typeof setTimeout>[] = [];
  const stepDuration = 650;
  const gap = 120;

  crew.steps.forEach((step, index) => {
    const startAt = index * (stepDuration + gap);
    timers.push(
      setTimeout(() => {
        const current = getCrewTestRun(crewId);
        setTestRun(
          crewId,
          withSession(crewId, {
            status: 'running',
            cursor: index,
            inputLocked: true,
            steps: current.steps.map((item) =>
              item.stepId === step.id ? { ...item, status: 'running' } : item,
            ),
          }),
        );
      }, startAt),
    );
    timers.push(
      setTimeout(() => {
        const current = getCrewTestRun(crewId);
        const nextSteps = current.steps.map((item) =>
          item.stepId === step.id
            ? { ...item, status: 'done' as const, result: fakeStepResult(step) }
            : item,
        );
        const allDone = nextSteps.every((item) => item.status === 'done');
        setTestRun(
          crewId,
          withSession(crewId, {
            status: allDone ? 'done' : 'running',
            cursor: allDone ? crew.steps.length : index + 1,
            inputLocked: true,
            steps: nextSteps,
          }),
        );
      }, startAt + stepDuration),
    );
  });

  testRunTimers.set(crewId, timers);
  return true;
}

/** Run every worker in sequence (locks input). */
export function runAll(crewId: string): boolean {
  return runTest(crewId);
}

/**
 * Advance exactly one worker step (manual step-by-step). Returns false if idle
 * with no steps, currently mid-step, or already finished.
 */
export function runNextStep(crewId: string): boolean {
  const crew = getMyCrew(crewId);
  if (!crew || crew.steps.length === 0) return false;

  const current = getCrewTestRun(crewId);
  if (current.status === 'running' && current.steps.some((s) => s.status === 'running')) {
    return false;
  }
  if (current.status === 'done') return false;

  clearTestTimers(crewId);

  let run = current;
  if (run.status === 'idle' || run.steps.length !== crew.steps.length) {
    run = withSession(crewId, {
      status: 'running',
      cursor: 0,
      inputLocked: true,
      steps: crew.steps.map((step) => ({
        stepId: step.id,
        status: 'waiting' as const,
      })),
    });
    setTestRun(crewId, run);
  }

  const nextIndex = run.steps.findIndex((item) => item.status !== 'done');
  if (nextIndex < 0) {
    setTestRun(
      crewId,
      withSession(crewId, {
        ...run,
        status: 'done',
        cursor: crew.steps.length,
        inputLocked: true,
      }),
    );
    return false;
  }

  const step = crew.steps[nextIndex];
  setTestRun(
    crewId,
    withSession(crewId, {
      status: 'running',
      cursor: nextIndex,
      inputLocked: true,
      steps: run.steps.map((item, index) =>
        index === nextIndex ? { ...item, status: 'running' } : item,
      ),
    }),
  );

  const timer = setTimeout(() => {
    const latest = getCrewTestRun(crewId);
    const nextSteps = latest.steps.map((item, index) =>
      index === nextIndex
        ? { ...item, status: 'done' as const, result: fakeStepResult(step) }
        : item,
    );
    const allDone = nextSteps.every((item) => item.status === 'done');
    setTestRun(
      crewId,
      withSession(crewId, {
        status: allDone ? 'done' : 'running',
        cursor: allDone ? crew.steps.length : nextIndex + 1,
        inputLocked: true,
        steps: nextSteps,
      }),
    );
  }, 550);

  testRunTimers.set(crewId, [timer]);
  return true;
}

/**
 * Run a single worker by 1-based index (default Worker 1). Locks input until reset.
 */
export function runWorker(crewId: string, workerNumber = 1): boolean {
  const crew = getMyCrew(crewId);
  if (!crew || crew.steps.length === 0) return false;

  const index = Math.max(0, workerNumber - 1);
  if (index >= crew.steps.length) return false;

  const current = getCrewTestRun(crewId);
  if (current.inputLocked || current.status === 'running') return false;

  clearTestTimers(crewId);

  const step = crew.steps[index];
  const steps: MockStepProcess[] = crew.steps.map((item, i) => ({
    stepId: item.id,
    status: i === index ? 'waiting' : i < index ? 'done' : 'idle',
  }));

  setTestRun(
    crewId,
    withSession(crewId, {
      status: 'running',
      cursor: index,
      inputLocked: true,
      steps,
    }),
  );

  const timers: ReturnType<typeof setTimeout>[] = [];
  timers.push(
    setTimeout(() => {
      setTestRun(
        crewId,
        withSession(crewId, {
          status: 'running',
          cursor: index,
          inputLocked: true,
          steps: getCrewTestRun(crewId).steps.map((item) =>
            item.stepId === step.id ? { ...item, status: 'running' } : item,
          ),
        }),
      );
    }, 40),
  );
  timers.push(
    setTimeout(() => {
      const nextSteps = getCrewTestRun(crewId).steps.map((item) =>
        item.stepId === step.id
          ? { ...item, status: 'done' as const, result: fakeStepResult(step) }
          : item,
      );
      setTestRun(
        crewId,
        withSession(crewId, {
          status: 'done',
          cursor: index + 1,
          inputLocked: true,
          steps: nextSteps,
        }),
      );
    }, 600),
  );

  testRunTimers.set(crewId, timers);
  return true;
}

/** Map a mock user crew into API CrewSummary shape for marketing / run shells. */
export function mockUserCrewToSummary(crew: MockUserCrew): CrewSummary {
  return {
    id: crew.slug,
    title: crew.name,
    // Leave description unset so resolveCrewTitle keeps using `title` in en.
    executable: crew.status === 'ready' || crew.status === 'published',
    step_count: crew.steps.length,
    estimated_credits_min: 0,
  };
}

/** Map API My Crew → local store shape (Edit UI still uses mock step fields). */
export function apiCrewToMock(crew: {
  id: string;
  slug: string;
  title: string;
  description: string;
  icon: string;
  visibility: MockVisibility;
  status: string;
  is_favorite?: boolean;
  favorited_at?: string | null;
  steps?: Array<{
    id: string;
    step_order: number;
    worker_ref: string;
    role_label?: string;
    prompt?: string;
  }>;
}): MockUserCrew {
  const status: MockCrewStatus =
    crew.status === 'published'
      ? 'published'
      : (crew.steps?.length ?? 0) > 0
        ? 'ready'
        : 'draft';
  return {
    id: crew.id,
    slug: crew.slug,
    name: crew.title,
    desc: crew.description,
    icon: crew.icon || '🎬',
    visibility: crew.visibility === 'public' ? 'public' : 'private',
    status,
    isFavorite: Boolean(crew.is_favorite),
    favoritedAt: crew.is_favorite ? (crew.favorited_at ?? null) : null,
    steps: (crew.steps ?? []).map((step) => ({
      id: step.id,
      order: step.step_order,
      workerId: step.worker_ref,
      workerName: step.role_label ?? step.worker_ref,
      prompt: step.prompt ?? '',
      inputFormats: ['text'],
      outputFormats: ['text'],
    })),
  };
}

export function replaceMyCrews(next: MockUserCrew[]): void {
  crews = next;
  if (selectedCrewId && !crews.some((c) => c.id === selectedCrewId)) {
    selectedCrewId = crews[0]?.id ?? null;
  }
  notify();
}

export function upsertMyCrew(crew: MockUserCrew): void {
  const index = crews.findIndex((c) => c.id === crew.id);
  if (index < 0) {
    crews = [crew, ...crews];
  } else {
    crews = [...crews.slice(0, index), crew, ...crews.slice(index + 1)];
  }
  selectedCrewId = crew.id;
  notify();
}

/** Optimistic favorite patch; returns previous value for rollback. */
export function patchMyCrewFavorite(
  crewId: string,
  isFavorite: boolean,
  favoritedAt: string | null = isFavorite ? new Date().toISOString() : null,
): { prevFavorite: boolean; prevFavoritedAt: string | null } | null {
  const index = crews.findIndex((c) => c.id === crewId);
  if (index < 0) return null;
  const prev = crews[index]!;
  const prevFavorite = Boolean(prev.isFavorite);
  const prevFavoritedAt = prev.favoritedAt ?? null;
  crews = [
    ...crews.slice(0, index),
    { ...prev, isFavorite, favoritedAt },
    ...crews.slice(index + 1),
  ];
  notify();
  return { prevFavorite, prevFavoritedAt };
}

/**
 * Toggle favorite via API. Optimistic update with rollback on failure.
 * Does not change selectedCrewId (safe to call from Chat header).
 */
export async function toggleMyCrewFavorite(crewId: string): Promise<MockUserCrew | null> {
  const id = crewId.trim();
  if (!id || isLocalDemoCrewId(id) || !isApiMyCrewId(id)) return null;
  const current = getMyCrew(id);
  const nextFavorite = !Boolean(current?.isFavorite);
  const rollback = current ? patchMyCrewFavorite(id, nextFavorite) : null;
  try {
    const { api } = await import('../lib/api');
    const updated = nextFavorite
      ? await api.favoriteMyCrew(id)
      : await api.unfavoriteMyCrew(id);
    const mock = apiCrewToMock(updated);
    const prior = getMyCrew(id);
    const merged: MockUserCrew =
      prior && prior.steps.length > 0 && (mock.steps?.length ?? 0) === 0
        ? { ...mock, steps: prior.steps, status: prior.status }
        : prior
          ? { ...prior, ...mock, steps: mock.steps.length ? mock.steps : prior.steps }
          : mock;
    const index = crews.findIndex((c) => c.id === id);
    if (index < 0) {
      crews = [merged, ...crews];
    } else {
      crews = [...crews.slice(0, index), merged, ...crews.slice(index + 1)];
    }
    notify();
    return getMyCrew(id) ?? merged;
  } catch {
    if (rollback) {
      patchMyCrewFavorite(id, rollback.prevFavorite, rollback.prevFavoritedAt);
    }
    throw new Error('FAVORITE_FAILED');
  }
}

/**
 * Hydrate from dedicated My Crews API. On success, replaces client seed mock.
 * List endpoint omits `steps` — preserve locally cached steps until a detail fetch.
 * Returns false if unauthenticated / offline (keeps local seed for UX prototype).
 */
export async function hydrateMyCrewsFromApi(): Promise<boolean> {
  try {
    const { api } = await import('../lib/api');
    const { crews: remote } = await api.listMyCrews();
    const previous = getMyCrews();
    replaceMyCrews(
      remote.map((crew) => {
        const mock = apiCrewToMock(crew);
        if ((crew.steps?.length ?? 0) > 0) return mock;
        const prior = previous.find((c) => c.id === crew.id);
        if (prior && prior.steps.length > 0) {
          return {
            ...mock,
            steps: prior.steps,
            status:
              mock.status === 'published'
                ? 'published'
                : prior.steps.length > 0
                  ? 'ready'
                  : mock.status,
          };
        }
        return mock;
      }),
    );
    return true;
  } catch {
    return false;
  }
}

/** Fetch one My Crew with steps and upsert into the store (Edit / Run entry). */
export async function hydrateMyCrewById(crewId: string): Promise<MockUserCrew | null> {
  const id = crewId.trim();
  if (!id) return null;
  // Never call My Crew API for local demo / seed ids (e.g. crew-snow-remix).
  if (isLocalDemoCrewId(id) || !isApiMyCrewId(id)) {
    return getMyCrew(id) ?? null;
  }
  try {
    const { api } = await import('../lib/api');
    const crew = await api.getMyCrew(id);
    const mock = apiCrewToMock(crew);
    upsertMyCrew(mock);
    return mock;
  } catch {
    return getMyCrew(id) ?? null;
  }
}

/** Create via API when session available; otherwise local mock fallback. */
export async function addCrewViaApi(input: AddCrewInput): Promise<MockUserCrew> {
  try {
    const { api } = await import('../lib/api');
    const created = await api.createMyCrew({
      title: input.name.trim(),
      description: input.desc.trim(),
      icon: input.icon.trim() || '🎬',
      visibility: input.visibility ?? 'private',
    });
    const mock = apiCrewToMock(created);
    upsertMyCrew(mock);
    uiMode = 'browse';
    selectedStepId = null;
    notify();
    return mock;
  } catch {
    return addCrew(input);
  }
}

export function useMyCrews(): MockUserCrew[] {
  return useSyncExternalStore(subscribeMyCrews, getMyCrews, getMyCrews);
}

export function useMyCrew(id: string | undefined): MockUserCrew | undefined {
  const crewsSnapshot = useMyCrews();
  if (!id) return undefined;
  return crewsSnapshot.find((crew) => crew.id === id);
}

export function useCrewTestRun(crewId: string | undefined): MockCrewTestRun {
  return useSyncExternalStore(
    subscribeMyCrews,
    () => (crewId ? getCrewTestRun(crewId) : IDLE_TEST_RUN),
    () => IDLE_TEST_RUN,
  );
}

export function useSelectedCrewId(): string | null {
  return useSyncExternalStore(subscribeMyCrews, getSelectedCrewId, getSelectedCrewId);
}

export function useMyCrewsUiMode(): MyCrewsUiMode {
  return useSyncExternalStore(subscribeMyCrews, getMyCrewsUiMode, getMyCrewsUiMode);
}

export function useSelectedStepId(): string | null {
  return useSyncExternalStore(subscribeMyCrews, getSelectedStepId, getSelectedStepId);
}
