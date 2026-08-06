import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { ShowcaseWorkerAvatar } from '../avatars/MiniavsAvatar';

export type HistoryActivityRowProps = {
  icon?: LucideIcon;
  avatarSeed?: string;
  title: string;
  subtitle: string;
  meta?: ReactNode;
  trailing?: ReactNode;
  selected?: boolean;
  onClick?: () => void;
};

export function HistoryActivityRow({
  icon: Icon,
  avatarSeed,
  title,
  subtitle,
  meta,
  trailing,
  selected,
  onClick,
}: HistoryActivityRowProps) {
  const leading = avatarSeed ? (
    <ShowcaseWorkerAvatar seed={avatarSeed} alt={title} />
  ) : Icon ? (
    <div className="ref-activity-thumb" aria-hidden>
      <Icon />
    </div>
  ) : null;

  const className = ['ref-activity', selected ? 'ref-activity-selected' : ''].filter(Boolean).join(' ');

  const content = (
    <>
      {leading}
      <div>
        <h3>{title}</h3>
        <p>{subtitle}</p>
        {meta ? <div className="ref-activity-meta">{meta}</div> : null}
      </div>
      {trailing}
    </>
  );

  if (onClick) {
    return (
      <button className={className} type="button" onClick={onClick}>
        {content}
      </button>
    );
  }

  return <article className={className}>{content}</article>;
}
