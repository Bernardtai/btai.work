import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import { cn } from '../../lib/utils';
import {
  getBaseWorker,
  type MediaFormat,
  type MockCrewStep,
} from '../../state/myCrewsStore';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';

export type CrewStepCardProps = {
  step: MockCrewStep;
  isFirst: boolean;
  isLast: boolean;
  selected?: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
};

function formatLabel(
  locale: ReturnType<typeof useLocale>,
  format: MediaFormat,
): string {
  return t(locale, `myCrews.builder.format.${format}`);
}

function formatsSummary(
  locale: ReturnType<typeof useLocale>,
  step: MockCrewStep,
): string {
  const input = step.inputFormats.map((f) => formatLabel(locale, f)).join('·');
  const output = step.outputFormats.map((f) => formatLabel(locale, f)).join('·');
  return `${input} → ${output}`;
}

export function CrewStepCard({
  step,
  isFirst,
  isLast,
  selected = false,
  onMoveUp,
  onMoveDown,
  onRemove,
}: CrewStepCardProps) {
  const locale = useLocale();
  const baseWorker = getBaseWorker(step.workerId);
  const bestFor = baseWorker
    ? t(locale, baseWorker.bestForKey)
    : undefined;

  return (
    <article
      className={cn(
        'crew-build-step-card',
        selected && 'crew-build-step-card--selected',
      )}
    >
      <span className="crew-build-step-order" aria-label={`Step ${step.order}`}>
        {step.order}
      </span>
      <span className="crew-build-step-icon" aria-hidden>
        {step.workerIcon ?? '⚙️'}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="truncate text-sm font-semibold text-[var(--color-text)]">
          {step.workerName}
        </h3>
        <p className="truncate text-xs text-[var(--color-text-muted)]">
          {bestFor ?? formatsSummary(locale, step)}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          className={cn('crew-build-step-action', isFirst && 'opacity-35')}
          disabled={isFirst}
          aria-label={t(locale, 'myCrews.builder.moveUp')}
          onClick={(event) => {
            event.stopPropagation();
            onMoveUp();
          }}
        >
          <ChevronUp className="size-4" aria-hidden />
        </button>
        <button
          type="button"
          className={cn('crew-build-step-action', isLast && 'opacity-35')}
          disabled={isLast}
          aria-label={t(locale, 'myCrews.builder.moveDown')}
          onClick={(event) => {
            event.stopPropagation();
            onMoveDown();
          }}
        >
          <ChevronDown className="size-4" aria-hidden />
        </button>
        <button
          type="button"
          className="crew-build-step-action crew-build-step-action--danger"
          aria-label={t(locale, 'myCrews.builder.removeStep')}
          onClick={(event) => {
            event.stopPropagation();
            onRemove();
          }}
        >
          <Trash2 className="size-3.5" aria-hidden />
        </button>
      </div>
    </article>
  );
}
