import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatedOutlet } from '../components/layout/AnimatedOutlet';
import { InstallBanner } from '../components/shell/InstallBanner';
import { DevTestModeBanner } from '../components/shell/DevTestModeBanner';
import { CrewRunWatcher } from '../components/shell/CrewRunWatcher';
import { useIsDesktop } from '../hooks/useIsDesktop';
import {
  ChatSessionDrawer,
  type ChatSessionLocationState,
} from '../components/chat/ChatSessionDrawer';
import { SessionTabs } from '../components/chat/SessionTabs';
import { MobileSessionMenu } from '../components/chat/MobileSessionMenu';
import { HomePage } from '../pages/HomePage';
import { HomeVantaBackground } from '../components/home/HomeVantaBackground';
import { ChatsPage } from '../pages/ChatsPage';
import {
  APP_CHATS_PATH,
  APP_HOME_PATH,
  chatSessionIdFromPath,
  isChatSessionRoute,
  isCrewSubpageRoute,
  isMyCrewBuildRoute,
  isMyCrewDetailRoute,
  isMyCrewsRoute,
  isTaskDetailRoute,
  isTasksRoute,
} from '../lib/routes';
import { cn } from '../lib/utils';

/**
 * Authenticated app shell.
 * Desktop: full-width top SessionTabs (Home + chats + Credits + Profile).
 * Mobile: side-menu hamburger on all routes (including Home).
 */
export function AppLayout() {
  const { pathname, state: locationState } = useLocation();
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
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
  const homeRoute =
    pathname === APP_HOME_PATH || pathname === `${APP_HOME_PATH}/`;
  const homeActive = homeRoute || (mobileChatDrawer && fromPath === APP_HOME_PATH);

  function closeChatDrawer() {
    navigate(fromPath);
  }

  return (
    <div className="relative min-h-screen overflow-x-hidden lg:h-[100dvh] lg:overflow-hidden">
      {homeActive ? <HomeVantaBackground /> : null}
      <DevTestModeBanner />
      <CrewRunWatcher />
      <div className="app-shell-column relative z-[1] flex min-h-screen min-w-0 flex-col lg:min-h-0 lg:h-[100dvh]">
        <InstallBanner />
        <SessionTabs />
        {!isDesktop ? (
          <MobileSessionMenu open={mobileMenuOpen} onOpenChange={setMobileMenuOpen} />
        ) : null}
        <main
          className={cn(
            'app-main flex-1',
            homeActive && 'app-main--home',
            homeActive && !isDesktop && 'app-main--home-mobile',
            chatSessionActive && isDesktop && 'app-main--chat',
            tasksRouteActive && isDesktop && 'app-main--tasks',
            myCrewsRouteActive && isDesktop && 'app-main--mycrews',
            mobileTaskDetail && 'app-main--tasks-detail',
            mobileMyCrewDetail && 'app-main--mycrews-detail',
            isMyCrewBuildRoute(pathname) && !isDesktop && 'app-main--crew-build-mobile',
            !isDesktop && !homeActive && 'app-main--mobile-shell',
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
  );
}
