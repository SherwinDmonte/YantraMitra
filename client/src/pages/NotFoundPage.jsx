import { ArrowLeft, TriangleAlert } from 'lucide-react';

import { Logo } from '../components/layout/Logo';
import { Button } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { PATHS } from '../routes/paths';

export default function NotFoundPage() {
  useDocumentTitle('Page not found');
  const { isAuthenticated } = useAuth();

  return (
    <div className="bg-blueprint flex min-h-screen flex-col items-center justify-center bg-steel-950 px-4 text-center text-white">
      <Logo to={isAuthenticated ? PATHS.dashboard : PATHS.landing} className="mb-10" />
      <div className="flex size-14 items-center justify-center rounded-full bg-brand-500/15 text-brand-400">
        <TriangleAlert className="size-7" aria-hidden="true" />
      </div>
      <p className="mt-6 font-mono text-sm text-brand-400">ERR 404 · ROUTE_NOT_FOUND</p>
      <h1 className="mt-2 text-3xl font-semibold">This page could not be found</h1>
      <p className="mt-2 max-w-md text-sm text-steel-400">
        The link may be broken, or the page may have been moved. Let&apos;s get you back on track.
      </p>
      <Button
        to={isAuthenticated ? PATHS.dashboard : PATHS.landing}
        className="mt-8"
        leftIcon={ArrowLeft}
      >
        {isAuthenticated ? 'Back to dashboard' : 'Back to home'}
      </Button>
    </div>
  );
}
