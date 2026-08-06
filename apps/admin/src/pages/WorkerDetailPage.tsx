import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AdminApiError,
  adminApi,
  type CatalogModelRoute,
  type CatalogProviderBinding,
  type CatalogRateCard,
  type CatalogWorkerRow,
} from '../lib/api';
import { listToCsv, parseCsvList, personNames } from '../lib/catalog-display';

type BindingForm = {
  provider: string;
  provider_model_id: string;
  priority: string;
  cost_prompt: string;
  cost_completion: string;
  cost_unit: string;
  cost_unit_label: string;
  config_overrides_json: string;
};

type FormState = {
  person_en: string;
  person_zh_tw: string;
  person_zh_cn: string;
  display_name: string;
  role_family: string;
  role_family_zh: string;
  role_title: string;
  tier: string;
  status: string;
  enabled: boolean;
  executable: boolean;
  model_route: string;
  logical_model_id: string;
  description: string;
  base_prompt: string;
  specialties: string;
  search_tags: string;
  context_window: string;
  avatar_url: string;
  sort_order: string;
  featured: boolean;
  visibility: string;
  notes: string;
  rate_card_ids: string;
  bindings: BindingForm[];
};

function formatCredits(n: number | undefined | null): string {
  if (n == null || Number.isNaN(Number(n))) return '—';
  return Number(n).toFixed(2);
}

function rateUnitLabel(card: CatalogRateCard): string {
  const unit = card.unit || '—';
  const block = card.unit_block_size ?? 1;
  if (unit === 'token' && block === 1000) return 'Credits / 1k tokens';
  if (unit === 'image') {
    const res = card.resolution ? ` (${String(card.resolution)})` : '';
    return `Credits / image${res}`;
  }
  if (unit === 'second') return 'Credits / second';
  if (unit === 'query') return 'Credits / query';
  if (unit === 'page') return 'Credits / page';
  if (unit === 'byte' && block === 1000) return 'Credits / 1k bytes';
  return `Credits / ${unit} (block ${block})`;
}

/** Provider cost status — never call a model “free” unless USD cost is 0. */
function providerCostLabel(bindings: BindingForm[]): string {
  if (bindings.length === 0) return '無 provider 成本資料';
  const flags = bindings.map((b) => {
    const p = b.cost_prompt === '' ? null : Number(b.cost_prompt);
    const c = b.cost_completion === '' ? null : Number(b.cost_completion);
    const u = b.cost_unit === '' ? null : Number(b.cost_unit);
    const known = [p, c, u].some((n) => n != null && Number.isFinite(n));
    if (!known) return 'unknown';
    const allZero =
      (p == null || p === 0) && (c == null || c === 0) && (u == null || u === 0);
    return allZero ? 'free' : 'paid';
  });
  if (flags.every((f) => f === 'free')) return 'provider 免費（$0）';
  if (flags.every((f) => f === 'paid')) return 'provider 付費（非免費模型）';
  if (flags.some((f) => f === 'free') && flags.some((f) => f === 'paid')) {
    return '混合：部分 provider $0、部分付費（勿稱雙端免費）';
  }
  return 'provider 成本未完全標註';
}

function productCreditsLabel(
  rateCardIds: string[],
  allCards: Record<string, CatalogRateCard>,
): string {
  if (!rateCardIds.length) return '用戶 Credits：未綁定 rate card';
  const credits = rateCardIds.map((id) => allCards[id]?.credits_per_unit_block);
  if (credits.every((n) => n === 0)) {
    const basis = rateCardIds.map((id) => allCards[id]?.basis).filter(Boolean);
    if (basis.includes('free_provider')) {
      return '用戶 Credits：0（intern／真免費 tier）';
    }
    if (basis.includes('local_utility')) {
      return '用戶 Credits：0（本地工具）';
    }
    return '用戶 Credits：0（請核對是否為真免費或促銷吸收）';
  }
  const parts = rateCardIds.map((id) => {
    const card = allCards[id];
    if (!card) return id;
    return `${id}=${formatCredits(card.credits_per_unit_block)}`;
  });
  return `用戶 Credits：${parts.join(' · ')}`;
}

