# Credly Web

Painel web do Credly (React) e app mobile do colaborador (`mobile/`), ambos consumindo a API do `credly-server`. O painel cobre aprovação de viagens, dashboard de gastos, políticas de reembolso, usuários e administração da plataforma. Não há pagamento nem reembolso financeiro no produto: o perfil Financeiro apenas consulta.

## Stack

- React 19, TypeScript, React Router, Vite (CSS sem framework visual)
- Vitest + Testing Library
- `mobile/`: React Native + Expo (SecureStore para tokens)

## Requisitos

- Node.js 22 ou superior e npm
- `credly-server` em execução (padrão `http://127.0.0.1:8000`)

## Rodar contra o backend

1. Suba a API com os dados de exemplo. No repositório `credly-server` (detalhes no README dele):

   ```bash
   cp .env.example .env && docker compose up -d --build && docker compose --profile seed run --rm seed
   ```

2. Suba o painel:

   ```bash
   npm install
   npm run dev
   ```

   O painel abre em <http://localhost:5173>. O Vite encaminha `/api/*` para a API (`/api/x` chega como `/x`), então não há CORS em desenvolvimento.

3. Entre com um dos logins abaixo.

### Logins de desenvolvimento

Senha de todas as contas: `123456` (seed do `credly-server`).

| Papel | E-mail | Entrada |
| --- | --- | --- |
| Super Admin | `admin@credly.com` | `/login/superadmin` |
| Admin / Gestor | `admin@empresaa.com` | `/login/admin-financeiro` |
| Financeiro | `financeiro@empresaa.com` | `/login/admin-financeiro` |
| Colaborador | `colaborador@empresaa.com` | `/login/colaborador` (viagens e despesas ficam no app mobile) |

A Empresa B (`admin@`, `financeiro@` e `colaborador@empresab.com`) serve para conferir o isolamento entre empresas.

## Configuração

| Variável | Padrão | Onde vale | Para que serve |
| --- | --- | --- | --- |
| `VITE_API_BASE_URL` | `/api` | build do painel | Prefixo das chamadas à API. Mantenha `/api` (mesma origem) e deixe o proxy encaminhar. |
| `VITE_API_PROXY_TARGET` | `http://127.0.0.1:8000` | `npm run dev` (shell ou `.env.local`) | Destino do proxy `/api` do Vite, quando a API roda em outra porta ou máquina. |
| `VITE_DEMO_MODE` | `false` | build do painel | Só `true` liga o modo demonstração (abaixo). |
| `API_UPSTREAM` | `http://api:8000` | container nginx (runtime) | Destino do proxy `/api` na imagem de produção, sem o `/api` no final. |
| `CSP_EXTRA_ORIGINS` | `http://localhost:9000 http://127.0.0.1:9000` | container nginx (runtime) | Origens do MinIO/S3 liberadas em `img-src` e `connect-src` da CSP, separadas por espaço. Sem a origem do armazenamento, o navegador bloqueia as imagens dos comprovantes. |

Exemplo: `VITE_API_PROXY_TARGET=http://192.168.0.10:8000 npm run dev`.

### Modo demonstração

Por padrão o painel usa só a API real: erros chegam à tela e o login com a API fora do ar falha. Com `VITE_DEMO_MODE=true` (por exemplo em `.env.local`, reiniciando o Vite), o login com a API indisponível cria uma sessão fictícia, nunca persistida, e os serviços de empresa, categorias, onboarding, políticas, simulador, aprovações e dashboard devolvem dados em memória quando a chamada falha. Não use em homologação nem em produção.

### Imagem de produção (nginx)

O `Dockerfile` faz o build do Vite e serve o resultado com nginx (`deploy/nginx.conf`, com fallback para `index.html` por causa do `BrowserRouter`). `/api/` é repassado a `API_UPSTREAM`:

```bash
docker build -t credly-web .
docker run -p 8080:80 -e API_UPSTREAM=http://api:8000 credly-web
```

#### CSP e imagens dos comprovantes

O nginx envia `Content-Security-Policy: default-src 'self'; img-src 'self' ${CSP_EXTRA_ORIGINS}; connect-src 'self' ${CSP_EXTRA_ORIGINS}; style-src 'self' 'unsafe-inline'`. Os comprovantes são servidos por URLs pré-assinadas do MinIO/S3, que ficam em outra origem; se ela não estiver em `CSP_EXTRA_ORIGINS`, o navegador bloqueia as imagens.

- **Local:** o padrão da imagem (`http://localhost:9000 http://127.0.0.1:9000`) cobre o MinIO do `docker compose` do `credly-server`. Não precisa configurar nada.
- **Homologação e produção:** defina `CSP_EXTRA_ORIGINS` no container com a origem pública do S3/MinIO, a mesma de `CREDLY_OBJECT_STORAGE_ENDPOINT` no `credly-server` (esquema, host e porta, sem caminho). O valor substitui o padrão, então não inclua `localhost` aqui. Mais de uma origem: separe por espaço.

  ```bash
  docker run -p 8080:80 \
    -e API_UPSTREAM=http://api:8000 \
    -e CSP_EXTRA_ORIGINS=https://s3.homolog.exemplo.com \
    credly-web
  ```

  No Compose, use `environment: { CSP_EXTRA_ORIGINS: "https://${S3_DOMAIN}" }` no serviço do painel.

