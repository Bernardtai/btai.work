import { Navigate } from 'react-router-dom';
import { LandingApiSection } from '../components/landing/LandingApiSection';
import { LandingDesktopSection } from '../components/landing/LandingDesktopSection';
import { LandingFinalCtaSection, LandingFooterSection } from '../components/landing/LandingFooterSection';
import { LandingHero } from '../components/landing/LandingHero';
import { LandingSkillsSection } from '../components/landing/LandingSkillsSection';
import { LandingStepsSection } from '../components/landing/LandingStepsSection';
import { useAuth } from '../hooks/useAuth';
import { POST_LOGIN_PATH } from '../lib/routes';

export function LandingPage() {
  const { session, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div
          className="h-8 w-8 animate-pulse border-2 border-[var(--color-border)] bg-[var(--color-bg-elevated)]"
          role="status"
          aria-label="Loading"
        />
      </div>
    );
  }

  if (session) {
    return <Navigate to={POST_LOGIN_PATH} replace />;
  }

  return (
    <div className="ref-landing-page">
      <LandingHero />
      <LandingStepsSection />
      <LandingSkillsSection />
      <LandingDesktopSection />
      <LandingApiSection />
      <LandingFinalCtaSection />
      <LandingFooterSection />
    </div>
  );
}
