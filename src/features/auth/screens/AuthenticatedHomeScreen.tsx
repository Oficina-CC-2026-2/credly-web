import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '../../../components/auth/Button'
import { BrandLogo } from '../../../components/auth/BrandLogo'
import { NotificationBell } from '../../notifications/components/NotificationBell'
import { roleAccess } from '../access-control'
import { roleLoginPath } from '../role-routing'
import { useAuth } from '../use-auth'

const blockedRouteProbe = {
  colaborador: { label: 'Tentar abrir a área de Admin', path: '/app/admin' },
  admin: { label: 'Tentar abrir a área global', path: '/app/super-admin' },
  financeiro: { label: 'Tentar abrir a área de Admin', path: '/app/admin' },
  super_admin: { label: 'Tentar abrir a área de Colaborador', path: '/app/colaborador' },
} as const

const sprintThreeLinks = {
  admin: [
    { to: '/app/admin/dashboard', label: 'Dashboard do Gestor', description: 'S6-06 · Gastos por categoria e previsão com média móvel ponderada' },
    { to: '/app/admin/aprovacoes', label: 'Aprovação de viagens', description: 'Revise despesas, comprovantes e alertas antes de decidir.' },
    { to: '/app/admin/empresa', label: 'Configurações da empresa', description: 'S3-03 · formulário completo em API ou demonstração' },
    { to: '/app/admin/policies', label: 'Gestão de políticas', description: 'S3-17 · CRUD de regras integrado à API' },
    { to: '/app/admin/onboarding', label: 'Assistente de onboarding', description: 'S3-08 · quatro etapas com progresso recuperável' },
    { to: '/app/admin/policies/simulador', label: 'Simulador de política', description: 'S3-15 · formulário e resultado em API ou demonstração' },
  ],
  financeiro: [
    { to: '/app/financeiro/dashboard', label: 'Dashboard do Gestor', description: 'S6-06 · Gastos por categoria e previsão com média móvel ponderada' },
  ],
  super_admin: [
    { to: '/app/super-admin/dashboard', label: 'Dashboard da plataforma', description: 'Empresas ativas, viagens por mês e falhas de OCR' },
    { to: '/app/super-admin/tenants', label: 'Status dos tenants', description: 'S3-07 · busca, suspensão e reativação em API ou demonstração' },
  ],
} as const

