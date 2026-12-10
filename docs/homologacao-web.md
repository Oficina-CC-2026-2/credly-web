# Homologação: painel e app (S6-07)

A infraestrutura (Caddy, API, bancos, MinIO), o deploy e o checklist do
critério de aceite estão em `credly-server/docs/homologacao.md`. Este
repositório entrega duas peças:

| Peça | Como chega ao cliente |
|---|---|
| Painel web | Imagem `ghcr.io/oficina-cc-2026-2/credly-web:sha-<commit>` (uma tag imutável por commit), servida em `https://homolog.<dominio>/` |
| App Android | APK "Credly (Homolog)" gerado pelo workflow, baixado em *Actions → Artifacts* |

Os dois falam com a API em `https://homolog.<dominio>/api`. O Caddy repassa
`/api/*` à API sem o prefixo, como o proxy do Vite em desenvolvimento.

## Painel

- `Dockerfile`: build do Vite (`npm run build`, com typecheck) servido por
  nginx (`deploy/nginx.conf`), com fallback para `index.html` por causa do
  `BrowserRouter`.
- Cabeçalhos de segurança em todas as respostas, inclusive as do proxy `/api/` e as de erro:
  CSP com `frame-ancestors 'none'`, `X-Frame-Options: DENY`, HSTS, `nosniff`, `Referrer-Policy`,
  `Permissions-Policy` e `Cross-Origin-Opener-Policy`. Ficam em `deploy/security-headers.conf`,
  incluído pelo `server` e por cada `location`; um `location` novo precisa do mesmo `include`
  (`src/infra/nginx-headers.test.ts` confere). Para ver: `curl -I https://homolog.<dominio>/`.
- `VITE_API_BASE_URL` fica em `/api` (padrão do `.env.example`). Não há
  variável específica de homologação: painel e API são same-origin.
- Build local: `docker build -t credly-web:local .`

## App de homologação

`mobile/app.config.ts` lê `APP_VARIANT`:

| | Produção (sem variável) | `APP_VARIANT=homolog` |
|---|---|---|
| Nome | Credly | Credly (Homolog) |
| Android package / iOS bundle | `com.credly.mobile` | `com.credly.mobile.homolog` |

O package diferente permite instalar os dois apps no mesmo aparelho. A URL da
API é embutida no build por `EXPO_PUBLIC_API_BASE_URL`. iOS está fora do
escopo.

### Gerar pelo CI (canal oficial)

1. Defina a variável de repositório `HOMOLOG_DOMAIN` (ex.: `homolog.<dominio>`).
2. Cadastre os quatro secrets da assinatura (ver "Assinatura do APK" abaixo).
3. *Actions → Homologação (S6-07) → Run workflow*, com `apk` marcado.
4. Baixe o artefato `credly-homolog-<commit>` (zip com `app-release.apk`,
   guardado por 30 dias) e envie o link ou o arquivo ao cliente.
5. No Android, abra o APK e permita "instalar apps desconhecidos" para o
   navegador ou gerenciador de arquivos.

### Assinatura do APK

O APK do CI é um release assinado com uma keystore própria, que vem de secrets do
GitHub; nenhuma keystore ou senha é versionada. Como a chave é sempre a mesma, o
APK de um build novo atualiza o app já instalado. O workflow não usa mais a chave de
debug do template Expo.

Secrets a cadastrar em *Settings → Secrets and variables → Actions*:

| Secret | Conteúdo |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | A keystore (`.jks`) em base64, numa linha: `base64 -w0 credly-release.jks` |
| `ANDROID_KEYSTORE_PASSWORD` | Senha da keystore |
| `ANDROID_KEY_ALIAS` | Alias da chave dentro da keystore |
| `ANDROID_KEY_PASSWORD` | Senha da chave |

- Cadastre-os como secrets de **repositório** (ou de organização): o job `apk` não usa o
  environment `homolog`, então secrets guardados só nesse environment não chegam a ele.
  Os secrets de SSH do deploy, esses sim, são do environment `homolog` (ver o fim deste guia).
- O job `apk` falha logo no começo, com `::error::Cadastre o secret <NOME> ...` por secret
  ausente, e também se `ANDROID_KEYSTORE_BASE64` não for um base64 válido.
