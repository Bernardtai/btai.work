import { Moon, Sun } from 'lucide-react';
import { cn } from '../../lib/utils';
import type { ThemeMode } from '../../hooks/useTheme';

export function ClayToggle({
  mode,
  onToggle,
  className,
}: {
  mode: ThemeMode;
  onToggle: () => void;
  className?: string;
}) {
  const next = mode === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={mode === 'dark'}
      aria-label={`Switch to ${next} mode`}
      onClick={onToggle}
      className={cn(
        'inline-flex h-[4.5rem] shrink-0 items-center gap-3 self-center rounded-clay-sm border border-clay-line bg-clay-surface px-3 shadow-clay-soft',
        'text-clay-text transition hover:-translate-y-0.5',
        className,
      )}
    >
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-clay-accent/20 text-clay-accent"
        aria-hidden
      >
        {mode === 'dark' ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
      </span>
      <span className="flex min-w-0 flex-col justify-center text-left leading-tight">
        <strong className="text-xs font-bold text-clay-text">
          {mode === 'dark' ? 'Dark mode' : 'Light mode'}
        </strong>
        <small className="text-[0.62rem] text-clay-muted">Switch to {next}</small>
      </span>
      <span
        className="relative ml-1 h-6 w-10 shrink-0 rounded-full bg-clay-soft ring-1 ring-clay-line"
        aria-hidden
      >
        <span
          className={cn(
            'absolute top-0.5 h-5 w-5 rounded-full bg-gradient-to-br from-clay-accent-light to-clay-accent shadow-md transition-transform',
            mode === 'dark' ? 'translate-x-[18px]' : 'translate-x-0.5',
          )}
        />
      </span>
    </button>
  );
}
