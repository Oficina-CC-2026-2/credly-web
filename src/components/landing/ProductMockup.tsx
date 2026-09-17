import { BrandLogo } from '../auth/BrandLogo'

export function ProductMockup() {
  return (
    <div className="product-mockup" aria-label="Credly em notebook e smartphone" role="img">
      <div className="product-mockup__laptop">
        <div className="product-mockup__camera" />
        <div className="product-mockup__screen">
          <BrandLogo />
        </div>
        <div className="product-mockup__base" />
      </div>
      <div className="product-mockup__phone">
        <div className="product-mockup__notch" />
        <BrandLogo />
      </div>
    </div>
  )
}
