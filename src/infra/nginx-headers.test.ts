import { describe, expect, it } from 'vitest'
import dockerfile from '../../Dockerfile?raw'
import nginxConf from '../../deploy/nginx.conf?raw'
import securityHeaders from '../../deploy/security-headers.conf?raw'

// Regressão do item "Painel em produção (nginx) sem X-Frame-Options / frame-ancestors" da
// avaliação técnica. O nginx só herda os add_header do nível de cima quando o nível atual não
// define nenhum; por isso um location com add_header próprio (Cache-Control) perdia os cabeçalhos
// de segurança do server. Aqui se confere, no texto da configuração, que o server e CADA location
// incluem o arquivo de cabeçalhos, e que o arquivo traz o conjunto esperado. O comportamento real
// (docker build + curl -I em /, /assets/, /api/ e respostas de erro) foi verificado à parte.

const INCLUDE = 'include /etc/nginx/conf.d/security-headers.inc;'

function stripComments(text: string) {
  return text.split('\n').filter((line) => !line.trim().startsWith('#')).join('\n')
}

// Corpo (entre as chaves) do bloco que começa em `header {`, com as chaves aninhadas casadas.
function blockBody(text: string, from: number): { body: string; end: number } {
  const open = text.indexOf('{', from)
  let depth = 0
  for (let index = open; index < text.length; index += 1) {
    if (text[index] === '{') depth += 1
    if (text[index] === '}') depth -= 1
    if (depth === 0) return { body: text.slice(open + 1, index), end: index }
  }
  throw new Error('chaves desbalanceadas no nginx.conf')
}

const conf = stripComments(nginxConf)
const server = blockBody(conf, conf.indexOf('server'))

type Location = { path: string; body: string }
function locationsOf(serverBody: string): { locations: Location[]; serverLevel: string } {
  const locations: Location[] = []
  let serverLevel = ''
  let cursor = 0
  const start = /location\s+([^\s{]+)\s*\{/g
  for (let match = start.exec(serverBody); match; match = start.exec(serverBody)) {
    const { body, end } = blockBody(serverBody, match.index)
    locations.push({ path: match[1], body })
    serverLevel += serverBody.slice(cursor, match.index)
    cursor = end + 1
    start.lastIndex = cursor
  }
  return { locations, serverLevel: serverLevel + serverBody.slice(cursor) }
}

const { locations, serverLevel } = locationsOf(server.body)
const headers = new Map(
  stripComments(securityHeaders)
    .split('\n')
    .map((line) => /^\s*add_header\s+(\S+)\s+"(.*)"\s+always;\s*$/.exec(line))
    .filter((match): match is RegExpExecArray => match !== null)
    .map((match) => [match[1], match[2]] as const),
)

describe('cabeçalhos de segurança do nginx do painel', () => {
  it('o arquivo de cabeçalhos traz X-Frame-Options DENY e frame-ancestors none na CSP', () => {
    expect(headers.get('X-Frame-Options')).toBe('DENY')
    expect(headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'")
  })

  it('traz HSTS por pelo menos um ano e os demais cabeçalhos de segurança', () => {
    expect(headers.get('Strict-Transport-Security')).toMatch(/^max-age=(\d+)(;|$)/)
    expect(Number(/max-age=(\d+)/.exec(headers.get('Strict-Transport-Security') ?? '')?.[1])).toBeGreaterThanOrEqual(31536000)
    expect(headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(headers.get('Referrer-Policy')).toBeTruthy()
    expect(headers.get('Permissions-Policy')).toContain('camera=()')
    expect(headers.get('Cross-Origin-Opener-Policy')).toBe('same-origin')
  })

  it('a CSP continua restrita: default-src self, sem unsafe-eval e com as origens do S3 por variável', () => {
    const csp = headers.get('Content-Security-Policy') ?? ''

    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain("object-src 'none'")
    expect(csp).not.toContain('unsafe-eval')
    expect(csp).toContain('img-src \'self\' ${CSP_EXTRA_ORIGINS}')
    expect(csp).toContain('connect-src \'self\' ${CSP_EXTRA_ORIGINS}')
  })

  it('todo add_header do arquivo usa always, para valer também em 4xx e 5xx', () => {
    const declared = stripComments(securityHeaders).split('\n').filter((line) => line.trim().startsWith('add_header'))

    expect(declared.length).toBeGreaterThan(0)
    expect(headers.size).toBe(declared.length)
  })

  it('o server e todos os locations incluem o arquivo de cabeçalhos', () => {
    expect(locations.map((location) => location.path).sort()).toEqual(['/', '/api/', '/assets/'])
    expect(serverLevel).toContain(INCLUDE)
    for (const location of locations) {
      expect(location.body, `location ${location.path}`).toContain(INCLUDE)
    }
  })

  it('nenhum location redefine um cabeçalho de segurança por conta própria (ficaria fora do arquivo)', () => {
    const own = [serverLevel, ...locations.map((location) => location.body)]
      .flatMap((text) => [...text.matchAll(/add_header\s+(\S+)/g)].map((match) => match[1]))
    const security = new Set(headers.keys())

    expect(own.filter((name) => security.has(name))).toEqual([])
  })

  it('o proxy da API esconde os cabeçalhos da API para a resposta não sair com eles duplicados', () => {
    const api = locations.find((location) => location.path === '/api/')
    const hidden = new Set([...(api?.body ?? '').matchAll(/proxy_hide_header\s+(\S+);/g)].map((match) => match[1]))

    for (const name of headers.keys()) {
      expect(hidden.has(name), `proxy_hide_header ${name}`).toBe(true)
    }
  })

  it('o Dockerfile entrega o arquivo no caminho que o nginx.conf inclui, como template do envsubst', () => {
    const copy = /COPY\s+deploy\/security-headers\.conf\s+(\S+)/.exec(dockerfile)

    expect(copy?.[1]).toBe('/etc/nginx/templates/security-headers.inc.template')
    expect(INCLUDE).toContain('/etc/nginx/conf.d/security-headers.inc;')
    expect(dockerfile).toMatch(/NGINX_ENVSUBST_FILTER="[^"]*CSP_EXTRA_ORIGINS[^"]*"/)
  })
})
