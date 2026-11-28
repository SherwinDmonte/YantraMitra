import {
  BookOpen,
  FileText,
  History,
  MessageSquareText,
  Settings,
  User,
  Wrench,
} from 'lucide-react';
import { Route, Routes } from 'react-router-dom';

import { AppLayout } from './components/layout/AppLayout';
import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import DashboardPage from './pages/DashboardPage';
import LandingPage from './pages/LandingPage';
import MachineDetailPage from './pages/machines/MachineDetailPage';
import MachinesPage from './pages/machines/MachinesPage';
import NotFoundPage from './pages/NotFoundPage';
import PlaceholderPage from './pages/PlaceholderPage';
import { ProtectedRoute, PublicOnlyRoute } from './routes/guards';
import { PATHS } from './routes/paths';

/** Pages built in later phases (title, description, phase). */
const UPCOMING = [
  {
    path: PATHS.newTroubleshooting,
    title: 'New Troubleshooting',
    icon: Wrench,
    phase: 9,
    description: 'Describe a machine problem and generate an evidence-based report.',
  },
  { path: PATHS.troubleshootingResult(), title: 'Troubleshooting Results', icon: Wrench, phase: 9 },
  {
    path: PATHS.assistant,
    title: 'AI Assistant',
    icon: MessageSquareText,
    phase: 10,
    description: 'Continue a troubleshooting session with follow-up questions.',
  },
  { path: PATHS.assistantSession(), title: 'AI Assistant', icon: MessageSquareText, phase: 10 },
  {
    path: PATHS.history,
    title: 'Troubleshooting History',
    icon: History,
    phase: 10,
    description: 'All previous sessions and reports.',
  },
  { path: PATHS.reportDetails(), title: 'Report Details', icon: FileText, phase: 11 },
  {
    path: PATHS.knowledgeBase,
    title: 'Knowledge Base',
    icon: BookOpen,
    phase: 6,
    description: 'Overview of your indexed manuals and technical documents.',
  },
  {
    path: PATHS.documents,
    title: 'Document Management',
    icon: FileText,
    phase: 6,
    description: 'Upload, re-index and manage documents.',
  },
  { path: PATHS.profile, title: 'Profile', icon: User, phase: 11 },
  { path: PATHS.settings, title: 'Settings', icon: Settings, phase: 11 },
];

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
          {UPCOMING.map(({ path, ...page }) => (
            <Route key={path} path={path} element={<PlaceholderPage {...page} />} />
          ))}
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
