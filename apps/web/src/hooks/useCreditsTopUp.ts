import { useCallback, useState } from 'react';
import { useShowcaseToast } from '../components/showcase/ShowcaseToast';
import { useBootstrap } from './useBootstrap';
import { useLocale } from './useLocale';
import { ApiError, api } from '../lib/api';
import { t } from '../i18n';

export function useCreditsTopUp(returnPath: string) {
  const locale = useLocale();
  const { toast } = useShowcaseToast();
  const { refresh } = useBootstrap();
  const [checkoutLoading, setCheckoutLoading] = useState(false);

  const startTopUp = useCallback(async () => {
    setCheckoutLoading(true);
    try {
      const origin = window.location.origin;
      const session = await api.createCheckoutSession({
        product_key: 'topup_1m',
        success_url: `${origin}${returnPath}?checkout=1`,
        cancel_url: `${origin}${returnPath}`,
      });
      window.location.href = session.checkout_url;
    } catch (err) {
      toast({
        variant: 'error',
        title: t(locale, 'wallet.topUpFailed'),
        message: err instanceof ApiError ? err.message : undefined,
      });
      setCheckoutLoading(false);
    }
  }, [locale, returnPath, toast]);

  const handleCheckoutReturn = useCallback(() => {
    toast({
      variant: 'success',
      title: t(locale, 'wallet.checkoutReturned'),
      message: t(locale, 'wallet.checkoutHint'),
    });
    void refresh();
  }, [locale, refresh, toast]);

  return {
    checkoutLoading,
    startTopUp,
    handleCheckoutReturn,
  };
}
