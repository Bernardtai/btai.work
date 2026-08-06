import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';

export type SectionHeaderProps = {
  title: string;
  action?: { label: string; href: string };
  trailing?: ReactNode;
};

export function SectionHeader({ title, action, trailing }: SectionHeaderProps) {
  return (
    <div className="ref-section-title">
      <span>{title}</span>
      {trailing ?? (action ? (
        <Link to={action.href} className="ref-filter">
          {action.label}
        </Link>
      ) : null)}
    </div>
  );
}
