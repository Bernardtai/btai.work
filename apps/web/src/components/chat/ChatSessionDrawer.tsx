import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { ChatScreen } from './ChatScreen';
import { getChatSession } from './chatSessions';

export type ChatSessionLocationState = {
  prompt?: string;
  crewId?: string;
  crewTitle?: string;
  crewDescription?: string;
  from?: string;
  /** R2 asset ids from Home attach — used when running a crew from chat. */
  assetIds?: string[];
};

export type ChatSessionDrawerProps = {
  open: boolean;
  sessionId: string;
  locationState?: ChatSessionLocationState;
  onClose: () => void;
};

const EASE = [0.25, 0.1, 0.25, 1] as const;

export function ChatSessionDrawer({ open, sessionId, locationState, onClose }: ChatSessionDrawerProps) {
  const locale = useLocale();
  const reducedMotion = useReducedMotion();
  const transition = reducedMotion ? { duration: 0 } : { duration: 0.28, ease: EASE };

  const session = getChatSession(sessionId);
  const crewId = locationState?.crewId ?? session?.crewId;
  const crewTitle = locationState?.crewTitle ?? session?.crewTitle;
  const crewDescription = locationState?.crewDescription ?? session?.crewDescription;
  const initialMessages = session?.messages;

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
        <div className="chat-session-drawer" role="presentation">
          <motion.button
            type="button"
            className="chat-session-drawer-backdrop"
            aria-label={t(locale, 'common.close')}
            initial={reducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reducedMotion ? undefined : { opacity: 0 }}
            transition={transition}
            onClick={onClose}
          />
          <motion.aside
            className="chat-session-drawer-panel"
            aria-label={t(locale, 'chat.title')}
            initial={reducedMotion ? false : { x: '100%' }}
            animate={{ x: 0 }}
            exit={reducedMotion ? undefined : { x: '100%' }}
            transition={transition}
            drag={reducedMotion ? false : 'x'}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={{ left: 0, right: 0.35 }}
            onDragEnd={(_, info) => {
              if (info.offset.x > 80 || info.velocity.x > 400) onClose();
            }}
          >
            <ChatScreen
              variant="fullscreen"
              className="min-h-0 flex-1"
              sessionId={sessionId}
              initialMessages={initialMessages}
              crewId={crewId}
              crewTitle={crewTitle}
              crewDescription={crewDescription}
              initialAssetIds={locationState?.assetIds}
              onBack={onClose}
            />
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
