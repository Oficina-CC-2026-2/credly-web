import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '../../../components/auth/Button'
import { BrandLogo } from '../../../components/auth/BrandLogo'
import { NotificationBell } from '../../notifications/components/NotificationBell'
import { roleAccess } from '../access-control'
import { roleLoginPath } from '../role-routing'
import { useAuth } from '../use-auth'

const moduleLinks = {
  admin: [
    { to: '/app/admin/dashboard', label: 'Dashboard do Gestor', description: 'Gastos por categoria, evolução mensal e previsão dos próximos meses.' },
    { to: '/app/admin/aprovacoes', label: 'Aprovação de viagens', description: 'Revise despesas, comprovantes e alertas antes de decidir.' },
    { to: '/app/admin/aprovacoes/fila', label: 'Fila de aprovação', description: 'Aprove de uma vez as viagens aptas ao lote e veja as ignoradas, com o motivo.' },
    { to: '/app/admin/pagamentos', label: 'Pagamentos', description: 'Veja a situação de pagamento das viagens aprovadas (somente leitura).' },
    { to: '/app/admin/lotes', label: 'Lotes de pagamento', description: 'Consulte os lotes e o histórico de pagamentos.' },
    { to: '/app/admin/exportacao', label: 'Exportação contábil', description: 'Baixe as despesas aprovadas por período em CSV ou JSON.' },
    { to: '/app/admin/usuarios', label: 'Usuários', description: 'Convide, edite, desative e anonimize usuários; importe por CSV.' },
    { to: '/app/admin/empresa', label: 'Configurações da empresa', description: 'Consulte os dados da empresa e atualize o nome.' },
    { to: '/app/admin/policies', label: 'Regras por categoria', description: 'Defina limites e comprovante obrigatório para cada categoria.' },
    { to: '/app/admin/policies/gestao', label: 'Gestão de políticas', description: 'Crie versões, consulte a vigente e acompanhe a auditoria.' },
    { to: '/app/admin/onboarding', label: 'Assistente de onboarding', description: 'Prepare a empresa em quatro etapas, com o progresso salvo.' },
    { to: '/app/admin/policies/simulador', label: 'Simulador de política', description: 'Teste uma despesa hipotética contra a política, sem registrar nada.' },
    { to: '/app/privacidade', label: 'Meus dados (LGPD)', description: 'Baixe uma cópia dos seus dados pessoais.' },
  ],
  financeiro: [
    { to: '/app/financeiro/dashboard', label: 'Dashboard do Gestor', description: 'Gastos por categoria, evolução mensal e previsão dos próximos meses.' },
    { to: '/app/financeiro/viagens', label: 'Viagens da empresa', description: 'Consulte as viagens do tenant e a decisão de cada uma.' },
    { to: '/app/financeiro/pagamentos', label: 'Pagamentos', description: 'Monte um lote com as viagens aprovadas e acompanhe a situação de cada uma.' },
    { to: '/app/financeiro/lotes', label: 'Lotes de pagamento', description: 'Marque o lote como pago ou falho e consulte o histórico.' },
    { to: '/app/financeiro/exportacao', label: 'Exportação contábil', description: 'Baixe as despesas aprovadas por período em CSV ou JSON.' },
    { to: '/app/privacidade', label: 'Meus dados (LGPD)', description: 'Baixe uma cópia dos seus dados pessoais.' },
  ],
  super_admin: [
    { to: '/app/super-admin/dashboard', label: 'Dashboard da plataforma', description: 'Empresas ativas, viagens por mês e falhas de OCR' },
    { to: '/app/super-admin/empresas', label: 'Empresas', description: 'Cadastre empresas, edite os dados e convide o primeiro administrador.' },
    { to: '/app/super-admin/tenants', label: 'Status dos tenants', description: 'Busque empresas e suspenda ou reative o acesso de cada uma.' },
  ],
} as const

export function AuthenticatedHomeScreen() {
  const {
    user,
    tenant,
    role,
    logout,
  } = useAuth()
  const navigate = useNavigate()
  const [isSigningOut, setIsSigningOut] = useState(false)

  if (!user || !role) return null

  const authenticatedRole = role
  const access = roleAccess[authenticatedRole]
  const tenantLabel = tenant?.name ?? tenant?.id ?? 'Sem tenant — escopo global'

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

          {authenticatedRole === 'admin' ? <nav className="session-primary-actions" aria-label="Ações principais do gestor"><Link to="/app/admin/aprovacoes">Revisar aprovações →</Link><Link to="/app/admin/aprovacoes/fila">Aprovar em lote →</Link><Link to="/app/admin/dashboard">Consultar gastos do time →</Link><Link to="/app/admin/pagamentos">Ver pagamentos →</Link></nav> : authenticatedRole === 'financeiro' ? <nav className="session-primary-actions" aria-label="Ações principais do financeiro"><Link to="/app/financeiro/dashboard">Consultar gastos do time →</Link><Link to="/app/financeiro/viagens">Ver viagens da empresa →</Link><Link to="/app/financeiro/pagamentos">Pagar viagens aprovadas →</Link></nav> : authenticatedRole === 'colaborador' ? <nav className="session-primary-actions" aria-label="Ações principais do colaborador"><Link to="/app/notificacoes">Ver notificações →</Link><Link to="/app/privacidade">Baixar meus dados →</Link></nav> : null}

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

          {authenticatedRole === 'admin' || authenticatedRole === 'financeiro' || authenticatedRole === 'super_admin' ? (
            <section className="session-panel" aria-labelledby="modules-title">
              <div className="session-panel__header">
                <span className="session-status-dot session-status-dot--allowed" aria-hidden="true" />
                <h2 id="modules-title">Módulos e Painéis</h2>
              </div>
              <ul className="session-area-list session-feature-links">
                {moduleLinks[authenticatedRole].map((item) => (
                  <li key={item.to}>
                    <Link to={item.to}><strong>{item.label}</strong></Link>
                    <span>{item.description}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </section>
      </div>
    </main>
  )
}
