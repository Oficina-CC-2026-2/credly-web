# Homologação: painel e app (S6-07)

A infraestrutura (Caddy, API, bancos, MinIO), o deploy e o checklist do
critério de aceite estão em `credly-server/docs/homologacao.md`. Este
repositório entrega duas peças:

| Peça | Como chega ao cliente |
|---|---|
| Painel web | Imagem `ghcr.io/oficina-cc-2026-2/credly-web:homolog`, servida em `https://homolog.<dominio>/` |
| App Android | APK "Credly (Homolog)" gerado pelo workflow, baixado em *Actions → Artifacts* |

Os dois falam com a API em `https://homolog.<dominio>/api`. O Caddy repassa
`/api/*` à API sem o prefixo, como o proxy do Vite em desenvolvimento.

## Painel

- `Dockerfile`: build do Vite (`npm run build`, com typecheck) servido por
  nginx (`deploy/nginx.conf`), com fallback para `index.html` por causa do
  `BrowserRouter`.
- `VITE_API_BASE_URL` fica em `/api` (padrão do `.env.example`). Não há
  variável específica de homologação: painel e API são same-origin.
- Build local: `docker build -t ghcr.io/oficina-cc-2026-2/credly-web:homolog .`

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
2. *Actions → Homologação (S6-07) → Run workflow*, com `apk` marcado.
3. Baixe o artefato `credly-homolog-<commit>` (zip com `app-release.apk`,
   guardado por 30 dias) e envie o link ou o arquivo ao cliente.
4. No Android, abra o APK e permita "instalar apps desconhecidos" para o
   navegador ou gerenciador de arquivos.

O APK é um release assinado com a chave de debug do template Expo: serve para
instalação direta, não para a Play Store. Para distribuir pela loja ou pelo
EAS, é preciso uma chave de assinatura própria ou uma conta Expo.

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

- `painel`: publica a imagem no GHCR (`homolog` e `sha-<commit>`);
- `deploy`: atualiza só o serviço `painel` no servidor, via SSH;
- `apk`: gera o APK de homologação como artefato.

Usa `GITHUB_TOKEN` com `packages: write` e, para o deploy, os mesmos secrets do
environment `homolog` do `credly-server`: `HOMOLOG_SSH_HOST`,
`HOMOLOG_SSH_USER`, `HOMOLOG_SSH_KEY` e `HOMOLOG_SSH_KNOWN_HOSTS`, além da
variável `HOMOLOG_PATH` (opcional). O GitHub só oferece "Run workflow" para
workflows presentes na branch padrão do repositório.
