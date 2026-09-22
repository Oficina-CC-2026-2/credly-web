import { useState } from 'react'
import { Link } from 'react-router-dom'
import { BrandLogo } from '../auth/BrandLogo'
import { roleAccess } from '../../features/auth/access-control'
import { roleHomePath } from '../../features/auth/role-routing'
import { useAuth } from '../../features/auth/use-auth'

export function LandingHeader() {
  const [menuOpen, setMenuOpen] = useState(false)
  const { user, isAuthenticated } = useAuth()

  const closeMenu = () => setMenuOpen(false)

  return (
    <header className="landing-header">
      <div className="landing-container landing-header__inner">
        <Link className="landing-brand" to="/" aria-label="Credly, página inicial">
          <BrandLogo />
        </Link>

        <button
          className="menu-toggle"
          type="button"
          aria-expanded={menuOpen}
          aria-controls="landing-navigation"
          onClick={() => setMenuOpen((current) => !current)}
        >
          <span aria-hidden="true" />
          <span aria-hidden="true" />
          <span aria-hidden="true" />
          <span className="sr-only">{menuOpen ? 'Fechar menu' : 'Abrir menu'}</span>
        </button>

        <div
          className={`landing-navigation${menuOpen ? ' landing-navigation--open' : ''}`}
          id="landing-navigation"
        >
          <nav aria-label="Navegação principal">
            <a href="#produto" onClick={closeMenu}>Produto</a>
            <a href="#funcionalidades" onClick={closeMenu}>Funcionalidades</a>
            <a href="#niveis-de-acesso" onClick={closeMenu}>Níveis de acesso</a>
            <a href="#contato" onClick={closeMenu}>Fale conosco</a>
          </nav>
          <div className="landing-header__actions">
            {isAuthenticated && user ? (
              <div className="landing-header__session">
                <span>
                  <strong>{user.name}</strong>
                  {roleAccess[user.role].label} · {user.tenantName ?? 'Plataforma global'}
                </span>
                <Link
                  className="landing-button landing-button--primary landing-button--small"
                  to={roleHomePath(user.role)}
                  onClick={closeMenu}
                >
                  Acessar minha área
                </Link>
              </div>
            ) : (
              <>
                <Link className="landing-button landing-button--outline landing-button--small" to="/login/colaborador">
                  Entrar
                </Link>
                <a className="landing-button landing-button--primary landing-button--small" href="#contato" onClick={closeMenu}>
                  Começar agora
                </a>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}
