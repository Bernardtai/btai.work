import { ArrowLeft, Plus } from 'lucide-react';
import { TextArea } from '../forms/FormFields';
import { PixelButton } from '../buttons/PixelButton';
import { CrewStepCard } from './CrewStepCard';
import { WorkerPalette } from './WorkerPalette';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { cn } from '../../lib/utils';
import {
  getBaseWorker,
  type MockCrewStep,
  type MockUserCrew,
  type WorkerCategory,
} from '../../state/myCrewsStore';

type MyCrewWorkerEditPanelProps = {
  crew: MockUserCrew;
  selectedStepId: string | null;
  category: WorkerCategory;
  onCategoryChange: (category: WorkerCategory) => void;
  onBack: () => void;
  onSelectStep: (stepId: string) => void;
  onAddWorker: (workerId: string) => void;
  onMoveUp: (stepId: string) => void;
  onMoveDown: (stepId: string) => void;
  onRemove: (stepId: string) => void;
  onPromptChange: (stepId: string, prompt: string) => void;
  showPalette?: boolean;
  bare?: boolean;
  className?: string;
};

export function MyCrewWorkerEditPanel({
  crew,
  selectedStepId,
  category,
  onCategoryChange,
  onBack,
  onSelectStep,
  onAddWorker,
  onMoveUp,
  onMoveDown,
  onRemove,
  onPromptChange,
  showPalette = true,
  bare = false,
  className,
}: MyCrewWorkerEditPanelProps) {
  const locale = useLocale();
  const selectedStep =
    crew.steps.find((step) => step.id === selectedStepId) ?? null;
  const baseWorker = selectedStep
    ? getBaseWorker(selectedStep.workerId)
    : undefined;

  const content = (
    <>
      <div className="mycrews-edit-toolbar">
        <button
          type="button"
          className="mycrews-edit-back"
          onClick={onBack}
        >
          <ArrowLeft className="size-4" aria-hidden />
          {t(locale, 'myCrews.backToCrewList')}
        </button>
        <p className="ref-screen-kicker m-0">
          {t(locale, 'myCrews.builder.canvasTitle')}
        </p>
      </div>

      {crew.steps.length === 0 ? (
        <p className="ref-type-muted px-2 py-5 text-center text-sm">
          {t(locale, 'myCrews.builder.emptyDesktop')}
        </p>
      ) : (
        <ol className="crew-build-step-list mycrews-edit-step-list">
          {crew.steps.map((step, index) => (
            <li key={step.id}>
              <div
                className={cn(
                  'mycrews-edit-step-hit',
                  selectedStepId === step.id && 'mycrews-edit-step-hit--selected',
                )}
                onClick={() => onSelectStep(step.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onSelectStep(step.id);
                  }
                }}
                role="button"
                tabIndex={0}
              >
                <CrewStepCard
                  step={step}
                  isFirst={index === 0}
                  isLast={index === crew.steps.length - 1}
                  selected={selectedStepId === step.id}
                  onMoveUp={() => onMoveUp(step.id)}
                  onMoveDown={() => onMoveDown(step.id)}
                  onRemove={() => onRemove(step.id)}
                />
              </div>
            </li>
          ))}
        </ol>
      )}

      {selectedStep ? (
        <div className="mycrews-step-editor">
          <p className="ref-screen-kicker mb-2">
            {t(locale, 'myCrews.builder.editStep').replace(
              '{name}',
              selectedStep.workerName,
            )}
          </p>
          {baseWorker ? (
            <p className="ref-type-muted mb-3 text-sm">
              {t(locale, baseWorker.bestForKey)}
            </p>
          ) : null}
          <TextArea
            label={t(locale, 'myCrews.builder.promptLabel')}
            value={selectedStep.prompt}
            onChange={(event) =>
              onPromptChange(selectedStep.id, event.target.value)
            }
            rows={4}
          />
        </div>
      ) : crew.steps.length > 0 ? (
        <p className="ref-type-muted px-1 py-3 text-sm">
          {t(locale, 'myCrews.builder.selectStepHint')}
        </p>
      ) : null}

      {showPalette ? (
        <div className="mycrews-edit-palette">
          <WorkerPalette
            compact
            selectedCategory={category}
            onCategoryChange={onCategoryChange}
            onAddWorker={onAddWorker}
          />
        </div>
      ) : (
        <PixelButton
          variant="secondary"
          type="button"
          className="mt-3 w-full !min-h-10"
          onClick={() => onAddWorker('')}
        >
          <Plus className="mr-1 inline size-4" aria-hidden />
          {t(locale, 'myCrews.builder.addWorkerBtn')}
        </PixelButton>
      )}
    </>
  );

  if (bare) {
    return (
      <div
        className={cn('app-mycrews-list-inner mycrews-worker-edit', className)}
        aria-label={t(locale, 'myCrews.builder.canvasTitle')}
      >
        {content}
      </div>
    );
  }

  return (
    <section
      className={cn('ref-panel ref-panel-pad mycrews-worker-edit', className)}
      aria-label={t(locale, 'myCrews.builder.canvasTitle')}
    >
      {content}
    </section>
  );
}

/** Narrow helper so callers can detect the palette-open sentinel. */
export function isPaletteOpenRequest(workerId: string): boolean {
  return workerId === '';
}

export type { MockCrewStep };
