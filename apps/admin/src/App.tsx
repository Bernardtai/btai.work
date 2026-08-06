import { type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './hooks/useAuth';
import { AdminShell } from './layouts/AdminShell';
import { CrewPage } from './pages/CrewPage';
import { LoginPage } from './pages/LoginPage';
import { UsagePage } from './pages/UsagePage';
import { UsersPage } from './pages/UsersPage';
import { WorkerCreatePage } from './pages/WorkerCreatePage';
import { WorkerDetailPage } from './pages/WorkerDetailPage';
import { WorkersPage } from './pages/WorkersPage';

function RequireAdmin({ children }: { children: ReactNode }) {
  const { admin, loading } = useAuth();
  if (loading) {
    return <div className="login-page">載入中…</div>;
  }
  if (!admin) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/"
        element={
          <RequireAdmin>
            <AdminShell />
          </RequireAdmin>
        }
      >
        <Route index element={<Navigate to="/workers" replace />} />
        <Route path="users" element={<UsersPage />} />
        <Route path="workers" element={<WorkersPage />} />
        <Route path="workers/new" element={<WorkerCreatePage />} />
        <Route path="workers/:workerId" element={<WorkerDetailPage />} />
        <Route path="crew" element={<CrewPage />} />
        <Route path="usage" element={<UsagePage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
