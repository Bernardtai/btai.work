import type { CSSProperties } from 'react';
import { cn } from '../../lib/utils';

export const CLAY_USER_SEED = 'studio-creator';
export const CLAY_AI_SEED = 'studio-ai';

export type ClayEmotion = 'idle' | 'work' | 'relax' | 'think';

export type ClayCharSlug = 'char01' | 'char02';

const CHAR_SLUGS: ClayCharSlug[] = ['char01', 'char02'];

const EMOTION_FILE: Record<ClayEmotion, string> = {
  idle: 'idle.gif',
  work: 'work.gif',
  relax: 'relax.gif',
  think: 'thinking.gif',
};

export type WorkerClayStatus = 'running' | 'done' | 'failed' | 'waiting';

function hashSeed(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

export function resolveClayChar(seed?: string): ClayCharSlug {
  if (!seed) return 'char01';
  return CHAR_SLUGS[hashSeed(seed) % CHAR_SLUGS.length];
}

export function workerStatusToClayEmotion(status: WorkerClayStatus): ClayEmotion {
  switch (status) {
    case 'running':
      return 'work';
    case 'done':
      return 'relax';
    case 'waiting':
    case 'failed':
      return 'think';
    default:
      return 'idle';
  }
}

export function seedToClayEmotion(seed: string): ClayEmotion {
  if (seed === CLAY_AI_SEED) return 'think';
  return 'idle';
}

export function clayGifSrc(char: ClayCharSlug, emotion: ClayEmotion): string {
  return `/avatars/3d/${char}/${EMOTION_FILE[emotion]}`;
}

export type ClayAvatarProps = {
  seed?: string;
  emotion?: ClayEmotion;
  char?: ClayCharSlug;
  size?: number;
  alt?: string;
  className?: string;
};

export function ClayAvatar({
  seed,
  emotion,
  char,
  size = 48,
  alt = '',
  className,
}: ClayAvatarProps) {
  const resolvedChar = char ?? resolveClayChar(seed);
  const resolvedEmotion = emotion ?? seedToClayEmotion(seed ?? '');
  const src = clayGifSrc(resolvedChar, resolvedEmotion);

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full',
        'bg-gradient-to-br from-white to-clay-soft shadow-clay-soft ring-2 ring-white/70',
        className,
      )}
      style={{ width: size, height: size }}
      role={alt ? 'img' : undefined}
      aria-label={alt || undefined}
      aria-hidden={!alt}
    >
      <img
        className="h-full w-full object-cover object-[center_12%]"
        src={src}
        alt={alt}
        width={size}
        height={size}
        decoding="async"
      />
    </span>
  );
}

export type ClayUserAvatarProps = {
  seed?: string;
  variant?: 'md' | 'lg' | 'chat';
  alt?: string;
  emotion?: ClayEmotion;
  char?: ClayCharSlug;
};

export function ClayUserAvatar({
  seed = CLAY_USER_SEED,
  variant = 'md',
  alt = 'Studio Creator',
  emotion,
  char,
}: ClayUserAvatarProps) {
  const size = variant === 'lg' ? 148 : variant === 'chat' ? 32 : 44;
  return <ClayAvatar seed={seed} size={size} alt={alt} emotion={emotion} char={char} />;
}

export type ClayWorkerAvatarProps = {
  seed: string;
  alt?: string;
  status?: WorkerClayStatus;
  size?: number;
};

export function ClayWorkerAvatar({ seed, alt, status, size = 48 }: ClayWorkerAvatarProps) {
  const emotion = status ? workerStatusToClayEmotion(status) : 'idle';
  return <ClayAvatar seed={seed} size={size} alt={alt ?? seed} emotion={emotion} />;
}
