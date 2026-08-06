import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  adminApi,
  type CatalogModelRoute,
  type CatalogRateCard,
  type CatalogWorkerRow,
} from '../lib/api';
import {
  formatCreditExamples,
  formatModelCell,
  formatPersonNameCell,
  formatTier,
  formatWorkerStatus,
  resolveRateCardIds,
} from '../lib/catalog-display';

type SortKey = 'person' | 'role' | 'tier' | 'model' | 'credits' | 'status';
type SortDir = 'asc' | 'desc';

const TIER_ORDER = ['intern', 'junior', 'mid', 'senior', 'utility'] as const;
const STATUS_ORDER = ['啟用', '草稿', '未開放', '停用'] as const;

function workerProviders(
  worker: CatalogWorkerRow,
  modelRoutes: Record<string, CatalogModelRoute>,
): string[] {
  const route = worker.model_route ? modelRoutes[worker.model_route] : undefined;
  const bindings =
    (worker.bindings && worker.bindings.length > 0
      ? worker.bindings
      : route?.bindings) || [];
  return [...new Set(bindings.map((b) => b.provider).filter(Boolean) as string[])];
}

function creditSortValue(
  worker: CatalogWorkerRow,
  rateCards: Record<string, CatalogRateCard>,
  modelRoutes: Record<string, CatalogModelRoute>,
): number {
  const ids = resolveRateCardIds(worker, modelRoutes);
  let min = Number.POSITIVE_INFINITY;
  for (const id of ids) {
    const card = rateCards[id];
    if (!card) continue;
    const n = Number(card.credits_per_unit_block ?? 0);
    if (Number.isFinite(n) && n < min) min = n;
  }
  return min === Number.POSITIVE_INFINITY ? -1 : min;
}

function statusKey(worker: CatalogWorkerRow): string {
  return formatWorkerStatus(worker).label;
}

function compareText(a: string, b: string): number {
  return a.localeCompare(b, 'zh-Hant', { sensitivity: 'base', numeric: true });
}

