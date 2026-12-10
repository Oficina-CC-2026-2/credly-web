// Datas e horas do painel num lugar só. O servidor fecha dias e meses em America/Sao_Paulo, e o
// painel mostra tudo nesse fuso, qualquer que seja o fuso do navegador (ou do runner de CI).
//
// Dois tipos de valor chegam da API, e cada um tem o seu caminho:
// - data pura ("AAAA-MM-DD": expense_date, start_date, vigente_desde): é um dia do calendário,
//   sem hora e sem fuso. Nunca passa por Date, porque new Date('2026-11-20') é meia-noite UTC e,
//   no fuso de Brasília ou em qualquer fuso a oeste de UTC, viraria 19/11. Lê-se o texto.
// - instante ("2026-11-20T01:30:00Z": created_at, decided_at, generated_at): um ponto no tempo.
//   Vira data e hora em Brasília. Instante sem offset ("2026-11-20T01:30:00") é tratado como UTC,
//   como o servidor grava; new Date() o leria no fuso local do navegador.

export const APP_TIME_ZONE = 'America/Sao_Paulo'

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/
const DATE_AND_TIME = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/
const HAS_OFFSET = /(?:Z|[+-]\d{2}(?::?\d{2})?)$/i
const YEAR_MONTH = /^(\d{4})-(\d{2})$/

const instantFormat = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short', timeStyle: 'short', timeZone: APP_TIME_ZONE,
})
const dayFormat = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: APP_TIME_ZONE,
})

// Date de um instante ISO, ou null se o texto não for um (data pura também dá null). Para contas
// com instantes (tempo de espera, por exemplo), em vez de new Date(texto)/Date.parse(texto).
export function parseInstant(value: string): Date | null {
  const text = value.trim()
  if (!DATE_AND_TIME.test(text)) return null
  const date = new Date(HAS_OFFSET.test(text) ? text : `${text.replace(' ', 'T')}Z`)
  return Number.isNaN(date.getTime()) ? null : date
}

// Dia do calendário "AAAA-MM-DD" de um ponto no tempo, em Brasília.
function isoDayOf(date: Date): string {
  const parts = Object.fromEntries(dayFormat.formatToParts(date).map((part) => [part.type, part.value]))
  return `${parts.year}-${parts.month}-${parts.day}`
}

// "Hoje" para o usuário: o dia em Brasília, não o dia UTC (que à noite já é o dia seguinte) nem
// o dia do fuso do navegador. Serve de valor inicial dos campos de data.
export function todayIsoDate(now: Date = new Date()): string {
  return isoDayOf(now)
}

// Data pura "AAAA-MM-DD" vira "DD/MM/AAAA" sem deslocar o dia. Um instante (com hora) vira o dia
// dele em Brasília. Texto que não é data volta como veio.
export function formatDate(value: string): string {
  const day = DATE_ONLY.exec(value.trim())
  if (day) return `${day[3]}/${day[2]}/${day[1]}`
  const instant = parseInstant(value)
  return instant ? dayFormat.format(instant) : value
}

// Instante (UTC ou com offset) vira "DD/MM/AAAA, HH:MM" em Brasília. Texto que não é instante
// volta como veio.
export function formatInstant(value: string): string {
  const instant = parseInstant(value)
  return instant ? instantFormat.format(instant) : value
}

// Competência "AAAA-MM" vira "MM/AAAA". Outro formato volta como veio.
export function formatMonth(value: string): string {
  const month = YEAR_MONTH.exec(value.trim())
  return month ? `${month[2]}/${month[1]}` : value
}

export function formatPeriod(start: string, end: string | null): string {
  return end ? `${formatDate(start)} a ${formatDate(end)}` : `desde ${formatDate(start)}`
}
