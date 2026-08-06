import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';

const AUTH_STUB_KEY = 'btai_auth_stub';
const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8787/v1';

export interface AuthUser {
  id: string;
  email: string;
  display_name: string | null;
  avatar_url: string | null;
  locale: string;
}

export interface AuthSession {
  user: AuthUser;
  expires_at: string;
}

interface AuthContextValue {
  session: AuthSession | null;
  loading: boolean;
  refresh: () => Promise<void>;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const STUB_SESSION: AuthSession = {
  user: {
    id: 'dev-user',
    email: 'dev@btai.work',
    display_name: 'Dev User',
    avatar_url: null,
    locale: 'zh-TW',
  },
  expires_at: new Date(Date.now() + 86_400_000).toISOString(),
};

function isDevStubEnabled(): boolean {
  return import.meta.env.DEV && localStorage.getItem(AUTH_STUB_KEY) === 'true';
}

async function fetchSession(): Promise<AuthSession | null> {
  if (isDevStubEnabled()) {
    return STUB_SESSION;
  }

  try {
    const response = await fetch(`${API_BASE}/auth/session`, { credentials: 'include' });
    if (!response.ok) {
      return isDevStubEnabled() ? STUB_SESSION : null;
    }
    const body = (await response.json()) as { data?: AuthSession };
    return body.data ?? null;
  } catch {
    return isDevStubEnabled() ? STUB_SESSION : null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    const next = await fetchSession();
    setSession(next);
    setLoading(false);
  }, []);

  const signOut = useCallback(() => {
    localStorage.removeItem(AUTH_STUB_KEY);
    setSession(null);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const syncSession = () => {
      if (document.visibilityState !== 'visible') return;
      void fetchSession().then(setSession);
    };

    window.addEventListener('focus', syncSession);
    document.addEventListener('visibilitychange', syncSession);
    return () => {
      window.removeEventListener('focus', syncSession);
      document.removeEventListener('visibilitychange', syncSession);
    };
  }, []);

  return (
    <AuthContext.Provider value={{ session, loading, refresh, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
