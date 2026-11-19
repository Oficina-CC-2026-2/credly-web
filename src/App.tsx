import { Navigate, Route, Routes } from 'react-router-dom'
import { ScrollToTop } from './components/ScrollToTop'
import { AuthProvider } from './features/auth/AuthProvider'
import { ProtectedRoute } from './features/auth/components/ProtectedRoute'
import { roleHomePath } from './features/auth/role-routing'
import { AcceptInviteScreen } from './features/auth/screens/AcceptInviteScreen'
import { AccessDeniedScreen } from './features/auth/screens/AccessDeniedScreen'
import { AuthenticatedHomeScreen } from './features/auth/screens/AuthenticatedHomeScreen'
import { LoginScreen } from './features/auth/screens/LoginScreen'
import { RecoveryCodeScreen } from './features/auth/screens/RecoveryCodeScreen'
import { RecoveryScreen } from './features/auth/screens/RecoveryScreen'
import { ResetPasswordScreen } from './features/auth/screens/ResetPasswordScreen'
import { NotificationsPage } from './features/notifications/screens/NotificationsPage'
import { LandingPage } from './pages/LandingPage'
import { useAuth } from './features/auth/use-auth'
import { TenantSettingsPage } from './features/tenants/screens/TenantSettingsPage'
import { TenantStatusPage } from './features/tenants/screens/TenantStatusPage'
import { OnboardingPage } from './features/onboarding/screens/OnboardingPage'
import { PoliciesPage } from './features/policies/screens/PoliciesPage'
import { PolicySimulatorPage } from './features/policies/screens/PolicySimulatorPage'
import { ApprovalDetail } from './features/approvals/ApprovalDetail'
import { ManagerDashboard } from './features/approvals/ManagerDashboard'
import { ApprovalBoardPage } from './features/approvals/screens/ApprovalBoardPage'
import { ApprovalQueuePage } from './features/approvals/queue/ApprovalQueuePage'
import { UsersPage } from './features/users/screens/UsersPage'
import { TenantAdminPage } from './features/tenants/admin/TenantAdminPage'
import { PolicyAdminPage } from './features/policies/admin/PolicyAdminPage'
import { TripsOverviewPage } from './features/trips/screens/TripsOverviewPage'
import { ManagerDashboardPage } from './features/analytics/screens/ManagerDashboardPage'

import { SuperAdminDashboardPage } from './features/super-admin/SuperAdminDashboardPage'

function RoleHomeRedirect() {
  const { user } = useAuth()
  return <Navigate to={user ? roleHomePath(user.role) : '/'} replace />
}

export function App() {
  return (
    <AuthProvider>
      <ScrollToTop />
      <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route
        path="/login/colaborador"
        element={<LoginScreen profile="collaborator" />}
      />
      <Route
        path="/login/admin-financeiro"
        element={<LoginScreen profile="adminFinance" />}
      />
      <Route
        path="/login/superadmin"
        element={<LoginScreen profile="superadmin" />}
      />
      <Route path="/accept-invite" element={<AcceptInviteScreen />} />
      <Route path="/recuperar-senha" element={<RecoveryScreen />} />
      <Route path="/verificar-codigo" element={<RecoveryCodeScreen />} />
      <Route path="/redefinir-senha" element={<ResetPasswordScreen />} />
      <Route path="/acesso-negado" element={<AccessDeniedScreen />} />
      <Route path="/app/notificacoes" element={<ProtectedRoute roles={['admin', 'financeiro', 'colaborador']}><NotificationsPage /></ProtectedRoute>} />
      <Route path="/app/colaborador" element={<ProtectedRoute roles={['colaborador']}><AuthenticatedHomeScreen /></ProtectedRoute>} />
      <Route path="/app/admin" element={<ProtectedRoute roles={['admin']}><AuthenticatedHomeScreen /></ProtectedRoute>} />
      <Route path="/app/admin/dashboard" element={<ProtectedRoute roles={['admin', 'financeiro']}><ManagerDashboardPage /></ProtectedRoute>} />
      <Route path="/app/admin/dashboard/indicadores" element={<ProtectedRoute roles={['admin', 'financeiro']}><ManagerDashboard /></ProtectedRoute>} />
      <Route path="/app/admin/aprovacoes/:tripId" element={<ProtectedRoute roles={['admin']}><ApprovalDetail /></ProtectedRoute>} />
      <Route path="/app/admin/empresa" element={<ProtectedRoute roles={['admin']}><TenantSettingsPage /></ProtectedRoute>} />
      <Route path="/app/admin/policies" element={<ProtectedRoute roles={['admin']}><PoliciesPage /></ProtectedRoute>} />
      <Route path="/app/admin/policies/gestao" element={<ProtectedRoute roles={['admin']}><PolicyAdminPage /></ProtectedRoute>} />
      <Route path="/app/admin/policies/simulador" element={<ProtectedRoute roles={['admin']}><PolicySimulatorPage /></ProtectedRoute>} />
      <Route path="/app/admin/onboarding" element={<ProtectedRoute roles={['admin']}><OnboardingPage /></ProtectedRoute>} />
      <Route path="/app/admin/aprovacoes" element={<ProtectedRoute roles={['admin']}><ApprovalBoardPage /></ProtectedRoute>} />
      <Route path="/app/admin/usuarios" element={<ProtectedRoute roles={['admin']}><UsersPage /></ProtectedRoute>} />
      <Route path="/app/admin/aprovacoes/fila" element={<ProtectedRoute roles={['admin']}><ApprovalQueuePage /></ProtectedRoute>} />
      <Route path="/app/financeiro" element={<ProtectedRoute roles={['financeiro']}><AuthenticatedHomeScreen /></ProtectedRoute>} />
      <Route path="/app/financeiro/dashboard" element={<ProtectedRoute roles={['admin', 'financeiro']}><ManagerDashboardPage /></ProtectedRoute>} />
      <Route path="/app/financeiro/viagens" element={<ProtectedRoute roles={['admin', 'financeiro']}><TripsOverviewPage /></ProtectedRoute>} />
      <Route path="/app/super-admin" element={<ProtectedRoute roles={['super_admin']}><AuthenticatedHomeScreen /></ProtectedRoute>} />
      <Route path="/app/super-admin/dashboard" element={<ProtectedRoute roles={['super_admin']}><SuperAdminDashboardPage /></ProtectedRoute>} />
      <Route path="/app/super-admin/tenants" element={<ProtectedRoute roles={['super_admin']}><TenantStatusPage /></ProtectedRoute>} />
      <Route path="/app/admin-financeiro" element={<ProtectedRoute roles={['admin', 'financeiro']}><RoleHomeRedirect /></ProtectedRoute>} />
      <Route path="/app/super-admin/empresas" element={<ProtectedRoute roles={['super_admin']}><TenantAdminPage /></ProtectedRoute>} />
      <Route path="/app/superadmin" element={<ProtectedRoute roles={['super_admin']}><RoleHomeRedirect /></ProtectedRoute>} />
      <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  )
}