- Os secrets entram só nos passos que os usam (conferência, preparo da keystore e `gradlew`),
  nunca no `npm ci` nem no `expo prebuild`. A keystore é decodificada em `$RUNNER_TEMP`.
- `mobile/scripts/configure-android-signing.mjs` aponta o `release` do projeto gerado pelo
  `expo prebuild` para a keystore, por propriedades Gradle (`CREDLY_UPLOAD_*`).
- Guarde a keystore e as senhas em local seguro fora do GitHub: perder a keystore impede
  atualizar os aparelhos que já instalaram o APK (precisaria desinstalar e reinstalar).
- O APK serve para instalação direta, não para a Play Store. Para a loja ou o EAS, é preciso
  uma chave de upload própria ou uma conta Expo.

### Gerar na máquina

Requer Node 22, JDK 17 e Android SDK (`ANDROID_HOME`).

```bash
cd mobile
npm ci
export APP_VARIANT=homolog
export EXPO_PUBLIC_API_BASE_URL=https://homolog.<dominio>/api
npx expo prebuild --platform android --no-install --clean
(cd android && ./gradlew assembleRelease)
# APK: android/app/build/outputs/apk/release/app-release.apk
git checkout package.json   # o prebuild reescreve os scripts android/ios
```

Assim o `release` fica com a chave de debug do template Expo (serve para teste local, não é o
APK do CI). Para assinar como o CI, rode `node scripts/configure-android-signing.mjs` depois do
`prebuild` e passe as propriedades Gradle `CREDLY_UPLOAD_STORE_FILE`, `CREDLY_UPLOAD_STORE_PASSWORD`,
`CREDLY_UPLOAD_KEY_ALIAS` e `CREDLY_UPLOAD_KEY_PASSWORD` (por `-P` ou `ORG_GRADLE_PROJECT_*`).

`mobile/.env.homolog.example` documenta as duas variáveis. O Expo não carrega
`.env.homolog` sozinho: exporte as variáveis como acima ou copie o arquivo para
`.env`.

Para conferir rapidamente qual URL entrou no bundle, sem compilar o APK:

```bash
APP_VARIANT=homolog EXPO_PUBLIC_API_BASE_URL=https://homolog.<dominio>/api \
  npx expo export --platform android --output-dir /tmp/credly-export
strings -n 8 /tmp/credly-export/_expo/static/js/android/*.hbc | grep -o 'https://homolog[^ ]*/api'
```

## Workflow `.github/workflows/homolog.yml`

Disparo manual com três opções:

- `painel`: roda o `web.yml` (lint, typecheck, build e testes) e, só se passar, publica a
  imagem no GHCR com a tag imutável `sha-<commit>`. Não existe mais a tag `homolog`, que se
  movia a cada execução;
- `deploy`: atualiza só o serviço `painel` no servidor, via SSH, pelo digest da imagem
  recém-publicada (`credly-web@sha256:...`). O digest também é gravado em `CREDLY_WEB_IMAGE` no
  `.env.homolog`, para que um `compose up` do stack inteiro não volte o painel a uma versão antiga.
  Para voltar a uma versão anterior, ponha o `sha-<commit>` (ou digest) dela nessa variável e
  rode `docker compose ... up -d --no-build --no-deps painel`;
- `apk`: roda o `mobile.yml` (api:check, lint, typecheck, testes e export) e, só se passar,
  gera o APK de homologação assinado com a keystore dos secrets `ANDROID_KEYSTORE_BASE64`,
  `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` e `ANDROID_KEY_PASSWORD`, como artefato.

O `web.yml` e o `mobile.yml` rodam também em todo push para a `main`, além dos pull requests.

Usa `GITHUB_TOKEN` com `packages: write` e, para o deploy, os mesmos secrets do
environment `homolog` do `credly-server`: `HOMOLOG_SSH_HOST`,
`HOMOLOG_SSH_USER`, `HOMOLOG_SSH_KEY` e `HOMOLOG_SSH_KNOWN_HOSTS`, além da
variável `HOMOLOG_PATH` (opcional). Para o `apk`, usa a variável `HOMOLOG_DOMAIN` e os
quatro secrets `ANDROID_*` de "Assinatura do APK". O GitHub só oferece "Run workflow" para
workflows presentes na branch padrão do repositório.
