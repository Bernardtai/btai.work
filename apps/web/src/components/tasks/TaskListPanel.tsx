import { BriefcaseBusiness } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import type { MockTask } from '../../lib/mockTasks';
import { cn } from '../../lib/utils';

type TaskListPanelProps = {
  tasks: MockTask[];
  selectedTaskId?: string;
  onSelectTask: (taskId: string) => void;
  /** When true, list only — no panel chrome (split layout left column). */
  bare?: boolean;
  className?: string;
};

function taskStatusKey(status: MockTask['status']): string {
  switch (status) {
    case 'running':
      return 'task.running';
    case 'done':
      return 'task.succeeded';
    case 'failed':
      return 'task.failed';
    case 'idle':
    default:
      return 'task.queued';
  }
}

export function TaskListPanel({
  tasks,
  selectedTaskId,
  onSelectTask,
  bare = false,
  className,
}: TaskListPanelProps) {
  const locale = useLocale();

  const list = (
    <ul className="ref-activity-list ref-my-tasks-list">
      {tasks.map((task) => {
        const Icon = task.icon;
        const isSelected = task.id === selectedTaskId;
        return (
          <li key={task.id}>
            <button
              type="button"
              className={cn(
                'ref-activity w-full',
                isSelected && 'ref-activity-selected',
              )}
              onClick={() => onSelectTask(task.id)}
            >
              <div className="ref-activity-thumb ref-activity-thumb-plain" aria-hidden>
                <Icon />
              </div>
              <div>
                <h3>{task.title}</h3>
                <p>{task.crew}</p>
                <div className="ref-activity-meta">
                  <Badge variant="muted">{t(locale, taskStatusKey(task.status))}</Badge>
                </div>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );

  if (bare) {
    return (
      <div className={cn('app-tasks-list-inner', className)} aria-label={t(locale, 'tasks.recent')}>
        {list}
      </div>
    );
  }

  return (
    <section className="ref-panel ref-panel-pad" aria-labelledby="my-tasks-title">
      <header className="ref-detail-header">
        <div className="ref-detail-heading">
          <span className="ref-detail-icon" aria-hidden>
            <BriefcaseBusiness />
          </span>
          <div>
            <p className="ref-screen-kicker">{t(locale, 'nav.tasks')}</p>
            <h2 id="my-tasks-title">{t(locale, 'nav.myTasks')}</h2>
          </div>
        </div>
        <span className="ref-screen-count">
          {tasks.length} {t(locale, 'tasks.countUnit')}
        </span>
      </header>
      {list}
    </section>
  );
}
