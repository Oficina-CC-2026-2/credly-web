export function money(value: string) {
  return Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

// Só para campos de data (AAAA-MM-DD): lê o texto e não depende de fuso.
export function shortDate(value: string) {
  const [year, month, day] = value.slice(0, 10).split('-')
  return `${day}/${month}/${year}`
}

// Para instantes ISO em UTC (decided_at, created_at): mostra o dia no fuso do aparelho.
// `shortDate` cortaria o texto e, à noite no Brasil, mostraria o dia seguinte.
export function shortInstant(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return shortDate(value)
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`
}
