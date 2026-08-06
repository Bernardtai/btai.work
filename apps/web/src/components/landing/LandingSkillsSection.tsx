import { FileText, Image, Sparkles } from 'lucide-react';
import { HighContrastCard } from '../cards/HighContrastCard';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { LandingSectionHeader } from './LandingSectionHeader';

const SKILL_CARDS = [
  {
    icon: FileText,
    titleKey: 'landing.skills.card1Title',
    bodyKey: 'landing.skills.card1Body',
    chip: 'purple' as const,
  },
  {
    icon: Image,
    titleKey: 'landing.skills.card2Title',
    bodyKey: 'landing.skills.card2Body',
    chip: 'blue' as const,
  },
  {
    icon: Sparkles,
    titleKey: 'landing.skills.card3Title',
    bodyKey: 'landing.skills.card3Body',
    chip: 'green' as const,
  },
] as const;

export function LandingSkillsSection() {
  const locale = useLocale();

  return (
    <section className="ref-landing-section" aria-labelledby="landing-skills-title">
      <LandingSectionHeader
        eyebrow={t(locale, 'landing.skills.eyebrow')}
        title={t(locale, 'landing.skills.title')}
        copy={t(locale, 'landing.skills.copy')}
        titleId="landing-skills-title"
      />

      <div className="ref-landing-skills-grid">
        {SKILL_CARDS.map((card) => {
          const Icon = card.icon;
          return (
            <HighContrastCard key={card.titleKey} padding="lg" className="ref-landing-skill-card">
              <span className={`ref-chip ref-chip-${card.chip} ref-landing-skill-chip`}>
                <Icon aria-hidden className="ref-landing-skill-chip-icon" />
              </span>
              <h3 className="ref-type-h3 mt-3">{t(locale, card.titleKey)}</h3>
              <p className="ref-type-muted mt-2">{t(locale, card.bodyKey)}</p>
            </HighContrastCard>
          );
        })}
      </div>
    </section>
  );
}
