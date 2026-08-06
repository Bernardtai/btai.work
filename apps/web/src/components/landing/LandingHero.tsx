import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { cn } from '../../lib/utils';
import { FloatingCrewStage } from './FloatingCrewStage';
import { LandingGoogleButton } from './LandingGoogleButton';

const HEADLINE_KEYS = [
  'landing.hero.headline1',
  'landing.hero.headline2',
  'landing.hero.headline3',
  'landing.hero.headline4',
] as const;

const HEADLINE_INTERVAL_MS = 3000;

export function LandingHero({ className }: { className?: string }) {
  const locale = useLocale();
  const reducedMotion = useReducedMotion();
  const headlineId = useId();
  const [headlineIndex, setHeadlineIndex] = useState(0);

  const headlines = useMemo(
    () => HEADLINE_KEYS.map((key) => t(locale, key)),
    [locale],
  );

  const advanceHeadline = useCallback(() => {
    setHeadlineIndex((index) => (index + 1) % headlines.length);
  }, [headlines.length]);

  useEffect(() => {
    if (reducedMotion) return;
    const id = window.setInterval(advanceHeadline, HEADLINE_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [advanceHeadline, reducedMotion]);

  return (
    <div className={cn('ref-panel ref-landing-hero', className)}>
      <div className="ref-landing-hero-glow" aria-hidden />
      <div className="ref-landing-hero-orb" aria-hidden />

      <div className="ref-landing-hero-grid">
        <div className="ref-landing-hero-copy">
          <p className="ref-landing-hero-brand">{t(locale, 'landing.hero.brand')}</p>

          <div className="ref-landing-hero-title-slot" aria-live="polite">
            <AnimatePresence mode="wait" initial={false}>
              <motion.h1
                key={headlines[headlineIndex]}
                id={headlineId}
                className="ref-landing-hero-title"
                initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reducedMotion ? undefined : { opacity: 0, y: -10 }}
                transition={
                  reducedMotion
                    ? { duration: 0 }
                    : { duration: 0.35, ease: [0.22, 1, 0.36, 1] }
                }
              >
                {headlines[headlineIndex]}
              </motion.h1>
            </AnimatePresence>
          </div>

          <p className="ref-landing-hero-lede">{t(locale, 'landing.hero.lede')}</p>
          <LandingGoogleButton>{t(locale, 'landing.hero.cta')}</LandingGoogleButton>
        </div>

        <FloatingCrewStage locale={locale} onAvatarInteract={reducedMotion ? undefined : advanceHeadline} />
      </div>
    </div>
  );
}
