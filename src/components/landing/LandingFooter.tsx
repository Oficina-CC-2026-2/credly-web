import { BrandLogo } from '../auth/BrandLogo'

export function LandingFooter() {
  return (
    <footer className="landing-footer" id="contato">
      <div className="landing-container landing-footer__grid">
        <div className="landing-footer__brand">
          <a href="#produto" aria-label="Voltar ao início"><BrandLogo /></a>
          <p>A plataforma completa para gestão de reembolsos e eventos corporativos.</p>
        </div>
        <nav aria-label="Links do produto">
          <strong>Produto</strong>
          <a href="#funcionalidades">Funcionalidades</a>
          <a href="#produto">Visão geral</a>
          <a href="#contato">Fale conosco</a>
        </nav>
        <address>
          <strong>Contato</strong>
          <a href="mailto:credly@gmail.com">credly@gmail.com</a>
          <a href="tel:+5561999999999">(61) 99999-9999</a>
          <span>Brasília, DF</span>
        </address>
      </div>
      <div className="landing-container landing-footer__legal">
        © 2026 Credly. Todos os direitos reservados.
      </div>
    </footer>
  )
}
