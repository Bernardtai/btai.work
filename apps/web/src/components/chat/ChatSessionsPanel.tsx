import { useParams } from 'react-router-dom';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { ChatSessionsList } from './ChatSessionsList';

export function ChatSessionsPanel({ className = '' }: { className?: string }) {
  const locale = useLocale();
  const { sessionId } = useParams<{ sessionId?: string }>();

  return (
    <aside
      className={`app-history-panel-inner ref-panel ref-panel-pad flex flex-col ${className}`}
      aria-label={t(locale, 'chat.title')}
    >
      <ChatSessionsList selectedSessionId={sessionId} showSeeAll={false} />
    </aside>
  );
}
