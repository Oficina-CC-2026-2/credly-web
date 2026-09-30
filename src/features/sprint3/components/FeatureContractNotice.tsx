import { useId, type ReactNode } from 'react'

type FeatureContractNoticeProps = {
  title: string
  children: ReactNode
  items?: readonly string[]
}

export function FeatureContractNotice({
  title,
  children,
  items = [],
}: FeatureContractNoticeProps) {
  const titleId = useId()

  return (
    <section className="contract-notice" aria-labelledby={titleId}>
      <div className="contract-notice__icon" aria-hidden="true">!</div>
      <div>
        <h2 id={titleId}>{title}</h2>
        <p>{children}</p>
        {items.length > 0 ? (
          <ul>
            {items.map((item) => <li key={item}>{item}</li>)}
          </ul>
        ) : null}
      </div>
    </section>
  )
}