Para conferir o cabeçalho gerado: `docker run --rm -e API_UPSTREAM=http://127.0.0.1:8000 credly-web nginx -T | grep -i content-security`.

Homologação (Caddy, API, bancos, APK): veja [docs/homologacao-web.md](docs/homologacao-web.md).

## Papéis e telas

O backend publica quatro papéis (`admin` é apresentado como "Admin / Gestor"). Cada rota confirma sessão, papel e vínculo com a empresa; a API repete a autorização.

| Papel | Início | Telas |
| --- | --- | --- |
| `colaborador` | `/app/colaborador` | `/app/notificacoes` (decisão e motivo de cada viagem). Viagens, despesas e comprovantes ficam no app mobile. |
| `admin` | `/app/admin` | `/app/admin/dashboard` (gastos e previsão), `/app/admin/aprovacoes` (Kanban por status, com filtro de período), `/app/admin/aprovacoes/:tripId` (despesas, notas e OCR), `/app/admin/aprovacoes/fila` (fila e aprovação em lote), `/app/admin/usuarios`, `/app/admin/empresa`, `/app/admin/policies` (regras por categoria), `/app/admin/policies/gestao` (versões e auditoria), `/app/admin/policies/simulador`, `/app/admin/onboarding`, `/app/notificacoes` |
| `financeiro` | `/app/financeiro` | Somente leitura: `/app/financeiro/dashboard` e `/app/financeiro/viagens` (viagens da empresa com status, período, decisão do gestor e motivo), `/app/notificacoes`. Não aprova, não rejeita e não há telas de pagamento. |
| `super_admin` | `/app/super-admin` | `/app/super-admin/dashboard`, `/app/super-admin/empresas` (cadastro, edição e convite do primeiro admin), `/app/super-admin/tenants` (busca, suspensão e reativação). Sem vínculo com empresa. |

Rotas públicas: `/` (landing), `/login/colaborador`, `/login/admin-financeiro`, `/login/superadmin`, `/accept-invite?token=` (aceite de convite), `/recuperar-senha`, `/verificar-codigo`, `/redefinir-senha?token=` e `/acesso-negado`. `/app/admin-financeiro` e `/app/superadmin` redirecionam para a rota do papel.

## Como o painel usa a API

- **Autenticação:** `POST /auth/login`, `/auth/refresh`, `/auth/logout` e `GET /auth/me`. O cliente cancela chamadas após 10 s e converte erros em mensagens seguras. Recuperação de senha usa `POST /auth/password/forgot` e `/auth/password/reset`.
- **Sessão:** o access token fica só em memória; o refresh token (`credly:auth:refresh:v1`) fica em `localStorage` quando "Manter-me conectado" está marcado e em `sessionStorage` (vale só enquanto a aba estiver aberta) quando não está; a leitura procura nos dois, o logout apaga dos dois, e ele restaura a sessão ao recarregar. Um 401 dispara no máximo um refresh compartilhado e a chamada é repetida uma vez. O refresh token só é apagado quando `/auth/refresh` o recusa (400, 401 ou 403); falha de rede, timeout ou 5xx mantém a sessão e o painel mostra "Sem conexão" com "Tentar novamente". A sessão de demonstração nunca é persistida.
- **Kanban de aprovação:** cada coluna vem de `GET /trips?status=...&limit=200&offset=0` (aguardando, aprovada e rejeitada, em paralelo), sem varrer o histórico. O filtro de período envia `from` e `to` (data de início da viagem). Se uma coluna chega com 200 viagens, a tela avisa e o período refina.
- **Financeiro:** `GET /trips` (todas as viagens da empresa, com os mesmos filtros) e `GET /analytics/dashboard`.
- **Simulador de política:** `POST /policies/{id}/simulate` com `has_receipt` (caixa "Despesa com comprovante anexado"). O resultado mostra violações, alertas e o veredito de cada regra da categoria (`Aprovada`, `Alerta` ou `Violada`).
- **Regras e valores:** valores monetários trafegam como string decimal; o tenant vem do token. Versões históricas de política são somente leitura.

## Aplicativo mobile

O app em `mobile/` é exclusivo do colaborador (abrir viagem, fotografar nota, registrar despesa, corrigir leitura do OCR e enviar para aprovação). Os demais papéis são orientados ao painel. Não tem modo demonstração. Detalhes e variáveis em [mobile/README.md](mobile/README.md).

```bash
cd mobile && npm install && cp .env.example .env && npm run start
```

No Android Emulator a API fica em `http://10.0.2.2:8000`; no iOS Simulator, `http://127.0.0.1:8000`; em aparelho físico, use o IP da máquina na rede.

## Qualidade

```bash
npm run lint
npm run typecheck
npm test -- --run
npm run build
npm run mobile:typecheck && npm run mobile:test
```

## Documentação

- [Guia do usuário](docs/GUIA_DO_USUARIO.md): passo a passo por papel.
- [Homologação do painel e do app](docs/homologacao-web.md).
- [Painel Kanban de aprovação](docs/s5-09-painel-kanban-aprovacao.md) e [dashboard do super admin](docs/s6-16-super-admin.md): notas técnicas.
