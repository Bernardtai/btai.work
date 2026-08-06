import { MessageSquare, Users, Download } from 'lucide-react';
import { HighContrastCard } from '../cards/HighContrastCard';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { LandingSectionHeader } from './LandingSectionHeader';

const STEPS = [
  {
    icon: MessageSquare,
    titleKey: 'landing.steps.step1Title',
    bodyKey: 'landing.steps.step1Body',
  },
  {
    icon: Users,
    titleKey: 'landing.steps.step2Title',
    bodyKey: 'landing.steps.step2Body',
  },
  {
    icon: Download,
    titleKey: 'landing.steps.step3Title',
    bodyKey: 'landing.steps.step3Body',
  },
] as const;

export function LandingStepsSection() {
  const locale = useLocale();

  return (
    <section className="ref-landing-section" aria-labelledby="landing-steps-title">
      <LandingSectionHeader
        eyebrow={t(locale, 'landing.steps.eyebrow')}
        title={t(locale, 'landing.steps.title')}
        copy={t(locale, 'landing.steps.copy')}
        titleId="landing-steps-title"
      />

      <div className="ref-landing-steps-grid">
        {STEPS.map((step, index) => {
          const Icon = step.icon;
          return (
            <HighContrastCard key={step.titleKey} padding="lg" className="ref-landing-step-card">
              <span className="ref-landing-step-index" aria-hidden>
                {String(index + 1).padStart(2, '0')}
              </span>
              <span className="ref-landing-step-icon" aria-hidden>
                <Icon />
              </span>
              <h3 className="ref-type-h3">{t(locale, step.titleKey)}</h3>
              <p className="ref-type-muted mt-2">{t(locale, step.bodyKey)}</p>
            </HighContrastCard>
          );
        })}
      </div>
    </section>
  );
}
