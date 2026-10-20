import { useNavigate } from 'react-router-dom'
import { Button } from '../../../components/auth/Button'
import { BrandLogo } from '../../../components/auth/BrandLogo'
import { useAuth } from '../use-auth'
import { roleLoginPath } from '../role-routing'

export function AuthenticatedHomeScreen() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  return (
    <main className="session-page">
      <section className="session-card">
        <BrandLogo />
        <p className="session-card__eyebrow">Sessão autenticada pela API</p>
        <h1>Olá, {user?.name}</h1>
        <p>{user?.tenantName ?? 'Administração global'} · {user?.role}</p>
        <p className="session-card__note">Os módulos internos serão conectados nas próximas entregas do produto.</p>
        <Button onClick={async () => {
          const destination = user ? roleLoginPath(user.role) : '/login/colaborador'
          await logout()
          navigate(destination, { replace: true })
        }}>
          Sair
        </Button>
      </section>
    </main>
  )
}
