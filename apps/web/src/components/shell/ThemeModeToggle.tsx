import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../../hooks/useTheme';

/** Compact dark/light toggle for shell headers. */
export function ThemeModeToggle() {
  const { mode, toggleMode } = useTheme();
  const nextMode = mode === 'dark' ? 'light' : 'dark';

  return (
    <button
      type="button"
      className="ref-arrow-button"
      role="switch"
      aria-checked={mode === 'dark'}
      aria-label={`Switch to ${nextMode} mode`}
      onClick={toggleMode}
    >
      {mode === 'dark' ? (
        <Moon className="h-4 w-4" aria-hidden />
      ) : (
        <Sun className="h-4 w-4" aria-hidden />
      )}
    </button>
  );
}
