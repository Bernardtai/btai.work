import type { CatalogModelRoute, CatalogRateCard, CatalogWorkerRow } from './api';

const MODALITY_ZH: Record<string, string> = {
  text: '文字',
  image: '圖片',
  video: '影片',
  audio: '音訊',
  speech: '語音',
  utility: '工具',
  search: '搜尋',
  document: '文件',
};

const TIER_ZH: Record<string, string> = {
  intern: '實習生',
  junior: '初級',
  mid: '中級',
  senior: '高級',
  utility: '工具',
};

export function personNames(worker: CatalogWorkerRow): {
  en: string;
  zhTW: string;
  zhCN: string;
} {
  return {
    en: worker.person_names?.en || worker.person_name || '',
    zhTW: worker.person_names?.['zh-TW'] || worker.person_name_zh || '',
    zhCN:
      worker.person_names?.['zh-CN'] ||
      worker.person_name_zh_cn ||
      worker.person_names?.['zh-TW'] ||
      worker.person_name_zh ||
      '',
  };
}

export function formatPersonNameCell(worker: CatalogWorkerRow): string {
  const n = personNames(worker);
  const parts = [n.en, n.zhTW, n.zhCN].filter(Boolean);
  if (parts.length === 0) return '—';
  // Deduplicate identical TW/CN
  const unique = [...new Set(parts)];
  return unique.join(' · ');
}

export function formatModalities(values: string[] | undefined): string {
  if (!values || values.length === 0) return '—';
  return values.map((v) => MODALITY_ZH[v] || v).join('、');
}

export function formatTier(tier: string | undefined): string {
  if (!tier) return '—';
  return TIER_ZH[tier] || tier;
}

export function formatWorkerStatus(worker: CatalogWorkerRow): {
  label: string;
  kind: 'ok' | 'muted' | 'danger';
} {
  if (worker.enabled === false || worker.status === 'disabled') {
    return { label: '停用', kind: 'danger' };
  }
  if (worker.status === 'draft' || worker.executable === false) {
    return { label: worker.status === 'draft' ? '草稿' : '未開放', kind: 'muted' };
  }
  return { label: '啟用', kind: 'ok' };
}

function formatBlockSize(size: number, unit?: string): string {
  if (unit === 'token' || unit === 'byte') {
    if (size === 1000) return '1K';
    if (size === 1500) return '1.5K';
    if (size === 2000) return '2K';
    if (size >= 1000 && size % 1000 === 0) return `${size / 1000}K`;
  }
  if (unit === 'image') return '張';
  if (unit === 'second') return '秒';
  if (unit === 'page') return '頁';
  if (unit === 'query') return '次';
  if (size === 1) return unit === 'any' ? '' : '1';
  return String(size);
}

/** Resolve rate card ids: worker → model_route fallback. */
export function resolveRateCardIds(
  worker: CatalogWorkerRow,
  modelRoutes?: Record<string, CatalogModelRoute>,
): string[] {
  if (worker.rate_card_ids && worker.rate_card_ids.length > 0) {
    return worker.rate_card_ids;
  }
  const route = worker.model_route ? modelRoutes?.[worker.model_route] : undefined;
  if (route?.rate_card_ids && route.rate_card_ids.length > 0) {
    return route.rate_card_ids;
  }
  return [];
}

/** User-facing credit examples from rate cards (not provider cost). */
export function formatCreditExamples(
  rateCardIds: string[] | undefined,
  rateCards: Record<string, CatalogRateCard> | undefined,
): string {
  if (!rateCardIds || rateCardIds.length === 0) return '—';
  const parts: string[] = [];
  let anyProvisional = false;
  for (const id of rateCardIds) {
    const card = rateCards?.[id];
    if (!card) continue;
    if (card.provisional) anyProvisional = true;
    const credits = Number(card.credits_per_unit_block ?? 0);
    const creditsLabel = credits.toFixed(2);
    if (credits === 0) {
      parts.push('0.00 credits');
      continue;
    }
    const resolution = typeof card.resolution === 'string' ? card.resolution : null;
    if (resolution) {
      const label = resolution.toUpperCase().replace('K', 'K');
      parts.push(`${creditsLabel} credits / ${label}`);
      continue;
    }
    const block = formatBlockSize(Number(card.unit_block_size ?? 1), card.unit);
    if (!block) {
      parts.push(`${creditsLabel} credits`);
    } else if (card.unit === 'token' && Number(card.unit_block_size ?? 1) === 1000) {
      parts.push(`${creditsLabel} credits / 1k`);
    } else {
      parts.push(`${creditsLabel} credits / ${block}`);
    }
  }
  if (parts.length === 0) return '—';
  // Collapse duplicate "0 credits"
  const uniq = [...new Set(parts)];
  const label = uniq.join(' · ');
  return anyProvisional ? `${label}（暫定）` : label;
}

function isLocalToolWorker(
  worker: CatalogWorkerRow,
  route?: CatalogModelRoute,
): boolean {
  const kind = (worker as { worker_kind?: string }).worker_kind;
  const routeKind = route?.kind as string | undefined;
  const abilities = route?.abilities as { local?: boolean } | undefined;
  return (
    kind === 'local_tool' ||
    routeKind === 'local_tool' ||
    abilities?.local === true ||
    worker.model_route === 'tool.local' ||
    worker.model_route?.startsWith('tool.') === true ||
    worker.model_route === 'lm.utility-local'
  );
}

/** Model column: display name + provider model id(s). */
export function formatModelCell(
  worker: CatalogWorkerRow,
  modelRoutes?: Record<string, CatalogModelRoute>,
): { title: string; subtitle: string } {
  const route = worker.model_route ? modelRoutes?.[worker.model_route] : undefined;

  if (isLocalToolWorker(worker, route)) {
    const title =
      (typeof worker.model_display_name === 'string' && worker.model_display_name) ||
      (typeof route?.display_name_zh === 'string' && route.display_name_zh) ||
      route?.display_name ||
      '本地工具（無 AI 模型）';
    return { title: String(title), subtitle: 'local_tool · 無 provider binding' };
  }

  if (route?.deferred) {
    const title =
      (typeof worker.model_display_name === 'string' && worker.model_display_name) ||
      route?.display_name ||
      '尚未綁定';
    return { title: String(title), subtitle: 'deferred · unbound' };
  }

  const bindings =
    (worker.bindings && worker.bindings.length > 0
      ? worker.bindings
      : route?.bindings) || [];
  const title =
    (typeof worker.model_display_name === 'string' && worker.model_display_name) ||
    route?.display_name ||
    worker.logical_model_id ||
    route?.logical_model_id ||
    '—';

  if (bindings.length === 0) {
    return {
      title: String(title),
      subtitle: worker.logical_model_id || worker.model_route || '',
    };
  }

  const subtitle = bindings
    .slice()
    .sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99))
    .map((b) =>
      b.provider && b.provider_model_id
        ? `${b.provider}: ${b.provider_model_id}`
        : b.provider_model_id || b.provider || '',
    )
    .filter(Boolean)
    .join(' · ');

  return { title: String(title), subtitle };
}

export function parseCsvList(value: string): string[] {
  return value
    .split(/[,，\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function listToCsv(values: string[] | undefined): string {
  return (values ?? []).join(', ');
}
