import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { useLocation, BrowserRouter as Router, Route, Routes, Navigate } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import ScrollToTop from './components/ScrollToTop';
import ProtectedRoute from '@/components/ProtectedRoute';
import { YimyProvider, useYimy } from '@/lib/yimy/store';
import AppShell from '@/components/yimy/AppShell';
import { AccountForm, WhatsApp } from "./pages/Live";
import { demo } from "@/lib/yimy/apiClient";
import Automations from '@/pages/Automations';
import Inbox from '@/pages/Inbox';
import Channels from '@/pages/Channels';
import Knowledge from '@/pages/Knowledge';
import Settings from '@/pages/Settings';
import TestLab from '@/pages/TestLab';
import Login from '@/pages/Login';
import Register from '@/pages/Register';
import ForgotPassword from '@/pages/ForgotPassword';
import ResetPassword from '@/pages/ResetPassword';
import { HomePage, ContactsPage, BroadcastsPage, BusinessActionsPage, SetupPage } from '@/components/yimy/DataPages';
import { ChannelInboxPage } from "./pages/channels/ChannelInbox";
import AIManagement from "./pages/platform/AIManagement";
import ActionRegistry from "./pages/platform/ActionRegistry";
import ChannelManagement from "./pages/channels/ChannelManagement";
import LiveActions from "./pages/LiveActions";
import LiveFlows from "./pages/LiveFlows";
import Builder from '@/pages/Builder';

const AuthenticatedApp = () => {
  const { isLoadingAuth, user } = useAuth();

  // Show loading spinner while checking app public settings or auth
  if (isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  if (!demo && !user) return <AccountForm />;
  if (!demo) return <Routes>
    <Route element={<AppShell />}>
      <Route path="/" element={<WorkspaceSummary />} />
      <Route path="/channels" element={<WhatsApp />} />
      <Route path="/channels/:cid/inbox" element={<ChannelInboxPage />} />
      {user.is_platform_admin && <Route path="/platform/ai" element={<AIManagement />} />}
      {user.is_platform_admin && <Route path="/platform/action-registry" element={<ActionRegistry />} />}
      {user.is_platform_admin && <Route path="/platform/channels" element={<ChannelManagement />} />}
      <Route path="/automations" element={<LiveFlows />} />
      <Route path="/actions" element={<LiveActions />} />
      <Route path="/automations/:id" element={<Builder />} />
    </Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>;
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route element={<ProtectedRoute unauthenticatedElement={<Navigate to="/login" replace />} />}>
        <Route element={<AppShell />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/automations" element={<Automations />} />
          <Route path="/automations/:id" element={<Builder />} />
          <Route path="/contacts" element={<ContactsPage />} />
          <Route path="/inbox" element={<Inbox />} />
          <Route path="/channels" element={<Channels />} />
          <Route path="/actions" element={<BusinessActionsPage />} />
          <Route path="/knowledge" element={<Knowledge />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/broadcasts" element={<BroadcastsPage />} />
          <Route path="/setup" element={<SetupPage />} />
          <Route path="/test" element={<TestLab />} />
        </Route>
      </Route>

      <Route path="*" element={<PageNotFound />} />
    </Routes>
  );
};

function App() {

  return (
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <YimyProvider>
          <Router>
            <ScrollToTop />
            <AuthenticatedApp />
          </Router>
          <Toaster />
        </YimyProvider>
      </QueryClientProvider>
    </AuthProvider>
  )
}

export default App

function WorkspaceSummary() {
  const { application, workspace, connections, automations } = useYimy();
  const { pathname } = useLocation();
  const sections = [
    { path: "/channels", title: "Channels & Connections", rows: connections.map(item => ({
      id: item.id, label: item.channel + " · " + item.provider, status: item.status,
    })) },
    { path: "/automations", title: "Automations", rows: automations.map(item => ({
      id: item.id, label: item.name, status: item.published_version_id ? "Published" : "Draft",
    })) },
  ];
  return <div className="mx-auto max-w-5xl space-y-6">
    <header><p className="text-sm text-muted-foreground">{workspace.name}</p>
      <h1 className="text-2xl font-semibold">{application.name}</h1></header>
    {sections.filter(section => pathname === "/" || pathname === section.path).map(section =>
      <section key={section.path} className="rounded-xl border bg-card p-5">
        <h2 className="mb-4 font-semibold">{section.title} ({section.rows.length})</h2>
        {!section.rows.length && <p className="text-sm text-muted-foreground">No {section.title.toLowerCase()} yet.</p>}
        {section.rows.map(row => <div key={row.id} className="flex justify-between border-t py-3">
          <span>{row.label}</span><span className="text-muted-foreground">{row.status}</span>
        </div>)}
      </section>)}
  </div>;
}