export function AuthenticatedHomeScreen() {
  const {
    user,
    tenant,
    role,
    permissions,
    permissionsSource,
    logout,
  } = useAuth()
  const navigate = useNavigate()
  const [isSigningOut, setIsSigningOut] = useState(false)

  if (!user || !role) return null

  const authenticatedRole = role
  const access = roleAccess[authenticatedRole]
  const tenantLabel = tenant?.name ?? tenant?.id ?? 'Sem tenant — escopo global'
  const permissionsLabel = permissionsSource === 'api'
    ? 'Fornecidas pela API'
    : 'Demonstração por papel'
  const routeProbe = blockedRouteProbe[authenticatedRole]

  async function handleLogout() {
    setIsSigningOut(true)
    const destination = roleLoginPath(authenticatedRole)
    await logout()
    navigate(destination, { replace: true })
  }

  return (
    <main className="session-page" id="main-content">
      <div className="session-shell">
        <header className="session-topbar">
          <BrandLogo />
          <div className="app-topbar__actions">
            <NotificationBell />
            <Button
              className="session-logout"
              type="button"
              variant="secondary"
              loading={isSigningOut}
              onClick={handleLogout}
            >
              Sair
            </Button>
          </div>
        </header>

        <section className="session-card" aria-labelledby="session-title">
          <div className="session-hero">
            <div>
              <p className="session-card__eyebrow">Bem-vindo ao Credly</p>
              <h1 id="session-title">Olá, {user.name}</h1>
              <p className="session-card__lead">{access.summary}</p>
            </div>
            <div className="session-role-summary" aria-label="Resumo do nível de acesso">
              <span className="session-role-badge">{access.label}</span>
              <strong>{access.scope}</strong>
            </div>
          </div>

          {authenticatedRole === 'admin' ? <nav className="session-primary-actions" aria-label="Ações principais do gestor"><Link to="/app/admin/aprovacoes">Revisar aprovações →</Link><Link to="/app/admin/dashboard">Consultar gastos do time →</Link></nav> : authenticatedRole === 'financeiro' ? <nav className="session-primary-actions" aria-label="Ações principais do financeiro"><Link to="/app/financeiro/dashboard">Consultar gastos do time →</Link></nav> : null}

          <dl className="session-identity">
            <div>
              <dt>Usuário</dt>
              <dd>{user.name}</dd>
            </div>
            <div>
              <dt>E-mail</dt>
              <dd>{user.email}</dd>
            </div>
            <div>
              <dt>Tenant</dt>
              <dd>{tenantLabel}</dd>
            </div>
            <div>
              <dt>Papel confirmado</dt>
              <dd>{access.label} <code>{authenticatedRole}</code></dd>
            </div>
          </dl>

          <div className="session-access-grid">
            <section className="session-panel" aria-labelledby="allowed-areas-title">
              <div className="session-panel__header">
                <span className="session-status-dot session-status-dot--allowed" aria-hidden="true" />
                <h2 id="allowed-areas-title">Áreas permitidas</h2>
              </div>
              <ul className="session-area-list">
                {access.allowedAreas.map((area) => (
                  <li key={area.id}>
                    <strong>{area.label}</strong>
                    <span>{area.description}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="session-panel session-panel--blocked" aria-labelledby="blocked-areas-title">
              <div className="session-panel__header">
                <span className="session-status-dot session-status-dot--blocked" aria-hidden="true" />
                <h2 id="blocked-areas-title">Áreas bloqueadas</h2>
              </div>
              <ul className="session-area-list">
                {access.blockedAreas.map((area) => (
                  <li key={area.id}>
                    <strong>{area.label}</strong>
                    <span>{area.description}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <section className="session-panel session-permissions" aria-labelledby="permissions-title">
            <div className="session-panel__header session-panel__header--spread">
              <h2 id="permissions-title">Permissões</h2>
              <span className="session-source-badge">{permissionsLabel}</span>
            </div>
            {permissions.length > 0 ? (
              <ul className="session-permission-list">
                {permissions.map((permission) => (
                  <li key={permission}><code>{permission}</code></li>
                ))}
              </ul>
            ) : (
              <p className="session-empty-state">A API não concedeu permissões granulares para esta sessão.</p>
            )}
          </section>

          {authenticatedRole === 'admin' || authenticatedRole === 'financeiro' || authenticatedRole === 'super_admin' ? (
            <section className="session-panel" aria-labelledby="sprint-three-title">
              <div className="session-panel__header">
                <span className="session-status-dot session-status-dot--allowed" aria-hidden="true" />
                <h2 id="sprint-three-title">Módulos e Painéis</h2>
              </div>
              <ul className="session-area-list session-feature-links">
                {sprintThreeLinks[authenticatedRole].map((item) => (
                  <li key={item.to}>
                    <Link to={item.to}><strong>{item.label}</strong></Link>
                    <span>{item.description}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <aside className="session-card__note" aria-label="Limites desta demonstração">
            <strong>Separação de acesso demonstrativa</strong>
            <p>
              Esta página mostra a experiência correspondente ao papel confirmado pela API.
              Permissões iniciadas por <code>demo:</code> são um fallback de interface enquanto o
              backend não fornece permissões granulares. A autorização definitiva das ações é
              aplicada pela API.
            </p>
            <Link className="session-probe-link" to={routeProbe.path}>
              {routeProbe.label}
            </Link>
          </aside>
        </section>
      </div>
    </main>
  )
}
