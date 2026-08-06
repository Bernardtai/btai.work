import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PixelButton } from '../../components/buttons/PixelButton';
import { HighContrastCard } from '../../components/cards/HighContrastCard';
import { ProfileSubpageLayout } from '../../components/profile/ProfileSubpageLayout';
import { ShowcaseSkeleton } from '../../components/showcase/ShowcaseSkeleton';
import { useShowcaseToast } from '../../components/showcase/ShowcaseToast';
import { useBootstrap } from '../../hooks/useBootstrap';
import { useLocale } from '../../hooks/useLocale';
import {
  ApiError,
  api,
  type BillingProduct,
  type BillingProductKey,
  type BillingSubscription,
  type SubscriptionPlanKey,
} from '../../lib/api';
import { APP_HOME_PATH, APP_PROFILE_SUBSCRIPTION_PATH } from '../../lib/routes';
import {
  formatCredits,
  formatMoneyFromMinor,
  formatPeriodDate,
  t,
  type Locale,
} from '../../i18n';

export const MONTHLY_PLAN_ORDER = ['starter', 'pro', 'expert'] as const satisfies readonly SubscriptionPlanKey[];

const PLAN_FEATURES: Record<SubscriptionPlanKey, readonly string[]> = {
  starter: ['feature1', 'feature2', 'feature3'],
  pro: ['feature1', 'feature2', 'feature3'],
  expert: ['feature1', 'feature2', 'feature3'],
};

const TOPUP_FEATURES = ['feature1', 'feature2', 'feature3', 'feature4'] as const;

export function isManagedSubscription(
  subscription: BillingSubscription | null | undefined,
): subscription is BillingSubscription {
  if (!subscription) return false;
  return (
    subscription.status === 'active' ||
    subscription.status === 'past_due' ||
    subscription.status === 'trialing' ||
    subscription.status === 'incomplete' ||
    subscription.status === 'unpaid' ||
    subscription.status === 'paused'
  );
}

export function parseCheckoutReturn(checkoutParam: string | null): 'success' | 'cancel' | null {
  if (!checkoutParam) return null;
  if (checkoutParam === 'cancel') return 'cancel';
  return 'success';
}

function sortMonthlyProducts(products: BillingProduct[]): BillingProduct[] {
  const byKey = new Map(products.map((p) => [p.key, p]));
  return MONTHLY_PLAN_ORDER.map((key) => byKey.get(key)).filter(
    (p): p is BillingProduct => Boolean(p?.enabled),
  );
}

export type ProfileSubscriptionViewProps = {
  locale: Locale;
  walletAvailable: number;
  walletReserved: number;
  walletLoading: boolean;
  productsLoading: boolean;
  loadError: string | null;
  products: BillingProduct[];
  subscription: BillingSubscription | null;
  confirming: boolean;
  checkoutLoadingKey: BillingProductKey | null;
  portalLoading: boolean;
  onRetry: () => void;
  onUseCredits: () => void;
  onSubscribe: (productKey: BillingProductKey) => void;
  onOpenPortal: () => void;
};

