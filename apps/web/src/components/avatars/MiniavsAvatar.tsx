import { useMemo } from 'react';
import { createAvatar } from '@dicebear/core';
import { miniavs } from '@dicebear/collection';
import { cn } from '../../lib/utils';

export const SHOWCASE_USER_SEED = 'studio-creator';
export const SHOWCASE_AI_SEED = 'studio-ai';

export type MiniavsAvatarProps = {
  seed: string;
  size?: number;
  alt?: string;
  className?: string;
};

export function miniavsDataUri(seed: string, size = 48): string {
  return createAvatar(miniavs, { seed, size }).toDataUri();
}

export function MiniavsAvatar({ seed, size = 48, alt = '', className }: MiniavsAvatarProps) {
  const src = useMemo(() => miniavsDataUri(seed, size), [seed, size]);

  return (
    <img
      className={cn('ref-miniavs-avatar', className)}
      src={src}
      alt={alt}
      width={size}
      height={size}
      decoding="async"
    />
  );
}

export type ShowcaseUserAvatarProps = {
  seed?: string;
  variant?: 'md' | 'lg' | 'chat';
  alt?: string;
};

export function ShowcaseUserAvatar({
  seed = SHOWCASE_USER_SEED,
  variant = 'md',
  alt = 'Studio Creator',
}: ShowcaseUserAvatarProps) {
  const size = variant === 'lg' ? 148 : variant === 'chat' ? 32 : 44;

  return (
    <div
      className={cn(
        'ref-avatar',
        variant === 'lg' && 'ref-avatar-lg',
        variant === 'chat' && 'ref-avatar-chat',
      )}
      aria-hidden={variant !== 'chat'}
    >
      <MiniavsAvatar seed={seed} size={size} alt={alt} />
    </div>
  );
}

export type ShowcaseWorkerAvatarProps = {
  seed: string;
  alt?: string;
  variant?: 'thumb' | 'inline';
};

export function ShowcaseWorkerAvatar({ seed, alt, variant = 'thumb' }: ShowcaseWorkerAvatarProps) {
  if (variant === 'inline') {
    return (
      <div className="ref-avatar ref-worker-avatar-inline" aria-hidden>
        <MiniavsAvatar seed={seed} size={40} alt={alt ?? seed} />
      </div>
    );
  }

  return (
    <div className="ref-activity-thumb ref-activity-thumb-miniavs" aria-hidden>
      <MiniavsAvatar seed={seed} size={48} alt={alt ?? seed} />
    </div>
  );
}
