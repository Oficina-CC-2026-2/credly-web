import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ts from '../tools/openapi/node_modules/typescript/lib/typescript.js'

const snapshot = new URL('../openapi/credly-server.json', import.meta.url)
const provenance = new URL('../openapi/provenance.json', import.meta.url)
const output = new URL('../src/api/generated.ts', import.meta.url)
const cli = new URL('../tools/openapi/node_modules/openapi-typescript/bin/cli.js', import.meta.url)
const check = process.argv.includes('--check')
const source = process.argv.find((arg) => arg.startsWith('--source='))?.slice('--source='.length)
if (source) {
  const response = await fetch(source, { signal: AbortSignal.timeout(15_000) })
  if (!response.ok) throw new Error(`OpenAPI indisponível (HTTP ${response.status}). Snapshot preservado.`)
  const schema = await response.json()
  if (!schema.openapi || !schema.paths) throw new Error('Resposta não é um contrato OpenAPI.')
  const serialized = `${JSON.stringify(schema)}\n`
  // Download explícito; geração/check offline nunca altera o snapshot.
  await writeFile(snapshot, serialized)
  await writeFile(provenance, `${JSON.stringify({ source, sha256: createHash('sha256').update(serialized).digest('hex') }, null, 2)}\n`)
}
const schema = await readFile(snapshot)
const metadata = JSON.parse(await readFile(provenance, 'utf8'))
if (createHash('sha256').update(schema).digest('hex') !== metadata.sha256) {
  throw new Error('Hash do snapshot diverge da proveniência. Atualize o contrato explicitamente.')
}
// Gere pelo CLI real, removendo apenas JSDoc pelo printer do TypeScript.
// A compactação reduz o transporte dos artefatos sem alterar o contrato ou inventar tipos.
const temporary = await mkdtemp(join(tmpdir(), 'credly-openapi-'))
try {
  const temporaryOutput = join(temporary, 'generated.ts')
  const result = spawnSync(process.execPath, [cli.pathname, snapshot.pathname, '-o', temporaryOutput], { stdio: 'inherit' })
  if (result.error || result.status !== 0) throw new Error('Geração falhou. Instale o gerador: npm --prefix tools/openapi ci', { cause: result.error })
  const raw = await readFile(temporaryOutput, 'utf8')
  const sourceFile = ts.createSourceFile('generated.ts', raw, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const generated = '/** Gerado por openapi-typescript e printer TypeScript; não editar manualmente. */\n' +
    ts.createPrinter({ removeComments: true }).printFile(sourceFile)
  if (check) {
    if (await readFile(output, 'utf8') !== generated) throw new Error('Tipos desatualizados. Execute npm run api:generate e revise o diff.')
  } else {
    await writeFile(output, generated)
  }
} finally {
  await rm(temporary, { recursive: true, force: true })
}
