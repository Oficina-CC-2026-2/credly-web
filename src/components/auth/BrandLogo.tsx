import wordmark from '../../assets/credly-wordmark.png'

type BrandLogoProps = {
  className?: string
}

export function BrandLogo({ className = '' }: BrandLogoProps) {
  return (
    <img
      className={`brand-logo ${className}`.trim()}
      src={wordmark}
      alt="Credly"
      width="2172"
      height="724"
    />
  )
}
