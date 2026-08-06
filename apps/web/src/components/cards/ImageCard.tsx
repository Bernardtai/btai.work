import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { HighContrastCard } from './HighContrastCard';

export type ImageCardProps = {
  image?: string;
  imageAlt?: string;
  title: string;
  subtitle?: string;
  footer?: ReactNode;
  decorativeIcon?: ReactNode;
  className?: string;
};

export function ImageCard({
  image,
  imageAlt = '',
  title,
  subtitle,
  footer,
  decorativeIcon,
  className,
}: ImageCardProps) {
  return (
    <HighContrastCard padding="none" interactive className={cn('overflow-hidden', className)}>
      <div className="relative aspect-[16/10] w-full overflow-hidden">
        {image ? (
          <img
            src={image}
            alt={imageAlt}
            className="size-full object-cover"
          />
        ) : (
          <div
            className="size-full bg-[var(--ref-surface-raised)]"
            aria-hidden
          />
        )}
        {image ? (
          <div
            className="pointer-events-none absolute inset-0 bg-[var(--gradient-image-overlay)]"
            aria-hidden
          />
        ) : null}
        {decorativeIcon ? (
          <div
            className="pointer-events-none absolute right-3 top-3 opacity-40 [mask-image:linear-gradient(135deg,black_20%,transparent_80%)]"
            aria-hidden
          >
            {decorativeIcon}
          </div>
        ) : null}
        <div className="absolute inset-x-0 bottom-0 p-4">
          <h3
            className={cn(
              'font-semibold',
              image ? 'text-white drop-shadow-sm' : 'text-[var(--color-text)]',
            )}
          >
            {title}
          </h3>
          {subtitle ? (
            <p
              className={cn(
                'mt-1 line-clamp-2 text-sm',
                image ? 'text-white/80' : 'text-[var(--color-text-muted)]',
              )}
            >
              {subtitle}
            </p>
          ) : null}
        </div>
      </div>
      {footer ? <div className="border-t border-[var(--color-border)] p-4">{footer}</div> : null}
    </HighContrastCard>
  );
}
