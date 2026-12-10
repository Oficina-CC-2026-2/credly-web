import type { PropsWithChildren, ReactNode } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { BrandLogo } from '../../../components/auth/BrandLogo'
import { Button } from '../../../components/auth/Button'
import { useDocumentTitle } from '../../../components/use-document-title'
import { roleHomePath } from '../../auth/role-routing'
import { useAuth } from '../../auth/use-auth'
import { NotificationBell } from '../../notifications/components/NotificationBell'

type AppPageLayoutProps = PropsWithChildren<{
  eyebrow: string
  title: string
  description: string
  actions?: ReactNode
}>

type NavItem = { to: string; label: string; end?: boolean }

const adminLinks: NavItem[] = [
  { to: '/app/admin/dashboard', label: 'Dashboard' },
  { to: '/app/admin/aprovacoes', label: 'Aprovações', end: true },
  { to: '/app/admin/aprovacoes/fila', label: 'Fila de aprovação' },
  { to: '/app/admin/pagamentos', label: 'Pagamentos' },
  { to: '/app/admin/lotes', label: 'Lotes' },
  { to: '/app/admin/exportacao', label: 'Exportação contábil' },
  { to: '/app/admin/usuarios', label: 'Usuários' },
  { to: '/app/admin/empresa', label: 'Empresa' },
  { to: '/app/admin/policies', label: 'Políticas', end: true },
  { to: '/app/admin/policies/gestao', label: 'Gestão de políticas' },
  { to: '/app/admin/onboarding', label: 'Onboarding' },
  { to: '/app/admin/policies/simulador', label: 'Simulador' },
  { to: '/app/privacidade', label: 'Meus dados' },
]

const financeLinks: NavItem[] = [
  { to: '/app/financeiro/dashboard', label: 'Dashboard' },
  { to: '/app/financeiro/viagens', label: 'Viagens' },
  { to: '/app/financeiro/pagamentos', label: 'Pagamentos' },
  { to: '/app/financeiro/lotes', label: 'Lotes' },
  { to: '/app/financeiro/exportacao', label: 'Exportação contábil' },
  { to: '/app/privacidade', label: 'Meus dados' },
]

const collaboratorLinks: NavItem[] = [
  { to: '/app/notificacoes', label: 'Notificações' },
  { to: '/app/privacidade', label: 'Meus dados' },
]

export function AppPageLayout({
  eyebrow,
  title,
  description,
  actions,
  children,
}: AppPageLayoutProps) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  useDocumentTitle(title)

  if (!user) return null

  const links: NavItem[] = user.role === 'admin'
    ? adminLinks
    : user.role === 'financeiro'
      ? financeLinks
      : user.role === 'super_admin'
        ? [{ to: '/app/super-admin/empresas', label: 'Empresas' }, { to: '/app/super-admin/tenants', label: 'Tenants' }, { to: '/app/super-admin/dashboard', label: 'Dashboard' }]
        : collaboratorLinks

  async function handleLogout() {
    await logout()
    navigate('/', { replace: true })
  }

  return (
    <div className="app-page">
      <a className="skip-link" href="#main-content">Pular para o conteúdo</a>
      <header className="app-topbar">
        <Link to={roleHomePath(user.role)} aria-label="Credly, ir para a área inicial">
          <BrandLogo className="app-topbar__logo" />
        </Link>
        <nav className="app-nav" aria-label="Navegação da área autenticada">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) => isActive ? 'app-nav__link app-nav__link--active' : 'app-nav__link'}
            >
              {link.label}
            </NavLink>
          ))}
        </nav>
        <div className="app-topbar__actions">
          <NotificationBell />
          <Button type="button" variant="secondary" onClick={() => void handleLogout()}>
            Sair
          </Button>
        </div>
      </header>

      <main className="app-page__content" id="main-content">
        <header className="page-heading">
          <div>
            <p className="page-heading__eyebrow">{eyebrow}</p>
            <h1>{title}</h1>
            <p>{description}</p>
          </div>
          {actions ? <div className="page-heading__actions">{actions}</div> : null}
        </header>
        {children}
      </main>
    </div>
  )
}
