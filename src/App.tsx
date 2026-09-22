import { Navigate, Route, Routes } from 'react-router-dom'
import { ScrollToTop } from './components/ScrollToTop'
import { AuthProvider } from './features/auth/AuthProvider'
import { ProtectedRoute } from './features/auth/components/ProtectedRoute'
import { roleHomePath } from './features/auth/role-routing'
import { AccessDeniedScreen } from './features/auth/screens/AccessDeniedScreen'
import { AuthenticatedHomeScreen } from './features/auth/screens/AuthenticatedHomeScreen'
import { LoginScreen } from './features/auth/screens/LoginScreen'
import { RecoveryCodeScreen } from './features/auth/screens/RecoveryCodeScreen'
import { RecoveryScreen } from './features/auth/screens/RecoveryScreen'
import { ResetPasswordScreen } from './features/auth/screens/ResetPasswordScreen'
import { LandingPage } from './pages/LandingPage'
import { useAuth } from './features/auth/use-auth'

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
      <Route path="/recuperar-senha" element={<RecoveryScreen />} />
      <Route path="/verificar-codigo" element={<RecoveryCodeScreen />} />
      <Route path="/redefinir-senha" element={<ResetPasswordScreen />} />
      <Route path="/acesso-negado" element={<AccessDeniedScreen />} />
      <Route path="/app/colaborador" element={<ProtectedRoute roles={['colaborador']}><AuthenticatedHomeScreen /></ProtectedRoute>} />
      <Route path="/app/admin" element={<ProtectedRoute roles={['admin']}><AuthenticatedHomeScreen /></ProtectedRoute>} />
      <Route path="/app/financeiro" element={<ProtectedRoute roles={['financeiro']}><AuthenticatedHomeScreen /></ProtectedRoute>} />
      <Route path="/app/super-admin" element={<ProtectedRoute roles={['super_admin']}><AuthenticatedHomeScreen /></ProtectedRoute>} />
      <Route path="/app/admin-financeiro" element={<ProtectedRoute roles={['admin', 'financeiro']}><RoleHomeRedirect /></ProtectedRoute>} />
      <Route path="/app/superadmin" element={<ProtectedRoute roles={['super_admin']}><RoleHomeRedirect /></ProtectedRoute>} />
      <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  )
}
