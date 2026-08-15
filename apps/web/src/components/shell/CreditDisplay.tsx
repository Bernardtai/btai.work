import { Link } from 'react-router-dom';
import { Gem } from 'lucide-react';
import { formatCredits } from '../../i18n';
import { useBootstrap } from '../../hooks/useBootstrap';
import { useLocale } from '../../hooks/useLocale';
import { ShowcaseSkeleton } from '../showcase/ShowcaseSkeleton';

/**
 * Credits pill. Shows a skeleton only on the first load (no wallet yet).
 * Soft bootstrap refreshes keep the last known number visible — no flicker.
 */
export function CreditDisplay() {
  const locale = useLocale();
  const { wallet, loading } = useBootstrap();
  const balance = wallet?.available_credits;

  // Initial load only — never blank the number during soft wallet refreshes.
  if (loading && balance == null) {
    return (
      <span className="ref-credit" aria-label="Wallet">
        <Gem aria-hidden />
        <ShowcaseSkeleton className="inline-block h-3 w-12" static />
      </span>
    );
  }

  return (
    <Link to="/wallet" className="ref-credit" aria-label="Wallet">
      <Gem aria-hidden />
      {formatCredits(locale, balance ?? 0)}
    </Link>
  );
}
