import { CtaSection } from '../components/landing/CtaSection'
import { AccessLevelsSection } from '../components/landing/AccessLevelsSection'
import { FeatureSection } from '../components/landing/FeatureSection'
import { HeroSection } from '../components/landing/HeroSection'
import { LandingFooter } from '../components/landing/LandingFooter'
import { LandingHeader } from '../components/landing/LandingHeader'
import { TestimonialsSection } from '../components/landing/TestimonialsSection'
import { TrustStrip } from '../components/landing/TrustStrip'
import '../components/landing/landing.css'

export function LandingPage() {
  return (
    <div className="landing-page">
      <a className="skip-link" href="#main-content">Pular para o conteúdo</a>
      <LandingHeader />
      <main id="main-content">
        <HeroSection />
        <TrustStrip />
        <FeatureSection />
        <AccessLevelsSection />
        <TestimonialsSection />
        <CtaSection />
      </main>
      <LandingFooter />
    </div>
  )
}
