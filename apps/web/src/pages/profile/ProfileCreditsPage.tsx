import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CreditsActivityList } from '../../components/credits/CreditsActivityList';
import { CreditsSummaryCard } from '../../components/credits/CreditsSummaryCard';
import {
  buildDailySpendSeries,
  fetchLedgerForRange,
  sumSpentInRange,
  sumTopUpsInRange,
  type CreditsRangeDays,
} from '../../components/credits/creditsAnalytics';
import { CreditsUsageChart } from '../../components/credits/CreditsUsageChart';
import { PixelButton } from '../../components/buttons/PixelButton';
import { ProfileSubpageLayout } from '../../components/profile/ProfileSubpageLayout';
import { useBootstrap } from '../../hooks/useBootstrap';
import { useCreditsTopUp } from '../../hooks/useCreditsTopUp';
import { useLocale } from '../../hooks/useLocale';
import { api, type LedgerEntry } from '../../lib/api';
import { APP_PROFILE_CREDITS_PATH } from '../../lib/routes';
import { t } from '../../i18n';

export function ProfileCreditsPage() {
  const locale = useLocale();
  const [searchParams] = useSearchParams();
  const { wallet, loading: walletLoading } = useBootstrap();
  const { checkoutLoading, startTopUp, handleCheckoutReturn } = useCreditsTopUp(APP_PROFILE_CREDITS_PATH);
  const [rangeDays, setRangeDays] = useState<CreditsRangeDays>(30);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [ledgerLoading, setLedgerLoading] = useState(true);
  const [truncated, setTruncated] = useState(false);

  const profileLabel = t(locale, 'nav.profile');
  const title = t(locale, 'profile.credits.title');

  useEffect(() => {
    if (searchParams.get('checkout')) {
      handleCheckoutReturn();
    }
  }, [handleCheckoutReturn, searchParams]);

  useEffect(() => {
    let cancelled = false;
    setLedgerLoading(true);
    fetchLedgerForRange((cursor) => api.getLedger(cursor), rangeDays)
      .then((result) => {
        if (cancelled) return;
        setLedger(result.entries);
        setTruncated(result.truncated);
      })
      .catch(() => {
        if (cancelled) return;
        setLedger([]);
        setTruncated(false);
      })
      .finally(() => {
        if (!cancelled) setLedgerLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [rangeDays, wallet?.revision]);

  const spentInRange = useMemo(() => sumSpentInRange(ledger, rangeDays), [ledger, rangeDays]);
  const topUpsInRange = useMemo(() => sumTopUpsInRange(ledger, rangeDays), [ledger, rangeDays]);
  const series = useMemo(() => buildDailySpendSeries(ledger, rangeDays), [ledger, rangeDays]);
  const chartEmpty = !ledgerLoading && series.every((point) => point.spent === 0);

  return (
    <ProfileSubpageLayout
      className="app-profile-credits"
      title={title}
      breadcrumb={[profileLabel, title]}
    >
      <div className="app-credits-layout">
        <CreditsSummaryCard
          available={wallet?.available_credits ?? 0}
          reserved={wallet?.reserved_credits ?? 0}
          spentInRange={spentInRange}
          topUpsInRange={topUpsInRange}
          rangeDays={rangeDays}
          walletLoading={walletLoading}
          topUpAction={
            <PixelButton type="button" loading={checkoutLoading} onClick={() => void startTopUp()}>
              {t(locale, 'profile.credits.topUp')}
            </PixelButton>
          }
        />

        <CreditsUsageChart
          series={series}
          rangeDays={rangeDays}
          onRangeChange={setRangeDays}
          empty={chartEmpty}
        />

        <CreditsActivityList entries={ledger} loading={ledgerLoading} truncated={truncated} />
      </div>
    </ProfileSubpageLayout>
  );
}
