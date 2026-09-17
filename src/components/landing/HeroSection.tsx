import { Link } from 'react-router-dom'
import { ProductMockup } from './ProductMockup'

export function HeroSection() {
  return (
    <section className="hero" id="produto" aria-labelledby="hero-title">
      <div className="landing-container hero__grid">
        <div className="hero__copy">
          <h1 id="hero-title">
            Reembolsos sem complicação.
            <strong>Mais controle, menos burocracia</strong>
          </h1>
          <p>
            O Credly centraliza solicitações, aprovações e reembolsos em um só lugar,
            trazendo transparência e agilidade para colaboradores e empresas.
          </p>
          <div className="hero__actions">
            <Link className="landing-button landing-button--primary" to="/login/colaborador">
              Entrar na plataforma
            </Link>
            <a className="landing-button landing-button--outline" href="#contato">
              Falar com um especialista
            </a>
          </div>
        </div>
        <ProductMockup />
      </div>
    </section>
  )
}
