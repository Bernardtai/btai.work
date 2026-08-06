import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CircleDashed,
  Download,
  Eye,
  LoaderCircle,
  Pencil,
  Play,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { PixelButton } from '../buttons/PixelButton';
import { HighContrastCard } from '../cards/HighContrastCard';
import { Badge } from '../ui/Badge';
import { TextInput, TextArea } from '../forms/FormFields';
import { ShowcaseBackButton } from '../showcase/ShowcaseBackButton';
import { ShowcaseDialog } from '../showcase/ShowcaseDialog';
import { ShowcasePromptInput, type ShowcasePromptAttachment } from '../showcase/ShowcasePromptInput';
import { useShowcaseToast } from '../showcase/ShowcaseToast';
import { MyCrewWorkerEditorDialog } from './MyCrewWorkerEditorDialog';
import { WorkerPalette } from './WorkerPalette';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { cn } from '../../lib/utils';
import {
  addStep,
  getBaseWorker,
  removeStep,
  resetProcess,
  runAll,
  runWorker,
  setRunInput,
  updateCrewMeta,
  updateStepConfig,
  type MediaFormat,
  type MockCrewStep,
  type MockCrewTestRun,
  type MockStepProcessStatus,
  type MockUserCrew,
  type MockVisibility,
  type MyCrewDetailMode,
  type WorkerCategory,
} from '../../state/myCrewsStore';

const ICON_PRESETS = ['🎬', '❄️', '📄', '🎨', '✨', '🚀', '🎧', '🧩'] as const;

export type MyCrewDetailPanelProps = {
  crew: MockUserCrew;
  testRun: MockCrewTestRun;
  /** Mobile: icon-only back on the leftmost of the header row. */
  onBack?: () => void;
  bare?: boolean;
  className?: string;
};

function statusForStep(
  stepId: string,
  testRun: MockCrewTestRun,
): MockStepProcessStatus {
  if (testRun.status === 'idle') return 'idle';
  return testRun.steps.find((item) => item.stepId === stepId)?.status ?? 'idle';
}

function stepResult(
  stepId: string,
  testRun: MockCrewTestRun,
): string | undefined {
  return testRun.steps.find((item) => item.stepId === stepId)?.result;
}

function StatusIcon({ status }: { status: MockStepProcessStatus }) {
  if (status === 'running') {
    return (
      <LoaderCircle
        className="size-3 animate-spin text-[var(--ref-purple)]"
        aria-hidden
      />
    );
  }
  if (status === 'done') {
    return (
      <CheckCircle2 className="size-3 text-[var(--color-success)]" aria-hidden />
    );
  }
  return (
    <CircleDashed className="size-3 text-[var(--color-text-muted)]" aria-hidden />
  );
}

function formatChipLabel(
  locale: ReturnType<typeof useLocale>,
  format: MediaFormat,
): string {
  return t(locale, `myCrews.builder.format.${format}`);
}

function stepFormatsSummary(
  locale: ReturnType<typeof useLocale>,
  step: MockCrewStep,
): string {
  const input = step.inputFormats.map((f) => formatChipLabel(locale, f)).join('·');
  const output = step.outputFormats
    .map((f) => formatChipLabel(locale, f))
    .join('·');
  return `${input} → ${output}`;
}

function sortStepsForProgress(
  steps: MockCrewStep[],
  testRun: MockCrewTestRun,
): MockCrewStep[] {
  if (testRun.status === 'idle') return steps;
  const running = steps.filter(
    (step) => statusForStep(step.id, testRun) === 'running',
  );
  const waiting = steps.filter(
    (step) => statusForStep(step.id, testRun) === 'waiting',
  );
  const idle = steps.filter((step) => statusForStep(step.id, testRun) === 'idle');
  const done = steps.filter((step) => statusForStep(step.id, testRun) === 'done');
  return [...running, ...waiting, ...idle, ...done];
}

