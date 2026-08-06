import { useEffect, useState } from 'react';
import { adminApi } from '../lib/api';

export function CrewPage() {
  const [crews, setCrews] = useState<
    Array<{
      id: string;
      title?: string;
      title_en?: string;
      executable: boolean;
      step_count: number;
    }>
  >([]);
  const [version, setVersion] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      try {
        const data = await adminApi.listCrews();
        setCrews(data.crews);
        setVersion(data.catalog_version);
      } catch (err) {
        setError(err instanceof Error ? err.message : '載入失敗');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Crew</h2>
          <p>官方 Crew（published）。編輯 draft 請先走 Workers／Catalog 路徑。</p>
        </div>
      </div>
      <p className="muted" style={{ marginTop: -8, marginBottom: 16 }}>
        published 版本：{version || '—'}
      </p>
      {error ? <p className="error">{error}</p> : null}
      <div className="panel">
        {loading ? (
          <div className="empty">載入中…</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>標題</th>
                <th>步驟數</th>
                <th>可執行</th>
              </tr>
            </thead>
            <tbody>
              {crews.map((crew) => (
                <tr key={crew.id}>
                  <td>
                    <code>{crew.id}</code>
                  </td>
                  <td>
                    {crew.title || '—'}
                    {crew.title_en ? (
                      <div className="muted" style={{ fontSize: 12 }}>
                        {crew.title_en}
                      </div>
                    ) : null}
                  </td>
                  <td>{crew.step_count}</td>
                  <td>
                    <span className={`badge ${crew.executable ? 'ok' : ''}`}>
                      {crew.executable ? '是' : '否'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
