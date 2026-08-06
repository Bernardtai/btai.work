import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { taskPath } from '../../lib/routes';
import { useTasks } from '../../state/tasksStore';
import { TaskListPanel } from './TaskListPanel';

export type TaskListDrawerProps = {
  open: boolean;
  onClose: () => void;
  selectedTaskId?: string;
};

const EASE = [0.25, 0.1, 0.25, 1] as const;

export function TaskListDrawer({ open, onClose, selectedTaskId }: TaskListDrawerProps) {
  const locale = useLocale();
  const navigate = useNavigate();
  const tasks = useTasks();
  const reducedMotion = useReducedMotion();
  const transition = reducedMotion ? { duration: 0 } : { duration: 0.28, ease: EASE };

  useEffect(() => {
    if (!open) return;

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };

    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  return createPortal(
    <AnimatePresence>
      {open ? (
        <div className="chat-list-drawer" role="presentation">
          <motion.button
            type="button"
            className="chat-list-drawer-backdrop"
            aria-label={t(locale, 'common.close')}
            initial={reducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reducedMotion ? undefined : { opacity: 0 }}
            transition={transition}
            onClick={onClose}
          />
          <motion.aside
            className="chat-list-drawer-panel"
            aria-label={t(locale, 'nav.myTasks')}
            initial={reducedMotion ? false : { x: '-100%' }}
            animate={{ x: 0 }}
            exit={reducedMotion ? undefined : { x: '-100%' }}
            transition={transition}
            drag={reducedMotion ? false : 'x'}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={{ left: 0.35, right: 0 }}
            onDragEnd={(_, info) => {
              if (info.offset.x < -80 || info.velocity.x < -400) onClose();
            }}
          >
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                className="ref-filter"
                aria-label={t(locale, 'common.close')}
                onClick={onClose}
              >
                <X aria-hidden />
              </button>
            </div>
            <TaskListPanel
              tasks={tasks}
              selectedTaskId={selectedTaskId}
              onSelectTask={(taskId) => {
                navigate(taskPath(taskId));
                onClose();
              }}
            />
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
