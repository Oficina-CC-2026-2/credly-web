import { BrandLogo } from '../auth/BrandLogo'

export function TrustStrip() {
  return (
    <section className="trust-strip" aria-labelledby="trust-title">
      <div className="landing-container">
        <p id="trust-title">Empresas que confiam no Credly</p>
        <div className="trust-strip__logos" aria-label="Logos demonstrativas de empresas parceiras">
          {Array.from({ length: 5 }, (_, index) => (
            <BrandLogo key={index} />
          ))}
        </div>
      </div>
    </section>
  )
}
