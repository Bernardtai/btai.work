import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatedOutlet } from '../components/layout/AnimatedOutlet';
import { InstallBanner } from '../components/shell/InstallBanner';
import { DevTestModeBanner } from '../components/shell/DevTestModeBanner';
import { useIsDesktop } from '../hooks/useIsDesktop';
import { DesktopSidebar } from './DesktopSidebar';
import { DesktopHistoryPanel } from './DesktopHistoryPanel';
import { MobileBottomNav } from './MobileBottomNav';
import { MobileFloatingActions } from './MobileFloatingActions';
import {
  ChatSessionDrawer,
  type ChatSessionLocationState,
} from '../components/chat/ChatSessionDrawer';
import { SessionTabs } from '../components/chat/SessionTabs';
import { MobileSessionMenu } from '../components/chat/MobileSessionMenu';
import { HomePage } from '../pages/HomePage';
import { ChatsPage } from '../pages/ChatsPage';
import {
  APP_CHATS_PATH,
  APP_HOME_PATH,
  chatSessionIdFromPath,
  isChatSessionRoute,
  isCrewSubpageRoute,
  showsDesktopHistory,
  isMyCrewBuildRoute,
  isMyCrewDetailRoute,
  isMyCrewsRoute,
  isTaskDetailRoute,
  isTasksRoute,
  showsFloatingActions,
  showsMobileBottomNav,
} from '../lib/routes';
import { cn } from '../lib/utils';

export function AppLayout() {
  const { pathname, state: locationState } = useLocation();
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const showHistory = showsDesktopHistory(pathname);
  const showFloating = showsFloatingActions(pathname);
  const showBottomNav = showsMobileBottomNav(pathname);
  const tasksRouteActive = isTasksRoute(pathname);
  const myCrewsRouteActive = isMyCrewsRoute(pathname);
  const mobileTaskDetail = isTaskDetailRoute(pathname) && !isDesktop;
  const mobileMyCrewDetail =
    (isMyCrewDetailRoute(pathname) || isMyCrewBuildRoute(pathname)) && !isDesktop;
  const chatSessionActive = isChatSessionRoute(pathname);
  const mobileChatDrawer = chatSessionActive && !isDesktop;
  const crewSubpage = isCrewSubpageRoute(pathname);
  const drawerSessionId = mobileChatDrawer ? chatSessionIdFromPath(pathname) : null;
  const drawerState = (locationState as ChatSessionLocationState | null) ?? undefined;
  const fromPath = drawerState?.from ?? APP_HOME_PATH;

  function closeChatDrawer() {
    navigate(fromPath);
  }

  return (
    <div className="relative min-h-screen overflow-x-hidden lg:h-[100dvh] lg:overflow-hidden">
      <DevTestModeBanner />
      <div
        className={cn(
          'min-h-screen lg:min-h-0',
          showHistory
            ? 'lg:grid lg:h-[100dvh] lg:grid-cols-[15rem_280px_minmax(0,1fr)]'
            : 'lg:grid lg:h-[100dvh] lg:grid-cols-[15rem_minmax(0,1fr)]',
        )}
      >
        <DesktopSidebar />
        {showHistory ? <DesktopHistoryPanel /> : null}
        <div className="app-shell-column flex min-h-screen min-w-0 flex-col lg:min-h-0 lg:h-full">
          <InstallBanner />
          {/* Desktop session tab strip (lg: only) */}
          <SessionTabs />
          {/* Mobile left-side menu toggle + panel (lg:hidden) */}
          <MobileSessionMenu open={mobileMenuOpen} onOpenChange={setMobileMenuOpen} />
          <main
            className={cn(
              'app-main flex-1',
              showHistory && !chatSessionActive && 'app-main--home',
              chatSessionActive && isDesktop && 'app-main--chat',
              tasksRouteActive && isDesktop && 'app-main--tasks',
              myCrewsRouteActive && isDesktop && 'app-main--mycrews',
              mobileTaskDetail && 'app-main--tasks-detail',
              mobileMyCrewDetail && 'app-main--mycrews-detail',
              isMyCrewBuildRoute(pathname) && !isDesktop && 'app-main--crew-build-mobile',
              showFloating && 'app-main--home-mobile pt-16 lg:pt-0',
              !isDesktop && !showBottomNav && 'app-main--no-bottom-nav',
              !isDesktop && crewSubpage && 'app-main--crew-subpage',
              mobileChatDrawer && 'app-main--chat-drawer-backdrop',
            )}
          >
            {mobileChatDrawer && drawerSessionId ? (
              <>
                {fromPath === APP_CHATS_PATH || fromPath.startsWith(`${APP_CHATS_PATH}/`) ? (
                  <ChatsPage />
                ) : (
                  <HomePage />
                )}
                <ChatSessionDrawer
                  open
                  sessionId={drawerSessionId}
                  locationState={drawerState}
                  onClose={closeChatDrawer}
                />
              </>
            ) : (
              <AnimatedOutlet />
            )}
          </main>
        </div>
      </div>
      {showFloating ? <MobileFloatingActions /> : null}
      {showBottomNav ? <MobileBottomNav /> : null}
    </div>
  );
}
