import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { HighContrastCard } from '../components/cards/HighContrastCard';
import { PixelButton } from '../components/buttons/PixelButton';
import { ShowcaseBackButton } from '../components/showcase/ShowcaseBackButton';
import { ShowcaseSkeleton } from '../components/showcase/ShowcaseSkeleton';
import { useShowcaseToast } from '../components/showcase/ShowcaseToast';
import { useBootstrap } from '../hooks/useBootstrap';
import { useLocale } from '../hooks/useLocale';
import { ApiError, api, type LedgerEntry } from '../lib/api';
import { formatCredits, t } from '../i18n';
import { APP_PROFILE_PATH } from '../lib/routes';

const ENTRY_LABELS: Record<string, string> = {
  trial_grant: 'wallet.entry.trial',
  topup: 'wallet.entry.topup',
  reserve: 'wallet.entry.reserve',
  capture: 'wallet.entry.capture',
  release: 'wallet.entry.release',
  adjustment: 'wallet.entry.adjustment',
};

export function WalletPage() {
  const locale = useLocale();
  const navigate = useNavigate();
  const { toast } = useShowcaseToast();
  const { wallet, loading, refresh } = useBootstrap();
  const [searchParams] = useSearchParams();
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [ledgerLoading, setLedgerLoading] = useState(true);
  const [checkoutLoading, setCheckoutLoading] = useState(false);

  useEffect(() => {
    setLedgerLoading(true);
    api
      .getLedger()
      .then((page) => setLedger(page.entries))
      .catch(() => setLedger([]))
      .finally(() => setLedgerLoading(false));
  }, [wallet?.revision]);

  useEffect(() => {
    const checkout = searchParams.get('checkout');
    if (!checkout || checkout === 'cancel') return;
    void refresh();
    toast({
      variant: 'success',
      title: t(locale, 'wallet.checkoutReturned'),
      message: t(locale, 'wallet.checkoutHint'),
    });
  }, [locale, searchParams, toast, refresh]);

  const handleTopUp = async () => {
    setCheckoutLoading(true);
    try {
      const session = await api.createCheckoutSession({
        product_key: 'topup_1m',
        success_url: `${window.location.origin}/wallet?checkout=1`,
        cancel_url: `${window.location.origin}/wallet`,
      });
      window.location.href = session.checkout_url;
    } catch (err) {
      toast({
        variant: 'error',
        title: t(locale, 'wallet.topUpFailed'),
        message: err instanceof ApiError ? err.message : undefined,
      });
    } finally {
      setCheckoutLoading(false);
    }
  };

  return (
    <section className="mx-auto max-w-lg">
      <ShowcaseBackButton
        label={t(locale, 'common.back')}
        className="mb-4"
        onClick={() => navigate(APP_PROFILE_PATH)}
      />
      <p className="ref-screen-kicker">{t(locale, 'nav.wallet')}</p>
      <h1 className="ref-type-h2">{t(locale, 'nav.wallet')}</h1>

      <HighContrastCard variant="elevated" className="mt-6 ref-panel-pad">
        <p className="ref-type-muted">{t(locale, 'wallet.available')}</p>
        {loading ? (
          <ShowcaseSkeleton className="mt-2 h-10 w-48" />
        ) : (
          <p className="ref-type-h1 mt-2">{formatCredits(locale, wallet?.available_credits ?? 0)}</p>
        )}
        <p className="ref-type-muted mt-4">
          {t(locale, 'wallet.reserved')}: {formatCredits(locale, wallet?.reserved_credits ?? 0)}
        </p>
      </HighContrastCard>

      <PixelButton type="button" className="mt-6" loading={checkoutLoading} onClick={() => void handleTopUp()}>
        {t(locale, 'wallet.topUp')}
      </PixelButton>

      <HighContrastCard variant="muted" className="mt-6 ref-panel-pad">
        <p className="ref-type-h3">{t(locale, 'wallet.history')}</p>
        {ledgerLoading ? (
          <div className="mt-4 space-y-2">
            <ShowcaseSkeleton className="h-4 w-full" />
            <ShowcaseSkeleton className="h-4 w-3/4" />
          </div>
        ) : ledger.length === 0 ? (
          <p className="ref-type-muted mt-4">{t(locale, 'wallet.noHistory')}</p>
        ) : (
          <ul className="mt-4 divide-y divide-[var(--color-border)]">
            {ledger.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div>
                  <p className="text-sm font-medium">
                    {t(locale, ENTRY_LABELS[entry.entry_type] ?? 'wallet.entry.other')}
                  </p>
                  <p className="ref-type-muted text-xs">
                    {new Date(entry.created_at).toLocaleString(locale)}
                  </p>
                </div>
                <span className={entry.amount_credits >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                  {entry.amount_credits >= 0 ? '+' : ''}
                  {formatCredits(locale, entry.amount_credits)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </HighContrastCard>

      <button type="button" className="ref-dialog-ghost mt-4" onClick={() => void refresh()}>
        {t(locale, 'wallet.refresh')}
      </button>
    </section>
  );
}
