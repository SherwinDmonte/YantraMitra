import {
  BookOpen,
  Cog,
  FileText,
  History,
  LayoutDashboard,
  MessageSquareText,
  Settings,
  User,
  Wrench,
} from 'lucide-react';

/** Every route path in one place, so links never drift from the router. */
export const PATHS = {
  landing: '/',
  login: '/login',
  register: '/register',

  dashboard: '/dashboard',
  newTroubleshooting: '/troubleshoot/new',
  troubleshootingResult: (id = ':sessionId') => `/troubleshoot/${id}`,
  assistant: '/assistant',
  assistantSession: (id = ':sessionId') => `/assistant/${id}`,
  history: '/history',
  reportDetails: (id = ':reportId') => `/reports/${id}`,
  machines: '/machines',
  machineDetails: (id = ':machineId') => `/machines/${id}`,
  knowledgeBase: '/knowledge-base',
  documents: '/documents',
  profile: '/profile',
  settings: '/settings',
};

/** Sidebar navigation, grouped. */
export const NAV_SECTIONS = [
  {
    title: 'Troubleshooting',
    items: [
      { label: 'Dashboard', to: PATHS.dashboard, icon: LayoutDashboard },
      { label: 'New Troubleshooting', to: PATHS.newTroubleshooting, icon: Wrench },
      { label: 'AI Assistant', to: PATHS.assistant, icon: MessageSquareText },
      { label: 'History', to: PATHS.history, icon: History },
    ],
  },
  {
    title: 'Knowledge',
    items: [
      { label: 'Knowledge Base', to: PATHS.knowledgeBase, icon: BookOpen },
      { label: 'Documents', to: PATHS.documents, icon: FileText },
    ],
  },
  {
    title: 'Assets',
    items: [{ label: 'Machines', to: PATHS.machines, icon: Cog }],
  },
];

export const ACCOUNT_NAV = [
  { label: 'Profile', to: PATHS.profile, icon: User },
  { label: 'Settings', to: PATHS.settings, icon: Settings },
];
