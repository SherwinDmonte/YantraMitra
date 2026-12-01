import { Route, Routes } from 'react-router-dom';

import { AppLayout } from './components/layout/AppLayout';
import ProfilePage from './pages/account/ProfilePage';
import SettingsPage from './pages/account/SettingsPage';
import AssistantPage from './pages/assistant/AssistantPage';
import ChatPage from './pages/assistant/ChatPage';
import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import DashboardPage from './pages/DashboardPage';
import DocumentsPage from './pages/documents/DocumentsPage';
import HistoryPage from './pages/history/HistoryPage';
import KnowledgeBasePage from './pages/documents/KnowledgeBasePage';
import LandingPage from './pages/LandingPage';
import MachineDetailPage from './pages/machines/MachineDetailPage';
import MachinesPage from './pages/machines/MachinesPage';
import NotFoundPage from './pages/NotFoundPage';
import NewTroubleshootingPage from './pages/troubleshooting/NewTroubleshootingPage';
import ReportDetailsPage from './pages/reports/ReportDetailsPage';
import TroubleshootingResultPage from './pages/troubleshooting/TroubleshootingResultPage';
import { ProtectedRoute, PublicOnlyRoute } from './routes/guards';
import { PATHS } from './routes/paths';

export default function App() {
  return (
    <Routes>
      <Route path={PATHS.landing} element={<LandingPage />} />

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
