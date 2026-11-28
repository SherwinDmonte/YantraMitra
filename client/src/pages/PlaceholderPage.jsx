import { Construction } from 'lucide-react';

import { PageHeader } from '../components/layout/PageHeader';
import { EmptyState } from '../components/ui';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

/**
 * Temporary page for routes that are built in later phases.
 * Each route passes the phase in which it will be implemented.
 */
export default function PlaceholderPage({ title, description, phase, icon = Construction }) {
  useDocumentTitle(title);
  return (
    <>
      <PageHeader title={title} description={description} />
      <EmptyState
        icon={icon}
        title="Coming soon"
        description={`This page is part of the development roadmap and will be implemented in Phase ${phase}.`}
      />
    </>
  );
}
