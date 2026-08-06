import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { FlaskConical, List, Package, Plus, Save } from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { PixelButton } from '../components/buttons/PixelButton';
import { ShowcaseBackButton } from '../components/showcase/ShowcaseBackButton';
import { ShowcaseDialog } from '../components/showcase/ShowcaseDialog';
import { useShowcaseToast } from '../components/showcase/ShowcaseToast';
import { WorkerPalette } from '../components/mycrews/WorkerPalette';
import { CrewBuildSheet } from '../components/mycrews/CrewBuildSheet';
import { MyCrewDetailPanel } from '../components/mycrews/MyCrewDetailPanel';
import { MyCrewPanelDrawer } from '../components/mycrews/MyCrewPanelDrawer';
import {
  MyCrewWorkerEditPanel,
  isPaletteOpenRequest,
} from '../components/mycrews/MyCrewWorkerEditPanel';
import { useIsDesktop } from '../hooks/useIsDesktop';
import { useLocale } from '../hooks/useLocale';
import { t } from '../i18n';
import {
  APP_MY_CREWS_PATH,
  crewPath,
  myCrewPath,
} from '../lib/routes';
import {
  addStep,
  hydrateMyCrewById,
  moveStep,
  publishCrew,
  removeStep,
  runTest,
  selectCrew,
  selectStep,
  setMyCrewsUiMode,
  updateStepPrompt,
  useCrewTestRun,
  useMyCrew,
  useSelectedStepId,
  type WorkerCategory,
} from '../state/myCrewsStore';