export function ProfileSubscriptionView({
  locale,
  walletAvailable,
  walletReserved,
  walletLoading,
  productsLoading,
  loadError,
  products,
  subscription,
  confirming,
  checkoutLoadingKey,
  portalLoading,
  onRetry,
  onUseCredits,
  onSubscribe,
  onOpenPortal,
}: ProfileSubscriptionViewProps) {
  const monthlyProducts = useMemo(() => sortMonthlyProducts(products), [products]);
  const topupProduct = products.find((p) => p.key === 'topup_1m' && p.enabled) ?? null;
  const managed = isManagedSubscription(subscription);
  const isPastDue = subscription?.status === 'past_due';
  const isCancelScheduled = Boolean(managed && subscription.cancel_at_period_end);
  const periodEndLabel = subscription?.current_period_end
    ? formatPeriodDate(locale, subscription.current_period_end)
    : null;
  const anyActionLoading = checkoutLoadingKey !== null || portalLoading;

  const statusTitle = managed
    ? t(locale, `profile.subscription.plans.${subscription.plan_key}.name`)
    : t(locale, 'profile.subscription.paygName');

  return (
    <>
      {confirming ? (
        <HighContrastCard
          variant="elevated"
          className="app-profile-subscription-banner"
          role="status"
          aria-live="polite"
        >
          <p className="ref-type-h3">{t(locale, 'profile.subscription.confirming')}</p>
          <p className="ref-type-muted mt-2 text-sm">{t(locale, 'profile.subscription.confirmHint')}</p>
          {!isManagedSubscription(subscription) && !productsLoading ? (
            <>
              <p className="ref-type-muted mt-2 text-sm">{t(locale, 'profile.subscription.confirmFailed')}</p>
              <div className="app-profile-subscription-actions">
                <PixelButton type="button" variant="secondary" onClick={onRetry}>
                  {t(locale, 'profile.subscription.retry')}
                </PixelButton>
              </div>
            </>
          ) : null}
        </HighContrastCard>
      ) : null}

      {isPastDue ? (
        <HighContrastCard
          variant="elevated"
          className="app-profile-subscription-banner app-profile-subscription-banner-warning"
          role="alert"
        >
          <p className="ref-type-body">{t(locale, 'profile.subscription.pastDueWarning')}</p>
          <div className="app-profile-subscription-actions">
            <PixelButton
              type="button"
              loading={portalLoading}
              disabled={anyActionLoading && !portalLoading}
              onClick={onOpenPortal}
            >
              {t(locale, 'profile.subscription.updatePayment')}
            </PixelButton>
          </div>
        </HighContrastCard>
      ) : null}

      <HighContrastCard variant="elevated" className="app-profile-subscription-status">
        <div className="app-profile-subscription-status-head">
          <div>
            <p className="ref-type-muted">{t(locale, 'profile.subscription.currentPlan')}</p>
            <h2 className="ref-type-h3 mt-1">{statusTitle}</h2>
          </div>
          {managed ? (
            <span className="app-profile-subscription-badge">
              {t(locale, 'profile.subscription.currentBadge')}
            </span>
          ) : null}
        </div>

        {managed ? (
          <>
            <p className="ref-type-muted mt-4">{t(locale, 'profile.subscription.remainingMonthly')}</p>
            <p className="ref-type-h1 mt-2">
              {formatCredits(locale, subscription.remaining_period_credits)}
            </p>
            {periodEndLabel ? (
              <p className="ref-type-muted mt-2 text-sm">
                {isCancelScheduled
                  ? t(locale, 'profile.subscription.cancelsOn').replace('{date}', periodEndLabel)
                  : t(locale, 'profile.subscription.periodEnd').replace('{date}', periodEndLabel)}
              </p>
            ) : null}
            {subscription.pending_plan_key ? (
              <p className="ref-type-muted mt-2 text-sm">
                {t(locale, 'profile.subscription.pendingPlan').replace(
                  '{plan}',
                  t(locale, `profile.subscription.plans.${subscription.pending_plan_key}.name`),
                )}
              </p>
            ) : null}
            <p className="ref-type-muted mt-1 text-sm">
              {t(locale, 'profile.subscription.noRollover')}
            </p>
          </>
        ) : (
          <>
            <p className="ref-type-muted mt-4">{t(locale, 'wallet.available')}</p>
            {walletLoading ? (
              <ShowcaseSkeleton className="mt-2 h-10 w-48" />
            ) : (
              <p className="ref-type-h1 mt-2">{formatCredits(locale, walletAvailable)}</p>
            )}
            <p className="ref-type-muted mt-2">
              {t(locale, 'wallet.reserved')}: {formatCredits(locale, walletReserved)}
            </p>
            <p className="ref-type-muted mt-4 text-sm">
              {t(locale, 'profile.subscription.paygSummary')}
            </p>
          </>
        )}

        <p className="ref-type-muted mt-4 text-sm">{t(locale, 'profile.subscription.explainer')}</p>

        <div className="app-profile-subscription-actions">
          <PixelButton type="button" variant="secondary" onClick={onUseCredits}>
            {t(locale, 'profile.subscription.use')}
          </PixelButton>
          {managed && subscription.portal_available ? (
            <PixelButton
              type="button"
              variant={isCancelScheduled || isPastDue ? 'primary' : 'secondary'}
              loading={portalLoading}
              disabled={anyActionLoading && !portalLoading}
              onClick={onOpenPortal}
            >
              {isPastDue
                ? t(locale, 'profile.subscription.updatePayment')
                : t(locale, 'profile.subscription.manage')}
            </PixelButton>
          ) : null}
          {managed && !subscription.portal_available ? (
            <PixelButton
              type="button"
              variant="ghost"
              loading={portalLoading}
              disabled={anyActionLoading && !portalLoading}
              onClick={onOpenPortal}
            >
              {t(locale, 'profile.subscription.portal')}
            </PixelButton>
          ) : null}
        </div>
      </HighContrastCard>

      <p className="ref-type-h3 app-profile-subscription-section-title">
        {t(locale, 'profile.subscription.plansHeading')}
      </p>

      {loadError ? (
        <HighContrastCard variant="muted" className="app-profile-subscription-feedback" role="alert">
          <p className="ref-type-body">{t(locale, 'profile.subscription.loadError')}</p>
          {loadError ? <p className="ref-type-muted mt-2 text-sm">{loadError}</p> : null}
          <div className="app-profile-subscription-actions">
            <PixelButton type="button" onClick={onRetry}>
              {t(locale, 'profile.subscription.retry')}
            </PixelButton>
          </div>
        </HighContrastCard>
      ) : null}

      {productsLoading && !loadError ? (
        <ul className="app-profile-subscription-plans" aria-busy="true" aria-label={t(locale, 'profile.subscription.plansHeading')}>
          {MONTHLY_PLAN_ORDER.map((key) => (
            <li key={key}>
              <HighContrastCard variant="muted" className="app-profile-subscription-plan">
                <ShowcaseSkeleton className="h-6 w-24" />
                <ShowcaseSkeleton className="mt-3 h-8 w-32" />
                <ShowcaseSkeleton className="mt-4 h-16 w-full" />
                <ShowcaseSkeleton className="mt-4 h-11 w-full" />
              </HighContrastCard>
            </li>
          ))}
        </ul>
      ) : null}

      {!productsLoading && !loadError && monthlyProducts.length === 0 ? (
        <HighContrastCard variant="muted" className="app-profile-subscription-feedback">
          <p className="ref-type-muted">{t(locale, 'profile.subscription.emptyProducts')}</p>
        </HighContrastCard>
      ) : null}

      {!productsLoading && !loadError && monthlyProducts.length > 0 ? (
        <ul className="app-profile-subscription-plans">
          {monthlyProducts.map((product) => {
            const planKey = product.key as SubscriptionPlanKey;
            const isCurrent = managed && subscription.plan_key === planKey;
            const priceLabel = t(locale, 'profile.subscription.pricePerMonth').replace(
              '{price}',
              formatMoneyFromMinor(locale, product.amount_minor, product.currency),
            );
            const creditsLabel = t(locale, 'profile.subscription.monthlyCredits').replace(
              '{credits}',
              formatCredits(locale, product.credits_per_period),
            );
            const cardLoading = checkoutLoadingKey === product.key;

            return (
              <li key={product.key}>
                <HighContrastCard
                  variant={isCurrent ? 'elevated' : 'muted'}
                  className={`app-profile-subscription-plan${isCurrent ? ' app-profile-subscription-plan-current' : ''}`}
                >
                  <div className="app-profile-subscription-plan-head">
                    <h2 className="ref-type-h3">
                      {t(locale, `profile.subscription.plans.${planKey}.name`)}
                    </h2>
                    {isCurrent ? (
                      <span className="app-profile-subscription-badge">
                        {t(locale, 'profile.subscription.currentBadge')}
                      </span>
                    ) : null}
                  </div>

                  <p className="app-profile-subscription-price">{priceLabel}</p>
                  <p className="app-profile-subscription-credits">{creditsLabel}</p>
                  <p className="app-profile-subscription-rollover">
                    {t(locale, 'profile.subscription.noRollover')}
                  </p>

                  <ul className="app-profile-subscription-features">
                    {PLAN_FEATURES[planKey].map((featureKey) => (
                      <li key={featureKey}>
                        {t(locale, `profile.subscription.plans.${planKey}.${featureKey}`)}
                      </li>
                    ))}
                  </ul>

                  <div className="app-profile-subscription-plan-cta">
                    {isCurrent ? (
                      <PixelButton
                        type="button"
                        variant="secondary"
                        className="w-full"
                        onClick={onUseCredits}
                      >
                        {t(locale, 'profile.subscription.use')}
                      </PixelButton>
                    ) : managed ? (
                      <PixelButton
                        type="button"
                        variant="secondary"
                        className="w-full"
                        loading={portalLoading}
                        disabled={anyActionLoading && !portalLoading}
                        onClick={onOpenPortal}
                      >
                        {t(locale, 'profile.subscription.manage')}
                      </PixelButton>
                    ) : (
                      <PixelButton
                        type="button"
                        className="w-full"
                        loading={cardLoading}
                        disabled={anyActionLoading && !cardLoading}
                        aria-busy={cardLoading || undefined}
                        onClick={() => onSubscribe(product.key)}
                      >
                        {t(locale, 'profile.subscription.subscribe')}
                      </PixelButton>
                    )}
                  </div>
                </HighContrastCard>
              </li>
            );
          })}
        </ul>
      ) : null}

      <p className="ref-type-h3 app-profile-subscription-section-title">
        {t(locale, 'profile.subscription.topupHeading')}
      </p>

      {topupProduct ? (
        <HighContrastCard
          variant="elevated"
          className="app-profile-subscription-plan app-profile-subscription-plan-featured app-profile-subscription-topup"
        >
          <div className="app-profile-subscription-plan-head">
            <h2 className="ref-type-h3">{t(locale, 'profile.subscription.plans.topup.name')}</h2>
          </div>
          <p className="app-profile-subscription-price">
            {formatMoneyFromMinor(locale, topupProduct.amount_minor, topupProduct.currency)}
          </p>
          <p className="app-profile-subscription-credits">
            {t(locale, 'profile.subscription.creditsAmount').replace(
              '{credits}',
              formatCredits(locale, topupProduct.credits_per_period),
            )}
          </p>
          <ul className="app-profile-subscription-features">
            {TOPUP_FEATURES.map((featureKey) => (
              <li key={featureKey}>
                {t(locale, `profile.subscription.plans.topup.${featureKey}`)}
              </li>
            ))}
          </ul>
          <div className="app-profile-subscription-plan-cta">
            <PixelButton
              type="button"
              className="w-full"
              loading={checkoutLoadingKey === 'topup_1m'}
              disabled={anyActionLoading && checkoutLoadingKey !== 'topup_1m'}
              aria-busy={checkoutLoadingKey === 'topup_1m' || undefined}
              onClick={() => onSubscribe('topup_1m')}
            >
              {t(locale, 'profile.subscription.upgrade')}
            </PixelButton>
          </div>
        </HighContrastCard>
      ) : null}
    </>
  );
}

