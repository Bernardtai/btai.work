import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { ShowcaseSkeleton } from '../components/showcase/ShowcaseSkeleton';
import { TasksSplitLayout } from '../components/tasks/TasksSplitLayout';
import { WorkerResultsPanel } from '../components/tasks/WorkerResultsPanel';
import { PixelButton } from '../components/buttons/PixelButton';
import { useBootstrap } from '../hooks/useBootstrap';
import { useIsDesktop } from '../hooks/useIsDesktop';
import { useLocale } from '../hooks/useLocale';
import { t } from '../i18n';
import {
  APP_HOME_PATH,
  APP_TASKS_PATH,
  isLiveTaskId,
  liveTaskPath,
  taskPath,
} from '../lib/routes';
import {
  defaultMockTaskId,
  useTask,
  useTasks,
} from '../state/tasksStore';

export function AppTaskDetailPage() {
  const locale = useLocale();
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();
  const { taskId } = useParams<{ taskId: string }>();
  const { loading } = useBootstrap();
  const tasks = useTasks();
  const task = useTask(taskId);

  // UUID ids belong on the live API TaskPage, not the mock shell.
  if (isLiveTaskId(taskId)) {
    return <Navigate to={liveTaskPath(taskId!)} replace />;
  }

  if (loading) {
    return (
      <section className="mx-auto max-w-2xl">
        <ShowcaseSkeleton className="mb-4 h-6 w-32" />
        <ShowcaseSkeleton className="h-16 w-full" />
        <ShowcaseSkeleton className="mt-2 h-16 w-full" />
      </section>
    );
  }

  if (isDesktop) {
    const selectedTask = task ?? tasks.find((item) => item.id === defaultMockTaskId) ?? tasks[0];
    if (!selectedTask) {
      return <Navigate to={APP_TASKS_PATH} replace />;
    }
    if (!task) {
      return <Navigate to={taskPath(selectedTask.id)} replace />;
    }
    return <TasksSplitLayout tasks={tasks} selectedTask={selectedTask} />;
  }

  if (!task) {
    return (
      <section className="mx-auto max-w-lg">
        <p className="ref-type-muted">{t(locale, 'task.notFound')}</p>
        <PixelButton
          variant="secondary"
          className="mt-4"
          type="button"
          onClick={() => navigate(APP_HOME_PATH)}
        >
          {t(locale, 'nav.home')}
        </PixelButton>
      </section>
    );
  }

  return (
    <section className="app-tasks-mobile-detail w-full">
      <WorkerResultsPanel
        bare
        task={task}
        onBack={() => navigate(APP_TASKS_PATH)}
      />
    </section>
  );
}
