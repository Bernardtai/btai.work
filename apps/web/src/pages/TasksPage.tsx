import { Navigate, useNavigate } from 'react-router-dom';
import { HighContrastCard } from '../components/cards/HighContrastCard';
import { SectionHeader } from '../components/patterns/SectionHeader';
import { TaskListPanel } from '../components/tasks/TaskListPanel';
import { ListRow } from '../components/ui/ListRow';
import { Badge } from '../components/ui/Badge';
import { useBootstrap } from '../hooks/useBootstrap';
import { useIsDesktop } from '../hooks/useIsDesktop';
import { useLocale } from '../hooks/useLocale';
import { t } from '../i18n';
import { liveTaskPath, taskPath } from '../lib/routes';
import { defaultMockTaskId, useTasks } from '../state/tasksStore';

export function TasksPage() {
  const locale = useLocale();
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();
  const { snapshot } = useBootstrap();
  const tasks = useTasks();
  const liveTasks = snapshot?.active_tasks ?? [];

  if (isDesktop) {
    const fallbackId = tasks.find((item) => item.id === defaultMockTaskId)?.id ?? tasks[0]?.id;
    if (!fallbackId) {
      return null;
    }
    return <Navigate to={taskPath(fallbackId)} replace />;
  }

  return (
    <section className="app-tasks-mobile-list mx-auto w-full max-w-xl">
      <SectionHeader
        title={t(locale, 'tasks.liveSection')}
        trailing={
          <span className="ref-screen-count">
            {liveTasks.length} {t(locale, 'tasks.countUnit')}
          </span>
        }
      />
      {liveTasks.length === 0 ? (
        <HighContrastCard padding="sm" className="mb-8">
          <p className="ref-type-muted text-sm">{t(locale, 'tasks.liveEmpty')}</p>
        </HighContrastCard>
      ) : (
        <HighContrastCard padding="sm" className="mb-8 divide-y divide-[var(--color-border)]">
          {liveTasks.map((task) => (
            <ListRow
              key={task.id}
              className="px-2 py-3 first:pt-0 last:pb-0"
              title={task.crew_id}
              subtitle={task.id}
              meta={<Badge variant="accent">{task.status}</Badge>}
              showChevron
              onClick={() => navigate(liveTaskPath(task.id))}
            />
          ))}
        </HighContrastCard>
      )}

      <SectionHeader title={t(locale, 'tasks.prototypeSection')} />
      <p className="ref-type-muted mb-4 text-sm">{t(locale, 'tasks.prototypeNote')}</p>
      <TaskListPanel
        bare
        tasks={tasks}
        onSelectTask={(taskId) => navigate(taskPath(taskId))}
      />
    </section>
  );
}
