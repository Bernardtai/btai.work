import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';

const DISMISS_KEY = 'btai_install_dismissed';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    ('standalone' in navigator && (navigator as Navigator & { standalone?: boolean }).standalone === true)
  );
}

export function InstallBanner() {
  const locale = useLocale();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISS_KEY) === 'true');
  const [showIosHint, setShowIosHint] = useState(false);

  useEffect(() => {
    if (dismissed || isStandalone()) return;

    if (isIos()) {
      setShowIosHint(true);
      return;
    }

    const handler = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, [dismissed]);

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, 'true');
    setDismissed(true);
  };

  const install = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    dismiss();
  };

  if (dismissed || isStandalone()) return null;
  if (!deferredPrompt && !showIosHint) return null;

  return (
    <div className="ref-panel ref-panel-pad mx-4 mb-4 flex items-start gap-3 !rounded-2xl lg:mx-8">
      <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--gradient-featured)]">
        <Download className="size-4 text-[var(--ref-purple-light)]" aria-hidden />
      </div>
      <div className="min-w-0 flex-1">
        <p className="ref-type-h3">{t(locale, 'install.title')}</p>
        <p className="ref-type-muted mt-1 text-sm">
          {showIosHint ? t(locale, 'install.iosHint') : t(locale, 'install.chromeHint')}
        </p>
        {!showIosHint ? (
          <button type="button" className="ref-white-button ref-inline mt-3 !text-xs" onClick={() => void install()}>
            {t(locale, 'install.action')}
          </button>
        ) : null}
      </div>
      <button
        type="button"
        className="ref-arrow-button shrink-0"
        aria-label={t(locale, 'install.dismiss')}
        onClick={dismiss}
      >
        <X className="size-3.5" aria-hidden />
      </button>
    </div>
  );
}
