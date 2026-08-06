import { useEffect, useState } from 'react';
import { adminApi } from '../lib/api';

export function UsersPage() {
  const [rows, setRows] = useState<
    Array<{
      id: string;
      email: string;
      display_name: string | null;
      status: string;
      created_at: string;
      credits: { available: number; reserved: number };
    }>
  >([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      try {
        const data = await adminApi.listUsers();
        setRows(data.users);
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
          <h2>用戶</h2>
          <p>Consumer 用戶列表（Google OAuth）。營運帳請見 admin_users，不可在此提權。</p>
        </div>
      </div>
      {error ? <p className="error">{error}</p> : null}
      <div className="panel">
        {loading ? (
          <div className="empty">載入中…</div>
        ) : rows.length === 0 ? (
          <div className="empty">尚無 consumer 用戶</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Email</th>
                <th>顯示名</th>
                <th>狀態</th>
                <th>Credits</th>
                <th>建立時間</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.email}</td>
                  <td>{row.display_name || '—'}</td>
                  <td>{row.status}</td>
                  <td>
                    {row.credits.available.toLocaleString()}
                    <div className="muted" style={{ fontSize: 12 }}>
                      預留 {row.credits.reserved.toLocaleString()}
                    </div>
                  </td>
                  <td>{new Date(row.created_at).toLocaleString('zh-TW')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
