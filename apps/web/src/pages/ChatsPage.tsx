import { Navigate } from 'react-router-dom';
import { useIsDesktop } from '../hooks/useIsDesktop';
import { APP_HOME_PATH } from '../lib/routes';
import { ChatSessionsList } from '../components/chat/ChatSessionsList';

export function ChatsPage() {
  const isDesktop = useIsDesktop();

  if (isDesktop) {
    return <Navigate to={APP_HOME_PATH} replace />;
  }

  return (
    <section className="mx-auto w-full max-w-xl">
      <div className="ref-panel ref-panel-pad">
        <ChatSessionsList />
      </div>
    </section>
  );
}
