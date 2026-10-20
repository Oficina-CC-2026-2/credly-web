type AuthHeaderProps = {
  id: string
  title: string
  mobileTitle?: string
  profile: string
  desktopProfilePrefix?: string
  description?: string
}

export function AuthHeader({
  id,
  title,
  mobileTitle,
  profile,
  desktopProfilePrefix,
  description,
}: AuthHeaderProps) {
  return (
    <header className="auth-header">
      <h1 id={id}>
        <span className={mobileTitle ? 'desktop-only' : undefined}>{title}</span>
        {mobileTitle ? <span className="mobile-only">{mobileTitle}</span> : null}
      </h1>
      <p className="auth-profile">
        {desktopProfilePrefix ? (
          <span className="desktop-only">{desktopProfilePrefix} </span>
        ) : null}
        {profile}
      </p>
      {description ? <p className="auth-description">{description}</p> : null}
    </header>
  )
}
