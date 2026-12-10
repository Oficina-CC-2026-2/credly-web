import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { requireSecureReleaseApi } from '../../app.config'

const mobileRoot = resolve(__dirname, '../..')
const workflow = (name: string) => readFileSync(resolve(mobileRoot, '../.github/workflows', name), 'utf8')

describe('app.config.ts: build de release exige HTTPS', () => {
  const release = { NODE_ENV: 'production' }

  it('recusa http, inclusive localhost, em NODE_ENV=production e em EAS Build', () => {
    for (const env of [release, { EAS_BUILD: 'true' }]) {
      for (const url of ['http://api.credly.com', 'http://localhost:8000', 'http://10.0.2.2:8000']) {
        expect(() => requireSecureReleaseApi({ ...env, EXPO_PUBLIC_API_BASE_URL: url }))
          .toThrow('Builds de release exigem EXPO_PUBLIC_API_BASE_URL com HTTPS.')
      }
    }
  })

  it('recusa URL ausente, vazia ou inválida', () => {
    expect(() => requireSecureReleaseApi(release)).toThrow('é obrigatória para gerar um build de release')
    expect(() => requireSecureReleaseApi({ ...release, EXPO_PUBLIC_API_BASE_URL: '  ' })).toThrow('é obrigatória')
    expect(() => requireSecureReleaseApi({ ...release, EXPO_PUBLIC_API_BASE_URL: 'api.credly.com' })).toThrow('URL válida')
  })

  it('aceita https em release', () => {
    expect(() => requireSecureReleaseApi({ ...release, EXPO_PUBLIC_API_BASE_URL: 'https://homolog.credly.com/api' })).not.toThrow()
  })

  it('em desenvolvimento não exige nada: o http do emulador continua valendo', () => {
    expect(() => requireSecureReleaseApi({ NODE_ENV: 'development', EXPO_PUBLIC_API_BASE_URL: 'http://10.0.2.2:8000' })).not.toThrow()
    expect(() => requireSecureReleaseApi({})).not.toThrow()
  })
})

describe('scripts/configure-android-signing.mjs', () => {
  const script = join(mobileRoot, 'scripts/configure-android-signing.mjs')
  let dir: string
  let gradle: string
  const template = `android {\n    signingConfigs {\n        debug {\n            storeFile file('debug.keystore')\n        }\n    }\n    buildTypes {\n        release {\n            signingConfig signingConfigs.debug\n        }\n    }\n}\n`

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'credly-signing-'))
    mkdirSync(join(dir, 'app'))
    gradle = join(dir, 'app', 'build.gradle')
    writeFileSync(gradle, template)
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('troca a assinatura do release para a keystore lida das propriedades Gradle, sem segredo no arquivo', () => {
    execFileSync(process.execPath, [script, gradle])

    const result = readFileSync(gradle, 'utf8')
    expect(result.startsWith(template.trimEnd())).toBe(true)
    expect(result).toContain('credlyRelease {')
    expect(result).toContain('signingConfig signingConfigs.credlyRelease')
    for (const property of ['CREDLY_UPLOAD_STORE_FILE', 'CREDLY_UPLOAD_STORE_PASSWORD', 'CREDLY_UPLOAD_KEY_ALIAS', 'CREDLY_UPLOAD_KEY_PASSWORD']) {
      expect(result).toContain(`credlyProperty.call("${property}")`)
    }
    // O release configurado por último é o que vale: nenhuma configuração depois dele volta para a chave de debug.
    expect(result.lastIndexOf('signingConfig signingConfigs.credlyRelease')).toBeGreaterThan(result.lastIndexOf('signingConfigs.debug'))
    expect(result).not.toMatch(/(storePassword|keyPassword)\s+['"]/)
  })

  it('falha com mensagem clara no build quando falta uma propriedade de assinatura', () => {
    execFileSync(process.execPath, [script, gradle])

    expect(readFileSync(gradle, 'utf8')).toContain('configure os secrets de assinatura Android antes do build de release')
  })

  it('é idempotente: rodar de novo não duplica o bloco', () => {
    execFileSync(process.execPath, [script, gradle])
    const once = readFileSync(gradle, 'utf8')

    execFileSync(process.execPath, [script, gradle])

    expect(readFileSync(gradle, 'utf8')).toBe(once)
    expect(once.match(/Credly release signing/g)).toHaveLength(1)
  })

  it('sem o projeto Android gerado, termina com erro explicando o que fazer', () => {
    const result = spawnSync(process.execPath, [script, join(dir, 'nao-existe', 'build.gradle')], { encoding: 'utf8' })

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('npx expo prebuild --platform android')
  })
})

describe('.github/workflows/homolog.yml: APK de homologação', () => {
  const apkJob = () => {
    const text = workflow('homolog.yml')
    return text.slice(text.indexOf('\n  apk:\n'))
  }

  it('exige os quatro secrets de assinatura, com mensagem por secret, antes de instalar dependências', () => {
    const job = apkJob()
    for (const secret of ['ANDROID_KEYSTORE_BASE64', 'ANDROID_KEYSTORE_PASSWORD', 'ANDROID_KEY_ALIAS', 'ANDROID_KEY_PASSWORD']) {
      expect(job).toContain(`secrets.${secret}`)
      expect(job).toContain(secret)
    }
    expect(job).toContain('::error::Cadastre o secret $name para assinar o APK de homologação.')
    expect(job).toContain('exit "$missing"')
    expect(job.indexOf('Exigir secrets da assinatura Android')).toBeLessThan(job.indexOf('- run: npm ci'))
  })

  it('não deixa a keystore e as senhas no env do job: só os passos que as usam as recebem', () => {
    const job = apkJob()
    const jobEnv = job.slice(0, job.indexOf('\n    steps:'))

    expect(jobEnv).not.toContain('secrets.')
    expect(job.slice(job.indexOf('- run: npm ci'), job.indexOf('Preparar keystore de release'))).not.toContain('secrets.')
  })

  it('assina o release com a keystore dos secrets, não com a chave de debug do template', () => {
    const job = apkJob()

    expect(job).toContain('node scripts/configure-android-signing.mjs')
    expect(job).toContain('ORG_GRADLE_PROJECT_CREDLY_UPLOAD_STORE_FILE')
    expect(job).toContain('ORG_GRADLE_PROJECT_CREDLY_UPLOAD_KEY_PASSWORD')
    expect(job.indexOf('configure-android-signing.mjs')).toBeLessThan(job.indexOf('./gradlew assembleRelease'))
    expect(job).not.toMatch(/signingConfig\s+signingConfigs\.debug/)
    expect(job).not.toMatch(/chave de debug do template/)
  })

  it('o app de homologação é gerado apontando para HTTPS', () => {
    expect(apkJob()).toContain('EXPO_PUBLIC_API_BASE_URL: https://${{ vars.HOMOLOG_DOMAIN }}/api')
  })

  it('o export de verificação do CI de mobile usa HTTPS, senão o build de release recusaria', () => {
    const ci = workflow('mobile.yml')

    expect(ci).toMatch(/npx expo export[\s\S]*EXPO_PUBLIC_API_BASE_URL: https:\/\//)
  })
})
