// Tempo de espera do cabeçalho Retry-After (segundos) em linguagem corrida. Arredonda para cima:
// quem espera menos do que o servidor pediu cai de novo no bloqueio.
export function formatWait(seconds: number): string {
  const total = Math.max(1, Math.ceil(seconds))
  if (total < 60) return `${total} ${total === 1 ? 'segundo' : 'segundos'}`
  const minutes = Math.ceil(total / 60)
  if (minutes < 60) return `${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}`
  const hours = Math.ceil(minutes / 60)
  return `${hours} ${hours === 1 ? 'hora' : 'horas'}`
}
