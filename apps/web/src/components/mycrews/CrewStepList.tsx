import { Plus } from 'lucide-react';
import { HighContrastCard } from '../cards/HighContrastCard';
import { PillButton } from '../buttons/PillButton';
import { CrewStepCard } from './CrewStepCard';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import type { MockCrewStep } from '../../state/myCrewsStore';
import { cn } from '../../lib/utils';

export type CrewStepListProps = {
  steps: MockCrewStep[];
  onMoveUp: (stepId: string) => void;
  onMoveDown: (stepId: string) => void;
  onRemove: (stepId: string) => void;
  /** Mobile empty-state CTA to open worker sheet. */
  onRequestAdd?: () => void;
  emptyHint?: 'desktop' | 'mobile';
  className?: string;
};

export function CrewStepList({
  steps,
  onMoveUp,
  onMoveDown,
  onRemove,
  onRequestAdd,
  emptyHint = 'desktop',
  className,
}: CrewStepListProps) {
  const locale = useLocale();

  if (steps.length === 0) {
    return (
      <HighContrastCard
        variant="inset"
        className={cn('crew-build-canvas-empty flex flex-col items-center justify-center gap-3 text-center', className)}
      >
        <p className="text-sm font-semibold text-[var(--color-text)]">
          {emptyHint === 'mobile'
            ? t(locale, 'myCrews.builder.emptyMobile')
            : t(locale, 'myCrews.builder.emptyDesktop')}
        </p>
        <p className="max-w-xs text-xs text-[var(--color-text-muted)]">
          {t(locale, 'myCrews.builder.emptyHint')}
        </p>
        {onRequestAdd ? (
          <PillButton type="button" className="!min-h-10 !px-4 !py-2 !text-sm" onClick={onRequestAdd}>
            <Plus className="mr-1 inline size-4" aria-hidden />
            {t(locale, 'myCrews.builder.addWorkerBtn')}
          </PillButton>
        ) : null}
      </HighContrastCard>
    );
  }

  return (
    <ol className={cn('crew-build-step-list', className)}>
      {steps.map((step, index) => (
        <li key={step.id}>
          <CrewStepCard
            step={step}
            isFirst={index === 0}
            isLast={index === steps.length - 1}
            onMoveUp={() => onMoveUp(step.id)}
            onMoveDown={() => onMoveDown(step.id)}
            onRemove={() => onRemove(step.id)}
          />
        </li>
      ))}
    </ol>
  );
}
