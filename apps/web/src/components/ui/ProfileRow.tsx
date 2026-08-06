import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { ChevronRightIcon } from '../icons/NavIcons';

export type ProfileRowProps = {
  avatar: ReactNode;
  name: string;
  subtitle?: string;
  action?: ReactNode;
  showChevron?: boolean;
  onClick?: () => void;
  className?: string;
};

export function ProfileRow({
  avatar,
  name,
  subtitle,
  action,
  showChevron = false,
  onClick,
  className,
}: ProfileRowProps) {
  const Wrapper = onClick ? 'button' : 'div';

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn('ref-profile-row ref-panel ref-panel-pad', onClick && 'cursor-pointer', className)}
    >
      <div className="ref-avatar ref-worker-avatar-inline overflow-hidden">{avatar}</div>
      <div className="min-w-0">
        <p className="ref-kicker">{subtitle}</p>
        <p className="ref-name">{name}</p>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
      {showChevron && !action ? (
        <ChevronRightIcon className="size-5 shrink-0 text-[var(--color-text-muted)]" />
      ) : null}
    </Wrapper>
  );
}
