import { ThemeProvider } from "next-themes";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes, Navigate } from "react-router-dom";
import { lazy, Suspense } from "react";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AdminOnly } from "./components/ProtectedComponent.tsx";

const Landing = lazy(() => import("./pages/Landing.tsx"));
const Auth = lazy(() => import("./pages/Auth.tsx"));
const Welcome = lazy(() => import("./pages/Welcome.tsx"));
const ResetPassword = lazy(() => import("./pages/ResetPassword.tsx"));
const NotFound = lazy(() => import("./pages/NotFound.tsx"));
const PublicKb = lazy(() => import("./pages/PublicKb.tsx"));
const EmailConfirmed = lazy(() => import("./pages/EmailConfirmed.tsx"));
const AppLayout = lazy(() => import("./components/AppLayout.tsx"));
const Dashboard = lazy(() => import("./pages/app/Dashboard.tsx"));
const Board = lazy(() => import("./pages/app/Board.tsx"));
const Backlog = lazy(() => import("./pages/app/Backlog.tsx"));
const Sprints = lazy(() => import("./pages/app/Sprints.tsx"));
const Roadmap = lazy(() => import("./pages/app/Roadmap.tsx"));
const Reports = lazy(() => import("./pages/app/Reports.tsx"));
const Timesheet = lazy(() => import("./pages/app/Timesheet.tsx"));
const Tickets = lazy(() => import("./pages/app/Tickets.tsx"));
const NewTicket = lazy(() => import("./pages/app/NewTicket.tsx"));
const TicketDetail = lazy(() => import("./pages/app/TicketDetail.tsx"));
const Queue = lazy(() => import("./pages/app/Queue.tsx"));
const Inbox = lazy(() => import("./pages/app/Inbox.tsx"));
const Customers = lazy(() => import("./pages/app/Customers.tsx"));
const Projects = lazy(() => import("./pages/app/Projects.tsx"));
const Systems = lazy(() => import("./pages/app/Systems.tsx"));
const Teams = lazy(() => import("./pages/app/Teams.tsx"));
const Slas = lazy(() => import("./pages/app/Slas.tsx"));
const Groups = lazy(() => import("./pages/app/Groups.tsx"));
const SupportDesk = lazy(() => import("./pages/app/SupportDesk.tsx"));
const Delivery = lazy(() => import("./pages/app/Delivery.tsx"));
const Profile = lazy(() => import("./pages/app/Profile.tsx"));
const KnowledgeBase = lazy(() => import("./pages/app/KnowledgeBase.tsx"));
const ProductDocs = lazy(() => import("./pages/app/ProductDocs.tsx"));
const Integrations = lazy(() => import("./pages/app/Integrations.tsx"));
const SettingsStatuses = lazy(() => import("./pages/app/settings/SettingsStatuses.tsx"));
const SettingsPriorities = lazy(() => import("./pages/app/settings/SettingsPriorities.tsx"));
const SettingsTypes = lazy(() => import("./pages/app/settings/SettingsTypes.tsx"));
const SettingsLabels = lazy(() => import("./pages/app/settings/SettingsLabels.tsx"));
const UserManagement = lazy(() => import("./pages/app/UserManagement.tsx"));
const PermissionsManagement = lazy(() => import("./pages/app/PermissionsManagement.tsx"));
const AiPipeline = lazy(() => import("./pages/app/ai/AiPipeline.tsx"));
const AiRunDetail = lazy(() => import("./pages/app/ai/AiRunDetail.tsx"));
const AiSettings = lazy(() => import("./pages/app/ai/AiSettings.tsx"));
const AiRunners = lazy(() => import("./pages/app/ai/AiRunners.tsx"));

const queryClient = new QueryClient();

/** While a page's code loads: the shape of a page (title, then content), not a spinner. */
function RouteFallback() {
  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6 p-3 md:p-5 lg:p-6" aria-busy="true" aria-label="Carregando a página">
      <div className="space-y-2"><div className="h-7 w-64 max-w-full animate-pulse rounded-md bg-muted" /><div className="h-4 w-96 max-w-full animate-pulse rounded-md bg-muted" /></div>
      <div className="h-24 animate-pulse rounded-lg bg-muted" />
      <div className="h-64 animate-pulse rounded-lg bg-muted" />
    </div>
  );
}

/** Renders children only for admins (hierarchy ≥ 3); redirects others to /app. */
function AdminRoute({ children }: { children: React.ReactNode }) {
  return (
    <AdminOnly fallback={<Navigate to="/app" replace />}>
      {children}
    </AdminOnly>
  );
}

const App = () => (
  <ThemeProvider attribute="class" defaultTheme="system" enableSystem storageKey="sf.theme" disableTransitionOnChange>
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}><Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/auth/:action" element={<Auth />} />
          <Route path="/welcome" element={<Welcome />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/email-confirmed" element={<EmailConfirmed />} />
          <Route path="/p/:slug/*" element={<PublicKb />} />
          <Route path="/app" element={<AppLayout />}>
            <Route index element={<Dashboard />} />
            <Route path="board" element={<Board />} />
            <Route path="backlog" element={<Backlog />} />
            <Route path="sprints" element={<Sprints />} />
            <Route path="roadmap" element={<Roadmap />} />
            <Route path="reports" element={<Reports />} />
            <Route path="teams" element={<Teams />} />
            <Route path="support" element={<SupportDesk />} />
            <Route path="delivery" element={<Delivery />} />
            <Route path="timesheet" element={<Timesheet />} />
            <Route path="inbox" element={<Inbox />} />
            <Route path="tickets" element={<Tickets />} />
            <Route path="tickets/new" element={<NewTicket />} />
            <Route path="tickets/:id" element={<TicketDetail />} />
            <Route path="customers" element={<Customers />} />
            <Route path="projects" element={<Projects />} />
            <Route path="systems" element={<Systems />} />
            <Route path="slas" element={<Slas />} />
            <Route path="profile" element={<Profile />} />
            <Route path="queue" element={<Queue />} />
            <Route path="groups" element={<Groups />} />
            <Route path="settings/statuses" element={<SettingsStatuses />} />
            <Route path="settings/priorities" element={<SettingsPriorities />} />
            <Route path="settings/types" element={<SettingsTypes />} />
            <Route path="settings/labels" element={<SettingsLabels />} />
            <Route path="settings/github" element={<Navigate to="/app/settings/integrations" replace />} />
            <Route path="settings/integrations" element={<Integrations />} />
            <Route path="admin/users" element={<AdminRoute><UserManagement /></AdminRoute>} />
            <Route path="admin/permissions" element={<AdminRoute><PermissionsManagement /></AdminRoute>} />
            <Route path="knowledge-base" element={<KnowledgeBase />} />
            <Route path="docs" element={<ProductDocs />} />
            <Route path="ai" element={<AiPipeline />} />
            <Route path="ai/runs/:id" element={<AiRunDetail />} />
            <Route path="ai/settings" element={<AiSettings />} />
            <Route path="ai/machines" element={<AiRunners />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes></Suspense>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
  </ThemeProvider>
);

export default App;
