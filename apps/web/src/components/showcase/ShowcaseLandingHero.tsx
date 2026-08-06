import { LandingHero } from '../landing/LandingHero';
import { cn } from '../../lib/utils';

/**
 * Showcase wrapper around the production landing hero.
 * Component library keeps the same visual without demo-only notes.
 */
export function ShowcaseLandingHero({ className }: { className?: string }) {
  return <LandingHero className={cn(className)} />;
}