function downloadStub(crew: MockUserCrew, testRun: MockCrewTestRun) {
  const lines = [
    `# ${crew.name}`,
    '',
    crew.desc,
    '',
    `Input: ${testRun.runInput || '(empty)'}`,
    '',
    ...crew.steps.map((step, index) => {
      const result = stepResult(step.id, testRun) ?? '—';
      return `${index + 1}. ${step.workerName}: ${result}`;
    }),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${crew.slug || crew.id}-result.txt`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function MyCrewDetailPanel({
  crew,
  testRun,
  onBack,
  bare = false,
  className,
}: MyCrewDetailPanelProps) {
  const locale = useLocale();
  const { toast } = useShowcaseToast();
  const [mode, setMode] = useState<MyCrewDetailMode>('view');
  const [expandedStepId, setExpandedStepId] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<ShowcasePromptAttachment[]>([]);
  const [metaOpen, setMetaOpen] = useState(false);
  const [addWorkerOpen, setAddWorkerOpen] = useState(false);
  const [editingStepId, setEditingStepId] = useState<string | null>(null);
  const [removingStepId, setRemovingStepId] = useState<string | null>(null);
  const [paletteCategory, setPaletteCategory] = useState<WorkerCategory>('text');
  const [metaIcon, setMetaIcon] = useState(crew.icon);
  const [metaName, setMetaName] = useState(crew.name);
  const [metaDesc, setMetaDesc] = useState(crew.desc);
  const [metaVisibility, setMetaVisibility] = useState<MockVisibility>(
    crew.visibility,
  );

  const displaySteps = sortStepsForProgress(crew.steps, testRun);
  const firstWorker = crew.steps[0];
  const processActive = testRun.inputLocked || testRun.status !== 'idle';
  const isRunning = testRun.status === 'running';
  const canDownload = testRun.status === 'done';
  const editingStep =
    crew.steps.find((step) => step.id === editingStepId) ?? null;
  const removingStep =
    crew.steps.find((step) => step.id === removingStepId) ?? null;

  useEffect(() => {
    setExpandedStepId(null);
    setMode('view');
    setAttachments([]);
    setEditingStepId(null);
    setRemovingStepId(null);
    setMetaOpen(false);
    setAddWorkerOpen(false);
  }, [crew.id]);

  useEffect(() => {
    if (!metaOpen) return;
    setMetaIcon(crew.icon);
    setMetaName(crew.name);
    setMetaDesc(crew.desc);
    setMetaVisibility(crew.visibility);
  }, [metaOpen, crew.icon, crew.name, crew.desc, crew.visibility]);

  function handleRunAll() {
    const ok = runAll(crew.id);
    if (!ok) {
      toast({
        variant: 'warning',
        title: t(locale, 'myCrews.builder.testNeedSteps'),
      });
    }
  }

  function handleRunFirstWorker() {
    const ok = runWorker(crew.id, 1);
    if (!ok) {
      toast({
        variant: 'warning',
        title: t(locale, 'myCrews.builder.testNeedSteps'),
      });
    }
  }

  function handleResetProcess() {
    resetProcess(crew.id);
    setExpandedStepId(null);
    setAttachments([]);
  }

  function handleMetaSave() {
    const trimmed = metaName.trim();
    if (!trimmed) return;
    updateCrewMeta(crew.id, {
      icon: metaIcon,
      name: trimmed,
      desc: metaDesc.trim() || t(locale, 'myCrews.defaultDesc'),
      visibility: metaVisibility,
    });
    setMetaOpen(false);
    toast({
      variant: 'success',
      title: t(locale, 'myCrews.builder.saved'),
    });
  }

  function handleAddWorker(workerId: string) {
    const step = addStep(crew.id, workerId);
    setAddWorkerOpen(false);
    if (!step) return;
    toast({
      variant: 'success',
      title: t(locale, 'myCrews.builder.stepAdded'),
    });
  }

  function handleRemoveConfirm() {
    if (!removingStepId) return;
    removeStep(crew.id, removingStepId);
    if (editingStepId === removingStepId) setEditingStepId(null);
    setRemovingStepId(null);
    toast({
      variant: 'success',
      title: t(locale, 'myCrews.builder.stepRemoved'),
    });
  }

  function handleDownload() {
    if (!canDownload) return;
    downloadStub(crew, testRun);
    toast({
      variant: 'success',
      title: t(locale, 'myCrews.downloadReady'),
    });
  }

  const runFirstLabel = firstWorker
    ? t(locale, 'myCrews.runWorkerNamed').replace('{name}', firstWorker.workerName)
    : t(locale, 'myCrews.runWorker1');

  const content = (
    <>
      <header className="ref-detail-header mycrews-detail-header">
        <div className="ref-detail-heading mycrews-detail-heading">
          {onBack ? (
            <ShowcaseBackButton
              iconOnly
              label={t(locale, 'common.back')}
              className="mycrews-detail-back"
              onClick={onBack}
            />
          ) : null}
          <span
            className="ref-detail-icon ref-detail-icon-plain mycrews-detail-icon text-2xl"
            aria-hidden
          >
            {crew.icon}
          </span>
          <div className="min-w-0 flex-1">
            <p className="ref-screen-kicker">{t(locale, 'myCrews.title')}</p>
            <div className="mycrews-title-row">
              <h2 id="mycrew-detail-title" className="truncate">
                {crew.name}
              </h2>
              {mode === 'edit' ? (
                <button
                  type="button"
                  className="mycrews-meta-pen"
                  aria-label={t(locale, 'myCrews.editMeta')}
                  onClick={() => setMetaOpen(true)}
                >
                  <Pencil className="size-3.5" aria-hidden />
                </button>
              ) : null}
              <Badge
                variant={crew.visibility === 'public' ? 'accent' : 'muted'}
                className="mycrews-visibility-chip shrink-0"
              >
                {crew.visibility === 'public'
                  ? t(locale, 'myCrews.visibilityPublic')
                  : t(locale, 'myCrews.visibilityPrivate')}
              </Badge>
            </div>
          </div>
        </div>
        {mode === 'view' ? (
          <button
            type="button"
            className="mycrews-mode-link"
            onClick={() => setMode('edit')}
          >
            <Pencil className="size-3.5" aria-hidden />
            {t(locale, 'myCrews.modeEdit')}
          </button>
        ) : (
          <button
            type="button"
            className="mycrews-mode-link"
            onClick={() => setMode('view')}
          >
            <Eye className="size-3.5" aria-hidden />
            {t(locale, 'myCrews.modeDone')}
          </button>
        )}
      </header>

      <div className="mycrews-run-block">
        <HighContrastCard padding="md" className="mycrews-run-card">
          <ShowcasePromptInput
            value={testRun.runInput}
            onChange={(value) => setRunInput(crew.id, value)}
            disabled={processActive}
            placeholder={t(locale, 'myCrews.runPlaceholder')}
            aria-label={t(locale, 'myCrews.runPlaceholder')}
            attachments={attachments}
            onAttachmentsChange={setAttachments}
            trailingActions={
              <>
                {processActive ? (
                  <PixelButton
                    type="button"
                    className="mycrews-reset-process mycrews-run-btn"
                    onClick={handleResetProcess}
                  >
                    <RotateCcw aria-hidden />
                    {t(locale, 'myCrews.resetProcess')}
                  </PixelButton>
                ) : (
                  <PixelButton
                    type="button"
                    className="mycrews-run-btn"
                    disabled={crew.steps.length === 0}
                    loading={isRunning}
                    onClick={handleRunAll}
                  >
                    <Play aria-hidden />
                    {t(locale, 'myCrews.runAll')}
                  </PixelButton>
                )}
                <PixelButton
                  variant="secondary"
                  type="button"
                  className="mycrews-run-btn"
                  disabled={crew.steps.length === 0 || processActive}
                  onClick={handleRunFirstWorker}
                >
                  {runFirstLabel}
                </PixelButton>
              </>
            }
          />
        </HighContrastCard>
      </div>

      <div className="ref-panel-section-head">
        <h3 className="ref-section-title">
          <span>{t(locale, 'myCrews.myCrewSection')}</span>
          {mode === 'edit' ? (
            <PixelButton
              variant="secondary"
              type="button"
              className="!min-h-8 !px-2.5 !py-1 !text-xs"
              onClick={() => setAddWorkerOpen(true)}
            >
              {t(locale, 'myCrews.builder.addWorkerBtn')}
            </PixelButton>
          ) : null}
        </h3>
      </div>

      {crew.steps.length === 0 ? (
        <p className="px-1 py-8 text-center text-sm text-[var(--color-text-muted)]">
          {t(locale, 'myCrews.builder.statusEmpty')}
        </p>
      ) : (
        <div className="ref-activity-list ref-worker-progress-list">
          {displaySteps.map((step) => {
            const status = statusForStep(step.id, testRun);
            const sequence = crew.steps.findIndex((s) => s.id === step.id) + 1;
            const result = stepResult(step.id, testRun);
            const isExpanded = expandedStepId === step.id && status === 'done';
            const baseWorker = getBaseWorker(step.workerId);
            const stepBestFor = baseWorker
              ? t(locale, baseWorker.bestForKey)
              : step.prompt;
            return (
              <div className="ref-worker-step" key={step.id}>
                <div
                  className={cn(
                    'mycrews-worker-row',
                    mode === 'view' && 'mycrews-worker-row--view',
                    isExpanded && 'ref-activity-selected',
                    status === 'running' && 'ref-activity-worker-running',
                    status === 'done' && 'ref-activity-worker-done',
                    status === 'waiting' && 'ref-activity-worker-waiting',
                  )}
                >
                  <button
                    type="button"
                    className={cn(
                      'ref-activity mycrews-worker-main',
                      isExpanded && 'ref-activity-selected',
                      status === 'running' && 'ref-activity-worker-running',
                      status === 'done' && 'ref-activity-worker-done',
                      status === 'waiting' && 'ref-activity-worker-waiting',
                    )}
                    onClick={() => {
                      if (status !== 'done') return;
                      setExpandedStepId((cur) =>
                        cur === step.id ? null : step.id,
                      );
                    }}
                  >
                    <span className="mycrews-step-seq" aria-hidden>
                      {sequence}
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3>
                        {step.workerIcon ? `${step.workerIcon} ` : ''}
                        {step.workerName}
                      </h3>
                      <p className="line-clamp-1">{stepBestFor}</p>
                      <div className="ref-activity-meta">
                        <Badge variant="muted">
                          {stepFormatsSummary(locale, step)}
                        </Badge>
                        <span
                          className={cn(
                            'ref-worker-status',
                            `ref-worker-${status === 'idle' ? 'waiting' : status}`,
                          )}
                        >
                          <StatusIcon status={status} />
                          {t(locale, `myCrews.builder.stepStatus.${status}`)}
                        </span>
                      </div>
                    </div>
                  </button>
                  {mode === 'edit' ? (
                    <div className="mycrews-worker-card-actions">
                      <button
                        type="button"
                        className="mycrews-worker-card-action"
                        aria-label={t(locale, 'myCrews.edit')}
                        onClick={() => setEditingStepId(step.id)}
                      >
                        <Pencil className="size-3.5" aria-hidden />
                        <span>{t(locale, 'myCrews.edit')}</span>
                      </button>
                      <button
                        type="button"
                        className="mycrews-worker-card-action mycrews-worker-card-action--danger"
                        aria-label={t(locale, 'myCrews.builder.removeStep')}
                        onClick={() => setRemovingStepId(step.id)}
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                        <span>{t(locale, 'myCrews.builder.remove')}</span>
                      </button>
                    </div>
                  ) : null}
                </div>
                {isExpanded && result ? (
                  <div className="ref-worker-result-inline">
                    <p className="ref-worker-result-copy">{result}</p>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      <div
        className={cn(
          'ref-crew-result ref-crew-result-bare',
          testRun.status === 'done' && 'ref-crew-result-done',
          testRun.status === 'running' && 'ref-crew-result-running',
        )}
      >
        <div>
          <p className="ref-screen-kicker">{t(locale, 'tasks.crewResult')}</p>
          <h3>
            {testRun.status === 'done'
              ? t(locale, 'tasks.finalReady')
              : testRun.status === 'running'
                ? t(locale, 'myCrews.builder.testRunning')
                : t(locale, 'myCrews.resultIdle')}
          </h3>
        </div>
        <PixelButton
          variant="primary"
          type="button"
          disabled={!canDownload}
          onClick={handleDownload}
        >
          {canDownload ? <Download aria-hidden /> : <Eye aria-hidden />}
          {canDownload
            ? t(locale, 'task.download')
            : t(locale, 'tasks.previewUnavailable')}
        </PixelButton>
      </div>

      <ShowcaseDialog
        open={metaOpen}
        onOpenChange={setMetaOpen}
        title={t(locale, 'myCrews.editMetaTitle')}
        description={t(locale, 'myCrews.editMetaDesc')}
        variant="sheet"
        footer={
          <div className="ref-dialog-actions ref-dialog-actions--spread">
            <button
              className="ref-dialog-ghost"
              type="button"
              onClick={() => setMetaOpen(false)}
            >
              {t(locale, 'common.cancel')}
            </button>
            <PixelButton
              type="button"
              disabled={!metaName.trim()}
              onClick={handleMetaSave}
            >
              {t(locale, 'myCrews.builder.save')}
            </PixelButton>
          </div>
        }
      >
        <div className="grid gap-3">
          <div>
            <span className="ref-type-muted mb-1 block text-sm">
              {t(locale, 'myCrews.fieldIcon')}
            </span>
            <div className="flex flex-wrap gap-2">
              {ICON_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={cn(
                    'flex size-10 items-center justify-center rounded-[0.9rem] border text-xl',
                    metaIcon === preset
                      ? 'border-[var(--ref-purple)] bg-[rgb(138_85_245/0.12)]'
                      : 'border-[var(--ref-line)] bg-[var(--ref-surface-raised)]',
                  )}
                  aria-label={preset}
                  aria-pressed={metaIcon === preset}
                  onClick={() => setMetaIcon(preset)}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
          <TextInput
            label={t(locale, 'myCrews.fieldName')}
            value={metaName}
            onChange={(event) => setMetaName(event.target.value)}
            placeholder={t(locale, 'myCrews.namePlaceholder')}
            autoFocus
          />
          <TextArea
            label={t(locale, 'myCrews.fieldDesc')}
            value={metaDesc}
            onChange={(event) => setMetaDesc(event.target.value)}
            placeholder={t(locale, 'myCrews.descPlaceholder')}
          />
          <div>
            <span className="ref-type-muted mb-1 block text-sm">
              {t(locale, 'myCrews.fieldVisibility')}
            </span>
            <div className="flex flex-wrap gap-2">
              {(['private', 'public'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  className={cn(
                    'ref-filter mycrews-format-chip',
                    metaVisibility === value && 'mycrews-format-chip--selected',
                  )}
                  aria-pressed={metaVisibility === value}
                  onClick={() => setMetaVisibility(value)}
                >
                  {value === 'private'
                    ? t(locale, 'myCrews.visibilityPrivate')
                    : t(locale, 'myCrews.visibilityPublic')}
                </button>
              ))}
            </div>
          </div>
        </div>
      </ShowcaseDialog>

      <ShowcaseDialog
        open={addWorkerOpen}
        onOpenChange={setAddWorkerOpen}
        title={t(locale, 'myCrews.addWorkerTitle')}
        description={t(locale, 'myCrews.addWorkerDesc')}
        variant="sheet"
        footer={
          <div className="ref-dialog-actions">
            <button
              className="ref-dialog-ghost"
              type="button"
              onClick={() => setAddWorkerOpen(false)}
            >
              {t(locale, 'common.cancel')}
            </button>
          </div>
        }
      >
        <WorkerPalette
          selectedCategory={paletteCategory}
          onCategoryChange={setPaletteCategory}
          onAddWorker={handleAddWorker}
          compact
        />
      </ShowcaseDialog>

      <MyCrewWorkerEditorDialog
        open={Boolean(editingStep)}
        step={editingStep}
        onOpenChange={(open) => {
          if (!open) setEditingStepId(null);
        }}
        onApply={(patch) => {
          if (!editingStepId) return;
          updateStepConfig(crew.id, editingStepId, patch);
          toast({
            variant: 'success',
            title: t(locale, 'myCrews.builder.saved'),
          });
        }}
      />

      <ShowcaseDialog
        open={Boolean(removingStepId)}
        onOpenChange={(open) => {
          if (!open) setRemovingStepId(null);
        }}
        title={t(locale, 'myCrews.builder.removeTitle')}
        description={t(locale, 'myCrews.builder.removeDesc').replace(
          '{name}',
          removingStep?.workerName ?? '',
        )}
        variant="sheet"
        footer={
          <div className="ref-dialog-actions">
            <button
              className="ref-dialog-ghost"
              type="button"
              onClick={() => setRemovingStepId(null)}
            >
              {t(locale, 'common.cancel')}
            </button>
            <PixelButton type="button" onClick={handleRemoveConfirm}>
              {t(locale, 'myCrews.builder.removeConfirm')}
            </PixelButton>
          </div>
        }
      />
    </>
  );

  if (bare) {
    return (
      <section
        className={cn('ref-worker-detail-bare', className)}
        aria-labelledby="mycrew-detail-title"
      >
        {content}
      </section>
    );
  }

  return (
    <section className={cn('ref-panel', className)} aria-labelledby="mycrew-detail-title">
      {content}
    </section>
  );
}
