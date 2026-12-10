// Faz o build de release do Android assinar com a keystore de release (propriedades Gradle
// CREDLY_UPLOAD_*), em vez da chave de debug que o template do `expo prebuild` usa.
// Uso: node scripts/configure-android-signing.mjs [caminho/do/build.gradle]
// A keystore e as senhas nunca entram no repositório: o workflow as lê dos secrets do GitHub.
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const MARKER = '// Credly release signing from Gradle project properties'
const SIGNING = `

${MARKER}
def credlyProperty = { String name ->
    def value = project.findProperty(name)
    if (!value) {
        throw new GradleException("Propriedade Gradle \${name} ausente: configure os secrets de assinatura Android antes do build de release.")
    }
    value
}

android {
    signingConfigs {
        credlyRelease {
            storeFile file(credlyProperty.call("CREDLY_UPLOAD_STORE_FILE"))
            storePassword credlyProperty.call("CREDLY_UPLOAD_STORE_PASSWORD")
            keyAlias credlyProperty.call("CREDLY_UPLOAD_KEY_ALIAS")
            keyPassword credlyProperty.call("CREDLY_UPLOAD_KEY_PASSWORD")
        }
    }
    buildTypes {
        release {
            signingConfig signingConfigs.credlyRelease
        }
    }
}
`

const target = process.argv[2]
  ? resolve(process.argv[2])
  : new URL('../android/app/build.gradle', import.meta.url)

let current
try {
  current = await readFile(target, 'utf8')
} catch {
  console.error(`Não encontrei ${target.toString()}. Rode "npx expo prebuild --platform android" antes de configurar a assinatura.`)
  process.exit(1)
}

if (!current.includes(MARKER)) await writeFile(target, `${current.trimEnd()}${SIGNING}`, 'utf8')
