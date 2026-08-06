import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

export type CrewSubpageHeaderProps = {
  title: string;
  left: {
    icon: ReactNode;
    label: string;
    onClick: () => void;
  };
  right?: ReactNode;
  className?: string;
};

export function CrewSubpageHeader({ title, left, right, className }: CrewSubpageHeaderProps) {
  return (
    <header className={cn('crew-subpage-header', className)}>
      <div className="crew-subpage-header-side crew-subpage-header-side--left">
        <button
          type="button"
          className="crew-subpage-header-btn"
          aria-label={left.label}
          onClick={left.onClick}
        >
          {left.icon}
        </button>
      </div>
      <h1 className="crew-subpage-header-title">{title}</h1>
      <div className="crew-subpage-header-side crew-subpage-header-side--right">{right ?? <span aria-hidden />}</div>
    </header>
  );
}