function bindingToForm(b: CatalogProviderBinding): BindingForm {
  return {
    provider: b.provider || '',
    provider_model_id: b.provider_model_id || '',
    priority: b.priority == null ? '1' : String(b.priority),
    cost_prompt:
      b.cost_basis_usd_per_m_prompt != null ? String(b.cost_basis_usd_per_m_prompt) : '',
    cost_completion:
      b.cost_basis_usd_per_m_completion != null
        ? String(b.cost_basis_usd_per_m_completion)
        : '',
    cost_unit: b.cost_basis_usd_per_unit != null ? String(b.cost_basis_usd_per_unit) : '',
    cost_unit_label: b.cost_unit || '',
    config_overrides_json: b.config_overrides
      ? JSON.stringify(b.config_overrides, null, 2)
      : '',
  };
}

function emptyBinding(): BindingForm {
  return {
    provider: '',
    provider_model_id: '',
    priority: '1',
    cost_prompt: '',
    cost_completion: '',
    cost_unit: '',
    cost_unit_label: '',
    config_overrides_json: '',
  };
}

function workerToForm(worker: CatalogWorkerRow): FormState {
  const names = personNames(worker);
  const bindings =
    worker.bindings && worker.bindings.length > 0
      ? worker.bindings.map(bindingToForm)
      : [];
  return {
    person_en: names.en,
    person_zh_tw: names.zhTW,
    person_zh_cn: names.zhCN,
    display_name: worker.display_name || '',
    role_family: worker.role_family || '',
    role_family_zh: worker.role_family_zh || '',
    role_title: worker.role_title || '',
    tier: worker.tier || 'junior',
    status: worker.status || (worker.executable ? 'active' : 'draft'),
    enabled: worker.enabled !== false,
    executable: Boolean(worker.executable),
    model_route: worker.model_route || '',
    logical_model_id: worker.logical_model_id || '',
    description: (worker.description as string) || '',
    base_prompt: worker.base_prompt || '',
    specialties: listToCsv(worker.specialties),
    search_tags: listToCsv(worker.search_tags),
    context_window:
      worker.context_window == null || worker.context_window === undefined
        ? ''
        : String(worker.context_window),
    avatar_url: worker.avatar_url || '',
    sort_order: worker.sort_order == null ? '' : String(worker.sort_order),
    featured: Boolean(worker.featured),
    visibility: worker.visibility || 'public',
    notes: worker.notes || '',
    rate_card_ids: listToCsv(worker.rate_card_ids),
    bindings,
  };
}

function parseBindings(forms: BindingForm[]): CatalogProviderBinding[] {
  return forms
    .filter((b) => b.provider.trim() && b.provider_model_id.trim())
    .map((b, index) => {
      const binding: CatalogProviderBinding = {
        provider: b.provider.trim(),
        provider_model_id: b.provider_model_id.trim(),
        priority: b.priority.trim() ? Number(b.priority) : index + 1,
      };
      if (b.cost_prompt) binding.cost_basis_usd_per_m_prompt = Number(b.cost_prompt);
      if (b.cost_completion) {
        binding.cost_basis_usd_per_m_completion = Number(b.cost_completion);
      }
      if (b.cost_unit) binding.cost_basis_usd_per_unit = Number(b.cost_unit);
      if (b.cost_unit_label.trim()) binding.cost_unit = b.cost_unit_label.trim();
      if (b.config_overrides_json.trim()) {
        binding.config_overrides = JSON.parse(b.config_overrides_json) as Record<
          string,
          unknown
        >;
      }
      return binding;
    });
}

function modalityList(
  worker: CatalogWorkerRow | null,
  modelRoute: CatalogModelRoute | null,
  kind: 'input' | 'output',
): string[] {
  const fromWorker =
    kind === 'input' ? worker?.input_modalities : worker?.output_modalities;
  if (fromWorker && fromWorker.length > 0) return fromWorker;
  const ab = modelRoute?.abilities as
    | { input_modalities?: string[]; output_modalities?: string[] }
    | undefined;
  return (kind === 'input' ? ab?.input_modalities : ab?.output_modalities) ?? [];
}

