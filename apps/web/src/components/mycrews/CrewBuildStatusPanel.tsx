import { CheckCircle2, LoaderCircle, CircleDashed } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import type {
  MockCrewStep,
  MockCrewTestRun,
  MockStepProcessStatus,
} from '../../state/myCrewsStore';

export type CrewBuildStatusPanelProps = {
  crewName: string;
  steps: MockCrewStep[];
  testRun: MockCrewTestRun;
  className?: string;
  bare?: boolean;
};

function statusForStep(
  stepId: string,
  testRun: MockCrewTestRun,
): MockStepProcessStatus {
  if (testRun.status === 'idle') return 'idle';
  return testRun.steps.find((item) => item.stepId === stepId)?.status ?? 'idle';
}

function StatusIcon({ status }: { status: MockStepProcessStatus }) {
  if (status === 'running') {
    return <LoaderCircle className="size-4 animate-spin text-[var(--ref-purple)]" aria-hidden />;
  }
  if (status === 'done') {
    return <CheckCircle2 className="size-4 text-[var(--color-success)]" aria-hidden />;
  }
  return <CircleDashed className="size-4 text-[var(--color-text-muted)]" aria-hidden />;
}

export function CrewBuildStatusPanel({
  crewName,
  steps,
  testRun,
  className,
  bare = false,
}: CrewBuildStatusPanelProps) {
  const locale = useLocale();

  const kicker =
    testRun.status === 'running'
      ? t(locale, 'myCrews.builder.testRunning')
      : testRun.status === 'done'
        ? t(locale, 'myCrews.builder.testDone')
        : t(locale, 'myCrews.builder.testIdle');

  const content = (
    <>
      <header className="ref-detail-header crew-build-status-header">
        <div className="ref-detail-heading">
          <div>
            <p className="ref-screen-kicker">{t(locale, 'myCrews.builder.statusTitle')}</p>
            <h2 id="crew-build-status-title" className="text-base font-semibold">
              {crewName}
            </h2>
          </div>
        </div>
        <span
          className={cn(
            'ref-status-badge',
            testRun.status === 'running' && 'ref-status-running',
            testRun.status === 'done' && 'ref-status-done',
            testRun.status === 'idle' && 'ref-status-idle',
          )}
        >
          {testRun.status === 'running' ? (
            <LoaderCircle className="ref-spinning-icon size-3.5" aria-hidden />
          ) : testRun.status === 'done' ? (
            <CheckCircle2 className="size-3.5" aria-hidden />
          ) : null}
          {kicker}
        </span>
      </header>

      <p className="crew-build-status-summary ref-type-muted text-xs">
        {steps.length === 0
          ? t(locale, 'myCrews.builder.testNeedSteps')
          : t(locale, 'myCrews.builder.testHint')}
      </p>

      {steps.length === 0 ? (
        <p className="px-1 py-6 text-center text-sm text-[var(--color-text-muted)]">
          {t(locale, 'myCrews.builder.statusEmpty')}
        </p>
      ) : (
        <div className="ref-activity-list crew-build-status-list">
          {steps.map((step) => {
            const status = statusForStep(step.id, testRun);
            return (
              <div
                key={step.id}
                className={cn(
                  'ref-activity crew-build-status-row',
                  status === 'running' && 'ref-activity-worker-running',
                  status === 'done' && 'ref-activity-worker-done',
                  status === 'waiting' && 'ref-activity-worker-waiting',
                )}
              >
                <span className="crew-build-status-seq" aria-hidden>
                  {step.order}
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-sm font-semibold">
                    {step.workerIcon ? `${step.workerIcon} ` : ''}
                    {step.workerName}
                  </h3>
                  <p className="truncate text-xs text-[var(--color-text-muted)]">
                    {t(locale, `myCrews.builder.stepStatus.${status}`)}
                  </p>
                </div>
                <StatusIcon status={status} />
              </div>
            );
          })}
        </div>
      )}
    </>
  );

  if (bare) {
    return (
      <section
        className={cn('ref-worker-detail-bare crew-build-status', className)}
        aria-labelledby="crew-build-status-title"
      >
        {content}
      </section>
    );
  }

  return (
    <section
      className={cn('ref-panel crew-build-status', className)}
      aria-labelledby="crew-build-status-title"
    >
      {content}
    </section>
  );
}
