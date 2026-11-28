import { Navigate, Outlet, useLocation } from 'react-router-dom';

import { PageLoader } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { PATHS } from './paths';

/** Only signed-in users; others are sent to /login and returned here afterwards. */
export function ProtectedRoute() {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <PageLoader message="Restoring your session…" />;
  if (status !== 'authenticated') {
    return <Navigate to={PATHS.login} replace state={{ from: location }} />;
  }
  return <Outlet />;
}

/** Login / register: signed-in users go straight to the dashboard. */
export function PublicOnlyRoute() {
  const { status } = useAuth();

  if (status === 'loading') return <PageLoader message="Restoring your session…" />;
  if (status === 'authenticated') return <Navigate to={PATHS.dashboard} replace />;
  return <Outlet />;
}
