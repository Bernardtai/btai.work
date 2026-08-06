import { cn } from '../../lib/utils';

export function ClayProgress({
  value,
  className,
}: {
  value: number;
  className?: string;
}) {
  const pct = Math.min(100, Math.max(0, value));
  return (
    <div
      className={cn(
        'h-4 overflow-hidden rounded-clay-pill bg-clay-soft ring-1 ring-clay-line',
        className,
      )}
    >
      <div
        className="h-full rounded-clay-pill bg-gradient-to-r from-clay-accent-light to-clay-accent transition-[width] duration-500"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
