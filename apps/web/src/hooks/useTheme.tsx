import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

/** Visual language — showcase (default), legacy pixel, or 3d catalog theme. */
export type ThemeId = 'showcase' | 'pixel' | '3dtheme';

/** Light/dark within a theme. Showcase supports both; pixel is dark-only for now. */
export type ThemeMode = 'dark' | 'light';

type ThemeContextValue = {
  themeId: ThemeId;
  mode: ThemeMode;
  setThemeId: (id: ThemeId) => void;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
};

const STORAGE_KEY = 'btai-theme-v1';

const SHOWCASE_THEME_COLOR: Record<ThemeMode, string> = {
  dark: '#0b0811',
  light: '#f5f2fa',
};

const THREE_D_THEME_COLOR: Record<ThemeMode, string> = {
  dark: '#120e0c',
  light: '#faf7f4',
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

/** Catalog pages can pin a theme without writing localStorage (survives ThemeProvider re-apply). */
let scopedThemeOverride: ThemeId | null = null;

export function setScopedThemeOverride(themeId: ThemeId | null) {
  scopedThemeOverride = themeId;
}

function readStoredTheme(): { themeId: ThemeId; mode: ThemeMode } {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { themeId?: ThemeId; mode?: ThemeMode };
      if (parsed.themeId === 'showcase' || parsed.themeId === 'pixel') {
        const mode = parsed.mode === 'light' || parsed.mode === 'dark' ? parsed.mode : 'dark';
        return { themeId: parsed.themeId, mode };
      }
    }
  } catch {
    /* ignore */
  }

  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  return { themeId: 'showcase', mode: prefersDark ? 'dark' : 'light' };
}

export function applyThemeToDocument(themeId: ThemeId, mode: ThemeMode) {
  const effectiveThemeId = scopedThemeOverride ?? themeId;
  const root = document.documentElement;
  root.dataset.theme = effectiveThemeId;
  root.dataset.mode = mode;
  root.style.colorScheme = mode;

  const themeColor =
    effectiveThemeId === '3dtheme' ? THREE_D_THEME_COLOR[mode] : SHOWCASE_THEME_COLOR[mode];
  const meta = document.querySelector('meta[name="theme-color"]:not([media])');
  if (meta) {
    meta.setAttribute('content', themeColor);
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [{ themeId, mode }, setTheme] = useState(() => {
    const stored = readStoredTheme();
    applyThemeToDocument(stored.themeId, stored.mode);
    return stored;
  });

  useEffect(() => {
    applyThemeToDocument(themeId, mode);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ themeId, mode }));
  }, [themeId, mode]);

  const setThemeId = useCallback(
    (id: ThemeId) => setTheme((current) => ({ ...current, themeId: id })),
    [],
  );
  const setMode = useCallback(
    (next: ThemeMode) => setTheme((current) => ({ ...current, mode: next })),
    [],
  );
  const toggleMode = useCallback(
    () => setTheme((current) => ({ ...current, mode: current.mode === 'dark' ? 'light' : 'dark' })),
    [],
  );

  const value = useMemo(
    () => ({ themeId, mode, setThemeId, setMode, toggleMode }),
    [themeId, mode, setThemeId, setMode, toggleMode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return context;
}