export function WorkersPage() {
  const navigate = useNavigate();
  const [workers, setWorkers] = useState<CatalogWorkerRow[]>([]);
  const [rateCards, setRateCards] = useState<Record<string, CatalogRateCard>>({});
  const [modelRoutes, setModelRoutes] = useState<Record<string, CatalogModelRoute>>({});
  const [version, setVersion] = useState<string>('');
  const [publishedVersion, setPublishedVersion] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [tierFilter, setTierFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [modalityFilter, setModalityFilter] = useState('');
  const [providerFilter, setProviderFilter] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('role');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  const draftDirty = useMemo(
    () => Boolean(version && publishedVersion && version !== publishedVersion),
    [version, publishedVersion],
  );

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [draft, published] = await Promise.all([
        adminApi.getDraftCatalog(),
        adminApi.getPublishedCatalog(),
      ]);
      setWorkers(draft.catalog.workers);
      setRateCards(draft.catalog.rate_cards ?? {});
      setModelRoutes(draft.catalog.model_routes ?? {});
      setVersion(draft.catalog_version);
      setPublishedVersion(published.catalog_version);
    } catch (err) {
      setError(err instanceof Error ? err.message : '載入失敗');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function onPublish() {
    setPublishing(true);
    setMessage(null);
    setError(null);
    try {
      await adminApi.publishCatalog('從營運台發布');
      setMessage('已發布');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : '發布失敗');
    } finally {
      setPublishing(false);
    }
  }

  const filterOptions = useMemo(() => {
    const roles = new Map<string, string>();
    const tiers = new Set<string>();
    const modalities = new Set<string>();
    const providers = new Set<string>();

    for (const w of workers) {
      const roleKey = w.role_family || w.role_family_zh || w.display_name || '';
      if (roleKey) {
        roles.set(roleKey, w.role_family_zh || w.display_name || w.role_family || roleKey);
      }
      if (w.tier) tiers.add(w.tier);
      for (const m of w.input_modalities || []) modalities.add(m);
      for (const m of w.output_modalities || []) modalities.add(m);
      if (w.modality) modalities.add(w.modality);
      for (const p of workerProviders(w, modelRoutes)) providers.add(p);
    }

    return {
      roles: [...roles.entries()].sort((a, b) => compareText(a[1], b[1])),
      tiers: [...tiers].sort(
        (a, b) =>
          (TIER_ORDER.indexOf(a as (typeof TIER_ORDER)[number]) + 1 || 99) -
          (TIER_ORDER.indexOf(b as (typeof TIER_ORDER)[number]) + 1 || 99),
      ),
      modalities: [...modalities].sort(compareText),
      providers: [...providers].sort(compareText),
    };
  }, [workers, modelRoutes]);

  const filteredSorted = useMemo(() => {
    const q = search.trim().toLowerCase();

    const filtered = workers.filter((worker) => {
      if (roleFilter) {
        const roleKey = worker.role_family || worker.role_family_zh || worker.display_name || '';
        if (roleKey !== roleFilter) return false;
      }
      if (tierFilter && worker.tier !== tierFilter) return false;
      if (statusFilter && statusKey(worker) !== statusFilter) return false;
      if (modalityFilter) {
        const mods = [
          ...(worker.input_modalities || []),
          ...(worker.output_modalities || []),
          worker.modality || '',
        ];
        if (!mods.includes(modalityFilter)) return false;
      }
      if (providerFilter) {
        if (!workerProviders(worker, modelRoutes).includes(providerFilter)) return false;
      }
      if (q) {
        const model = formatModelCell(worker, modelRoutes);
        const hay = [
          worker.id,
          formatPersonNameCell(worker),
          worker.role_family,
          worker.role_family_zh,
          worker.role_title,
          worker.display_name,
          worker.model_route,
          worker.logical_model_id,
          model.title,
          model.subtitle,
          ...(worker.legacy_ids || []),
          ...workerProviders(worker, modelRoutes),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const dir = sortDir === 'asc' ? 1 : -1;
    filtered.sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'person':
          cmp = compareText(formatPersonNameCell(a), formatPersonNameCell(b));
          break;
        case 'role': {
          const ra = a.role_family_zh || a.display_name || a.role_family || '';
          const rb = b.role_family_zh || b.display_name || b.role_family || '';
          cmp = compareText(ra, rb);
          if (cmp === 0) cmp = compareText(a.role_title || '', b.role_title || '');
          break;
        }
        case 'tier': {
          const ia = TIER_ORDER.indexOf(a.tier as (typeof TIER_ORDER)[number]);
          const ib = TIER_ORDER.indexOf(b.tier as (typeof TIER_ORDER)[number]);
          cmp = (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
          if (cmp === 0) cmp = compareText(a.tier || '', b.tier || '');
          break;
        }
        case 'model': {
          const ma = formatModelCell(a, modelRoutes);
          const mb = formatModelCell(b, modelRoutes);
          cmp = compareText(ma.title, mb.title);
          if (cmp === 0) cmp = compareText(ma.subtitle, mb.subtitle);
          break;
        }
        case 'credits':
          cmp =
            creditSortValue(a, rateCards, modelRoutes) -
            creditSortValue(b, rateCards, modelRoutes);
          break;
        case 'status': {
          const sa = statusKey(a);
          const sb = statusKey(b);
          const ia = STATUS_ORDER.indexOf(sa as (typeof STATUS_ORDER)[number]);
          const ib = STATUS_ORDER.indexOf(sb as (typeof STATUS_ORDER)[number]);
          cmp = (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
          break;
        }
        default:
          cmp = 0;
      }
      if (cmp === 0) cmp = compareText(a.id, b.id);
      return cmp * dir;
    });

    return filtered;
  }, [
    workers,
    modelRoutes,
    rateCards,
    search,
    roleFilter,
    tierFilter,
    statusFilter,
    modalityFilter,
    providerFilter,
    sortKey,
    sortDir,
  ]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  }

  function sortIndicator(key: SortKey): string {
    if (sortKey !== key) return '';
    return sortDir === 'asc' ? ' ▲' : ' ▼';
  }

  function clearFilters() {
    setSearch('');
    setRoleFilter('');
    setTierFilter('');
    setStatusFilter('');
    setModalityFilter('');
    setProviderFilter('');
  }

  const hasActiveFilters =
    Boolean(search.trim()) ||
    Boolean(roleFilter) ||
    Boolean(tierFilter) ||
    Boolean(statusFilter) ||
    Boolean(modalityFilter) ||
    Boolean(providerFilter);

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>員工</h2>
          <p>
            每位員工綁定<strong>恰好一個</strong>邏輯模型；同職稱／職級可有多名員工（不同模型與人名）。
            編輯後若有未發布變更，可點「發布變更」讓 consumer 讀到新版本。
          </p>
        </div>
        <div className="toolbar">
          {draftDirty ? (
            <button type="button" className="btn btn-secondary" disabled={publishing} onClick={() => void onPublish()}>
              {publishing ? '發布中…' : '發布變更'}
            </button>
          ) : null}
          <button type="button" className="btn" onClick={() => navigate('/workers/new')}>
            新增員工
          </button>
        </div>
      </div>

      {error ? <p className="error">{error}</p> : null}
      {message ? <p style={{ color: 'var(--ok)' }}>{message}</p> : null}

      <div className="filters-bar">
        <div className="field filter-search">
          <label htmlFor="worker-search">搜尋</label>
          <input
            id="worker-search"
            type="search"
            placeholder="人名、ID、模型…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="filter-role">角色</label>
          <select
            id="filter-role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
          >
            <option value="">全部</option>
            {filterOptions.roles.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="filter-tier">職級</label>
          <select
            id="filter-tier"
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value)}
          >
            <option value="">全部</option>
            {filterOptions.tiers.map((t) => (
              <option key={t} value={t}>
                {formatTier(t)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="filter-status">狀態</label>
          <select
            id="filter-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">全部</option>
            {STATUS_ORDER.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="filter-modality">模態</label>
          <select
            id="filter-modality"
            value={modalityFilter}
            onChange={(e) => setModalityFilter(e.target.value)}
          >
            <option value="">全部</option>
            {filterOptions.modalities.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="filter-provider">Provider</label>
          <select
            id="filter-provider"
            value={providerFilter}
            onChange={(e) => setProviderFilter(e.target.value)}
          >
            <option value="">全部</option>
            {filterOptions.providers.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
        {hasActiveFilters ? (
          <button type="button" className="btn btn-secondary filter-clear" onClick={clearFilters}>
            清除篩選
          </button>
        ) : null}
      </div>

      <div className="panel">
        {loading ? (
          <div className="empty">載入中…</div>
        ) : filteredSorted.length === 0 ? (
          <div className="empty">
            {workers.length === 0 ? '尚無員工' : '沒有符合篩選條件的員工'}
          </div>
        ) : (
          <>
            <div className="table-meta">
              顯示 {filteredSorted.length} / {workers.length} 位
            </div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>
                      <button type="button" className="th-sort" onClick={() => toggleSort('person')}>
                        人名{sortIndicator('person')}
                      </button>
                    </th>
                    <th>
                      <button type="button" className="th-sort" onClick={() => toggleSort('role')}>
                        角色／職稱{sortIndicator('role')}
                      </button>
                    </th>
                    <th>
                      <button type="button" className="th-sort" onClick={() => toggleSort('tier')}>
                        職級{sortIndicator('tier')}
                      </button>
                    </th>
                    <th>
                      <button type="button" className="th-sort" onClick={() => toggleSort('model')}>
                        模型{sortIndicator('model')}
                      </button>
                    </th>
                    <th>輸入</th>
                    <th>輸出</th>
                    <th>
                      <button type="button" className="th-sort" onClick={() => toggleSort('credits')}>
                        收費{sortIndicator('credits')}
                      </button>
                    </th>
                    <th>
                      <button type="button" className="th-sort" onClick={() => toggleSort('status')}>
                        狀態{sortIndicator('status')}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSorted.map((worker) => {
                    const status = formatWorkerStatus(worker);
                    const model = formatModelCell(worker, modelRoutes);
                    const rateIds = resolveRateCardIds(worker, modelRoutes);
                    return (
                      <tr
                        key={worker.id}
                        className="row-link"
                        onClick={() => navigate(`/workers/${encodeURIComponent(worker.id)}`)}
                      >
                        <td>
                          <Link
                            to={`/workers/${encodeURIComponent(worker.id)}`}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <strong>{formatPersonNameCell(worker)}</strong>
                          </Link>
                          <div className="muted" style={{ fontSize: 12 }}>
                            {worker.id}
                          </div>
                        </td>
                        <td>
                          {worker.role_family_zh || worker.display_name || worker.role_family || '—'}
                          {worker.role_title ? (
                            <div className="muted" style={{ fontSize: 12 }}>
                              {worker.role_title}
                            </div>
                          ) : null}
                        </td>
                        <td>{formatTier(worker.tier)}</td>
                        <td>
                          <div>{model.title}</div>
                          {model.subtitle ? (
                            <div className="muted" style={{ fontSize: 12 }}>
                              <code>{model.subtitle}</code>
                            </div>
                          ) : null}
                        </td>
                        <td>
                          <div className="chip-row" style={{ minHeight: 0, padding: 0 }}>
                            {(worker.input_modalities || []).length === 0 ? (
                              <span className="muted">—</span>
                            ) : (
                              (worker.input_modalities || []).map((m) => (
                                <span key={`in-${worker.id}-${m}`} className="chip">
                                  {m}
                                </span>
                              ))
                            )}
                          </div>
                        </td>
                        <td>
                          <div className="chip-row" style={{ minHeight: 0, padding: 0 }}>
                            {(worker.output_modalities || []).length === 0 ? (
                              <span className="muted">—</span>
                            ) : (
                              (worker.output_modalities || []).map((m) => (
                                <span key={`out-${worker.id}-${m}`} className="chip">
                                  {m}
                                </span>
                              ))
                            )}
                          </div>
                        </td>
                        <td className="credits-cell">
                          {formatCreditExamples(rateIds, rateCards)}
                        </td>
                        <td>
                          <span
                            className={`badge ${status.kind === 'ok' ? 'ok' : ''} ${status.kind === 'danger' ? 'danger' : ''}`}
                          >
                            {status.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
