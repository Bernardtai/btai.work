import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, type BootstrapSnapshot, type Wallet } from '../lib/api';
import { persistBootstrap } from '../lib/syncClient';
import { useAuth } from './useAuth';

export type BootstrapRefreshOptions = {
  /**
   * Soft refresh updates wallet/snapshot without flipping `loading` to true.
   * Use after successful task completion so CreditDisplay does not flicker to a skeleton.
   */
  soft?: boolean;
};

interface BootstrapContextValue {
  snapshot: BootstrapSnapshot | null;
  wallet: Wallet | null;
  loading: boolean;
  error: string | null;
  refresh: (options?: BootstrapRefreshOptions) => Promise<BootstrapSnapshot | null>;
}

const BootstrapContext = createContext<BootstrapContextValue | null>(null);

export function BootstrapProvider({ children }: { children: ReactNode }) {
  const { session, loading: authLoading } = useAuth();
  const [snapshot, setSnapshot] = useState<BootstrapSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(
    async (options?: BootstrapRefreshOptions): Promise<BootstrapSnapshot | null> => {
      if (!session) {
        setSnapshot(null);
        setLoading(false);
        setError(null);
        return null;
      }

      const soft = Boolean(options?.soft);
      if (!soft) {
        setLoading(true);
      }
      setError(null);
      try {
        const data = await api.getBootstrap();
        setSnapshot(data);
        await persistBootstrap(data);
        return data;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load bootstrap');
        try {
          const wallet = await api.getWallet();
          const fallback: BootstrapSnapshot = {
            user: {
              ...session.user,
              created_at: new Date().toISOString(),
            },
            wallet,
            preferences: {
              locale:
                session.user.locale === 'en' ||
                session.user.locale === 'zh-TW' ||
                session.user.locale === 'zh-CN'
                  ? session.user.locale
                  : 'en',
              revision: 1,
              updated_at: new Date().toISOString(),
            },
            catalog_version: '',
            sync_cursor: '',
            active_tasks: [],
            crews: [],
          };
          setSnapshot((current) => (current ? { ...current, wallet } : fallback));
          return null;
        } catch {
          if (!soft) setSnapshot(null);
          return null;
        }
      } finally {
        if (!soft) setLoading(false);
      }
    },
    [session],
  );

  useEffect(() => {
    if (authLoading) return;
    void refresh();
  }, [authLoading, refresh]);

  const value = useMemo(
    () => ({
      snapshot,
      wallet: snapshot?.wallet ?? null,
      loading: authLoading || loading,
      error,
      refresh,
    }),
    [snapshot, authLoading, loading, error, refresh],
  );

  return <BootstrapContext.Provider value={value}>{children}</BootstrapContext.Provider>;
}

export function useBootstrap(): BootstrapContextValue {
  const context = useContext(BootstrapContext);
  if (!context) {
    throw new Error('useBootstrap must be used within BootstrapProvider');
  }
  return context;
}
