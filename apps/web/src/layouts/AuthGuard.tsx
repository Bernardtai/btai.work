import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

function ShellSkeleton() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--color-bg)]">
      <div
        className="h-8 w-8 animate-pulse border-2 border-[var(--color-border)] bg-[var(--color-bg-elevated)]"
        role="status"
        aria-label="Loading"
      />
    </div>
  );
}

export function AuthGuard() {
  const { session, loading } = useAuth();

  if (loading) {
    return <ShellSkeleton />;
  }

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}
