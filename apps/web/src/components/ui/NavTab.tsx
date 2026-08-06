import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { cn } from '../../lib/utils';

export type NavTabProps = {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
  preview?: boolean;
  active?: boolean;
};

function NavTabContent({ label, icon, active }: { label: string; icon: ReactNode; active: boolean }) {
  return (
    <>
      <span
        className={cn(
          'mb-0.5 h-0.5 w-5 rounded-full transition-colors motion-reduce:transition-none',
          active ? 'bg-[var(--color-nav-indicator)]' : 'bg-transparent',
        )}
        aria-hidden
      />
      <span className="flex size-6 items-center justify-center [&>svg]:size-5">{icon}</span>
      <span className="text-[0.6875rem] font-medium leading-tight">{label}</span>
    </>
  );
}

const tabClassName = (active: boolean) =>
  cn(
    'flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 px-1 transition-colors motion-reduce:transition-none',
    active
      ? 'text-[var(--color-nav-active)]'
      : 'text-[var(--color-nav-inactive)] hover:text-[var(--color-text)]',
  );

export function NavTab({ to, label, icon, end, preview = false, active = false }: NavTabProps) {
  if (preview) {
    return (
      <div className={tabClassName(active)} aria-hidden>
        <NavTabContent label={label} icon={icon} active={active} />
      </div>
    );
  }

  return (
    <NavLink to={to} end={end} className={({ isActive }) => tabClassName(isActive)}>
      {({ isActive }) => <NavTabContent label={label} icon={icon} active={isActive} />}
    </NavLink>
  );
}
