import { Link } from 'react-router-dom';
import { ClayAvatar } from './ClayAvatar';
import { cn } from '../../lib/utils';

/** Google “G” mark — visual only; OAuth starts on `/login`. */
function GoogleMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden>
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

/**
 * Showcase-only marketing hero for the Orange Clay theme.
 * Single CTA links to `/login` (production Google OAuth entry) — OAuth is not inlined here.
 */
export function ClayLandingHero({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-clay border border-clay-line/80 bg-clay-surface shadow-clay',
        className,
      )}
    >
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-clay-accent/20 via-transparent to-clay-warning/15"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -right-8 top-1/2 h-56 w-56 -translate-y-1/2 rounded-full bg-gradient-to-br from-clay-accent-light/40 to-clay-accent/20 blur-2xl"
        aria-hidden
      />

      <div className="relative grid gap-8 px-6 py-10 sm:px-10 sm:py-12 lg:grid-cols-[1.2fr_auto] lg:items-center lg:gap-12">
        <div className="min-w-0">
          <p className="text-base font-extrabold tracking-tight text-clay-accent-light sm:text-lg">
            btai.work
          </p>
          <h3 className="mt-3 max-w-[16ch] text-3xl font-extrabold leading-[1.05] tracking-tight text-clay-text sm:text-4xl lg:text-5xl">
            Create with your clay crew.
          </h3>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-clay-muted sm:text-base">
            Snow scene shorts, structured PDFs, and editable Crews — enter the Studio with one account.
          </p>
          <Link
            to="/login"
            className={cn(
              'mt-6 inline-flex min-h-12 w-full max-w-sm items-center justify-center gap-2.5 rounded-clay-pill',
              'border border-clay-line bg-clay-raised px-6 text-base font-bold text-clay-text shadow-clay-soft',
              'transition hover:-translate-y-0.5 hover:bg-white',
              'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay-accent-light',
              'sm:w-auto',
            )}
          >
            <GoogleMark className="h-5 w-5 shrink-0" />
            Continue with Google
          </Link>
          <p className="mt-3 text-[0.7rem] text-clay-muted">
            Demo CTA → <code className="font-bold text-clay-accent-light">/login</code> (real Google
            OAuth). Showcase does not start OAuth itself.
          </p>
        </div>

        <div className="flex justify-center lg:justify-end">
          <div className="relative">
            <div
              className="absolute inset-0 scale-110 rounded-full bg-gradient-to-br from-clay-accent-light/35 to-clay-warning/25 blur-xl"
              aria-hidden
            />
            <ClayAvatar char="char01" emotion="idle" size={168} alt="" />
            <ClayAvatar
              char="char02"
              emotion="relax"
              size={72}
              alt=""
              className="absolute -bottom-1 -left-8 hidden sm:inline-flex"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
