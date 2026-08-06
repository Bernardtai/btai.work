import { Link } from 'react-router-dom';
import { Gem } from 'lucide-react';
import { formatCredits } from '../../i18n';
import { useBootstrap } from '../../hooks/useBootstrap';
import { useLocale } from '../../hooks/useLocale';
import { ShowcaseSkeleton } from '../showcase/ShowcaseSkeleton';

export function CreditDisplay() {
  const locale = useLocale();
  const { wallet, loading } = useBootstrap();

  if (loading) {
    return (
      <span className="ref-credit" aria-label="Wallet">
        <Gem aria-hidden />
        <ShowcaseSkeleton className="inline-block h-3 w-12" static />
      </span>
    );
  }

  const balance = wallet?.available_credits ?? 0;

  return (
    <Link to="/wallet" className="ref-credit" aria-label="Wallet">
      <Gem aria-hidden />
      {formatCredits(locale, balance)}
    </Link>
  );
}
