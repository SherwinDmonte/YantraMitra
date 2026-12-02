import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';

import { AppLayout } from './components/layout/AppLayout';
import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import NotFoundPage from './pages/NotFoundPage';
import { ProtectedRoute, PublicOnlyRoute } from './routes/guards';
import { PATHS } from './routes/paths';

// Signed-in pages are split into their own chunks and loaded on first visit (12.1.5).
// The landing page is split too: its animations (Framer Motion) load only with it (D44).
const LandingPage = lazy(() => import('./pages/LandingPage'));
const ProfilePage = lazy(() => import('./pages/account/ProfilePage'));
const SettingsPage = lazy(() => import('./pages/account/SettingsPage'));
const AssistantPage = lazy(() => import('./pages/assistant/AssistantPage'));
const ChatPage = lazy(() => import('./pages/assistant/ChatPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const DocumentsPage = lazy(() => import('./pages/documents/DocumentsPage'));
const HistoryPage = lazy(() => import('./pages/history/HistoryPage'));
const KnowledgeBasePage = lazy(() => import('./pages/documents/KnowledgeBasePage'));
const MachineDetailPage = lazy(() => import('./pages/machines/MachineDetailPage'));
const MachinesPage = lazy(() => import('./pages/machines/MachinesPage'));
const NewTroubleshootingPage = lazy(() => import('./pages/troubleshooting/NewTroubleshootingPage'));
const ReportDetailsPage = lazy(() => import('./pages/reports/ReportDetailsPage'));
const TroubleshootingResultPage = lazy(
  () => import('./pages/troubleshooting/TroubleshootingResultPage'),
);

export default function App() {
  return (
    <Routes>
      <Route
        path={PATHS.landing}
        element={
          <Suspense fallback={<div className="min-h-screen bg-ink-950" />}>
            <LandingPage />
          </Suspense>
        }
      />

      <Route element={<PublicOnlyRoute />}>
        <Route path={PATHS.login} element={<LoginPage />} />
        <Route path={PATHS.register} element={<RegisterPage />} />
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path={PATHS.dashboard} element={<DashboardPage />} />
          <Route path={PATHS.machines} element={<MachinesPage />} />
          <Route path={PATHS.machineDetails()} element={<MachineDetailPage />} />
          <Route path={PATHS.knowledgeBase} element={<KnowledgeBasePage />} />
          <Route path={PATHS.documents} element={<DocumentsPage />} />
          <Route path={PATHS.newTroubleshooting} element={<NewTroubleshootingPage />} />
          <Route path={PATHS.troubleshootingResult()} element={<TroubleshootingResultPage />} />
          <Route path={PATHS.assistant} element={<AssistantPage />} />
          <Route path={PATHS.assistantSession()} element={<ChatPage />} />
          <Route path={PATHS.history} element={<HistoryPage />} />
          <Route path={PATHS.reportDetails()} element={<ReportDetailsPage />} />
          <Route path={PATHS.profile} element={<ProfilePage />} />
          <Route path={PATHS.settings} element={<SettingsPage />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