export function ProfileSubscriptionPage() {
  const locale = useLocale();
  const navigate = useNavigate();
  const { toast } = useShowcaseToast();
  const { wallet, loading: walletLoading, refresh } = useBootstrap();
  const [searchParams] = useSearchParams();
  const [products, setProducts] = useState<BillingProduct[]>([]);
  const [subscription, setSubscription] = useState<BillingSubscription | null>(null);
  const [productsLoading, setProductsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [checkoutLoadingKey, setCheckoutLoadingKey] = useState<BillingProductKey | null>(null);
  const [portalLoading, setPortalLoading] = useState(false);
  const handledCheckoutRef = useRef<string | null>(null);

  const profileLabel = t(locale, 'nav.profile');
  const title = t(locale, 'profile.subscription.title');

  const loadBilling = useCallback(async () => {
    setProductsLoading(true);
    setLoadError(null);
    try {
      const [productsRes, subscriptionRes] = await Promise.all([
        api.getBillingProducts(),
        api.getBillingSubscription(),
      ]);
      setProducts(productsRes.products ?? []);
      setSubscription(subscriptionRes.subscription ?? null);
      const next = subscriptionRes.subscription ?? null;
      if (isManagedSubscription(next)) {
        setConfirming(false);
      }
      return next;
    } catch (err) {
      const message = err instanceof ApiError ? err.message : t(locale, 'profile.subscription.loadError');
      setLoadError(message);
      return null;
    } finally {
      setProductsLoading(false);
    }
  }, [locale]);

  useEffect(() => {
    void loadBilling();
  }, [loadBilling]);

  useEffect(() => {
    const checkoutParam = searchParams.get('checkout');
    const kind = parseCheckoutReturn(checkoutParam);
    if (!kind || handledCheckoutRef.current === checkoutParam) return;
    handledCheckoutRef.current = checkoutParam;

    if (kind === 'cancel') {
      toast({
        variant: 'warning',
        title: t(locale, 'profile.subscription.checkoutCancel'),
        message: t(locale, 'profile.subscription.checkoutCancelHint'),
      });
      return;
    }

    setConfirming(true);
    toast({
      variant: 'success',
      title: t(locale, 'profile.subscription.confirming'),
      message: t(locale, 'profile.subscription.confirmHint'),
    });

    void (async () => {
      const next = await loadBilling();
      await refresh();
      if (isManagedSubscription(next)) {
        setConfirming(false);
      } else {
        setConfirming(true);
      }
    })();
  }, [locale, loadBilling, refresh, searchParams, toast]);

  const handleSubscribe = async (productKey: BillingProductKey) => {
    setCheckoutLoadingKey(productKey);
    try {
      const session = await api.createCheckoutSession({
        product_key: productKey,
        return_path: APP_PROFILE_SUBSCRIPTION_PATH,
      });
      window.location.href = session.checkout_url;
    } catch (err) {
      toast({
        variant: 'error',
        title: t(locale, 'profile.subscription.checkoutFailed'),
        message: err instanceof ApiError ? err.message : undefined,
      });
      setCheckoutLoadingKey(null);
    }
  };

  const handleOpenPortal = async () => {
    setPortalLoading(true);
    try {
      const session = await api.createPortalSession({
        return_path: APP_PROFILE_SUBSCRIPTION_PATH,
      });
      window.location.href = session.portal_url;
    } catch (err) {
      toast({
        variant: 'error',
        title: t(locale, 'profile.subscription.portalFailed'),
        message: err instanceof ApiError ? err.message : undefined,
      });
      setPortalLoading(false);
    }
  };

  return (
    <ProfileSubpageLayout title={title} breadcrumb={[profileLabel, title]}>
      <ProfileSubscriptionView
        locale={locale}
        walletAvailable={wallet?.available_credits ?? 0}
        walletReserved={wallet?.reserved_credits ?? 0}
        walletLoading={walletLoading}
        productsLoading={productsLoading}
        loadError={loadError}
        products={products}
        subscription={subscription}
        confirming={confirming}
        checkoutLoadingKey={checkoutLoadingKey}
        portalLoading={portalLoading}
        onRetry={() => void loadBilling()}
        onUseCredits={() => navigate(APP_HOME_PATH)}
        onSubscribe={(key) => void handleSubscribe(key)}
        onOpenPortal={() => void handleOpenPortal()}
      />
    </ProfileSubpageLayout>
  );
}
