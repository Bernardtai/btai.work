import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { startGoogleAuth } from '../../lib/googleAuth';
import { GoogleMark } from './GoogleMark';

type LandingGoogleButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'onClick'> & {
  children: ReactNode;
  showGoogleMark?: boolean;
};

export function LandingGoogleButton({
  children,
  className,
  showGoogleMark = true,
  ...props
}: LandingGoogleButtonProps) {
  return (
    <button
      type="button"
      className={cn('ref-white-button ref-inline ref-landing-hero-cta', className)}
      onClick={() => startGoogleAuth()}
      {...props}
    >
      {showGoogleMark ? <GoogleMark className="ref-landing-hero-gmark" /> : null}
      {children}
    </button>
  );
}