export function MyCrewBuildPage() {
  const locale = useLocale();
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();
  const { toast } = useShowcaseToast();
  const { id } = useParams<{ id: string }>();
  const crew = useMyCrew(id);
  const testRun = useCrewTestRun(id);
  const selectedStepId = useSelectedStepId();

  const [category, setCategory] = useState<WorkerCategory>('text');
  const [workerSheetOpen, setWorkerSheetOpen] = useState(false);
  const [testSheetOpen, setTestSheetOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);

  useEffect(() => {
    if (!isDesktop || !id) return;
    setMyCrewsUiMode('edit');
  }, [isDesktop, id]);

  useEffect(() => {
    if (!id) return;
    void hydrateMyCrewById(id);
  }, [id]);

  useEffect(() => {
    if (!crew) return;
    selectCrew(crew.id);
    setMyCrewsUiMode('edit');
    if (!selectedStepId && crew.steps[0]) {
      selectStep(crew.steps[0].id);
    }
  }, [crew?.id]);

  if (isDesktop && id) {
    return <Navigate to={myCrewPath(id)} replace />;
  }

  if (!crew || !id) {
    return (
      <section className="app-mycrew-build w-full min-w-0">
        <ShowcaseBackButton
          label={t(locale, 'common.back')}
          onClick={() => navigate(APP_MY_CREWS_PATH)}
        />
        <p className="mt-4 ref-type-muted">{t(locale, 'myCrews.notFound')}</p>
        <PixelButton
          variant="secondary"
          className="mt-4"
          type="button"
          onClick={() => navigate(APP_MY_CREWS_PATH)}
        >
          {t(locale, 'myCrews.title')}
        </PixelButton>
      </section>
    );
  }

  const activeCrew = crew;

  function handleAddWorker(workerId: string) {
    if (isPaletteOpenRequest(workerId)) {
      setWorkerSheetOpen(true);
      return;
    }
    addStep(activeCrew.id, workerId);
    setWorkerSheetOpen(false);
    toast({
      variant: 'success',
      title: t(locale, 'myCrews.builder.stepAdded'),
    });
  }

  function handleSave() {
    toast({
      variant: 'success',
      title: t(locale, 'myCrews.builder.saved'),
    });
  }

  function handleTestRun() {
    const ok = runTest(activeCrew.id);
    if (!ok) {
      toast({
        variant: 'warning',
        title: t(locale, 'myCrews.builder.testNeedSteps'),
      });
      return;
    }
    setTestSheetOpen(true);
  }

  function handlePublishConfirm() {
    const updated = publishCrew(activeCrew.id);
    setPublishOpen(false);
    if (!updated) return;
    toast({
      variant: 'success',
      title: t(locale, 'myCrews.builder.published'),
      message: t(locale, 'myCrews.builder.publishedHint'),
    });
  }

  return (
    <section className="app-mycrew-build app-crew-build app-crew-build--mobile w-full min-w-0">
      <header className="crew-build-header">
        <div className="crew-build-header-main">
          <div className="flex items-center gap-2">
            <ShowcaseBackButton
              label={t(locale, 'myCrews.backToDetail')}
              onClick={() => {
                setMyCrewsUiMode('browse');
                navigate(myCrewPath(activeCrew.id));
              }}
            />
            <button
              type="button"
              className="mycrews-drawer-trigger-inline"
              aria-label={t(locale, 'myCrews.openListDrawer')}
              onClick={() => setDrawerOpen(true)}
            >
              <List className="size-4" aria-hidden />
            </button>
          </div>
          <div className="crew-build-title-row">
            <span className="text-2xl leading-none" aria-hidden>
              {activeCrew.icon}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-lg font-semibold text-[var(--color-text)]">
                  {activeCrew.name}
                </h1>
                <Badge variant={activeCrew.visibility === 'public' ? 'accent' : 'muted'}>
                  {activeCrew.visibility === 'public'
                    ? t(locale, 'myCrews.visibilityPublic')
                    : t(locale, 'myCrews.visibilityPrivate')}
                </Badge>
              </div>
              {activeCrew.desc ? (
                <p className="mt-0.5 line-clamp-1 text-xs text-[var(--color-text-muted)]">
                  {activeCrew.desc}
                </p>
              ) : null}
            </div>
          </div>
        </div>
        <div className="crew-build-header-actions">
          <PixelButton
            variant="ghost"
            type="button"
            className="!min-h-9 !px-3 !py-1.5 !text-xs"
            onClick={handleSave}
          >
            <Save className="mr-1 inline size-3.5" aria-hidden />
            {t(locale, 'myCrews.builder.save')}
          </PixelButton>
          <PixelButton
            type="button"
            className="!min-h-9 !px-3 !py-1.5 !text-xs"
            onClick={() => {
              if (activeCrew.visibility === 'public' && activeCrew.status === 'published') {
                navigate(crewPath(activeCrew.slug));
                return;
              }
              setPublishOpen(true);
            }}
          >
            <Package className="mr-1 inline size-3.5" aria-hidden />
            {activeCrew.visibility === 'public' && activeCrew.status === 'published'
              ? t(locale, 'myCrews.builder.viewPublic')
              : t(locale, 'myCrews.builder.publish')}
          </PixelButton>
        </div>
      </header>

      <main className="crew-build-canvas-col crew-build-canvas-col--mobile">
        <MyCrewWorkerEditPanel
          bare
          showPalette={false}
          crew={activeCrew}
          selectedStepId={selectedStepId}
          category={category}
          onCategoryChange={setCategory}
          onBack={() => {
            setMyCrewsUiMode('browse');
            navigate(myCrewPath(activeCrew.id));
          }}
          onSelectStep={selectStep}
          onAddWorker={handleAddWorker}
          onMoveUp={(stepId) => moveStep(activeCrew.id, stepId, 'up')}
          onMoveDown={(stepId) => moveStep(activeCrew.id, stepId, 'down')}
          onRemove={(stepId) => removeStep(activeCrew.id, stepId)}
          onPromptChange={(stepId, prompt) =>
            updateStepPrompt(activeCrew.id, stepId, prompt)
          }
        />
      </main>

      <div className="crew-build-mobile-bar">
        <PixelButton
          variant="secondary"
          type="button"
          className="flex-1 !min-h-11"
          onClick={() => setWorkerSheetOpen(true)}
        >
          <Plus className="mr-1 inline size-4" aria-hidden />
          {t(locale, 'myCrews.builder.addWorkerBtn')}
        </PixelButton>
        <PixelButton
          type="button"
          className="flex-1 !min-h-11"
          onClick={() => {
            if (testRun.status === 'idle' && activeCrew.steps.length > 0) {
              handleTestRun();
            } else {
              setTestSheetOpen(true);
            }
          }}
        >
          <FlaskConical className="mr-1 inline size-4" aria-hidden />
          {t(locale, 'myCrews.builder.testPanel')}
        </PixelButton>
      </div>

      <MyCrewPanelDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title={t(locale, 'myCrews.builder.canvasTitle')}
      >
        <MyCrewWorkerEditPanel
          bare
          showPalette={false}
          crew={activeCrew}
          selectedStepId={selectedStepId}
          category={category}
          onCategoryChange={setCategory}
          onBack={() => setDrawerOpen(false)}
          onSelectStep={(stepId) => {
            selectStep(stepId);
            setDrawerOpen(false);
          }}
          onAddWorker={(workerId) => {
            handleAddWorker(workerId);
            setDrawerOpen(false);
          }}
          onMoveUp={(stepId) => moveStep(activeCrew.id, stepId, 'up')}
          onMoveDown={(stepId) => moveStep(activeCrew.id, stepId, 'down')}
          onRemove={(stepId) => removeStep(activeCrew.id, stepId)}
          onPromptChange={(stepId, prompt) =>
            updateStepPrompt(activeCrew.id, stepId, prompt)
          }
        />
      </MyCrewPanelDrawer>

      <CrewBuildSheet
        open={workerSheetOpen}
        onOpenChange={setWorkerSheetOpen}
        title={t(locale, 'myCrews.builder.paletteTitle')}
      >
        <WorkerPalette
          compact
          selectedCategory={category}
          onCategoryChange={setCategory}
          onAddWorker={handleAddWorker}
        />
      </CrewBuildSheet>

      <CrewBuildSheet
        open={testSheetOpen}
        onOpenChange={setTestSheetOpen}
        title={t(locale, 'myCrews.builder.statusTitle')}
      >
        <MyCrewDetailPanel
          bare
          crew={activeCrew}
          testRun={testRun}
        />
      </CrewBuildSheet>

      <ShowcaseDialog
        open={publishOpen}
        onOpenChange={setPublishOpen}
        title={t(locale, 'myCrews.builder.publishTitle')}
        description={t(locale, 'myCrews.builder.publishDesc')}
      >
        <div className="ref-dialog-actions">
          <button
            className="ref-dialog-ghost"
            type="button"
            onClick={() => setPublishOpen(false)}
          >
            {t(locale, 'common.close')}
          </button>
          <PixelButton type="button" onClick={handlePublishConfirm}>
            {t(locale, 'myCrews.builder.publishConfirm')}
          </PixelButton>
        </div>
      </ShowcaseDialog>
    </section>
  );
}
