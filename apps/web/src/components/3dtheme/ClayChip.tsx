import { cn } from '../../lib/utils';

type ClayChipTone = 'accent' | 'yellow' | 'blue' | 'green' | 'red';

const toneClass: Record<ClayChipTone, string> = {
  accent: 'bg-gradient-to-br from-clay-accent-light to-clay-accent text-white',
  yellow: 'bg-gradient-to-br from-clay-warning to-clay-accent-light text-white',
  blue: 'bg-gradient-to-br from-sky-300 to-clay-blue text-white',
  green: 'bg-gradient-to-br from-emerald-300 to-clay-success text-white',
  red: 'bg-gradient-to-br from-red-300 to-clay-error text-white',
};

export function ClayChip({
  title,
  meta,
  tone = 'accent',
  level,
  className,
  onClick,
}: {
  title: string;
  meta?: string;
  tone?: ClayChipTone;
  level?: number;
  className?: string;
  onClick?: () => void;
}) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'relative min-h-12 overflow-hidden rounded-clay-pill px-4 py-2 pr-10 text-left',
        toneClass[tone],
        onClick && 'cursor-pointer hover:brightness-105',
        className,
      )}
      data-level={level}
    >
      <span className="relative z-10 block text-xs font-bold">{title}</span>
      {meta ? (
        <span className="relative z-10 block text-[0.58rem] text-white/78">{meta}</span>
      ) : null}
      {level != null ? (
        <span
          className="absolute -top-1 right-2 text-5xl font-extrabold text-white/20"
          aria-hidden
        >
          {level}
        </span>
      ) : null}
    </Tag>
  );
}
