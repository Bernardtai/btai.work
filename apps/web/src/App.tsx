import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import { AuthGuard } from './layouts/AuthGuard';
import { AppLayout } from './layouts/AppLayout';
import { PublicLayout } from './layouts/PublicLayout';
import { HomePage } from './pages/HomePage';
import { AppTaskDetailPage } from './pages/AppTaskDetailPage';
import { TasksPage } from './pages/TasksPage';
import { MarketsPage } from './pages/MarketsPage';
import { MyCrewsPage } from './pages/MyCrewsPage';
import { MyCrewBuildPage } from './pages/MyCrewBuildPage';
import { AppMyCrewDetailPage } from './pages/AppMyCrewDetailPage';
import { ProfilePage } from './pages/ProfilePage';
import { ProfileEditPage } from './pages/profile/ProfileEditPage';
import { ProfileCreditsPage } from './pages/profile/ProfileCreditsPage';
import { ProfileHelpPage } from './pages/profile/ProfileHelpPage';
import { ProfileApiKeyPage } from './pages/profile/ProfileApiKeyPage';
import { ProfileSettingsPage } from './pages/profile/ProfileSettingsPage';
import { ProfileSubscriptionPage } from './pages/profile/ProfileSubscriptionPage';
import { ProfileDevelopersPage } from './pages/profile/ProfileDevelopersPage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { ComponentShowcasePage } from './pages/ComponentShowcasePage';
import { ComponentShowcase3dPage } from './pages/ComponentShowcase3dPage';
import { ChatsPage } from './pages/ChatsPage';
import { ChatSessionPage } from './pages/ChatSessionPage';
import { RunPage } from './pages/RunPage';
import { CrewDetailPage } from './pages/CrewDetailPage';
import { TaskPage } from './pages/TaskPage';
import { WalletPage } from './pages/WalletPage';
import { APP_HOME_PATH, APP_MARKETS_PATH } from './lib/routes';

function LegacyTaskRedirect() {
  const { taskId } = useParams<{ taskId: string }>();
  return <Navigate to={`/tasks/${taskId ?? 'demo'}`} replace />;
}

function MyCrewsHyphenRedirect() {
  const { id } = useParams<{ id: string }>();
  return <Navigate to={`/app/mycrews/${id ?? ''}`} replace />;
}

function MyCrewsHyphenBuildRedirect() {
  const { id } = useParams<{ id: string }>();
  return <Navigate to={`/app/mycrews/${id ?? ''}/build`} replace />;
}

export function App() {
  return (
    <Routes>
      <Route path="/component" element={<ComponentShowcasePage />} />
      <Route path="/component/3dtheme" element={<ComponentShowcase3dPage />} />

      <Route element={<PublicLayout />}>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
      </Route>

      <Route element={<AuthGuard />}>
        <Route element={<AppLayout />}>
          <Route path="/app" element={<HomePage />} />
          <Route path="/app/chats" element={<ChatsPage />} />
          <Route path="/app/chats/:sessionId" element={<ChatSessionPage />} />
          <Route path="/app/tasks" element={<TasksPage />} />
          <Route path="/app/tasks/:taskId" element={<AppTaskDetailPage />} />
          <Route path="/app/markets" element={<MarketsPage />} />
          <Route path="/app/my-crews" element={<Navigate to="/app/mycrews" replace />} />
          <Route path="/app/my-crews/:id" element={<MyCrewsHyphenRedirect />} />
          <Route path="/app/my-crews/:id/build" element={<MyCrewsHyphenBuildRedirect />} />
          <Route path="/app/mycrews" element={<MyCrewsPage />} />
          <Route path="/app/mycrews/:id" element={<AppMyCrewDetailPage />} />
          <Route path="/app/mycrews/:id/build" element={<MyCrewBuildPage />} />
          <Route path="/app/profile" element={<ProfilePage />} />
          <Route path="/app/profile/edit" element={<ProfileEditPage />} />
          <Route path="/app/profile/credits" element={<ProfileCreditsPage />} />
          <Route path="/app/profile/help" element={<ProfileHelpPage />} />
          <Route path="/app/profile/api-key" element={<ProfileApiKeyPage />} />
          <Route path="/app/profile/subscription" element={<ProfileSubscriptionPage />} />
          <Route path="/app/profile/developers" element={<ProfileDevelopersPage />} />
          <Route path="/app/profile/settings" element={<ProfileSettingsPage />} />
          <Route path="/crews/:id" element={<CrewDetailPage />} />
          <Route path="/crews/:id/run" element={<RunPage />} />
          <Route path="/tasks/:id" element={<TaskPage />} />
          <Route path="/wallet" element={<WalletPage />} />
        </Route>
      </Route>

      <Route path="/crews" element={<Navigate to={APP_MARKETS_PATH} replace />} />
      <Route path="/catalog" element={<Navigate to={APP_MARKETS_PATH} replace />} />
      <Route path="/execute" element={<Navigate to="/crews/official.snow-scene-short" replace />} />
      <Route path="/task/:taskId" element={<LegacyTaskRedirect />} />
      <Route path="/app/*" element={<Navigate to={APP_HOME_PATH} replace />} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
