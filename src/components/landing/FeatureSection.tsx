import { useState } from 'react'
import { BrandLogo } from '../auth/BrandLogo'
import { landingContent } from './landing-data'

type FeatureAudience = keyof typeof landingContent

export function FeatureSection() {
  const [audience, setAudience] = useState<FeatureAudience>('collaborator')
  const content = landingContent[audience]

  return (
    <section className="features" id="funcionalidades" aria-labelledby="features-title">
      <div className="landing-container">
        <header className="section-heading">
          <p>Um sistema completo</p>
          <h2 id="features-title">Feito pra quem usa. Perfeito pra quem gerencia.</h2>
        </header>

        <div className="audience-tabs" role="tablist" aria-label="Funcionalidades por perfil">
          {(Object.keys(landingContent) as FeatureAudience[]).map((key) => (
            <button
              key={key}
              id={`tab-${key}`}
              type="button"
              role="tab"
              aria-selected={audience === key}
              aria-controls="feature-panel"
              tabIndex={audience === key ? 0 : -1}
              onClick={() => setAudience(key)}
            >
              {landingContent[key].label}
            </button>
          ))}
        </div>

        <div
          className="features__panel"
          id="feature-panel"
          role="tabpanel"
          aria-labelledby={`tab-${audience}`}
        >
          <ul className="benefit-list">
            {content.benefits.map((benefit) => (
              <li key={benefit}>
                <span className="benefit-check" aria-hidden="true">✓</span>
                {benefit}
              </li>
            ))}
          </ul>
          <div className="features__brand-art" aria-hidden="true">
            <BrandLogo />
          </div>
        </div>
      </div>
    </section>
  )
}
