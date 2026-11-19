import { Link } from 'react-router-dom'

const accessLevels = [
  {
    role: 'Colaborador',
    audience: 'Para quem registra as próprias viagens e despesas.',
    scope: 'Somente os próprios dados dentro da empresa.',
    areas: ['Viagens e despesas próprias', 'Comprovantes', 'Decisão e motivo de cada viagem'],
    loginPath: '/login/colaborador',
  },
  {
    role: 'Admin / Gestor',
    audience: 'Para quem administra a operação da empresa cliente.',
    scope: 'Usuários, políticas e relatórios somente do próprio tenant.',
    areas: ['Usuários e convites', 'Políticas e aprovações', 'Dashboard de gastos'],
    loginPath: '/login/admin-financeiro',
  },
  {
    role: 'Financeiro',
    audience: 'Para quem acompanha os gastos de viagem da empresa.',
    scope: 'Consulta de viagens e visão financeira restritas à empresa atual.',
    areas: ['Viagens da empresa', 'Decisões dos gestores', 'Indicadores financeiros'],
    loginPath: '/login/admin-financeiro',
  },
  {
    role: 'Super Admin',
    audience: 'Para a operação global da plataforma Credly.',
    scope: 'Visão global, sem vínculo com um tenant específico.',
    areas: ['Empresas e convites', 'Suspensão e reativação', 'Métricas globais'],
    loginPath: '/login/superadmin',
  },
] as const

export function AccessLevelsSection() {
  return (
    <section className="access-levels" id="niveis-de-acesso" aria-labelledby="access-levels-title">
      <div className="landing-container">
        <header className="section-heading access-levels__heading">
          <p>Autenticação multi-tenant</p>
          <h2 id="access-levels-title">Uma plataforma, diferentes níveis de acesso</h2>
          <span>
            O perfil e a empresa são confirmados pela API após o login. Admin e Gestor representam o mesmo papel no backend atual.
          </span>
        </header>

        <ul className="access-levels__grid">
          {accessLevels.map((level) => (
            <li className="access-level-card" key={level.role}>
              <div>
                <span className="access-level-card__badge">{level.role}</span>
                <p className="access-level-card__audience">{level.audience}</p>
                <p className="access-level-card__scope">{level.scope}</p>
              </div>
              <ul aria-label={`Áreas de ${level.role}`}>
                {level.areas.map((area) => <li key={area}>{area}</li>)}
              </ul>
              <Link to={level.loginPath}>Entrar como {level.role}</Link>
            </li>
          ))}
        </ul>

        <p className="access-levels__notice">
          O que cada perfil vê nas áreas autenticadas segue o papel confirmado pela API, que também decide cada acesso.
        </p>
      </div>
    </section>
  )
}
