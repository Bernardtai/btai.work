import type { LucideIcon } from 'lucide-react';
import { cn } from '../../lib/utils';

export function ClayNav({
  items,
  activeIndex = 0,
}: {
  items: Array<{ icon: LucideIcon; label: string }>;
  activeIndex?: number;
}) {
  return (
    <nav
      className="grid grid-cols-4 gap-1 rounded-clay border border-clay-line bg-clay-raised p-2 shadow-clay-soft"
      aria-label="Bottom navigation"
    >
      {items.map((item, index) => {
        const active = index === activeIndex;
        const Icon = item.icon;
        return (
          <button
            key={item.label}
            type="button"
            className={cn(
              'flex min-h-[4.2rem] flex-col items-center justify-center gap-1 rounded-clay-sm text-[0.65rem] font-bold transition',
              active
                ? 'bg-gradient-to-br from-clay-accent-light to-clay-accent text-white shadow-clay-soft'
                : 'text-clay-muted hover:bg-clay-soft hover:text-clay-text',
            )}
          >
            <Icon className="h-6 w-6" aria-hidden />
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
