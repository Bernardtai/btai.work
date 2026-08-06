import { useState } from 'react';
import { List } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { TaskListDrawer } from '../components/tasks/TaskListDrawer';
import { useLocale } from '../hooks/useLocale';
import { t } from '../i18n';

export function TasksMobileFloatingActions() {
  const locale = useLocale();
  const { taskId } = useParams<{ taskId?: string }>();
  const [taskListOpen, setTaskListOpen] = useState(false);

  const floatClass =
    'pointer-events-none fixed top-0 z-[var(--z-header)] px-4 pt-[max(0.75rem,env(safe-area-inset-top))] lg:hidden';

  return (
    <>
      <div className={`${floatClass} left-0`}>
        <div className="pointer-events-auto">
          <button
            type="button"
            className="ref-floating-action"
            aria-label={t(locale, 'nav.myTasks')}
            onClick={() => setTaskListOpen(true)}
          >
            <List aria-hidden />
          </button>
        </div>
      </div>
      <TaskListDrawer
        open={taskListOpen}
        onClose={() => setTaskListOpen(false)}
        selectedTaskId={taskId}
      />
    </>
  );
}
