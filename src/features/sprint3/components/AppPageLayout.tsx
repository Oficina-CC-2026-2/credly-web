import type { PropsWithChildren, ReactNode } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { BrandLogo } from '../../../components/auth/BrandLogo'
import { Button } from '../../../components/auth/Button'
import { roleHomePath } from '../../auth/role-routing'
import { useAuth } from '../../auth/use-auth'

type AppPageLayoutProps = PropsWithChildren<{
  eyebrow: string
  title: string
  description: string
  actions?: ReactNode
}>

const adminLinks = [
  { to: '/app/admin/dashboard', label: 'Visão geral' },
  { to: '/app/admin/aprovacoes', label: 'Aprovações' },
  { to: '/app/admin/empresa', label: 'Empresa' },
  { to: '/app/admin/policies', label: 'Políticas' },
  { to: '/app/admin/onboarding', label: 'Onboarding' },
  { to: '/app/admin/policies/simulador', label: 'Simulador' },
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

  if (!user) return null

  const links = user.role === 'admin'
    ? adminLinks
    : user.role === 'super_admin'
      ? [{ to: '/app/super-admin/tenants', label: 'Tenants' }]
      : user.role === 'financeiro'
        ? [{ to: '/app/financeiro/dashboard', label: 'Visão geral' }]
        : []

  async function handleLogout() {
    await logout()
    navigate('/', { replace: true })
  }

  return (
    <main className="app-page" id="main-content">
      <header className="app-topbar">
        <Link to={roleHomePath(user.role)} aria-label="Ir para a área inicial">
          <BrandLogo className="app-topbar__logo" />
        </Link>
        <nav className="app-nav" aria-label="Navegação da área autenticada">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              className={({ isActive }) => isActive ? 'app-nav__link app-nav__link--active' : 'app-nav__link'}
            >
              {link.label}
            </NavLink>
          ))}
        </nav>
        <Button type="button" variant="secondary" onClick={() => void handleLogout()}>
          Sair
        </Button>
      </header>

      <div className="app-page__content">
        <header className="page-heading">
          <div>
            <p className="page-heading__eyebrow">{eyebrow}</p>
            <h1>{title}</h1>
            <p>{description}</p>
          </div>
          {actions ? <div className="page-heading__actions">{actions}</div> : null}
        </header>
        {children}
      </div>
    </main>
  )
}
