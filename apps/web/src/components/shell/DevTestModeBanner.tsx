import { useEffect, useState } from 'react';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8787/v1';

type HealthMode = {
  mock_ai_providers?: boolean;
  scripted_planner?: boolean;
};

/**
 * Visible when the API is in mock-provider and/or scripted-planner test mode.
 * Prevents mistaking E2E fixtures / mock PNG for live AI results.
 * Re-fetches on focus so a restarted live API clears a stale mock banner.
 */
export function DevTestModeBanner() {
  const [mode, setMode] = useState<HealthMode | null>(null);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const res = await fetch(`${API_BASE.replace(/\/$/, '')}/health`, {
          credentials: 'include',
          cache: 'no-store',
        });
        if (!res.ok) {
          if (!cancelled) setMode(null);
          return;
        }
        const body = (await res.json()) as { data?: HealthMode };
        if (!cancelled) setMode(body.data ?? null);
      } catch {
        if (!cancelled) setMode(null);
      }
    };

    void load();
    const onFocus = () => {
      void load();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  if (!mode?.mock_ai_providers && !mode?.scripted_planner) return null;

  const parts: string[] = [];
  if (mode.scripted_planner) parts.push('scripted planner');
  if (mode.mock_ai_providers) parts.push('mock providers');

  return (
    <div
      data-testid="dev-test-mode-banner"
      role="status"
      className="sticky top-0 z-[60] border-b border-amber-700/40 bg-amber-950/90 px-3 py-1.5 text-center text-xs text-amber-100"
    >
      測試模式：{parts.join(' + ')} — 結果非 live AI
    </div>
  );
}
