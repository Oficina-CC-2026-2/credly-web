import { Link, useLocation } from 'react-router-dom'
import { roleHomePath } from '../role-routing'
import { useAuth } from '../use-auth'

const denialMessages = {
  role: 'Seu papel não tem acesso a esta área.',
  permission: 'Sua sessão não recebeu a permissão exigida por esta área.',
  'tenant-invariant': 'O vínculo de tenant desta sessão é incompatível com o papel retornado pela API.',
} as const

export function AccessDeniedScreen() {
  const location = useLocation()
  const { user } = useAuth()
  const reason = (location.state as { reason?: keyof typeof denialMessages } | null)?.reason

  return (
    <main className="simple-state">
      <h1>Acesso não permitido</h1>
      <p>{reason ? denialMessages[reason] : 'Seu perfil não tem acesso a esta área.'}</p>
      {user && reason !== 'tenant-invariant' ? (
        <Link to={roleHomePath(user.role)}>Voltar à minha área</Link>
      ) : null}
      <Link to="/">Voltar ao início</Link>
    </main>
  )
}
