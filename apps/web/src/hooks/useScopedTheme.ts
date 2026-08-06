import { useLayoutEffect } from 'react';
import {
  applyThemeToDocument,
  setScopedThemeOverride,
  type ThemeId,
  useTheme,
} from './useTheme';

/**
 * Temporarily applies a catalog theme on mount without persisting to localStorage.
 * Uses a module override so ThemeProvider's effect cannot clobber it back to showcase.
 */
export function useScopedTheme(scopedThemeId: ThemeId | null) {
  const { themeId, mode } = useTheme();

  useLayoutEffect(() => {
    if (!scopedThemeId) {
      return undefined;
    }

    setScopedThemeOverride(scopedThemeId);
    applyThemeToDocument(themeId, mode);

    return () => {
      setScopedThemeOverride(null);
      applyThemeToDocument(themeId, mode);
    };
  }, [scopedThemeId, themeId, mode]);
}