export function WorkerDetailPage() {
  const { workerId = '' } = useParams();
  const navigate = useNavigate();
  const [worker, setWorker] = useState<CatalogWorkerRow | null>(null);
  const [modelRoute, setModelRoute] = useState<CatalogModelRoute | null>(null);
  const [rateCards, setRateCards] = useState<Record<string, CatalogRateCard>>({});
  const [form, setForm] = useState<FormState | null>(null);
  const [rateEdits, setRateEdits] = useState<Record<string, { credits: string; block: string }>>(
    {},
  );
  const [configJson, setConfigJson] = useState('');
  const [abilitiesJson, setAbilitiesJson] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const data = await adminApi.getWorker(workerId);
      setWorker(data.worker);
      setModelRoute(data.model_route);
      setRateCards(data.rate_cards);
      setForm(workerToForm(data.worker));
      const edits: Record<string, { credits: string; block: string }> = {};
      for (const [id, card] of Object.entries(data.rate_cards)) {
        edits[id] = {
          credits: formatCredits(card.credits_per_unit_block ?? 0),
          block: String(card.unit_block_size ?? 1),
        };
      }
      setRateEdits(edits);
      setConfigJson(
        data.model_route?.config_schema
          ? JSON.stringify(data.model_route.config_schema, null, 2)
          : '',
      );
      setAbilitiesJson(
        data.model_route?.abilities
          ? JSON.stringify(data.model_route.abilities, null, 2)
          : data.worker.abilities
            ? JSON.stringify(data.worker.abilities, null, 2)
            : '',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : '載入失敗');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [workerId]);

  function updateField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  }

  function updateBinding(index: number, patch: Partial<BindingForm>) {
    setForm((prev) => {
      if (!prev) return prev;
      const bindings = prev.bindings.map((b, i) => (i === index ? { ...b, ...patch } : b));
      return { ...prev, bindings };
    });
  }

  const inputMods = useMemo(
    () => modalityList(worker, modelRoute, 'input'),
    [worker, modelRoute],
  );
  const outputMods = useMemo(
    () => modalityList(worker, modelRoute, 'output'),
    [worker, modelRoute],
  );

  const isLocalTool =
    (worker as { worker_kind?: string } | null)?.worker_kind === 'local_tool' ||
    modelRoute?.kind === 'local_tool' ||
    (modelRoute?.abilities as { local?: boolean } | undefined)?.local === true ||
    form?.model_route === 'tool.local' ||
    form?.model_route?.startsWith('tool.') === true ||
    form?.model_route === 'lm.utility-local';

  const providerSummary = useMemo(() => {
    const bindings =
      (form?.bindings && form.bindings.length > 0
        ? form.bindings
        : (worker?.bindings || modelRoute?.bindings || []).map((b) => ({
            provider: b.provider || '',
            provider_model_id: b.provider_model_id || '',
            priority: b.priority == null ? '' : String(b.priority),
          }))) || [];
    const providers = [
      ...new Set(bindings.map((b) => b.provider).filter(Boolean)),
    ];
    return { bindings, providers, multi: providers.length >= 2 };
  }, [form?.bindings, worker?.bindings, modelRoute?.bindings]);

  const logicalLabel = String(
    isLocalTool
      ? modelRoute?.display_name_zh ||
          modelRoute?.display_name ||
          worker?.model_display_name ||
          '本地工具（無 AI 模型）'
      : modelRoute?.display_name ||
          modelRoute?.logical_model_id ||
          form?.logical_model_id ||
          worker?.logical_model_id ||
          '—',
  );

  async function onSave(e: FormEvent) {
    e.preventDefault();
    if (!form || !worker) return;
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const bindings = isLocalTool ? [] : parseBindings(form.bindings);

      const patch: Partial<CatalogWorkerRow> = {
        person_names: {
          en: form.person_en.trim(),
          'zh-TW': form.person_zh_tw.trim(),
          'zh-CN': form.person_zh_cn.trim(),
        },
        person_name: form.person_en.trim(),
        person_name_zh: form.person_zh_tw.trim(),
        person_name_zh_cn: form.person_zh_cn.trim(),
        display_name: form.display_name.trim() || undefined,
        role_family: form.role_family.trim() || undefined,
        role_family_zh: form.role_family_zh.trim() || undefined,
        role_title: form.role_title.trim() || undefined,
        tier: form.tier,
        // Modalities are derived from the logical model (read-only chips); keep in sync on save.
        input_modalities: inputMods,
        output_modalities: outputMods,
        status: form.status as CatalogWorkerRow['status'],
        enabled: form.enabled,
        executable: form.executable,
        model_route: form.model_route.trim() || undefined,
        logical_model_id: isLocalTool
          ? null
          : form.logical_model_id.trim() || undefined,
        description: form.description.trim() || undefined,
        base_prompt: form.base_prompt,
        specialties: parseCsvList(form.specialties),
        search_tags: parseCsvList(form.search_tags),
        context_window: form.context_window.trim()
          ? Number(form.context_window)
          : null,
        avatar_url: form.avatar_url.trim() || undefined,
        sort_order: form.sort_order.trim() ? Number(form.sort_order) : undefined,
        featured: form.featured,
        visibility: form.visibility as CatalogWorkerRow['visibility'],
        notes: form.notes.trim() || undefined,
        rate_card_ids: parseCsvList(form.rate_card_ids),
        bindings,
      };

      await adminApi.patchWorker(worker.id, patch);

      for (const [rateId, edit] of Object.entries(rateEdits)) {
        await adminApi.patchRateCard(rateId, {
          credits_per_unit_block: Number(edit.credits),
          unit_block_size: Number(edit.block),
        });
      }

      if (worker.model_route || form.model_route.trim()) {
        const routeId = form.model_route.trim() || worker.model_route!;
        const routePatch: Partial<CatalogModelRoute> = {};
        if (configJson.trim()) {
          routePatch.config_schema = JSON.parse(configJson) as Record<string, unknown>;
        }
        if (abilitiesJson.trim()) {
          routePatch.abilities = JSON.parse(abilitiesJson) as Record<string, unknown>;
        }
        // Keep route bindings in sync with worker when editing (same logical model).
        if (bindings.length > 0) {
          routePatch.bindings = bindings;
        }
        if (Object.keys(routePatch).length > 0) {
          await adminApi.patchModelRoute(routeId, routePatch);
        }
      }

      setMessage('已儲存至 draft（尚未發布）');
      await load();
    } catch (err) {
      if (err instanceof SyntaxError) {
        setError('config_schema／abilities／binding config_overrides 必須是合法 JSON');
      } else if (err instanceof AdminApiError) {
        setError(`${err.message}${err.details ? ` — ${JSON.stringify(err.details)}` : ''}`);
      } else {
        setError(err instanceof Error ? err.message : '儲存失敗');
      }
    } finally {
      setSaving(false);
    }
  }

  if (loading || !form) {
    return (
      <div>
        <div className="page-header">
          <div>
            <h2>員工詳情</h2>
            <p>
              <Link to="/workers">← 返回員工列表</Link>
            </p>
          </div>
        </div>
        {error ? <p className="error">{error}</p> : <div className="empty">載入中…</div>}
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>編輯員工</h2>
          <p>
            <Link to="/workers">← 返回員工列表</Link>
            <span className="muted"> · {worker?.id}</span>
            {worker?.legacy_ids?.length ? (
              <span className="muted"> · legacy: {worker.legacy_ids.join(', ')}</span>
            ) : null}
          </p>
        </div>
        <div className="toolbar">
          <button type="button" className="btn btn-secondary" onClick={() => navigate('/workers')}>
            取消
          </button>
          <button type="submit" form="worker-edit-form" className="btn" disabled={saving}>
            {saving ? '儲存中…' : '儲存 draft'}
          </button>
        </div>
      </div>

      {error ? <p className="error">{error}</p> : null}
      {message ? <p style={{ color: 'var(--ok)' }}>{message}</p> : null}

      <section className="panel form-section" style={{ marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>
          {isLocalTool ? '本地工具（非 AI 模型）' : '單一邏輯模型（不可混用）'}
        </h3>
        <p style={{ fontSize: 18, fontWeight: 600, margin: '8px 0' }}>{logicalLabel}</p>
        {isLocalTool ? (
          <p className="muted" style={{ margin: '0 0 12px' }}>
            此員工為確定性本地步驟（PDF 組裝／影片 mux 等），<strong>不是</strong> AI
            模型。route：<code>{form.model_route || 'tool.local'}</code>
            {' · '}kind：<code>local_tool</code> · 無 logical_model_id／無 provider binding。
          </p>
        ) : (
          <>
            <p className="muted" style={{ margin: '0 0 8px' }}>
              route：<code>{form.model_route || '—'}</code>
              {modelRoute?.logical_model_id ? (
                <>
                  {' '}
                  · logical_model_id：<code>{modelRoute.logical_model_id}</code>
                </>
              ) : null}
              {form.context_window ? <> · context：{form.context_window}</> : null}
              {providerSummary.providers.length > 0 ? (
                <>
                  {' '}
                  · providers：
                  <code>{providerSummary.providers.join(' + ')}</code>
                </>
              ) : null}
            </p>
            <p className="muted" style={{ margin: '0 0 12px' }}>
              {productCreditsLabel(parseCsvList(form.rate_card_ids), rateCards)}
              {' · '}
              {providerCostLabel(form.bindings)}
              {(worker as { pricing_class?: string } | null)?.pricing_class ? (
                <>
                  {' '}
                  · class：
                  <code>{(worker as { pricing_class?: string }).pricing_class}</code>
                </>
              ) : null}
            </p>
          </>
        )}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <span className="muted" style={{ fontSize: 12 }}>
            輸入
          </span>
          {inputMods.length === 0 ? (
            <span className="badge">—</span>
          ) : (
            inputMods.map((m) => (
              <span key={`in-${m}`} className="chip">
                {m}
              </span>
            ))
          )}
          <span className="muted" style={{ fontSize: 12, marginLeft: 8 }}>
            輸出
          </span>
          {outputMods.length === 0 ? (
            <span className="badge">—</span>
          ) : (
            outputMods.map((m) => (
              <span key={`out-${m}`} className="chip">
                {m}
              </span>
            ))
          )}
        </div>
      </section>

      <form id="worker-edit-form" className="form-grid" onSubmit={(e) => void onSave(e)}>
        <section className="panel form-section">
          <h3>人名（結構化）</h3>
          <div className="field-row">
            <div className="field">
              <label htmlFor="person_en">English</label>
              <input
                id="person_en"
                value={form.person_en}
                onChange={(e) => updateField('person_en', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="person_zh_tw">繁體中文</label>
              <input
                id="person_zh_tw"
                value={form.person_zh_tw}
                onChange={(e) => updateField('person_zh_tw', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="person_zh_cn">简体中文</label>
              <input
                id="person_zh_cn"
                value={form.person_zh_cn}
                onChange={(e) => updateField('person_zh_cn', e.target.value)}
              />
            </div>
          </div>
        </section>

        <section className="panel form-section">
          <h3>角色／職級／模態（屬性，非唯一鍵）</h3>
          <p className="muted" style={{ marginTop: -4 }}>
            同職稱可對應多名員工；唯一身分是上方模型 + 員工 id。
          </p>
          <div className="field-row">
            <div className="field">
              <label htmlFor="display_name">角色顯示名</label>
              <input
                id="display_name"
                value={form.display_name}
                onChange={(e) => updateField('display_name', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="role_title">職稱</label>
              <input
                id="role_title"
                value={form.role_title}
                onChange={(e) => updateField('role_title', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="tier">職級</label>
              <select
                id="tier"
                value={form.tier}
                onChange={(e) => updateField('tier', e.target.value)}
              >
                <option value="intern">實習生</option>
                <option value="junior">初級</option>
                <option value="mid">中級</option>
                <option value="senior">高級</option>
                <option value="utility">工具</option>
              </select>
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="role_family">role_family</label>
              <input
                id="role_family"
                value={form.role_family}
                onChange={(e) => updateField('role_family', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="role_family_zh">角色族（中文）</label>
              <input
                id="role_family_zh"
                value={form.role_family_zh}
                onChange={(e) => updateField('role_family_zh', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="status">狀態</label>
              <select
                id="status"
                value={form.status}
                onChange={(e) => updateField('status', e.target.value)}
              >
                <option value="active">啟用</option>
                <option value="draft">草稿</option>
                <option value="disabled">停用</option>
              </select>
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label>輸入模態（來自模型，唯讀）</label>
              <div className="chip-row" aria-label="input modalities">
                {inputMods.length === 0 ? (
                  <span className="badge">—</span>
                ) : (
                  inputMods.map((m) => (
                    <span key={`form-in-${m}`} className="chip">
                      {m}
                    </span>
                  ))
                )}
              </div>
            </div>
            <div className="field">
              <label>輸出模態（來自模型，唯讀）</label>
              <div className="chip-row" aria-label="output modalities">
                {outputMods.length === 0 ? (
                  <span className="badge">—</span>
                ) : (
                  outputMods.map((m) => (
                    <span key={`form-out-${m}`} className="chip">
                      {m}
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
          <div className="field-row">
            <label className="check">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(e) => updateField('enabled', e.target.checked)}
              />
              enabled
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={form.executable}
                onChange={(e) => updateField('executable', e.target.checked)}
              />
              executable
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={form.featured}
                onChange={(e) => updateField('featured', e.target.checked)}
              />
              featured（可選）
            </label>
          </div>
        </section>

        <section className="panel form-section">
          <h3>說明／Prompt／Tags</h3>
          <div className="field">
            <label htmlFor="description">Description</label>
            <textarea
              id="description"
              rows={2}
              value={form.description}
              onChange={(e) => updateField('description', e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="base_prompt">
              base_prompt（跟隨用戶語言＋結構化詳答；勿角色扮演人設）
            </label>
            <textarea
              id="base_prompt"
              rows={6}
              value={form.base_prompt}
              onChange={(e) => updateField('base_prompt', e.target.value)}
            />
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="specialties">specialties（可選）</label>
              <input
                id="specialties"
                value={form.specialties}
                onChange={(e) => updateField('specialties', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="search_tags">search_tags（可選）</label>
              <input
                id="search_tags"
                value={form.search_tags}
                onChange={(e) => updateField('search_tags', e.target.value)}
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor="notes">內部備註 notes（可選）</label>
            <textarea
              id="notes"
              rows={2}
              value={form.notes}
              onChange={(e) => updateField('notes', e.target.value)}
            />
          </div>
        </section>

        <section className="panel form-section">
          <h3>模型路由鍵</h3>
          <div className="field-row">
            <div className="field">
              <label htmlFor="model_route">model_route（lm.*）</label>
              <input
                id="model_route"
                value={form.model_route}
                onChange={(e) => updateField('model_route', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="logical_model_id">logical_model_id</label>
              <input
                id="logical_model_id"
                value={form.logical_model_id}
                onChange={(e) => updateField('logical_model_id', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="context_window">context_window</label>
              <input
                id="context_window"
                value={form.context_window}
                onChange={(e) => updateField('context_window', e.target.value)}
                placeholder="可留空"
              />
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="avatar_url">avatar_url</label>
              <input
                id="avatar_url"
                value={form.avatar_url}
                onChange={(e) => updateField('avatar_url', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="sort_order">sort_order</label>
              <input
                id="sort_order"
                value={form.sort_order}
                onChange={(e) => updateField('sort_order', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="visibility">visibility</label>
              <select
                id="visibility"
                value={form.visibility}
                onChange={(e) => updateField('visibility', e.target.value)}
              >
                <option value="public">public</option>
                <option value="internal">internal</option>
                <option value="hidden">hidden</option>
              </select>
            </div>
          </div>
        </section>

        <section className="panel form-section">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0 }}>
              {isLocalTool
                ? 'Providers（本地工具 — 不適用）'
                : providerSummary.multi
                  ? `Providers／成本基準（${providerSummary.providers.length} 家）`
                  : 'Providers／成本基準（同一邏輯模型）'}
            </h3>
            {!isLocalTool ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() =>
                  updateField('bindings', [...form.bindings, emptyBinding()])
                }
              >
                新增 provider
              </button>
            ) : null}
          </div>
          {isLocalTool ? (
            <p className="muted">
              本地工具沒有 AI provider binding。請勿把假模型 id（例如 utility-local）填進來。
            </p>
          ) : (
            <p className="muted">
              可多 provider，但必須服務<strong>同一個</strong>邏輯模型。成本為設價用 USD，非用戶
              Credits。rate card 取<strong>最貴</strong> provider。可選 per-binding
              config_overrides（不改模型）。
              {providerSummary.multi ? (
                <>
                  {' '}
                  目前：
                  <code>{providerSummary.providers.join(' + ')}</code>
                </>
              ) : null}
            </p>
          )}
          {isLocalTool ? null : form.bindings.length === 0 ? (
            <p className="muted">尚無 binding — 按「新增 provider」</p>
          ) : (
            form.bindings.map((b, index) => (
              <div
                key={index}
                style={{
                  border: '1px solid var(--border, #ddd)',
                  borderRadius: 8,
                  padding: 12,
                  marginBottom: 12,
                }}
              >
                <div className="field-row">
                  <div className="field">
                    <label>provider</label>
                    <input
                      value={b.provider}
                      onChange={(e) => updateBinding(index, { provider: e.target.value })}
                      placeholder="openrouter / runware"
                    />
                  </div>
                  <div className="field">
                    <label>provider_model_id</label>
                    <input
                      value={b.provider_model_id}
                      onChange={(e) =>
                        updateBinding(index, { provider_model_id: e.target.value })
                      }
                    />
                  </div>
                  <div className="field">
                    <label>priority</label>
                    <input
                      value={b.priority}
                      onChange={(e) => updateBinding(index, { priority: e.target.value })}
                    />
                  </div>
                  <div className="field" style={{ maxWidth: 120, justifyContent: 'end' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() =>
                        updateField(
                          'bindings',
                          form.bindings.filter((_, i) => i !== index),
                        )
                      }
                    >
                      移除
                    </button>
                  </div>
                </div>
                <div className="field-row">
                  <div className="field">
                    <label>USD / M prompt</label>
                    <input
                      value={b.cost_prompt}
                      onChange={(e) => updateBinding(index, { cost_prompt: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label>USD / M completion</label>
                    <input
                      value={b.cost_completion}
                      onChange={(e) =>
                        updateBinding(index, { cost_completion: e.target.value })
                      }
                    />
                  </div>
                  <div className="field">
                    <label>USD / unit</label>
                    <input
                      value={b.cost_unit}
                      onChange={(e) => updateBinding(index, { cost_unit: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label>unit 標籤</label>
                    <input
                      value={b.cost_unit_label}
                      onChange={(e) =>
                        updateBinding(index, { cost_unit_label: e.target.value })
                      }
                      placeholder="image / second"
                    />
                  </div>
                </div>
                <div className="field">
                  <label>config_overrides JSON（可選）</label>
                  <textarea
                    rows={3}
                    value={b.config_overrides_json}
                    onChange={(e) =>
                      updateBinding(index, { config_overrides_json: e.target.value })
                    }
                    placeholder="{}"
                  />
                </div>
              </div>
            ))
          )}
        </section>

        <section className="panel form-section">
          <h3>Rate cards（用戶 Credits）</h3>
          <p className="muted" style={{ marginTop: -4 }}>
            公式：provider USD × 2 ×（1,000,000 Credits / $12）；token 顯示為 Credits／1k（兩位小數）。基準＝最貴
            provider binding。
          </p>
          <div className="field">
            <label htmlFor="rate_card_ids">rate_card_ids（逗號分隔）</label>
            <input
              id="rate_card_ids"
              value={form.rate_card_ids}
              onChange={(e) => updateField('rate_card_ids', e.target.value)}
            />
          </div>
          {Object.keys(rateCards).length === 0 ? (
            <p className="muted">尚無綁定 rate card</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Rate card</th>
                  <th>Credits（2dp）</th>
                  <th>Block size</th>
                  <th>顯示單位</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(rateCards).map(([id, card]) => (
                  <tr key={id}>
                    <td>
                      <code>{id}</code>
                      {card.provisional ? (
                        <div className="muted" style={{ fontSize: 12 }}>
                          provisional
                        </div>
                      ) : null}
                      {card.resolution ? (
                        <div className="muted" style={{ fontSize: 12 }}>
                          resolution: {String(card.resolution)}
                        </div>
                      ) : null}
                      {card.note ? (
                        <div className="muted" style={{ fontSize: 11, maxWidth: 360 }}>
                          {String(card.note)}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <input
                        className="credits-cell"
                        value={rateEdits[id]?.credits ?? ''}
                        onChange={(e) =>
                          setRateEdits((prev) => ({
                            ...prev,
                            [id]: {
                              credits: e.target.value,
                              block: prev[id]?.block ?? String(card.unit_block_size ?? 1),
                            },
                          }))
                        }
                      />
                    </td>
                    <td>
                      <input
                        value={rateEdits[id]?.block ?? ''}
                        onChange={(e) =>
                          setRateEdits((prev) => ({
                            ...prev,
                            [id]: {
                              credits:
                                prev[id]?.credits ?? formatCredits(card.credits_per_unit_block ?? 0),
                              block: e.target.value,
                            },
                          }))
                        }
                      />
                    </td>
                    <td>{rateUnitLabel(card)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="panel form-section">
          <h3>Config options／Abilities（掛 model_route）</h3>
          <div className="field-row">
            <div className="field">
              <label htmlFor="config_schema">config_schema JSON</label>
              <textarea
                id="config_schema"
                rows={10}
                value={configJson}
                onChange={(e) => setConfigJson(e.target.value)}
                placeholder="{}"
              />
            </div>
            <div className="field">
              <label htmlFor="abilities">abilities JSON</label>
              <textarea
                id="abilities"
                rows={10}
                value={abilitiesJson}
                onChange={(e) => setAbilitiesJson(e.target.value)}
                placeholder="{}"
              />
            </div>
          </div>
        </section>
      </form>
    </div>
  );
}
