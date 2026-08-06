import { type FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AdminApiError, adminApi } from '../lib/api';
import { parseCsvList } from '../lib/catalog-display';

export function WorkerCreatePage() {
  const navigate = useNavigate();
  const [id, setId] = useState('');
  const [personEn, setPersonEn] = useState('');
  const [personZhTw, setPersonZhTw] = useState('');
  const [personZhCn, setPersonZhCn] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [roleFamily, setRoleFamily] = useState('clerk');
  const [roleFamilyZh, setRoleFamilyZh] = useState('文書助手');
  const [roleTitle, setRoleTitle] = useState('');
  const [tier, setTier] = useState('junior');
  const [inputModalities, setInputModalities] = useState('text');
  const [outputModalities, setOutputModalities] = useState('text');
  const [modelRoute, setModelRoute] = useState('');
  const [logicalModelId, setLogicalModelId] = useState('');
  const [bindingProvider, setBindingProvider] = useState('openrouter');
  const [bindingModelId, setBindingModelId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const workerId = id.trim();
      if (!workerId) {
        setError('員工 id 必填（例 clerk.junior.deepseek-v4-flash）');
        setSaving(false);
        return;
      }
      if (!/^[a-z0-9_.-]+\.[a-z0-9_.-]+\.[a-z0-9_.-]+/i.test(workerId)) {
        setError('id 須含模型 slug：{role}.{tier}.{model-slug}，不可只用 role.tier');
        setSaving(false);
        return;
      }
      const bindings =
        bindingProvider.trim() && bindingModelId.trim()
          ? [
              {
                provider: bindingProvider.trim(),
                provider_model_id: bindingModelId.trim(),
                priority: 1,
              },
            ]
          : [];

      const result = await adminApi.createWorker({
        id: workerId,
        person_names: {
          en: personEn.trim(),
          'zh-TW': personZhTw.trim(),
          'zh-CN': personZhCn.trim(),
        },
        person_name: personEn.trim(),
        person_name_zh: personZhTw.trim(),
        person_name_zh_cn: personZhCn.trim(),
        display_name: displayName.trim() || undefined,
        role_family: roleFamily.trim() || undefined,
        role_family_zh: roleFamilyZh.trim() || undefined,
        role_title: roleTitle.trim() || undefined,
        tier,
        input_modalities: parseCsvList(inputModalities),
        output_modalities: parseCsvList(outputModalities),
        model_route: modelRoute.trim() || undefined,
        logical_model_id: logicalModelId.trim() || undefined,
        status: 'draft',
        executable: false,
        enabled: true,
        rate_card_ids: [],
        bindings,
        search_tags: [],
        specialties: [],
        base_prompt:
          "Follow the user's input language and reply in the same language. " +
          'Organize and provide detailed, structural answers (use headings, lists, or sections as appropriate). ' +
          'Never invent model or provider names. Flag uncertainty briefly.',
      });
      navigate(`/workers/${encodeURIComponent(result.worker.id)}`);
    } catch (err) {
      if (err instanceof AdminApiError) {
        setError(`${err.message}${err.details ? ` — ${JSON.stringify(err.details)}` : ''}`);
      } else {
        setError(err instanceof Error ? err.message : '建立失敗');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>新增員工</h2>
          <p>
            <Link to="/workers">← 返回員工列表</Link>
            <span className="muted">
              {' '}
              · 建立於 draft；每位員工綁定<strong>一個</strong>邏輯模型（同職稱可有多名）
            </span>
          </p>
        </div>
      </div>

      {error ? <p className="error">{error}</p> : null}

      <form className="panel form-section" onSubmit={(e) => void onSubmit(e)}>
        <div className="field">
          <label htmlFor="id">員工 id（必填，含模型 slug）</label>
          <input
            id="id"
            value={id}
            onChange={(e) => setId(e.target.value)}
            placeholder="clerk.junior.deepseek-v4-flash"
            required
          />
        </div>
        <div className="field-row">
          <div className="field">
            <label htmlFor="person_en">人名 EN</label>
            <input id="person_en" value={personEn} onChange={(e) => setPersonEn(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="person_zh_tw">人名 繁中</label>
            <input
              id="person_zh_tw"
              value={personZhTw}
              onChange={(e) => setPersonZhTw(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="person_zh_cn">人名 简中</label>
            <input
              id="person_zh_cn"
              value={personZhCn}
              onChange={(e) => setPersonZhCn(e.target.value)}
            />
          </div>
        </div>
        <div className="field-row">
          <div className="field">
            <label htmlFor="display_name">角色顯示名</label>
            <input
              id="display_name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="role_title">職稱（可與他人相同）</label>
            <input
              id="role_title"
              value={roleTitle}
              onChange={(e) => setRoleTitle(e.target.value)}
              placeholder="初級文員"
            />
          </div>
          <div className="field">
            <label htmlFor="tier">職級</label>
            <select id="tier" value={tier} onChange={(e) => setTier(e.target.value)}>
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
            <label htmlFor="model_route">model_route（須已存在，例 lm.deepseek-v4-flash）</label>
            <input
              id="model_route"
              value={modelRoute}
              onChange={(e) => setModelRoute(e.target.value)}
              placeholder="lm.deepseek-v4-flash"
            />
          </div>
          <div className="field">
            <label htmlFor="logical_model_id">logical_model_id</label>
            <input
              id="logical_model_id"
              value={logicalModelId}
              onChange={(e) => setLogicalModelId(e.target.value)}
              placeholder="deepseek-v4-flash"
            />
          </div>
        </div>
        <div className="field-row">
          <div className="field">
            <label htmlFor="binding_provider">初始 provider</label>
            <input
              id="binding_provider"
              value={bindingProvider}
              onChange={(e) => setBindingProvider(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="binding_model_id">provider_model_id</label>
            <input
              id="binding_model_id"
              value={bindingModelId}
              onChange={(e) => setBindingModelId(e.target.value)}
              placeholder="deepseek/deepseek-v4-flash-0731"
            />
          </div>
        </div>
        <div className="field-row">
          <div className="field">
            <label htmlFor="role_family">role_family</label>
            <input
              id="role_family"
              value={roleFamily}
              onChange={(e) => setRoleFamily(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="role_family_zh">角色族（中文）</label>
            <input
              id="role_family_zh"
              value={roleFamilyZh}
              onChange={(e) => setRoleFamilyZh(e.target.value)}
            />
          </div>
        </div>
        <p className="muted" style={{ marginTop: 4 }}>
          輸入／輸出模態會在綁定 <code>model_route</code> 後由邏輯模型 abilities 帶入（編輯頁以
          chips 唯讀顯示），建立時可先填預設：
        </p>
        <div className="field-row">
          <div className="field">
            <label htmlFor="input_modalities">輸入模態（建立預設，之後以模型為準）</label>
            <div className="chip-row">
              {parseCsvList(inputModalities).map((m) => (
                <span key={m} className="chip">
                  {m}
                </span>
              ))}
            </div>
            <input
              id="input_modalities"
              value={inputModalities}
              onChange={(e) => setInputModalities(e.target.value)}
              placeholder="text, image"
              style={{ marginTop: 8 }}
            />
          </div>
          <div className="field">
            <label htmlFor="output_modalities">輸出模態（建立預設，之後以模型為準）</label>
            <div className="chip-row">
              {parseCsvList(outputModalities).map((m) => (
                <span key={m} className="chip">
                  {m}
                </span>
              ))}
            </div>
            <input
              id="output_modalities"
              value={outputModalities}
              onChange={(e) => setOutputModalities(e.target.value)}
              placeholder="text"
              style={{ marginTop: 8 }}
            />
          </div>
        </div>
        <div className="toolbar" style={{ marginTop: 16 }}>
          <button type="submit" className="btn" disabled={saving}>
            {saving ? '建立中…' : '建立員工'}
          </button>
        </div>
      </form>
    </div>
  );
}
