import { useNavigate } from 'react-router-dom';
import { SectionHeader } from '../patterns/SectionHeader';
import { TaskListPanel } from './TaskListPanel';
import { WorkerResultsPanel } from './WorkerResultsPanel';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import type { MockTask } from '../../lib/mockTasks';
import { taskPath } from '../../lib/routes';

type TasksSplitLayoutProps = {
  tasks: MockTask[];
  selectedTask: MockTask;
};

export function TasksSplitLayout({ tasks, selectedTask }: TasksSplitLayoutProps) {
  const locale = useLocale();
  const navigate = useNavigate();

  return (
    <div className="app-tasks w-full">
      <section className="app-tasks-body ref-workflow-grid">
        <header className="app-tasks-list-header">
          <SectionHeader
            title={t(locale, 'tasks.recent')}
            trailing={
              <span className="ref-screen-count">
                {tasks.length} {t(locale, 'tasks.countUnit')}
              </span>
            }
          />
        </header>
        <TaskListPanel
          bare
          className="app-tasks-list"
          tasks={tasks}
          selectedTaskId={selectedTask.id}
          onSelectTask={(taskId) => navigate(taskPath(taskId), { replace: true })}
        />
        <WorkerResultsPanel bare className="app-tasks-detail" task={selectedTask} />
      </section>
    </div>
  );
}
