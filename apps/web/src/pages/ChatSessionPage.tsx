import { Navigate, useLocation, useParams } from 'react-router-dom';
import { useIsDesktop } from '../hooks/useIsDesktop';
import { APP_CHATS_PATH } from '../lib/routes';
import { ChatScreen } from '../components/chat/ChatScreen';
import { getChatSession } from '../components/chat/chatSessions';
import type { ChatSessionLocationState } from '../components/chat/ChatSessionDrawer';

export function ChatSessionPage() {
  const isDesktop = useIsDesktop();
  const { sessionId } = useParams<{ sessionId: string }>();
  const location = useLocation();
  const state = (location.state as ChatSessionLocationState | null) ?? {};

  if (!sessionId) {
    return <Navigate to={APP_CHATS_PATH} replace />;
  }

  // Mobile: ChatSessionDrawer in AppLayout handles the session overlay.
  if (!isDesktop) {
    return null;
  }

  const session = getChatSession(sessionId);
  const crewId = state.crewId ?? session?.crewId;
  const crewTitle = state.crewTitle ?? session?.crewTitle;
  const crewDescription = state.crewDescription ?? session?.crewDescription;

  return (
    <div className="chat-session-page flex h-full min-h-0 w-full flex-col">
      <ChatScreen
        variant="fullscreen"
        className="h-full min-h-0 w-full"
        sessionId={sessionId}
        initialMessages={session?.messages}
        crewId={crewId}
        crewTitle={crewTitle}
        crewDescription={crewDescription}
        initialAssetIds={state.assetIds}
      />
    </div>
  );
}
