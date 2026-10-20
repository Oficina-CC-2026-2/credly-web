import { Link } from 'react-router-dom'

export function CtaSection() {
  return (
    <section className="cta-section" aria-labelledby="cta-title">
      <div className="landing-container cta-card">
        <div>
          <h2 id="cta-title">Pronto para simplificar os reembolsos na sua empresa?</h2>
          <p>Comece agora e descubra como o Credly pode transformar sua gestão financeira.</p>
        </div>
        <div className="cta-card__actions">
          <a className="landing-button landing-button--light-outline" href="#contato">
            Falar com um especialista
          </a>
          <Link className="landing-button landing-button--light" to="/login/colaborador">
            Começar gratuitamente
          </Link>
        </div>
      </div>
    </section>
  )
}
