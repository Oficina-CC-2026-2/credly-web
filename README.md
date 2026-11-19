# Credly Web

Frontend React do Credly, com landing page responsiva, telas de autenticação e integração com a API oficial `credly-server`.

## Stack

- React 19 + TypeScript
- React Router
- Vite
- CSS responsivo sem framework visual
- Vitest + Testing Library
- React Native 0.86 + Expo 57 em `mobile/`
- Expo SecureStore para Keychain/Keystore

## Requisitos

- Node.js 22 ou superior
- npm
- para autenticação real: `credly-server` executando em `http://127.0.0.1:8000`

## ⚡ Guia de Setup Rápido do Zero (Zero to Running)

### 1. Painel Web (React + Vite)
Para rodar o painel no navegador:
```bash
# Entrar no diretório do web
cd credly-web

# Instalar dependências
npm install

# Iniciar o servidor de desenvolvimento Vite
npm run dev
```
O painel estará disponível em: **[http://localhost:5173](http://localhost:5173)**.  
O Vite encaminha chamadas para `/api/*` diretamente para o `credly-server` rodando em `http://127.0.0.1:8000`, evitando qualquer problema de CORS em desenvolvimento.

---

### 2. Aplicativo Mobile do Colaborador (React Native + Expo)
Para rodar o aplicativo mobile no emulador ou aparelho físico:
```bash
# Entrar na pasta do mobile
cd credly-web/mobile

# Instalar dependências
npm install

# Iniciar o bundler Expo
npx expo start
```
- Pressione `a` para abrir no emulador Android, ou
- Escaneie o QR Code exibido pelo Expo Go no seu smartphone conectado na mesma rede Wi-Fi.

---

## 🔑 Contas Pré-configuradas para Testes (Seed de Demonstração)

Todas as contas utilizam a senha padrão: **`SenhaDemo123!`**.

| Papel | E-mail | Onde Acessar | O que testar |
| :--- | :--- | :--- | :--- |
| **Colaborador** | `colaborador@aurora.example.com` | App Mobile ou `/login/colaborador` | Criar viagem, registrar despesa, foto de nota fiscal, correção manual e encerramento |
| **Gestor / Admin** | `admin@aurora.example.com` | Web: `/login/admin-financeiro` | Kanban de aprovações (`/app/admin/aprovacoes`), Dashboard e previsão WMA (`/app/admin/dashboard`) |
| **Financeiro** | `financeiro1@aurora.example.com` | Web: `/login/admin-financeiro` | Segunda aprovação e métricas financeiras consolidadas |
| **Admin Outro Tenant**| `admin@boreal.example.com` | Web: `/login/admin-financeiro` | Teste de isolamento multi-tenant (não vê viagens da Aurora) |
| **Super Admin** | `admin@credly.com` | Web: `/login/superadmin` | Dashboard global (`/app/super-admin/dashboard`) e status dos tenants |

---

## 📖 Guia do Usuário
Para um passo a passo visual e detalhado de cada funcionalidade tanto para o colaborador quanto para o gestor, consulte o documento:
👉 **[Guia Completo do Usuário (docs/GUIA_DO_USUARIO.md)](docs/GUIA_DO_USUARIO.md)**

## Rotas

| Rota | Função |
| --- | --- |
| `/` | Landing page completa |
| `/login/colaborador` | Login do colaborador |
| `/login/admin-financeiro` | Login de Admin/Financeiro |
| `/login/superadmin` | Login do Superadmin |
| `/recuperar-senha` | Solicitação de recuperação |
| `/verificar-codigo` | Verificação do código de recuperação |
| `/redefinir-senha` | Definição da nova senha |
| `/app/colaborador` | Área protegida de colaborador |
| `/app/admin` | Área protegida do Admin/Gestor do tenant |
| `/app/admin/dashboard` | S6-06 / S6-13: Dashboard gerencial com métricas de viagens, aprovação, gastos e previsão WMA |
| `/app/admin/aprovacoes` | S5-09 / S6-06: Painel e Kanban de aprovação de viagens com detalhe de despesas, OCR e decisão |
| `/app/admin/aprovacoes/:tripId` | Detalhe da viagem para aprovação, despesas, comprovantes, OCR e decisão |
| `/app/admin/empresa` | S3-03: consulta e edição segura dos dados da empresa |
| `/app/admin/policies` | S3-17: gestão das regras das políticas do tenant |
| `/app/admin/policies/simulador` | S3-15: simulação de política sem registrar despesa |
| `/app/admin/onboarding` | S3-08: fluxo Web em quatro etapas com progresso recuperável |
| `/app/financeiro` | Área protegida do Financeiro do tenant |
| `/app/super-admin` | Área global protegida do Super Admin |
| `/app/super-admin/tenants` | S3-07: busca, suspensão e reativação de tenants |
| `/acesso-negado` | Bloqueio de papel, tenant ou permissão incompatível |

As rotas antigas `/app/admin-financeiro` e `/app/superadmin` são mantidas apenas como redirecionamentos compatíveis para a rota canônica da role retornada pela API. As áreas protegidas confirmam sessão, papel e invariante de tenant. Os módulos internos listados são uma demonstração de UX; endpoints de despesas, usuários, pagamentos, relatórios e administração pertencem a entregas posteriores.

## Papéis e escopo

O backend publica exatamente quatro papéis. Não existe uma role `gestor`: nesta entrega, “Admin / Gestor” é a apresentação do papel real `admin`, conforme a orientação do Tech Lead.

| Papel da API | Escopo | Tenant | Experiência demonstrada | Rota inicial |
| --- | --- | --- | --- | --- |
| `colaborador` | Dados próprios | Obrigatório | Viagens, despesas, comprovantes, reembolsos e perfil próprios | `/app/colaborador` |
| `admin` | Empresa atual | Obrigatório | Usuários, departamentos, políticas, aprovações, relatórios e configurações do tenant | `/app/admin` |
| `financeiro` | Empresa atual | Obrigatório | Reembolsos aprovados, pagamentos, segunda aprovação e resumo financeiro | `/app/financeiro` |
| `super_admin` | Plataforma global | Proibido | Tenants, métricas, saúde, administradores, auditoria e configurações globais | `/app/super-admin` |

O contrato atual não possui tabela, claim nem endpoint de permissões granulares. O frontend aceita `permissions?: string[]` em `/auth/me`; quando o campo não existe, mostra permissões iniciadas por `demo:` derivadas da role e identifica explicitamente a origem como “Demonstração por papel”. Se a API devolver uma lista, inclusive `[]`, ela tem precedência. Esse fallback controla somente a experiência visual e nunca substitui autorização no backend.

## Integração de autenticação

O cliente usa os contratos reais do backend:

- `POST /auth/login`
- `POST /auth/refresh`
- `POST /auth/logout`
- `GET /auth/me`

| Método e rota | Requisição | Sucesso | Erros confirmados | Autenticação/papel | Contrato no backend |
| --- | --- | --- | --- | --- | --- |
| `POST /auth/login` | `{ email, password, tenant_cnpj? }` | `200` com access/refresh token e expiração | `401`, `422`, `429`, `503` | Pública; recebe os tokens | `app/presentation/http/auth.py` |
| `POST /auth/refresh` | `{ refresh_token }` | `200` com novo access token | `401`, `422`, `503` | Pública; envia refresh e recebe access | `app/presentation/http/auth.py` |
| `POST /auth/logout` | `{ refresh_token }` | `204`, idempotente | `422`, `503` | Pública; envia refresh | `app/presentation/http/auth.py` |
| `GET /auth/me` | Header `Authorization: Bearer` | `200` com usuário, role e tenant | `401`, `404`, `503` | Sessão autenticada; qualquer papel válido | `app/presentation/http/auth.py` |

O cliente cancela requisições após 10 segundos, valida respostas JSON e trata centralmente 401, 403, 422, 429, indisponibilidade e respostas inesperadas. O contrato foi confirmado na branch `merge` do `credly-server`, commit `9ffb54aa68f8568e61f53f7375f44dec62d22a70`.

Depois do login, o frontend consulta `/auth/me` e direciona o usuário pela `role` real: `colaborador`, `admin`, `financeiro` ou `super_admin`. Um CNPJ opcional pode ser informado quando o mesmo e-mail existir em mais de uma empresa.

### Sessão e segurança

- o `token-store.ts` mantém access e refresh tokens em memória e em `localStorage` (`credly:auth:tokens:v1`), quando esse storage está disponível;
- a sessão pode ser restaurada após recarregar a página, respeitando a validade dos tokens;
- logout e falha no refresh removem os tokens do storage e notificam o contexto;
- uma resposta 401 em rota autenticada inicia no máximo um refresh compartilhado;
- a requisição original é repetida apenas uma vez;
- falha no refresh limpa a sessão local;
- a limpeza dos tokens notifica o contexto React e retira imediatamente o usuário de rotas protegidas;
- logout limpa primeiro o estado local e solicita a revogação do refresh token;
- erros do servidor e de rede são convertidos em mensagens seguras para a interface.

O contexto global expõe `user`, `tenant`, `role`, `permissions`, `isAuthenticated`, `isLoading`, `login`, `logout`, `refreshSession`, `hasRole` e `hasPermission`. As rotas não renderizam conteúdo protegido enquanto uma sessão está sendo restaurada. O uso existente de `localStorage` não oferece a proteção contra leitura por JavaScript de um cookie `httpOnly`. Esta entrega não altera o mecanismo de autenticação.

No Web desta base, o checkbox “Manter-me conectado” não é enviado ao serviço e não controla a persistência; a mensagem de sessão limitada à aba está desatualizada. Essa divergência de interface permanece registrada para a frente de autenticação. Uma mudança para cookie `httpOnly`, `Secure` e `SameSite` exige contrato e configuração do backend.

## Sprint 3 — API real e modo de demonstração

Os contratos foram conferidos na referência `origin/merge` do `credly-server`, commit `2ba16fe`, sem modificar o repositório do backend.

S3-17 usa o cliente HTTP e a sessão existentes para consumir os contratos reais:

- `GET /policies`;
- `GET /policies/{policy_id}/rules`;
- `POST /policies/{policy_id}/rules`;
- `PATCH /policies/{policy_id}/rules/{rule_id}`;
- `DELETE /policies/{policy_id}/rules/{rule_id}`.

Os payloads usam somente os tipos publicados pelo backend, mantêm valores monetários como strings decimais e não enviam `tenant_id`. Versões históricas são apresentadas como somente leitura.

Os contratos HTTP de S3-03, S3-07, categorias, convites, progresso do onboarding e S3-15 ainda não existem no backend. Mesmo assim, todos os fluxos de frontend estão completos. A seleção ocorre somente na composição dos serviços:

O frontend usa exclusivamente os adaptadores HTTP configurados por `VITE_API_BASE_URL`; não há modo demo nem fallback para dados locais.


## Aplicativo Mobile

O app React Native/Expo está isolado em `mobile/` e usa o mesmo contrato HTTP do Web. O login reconhece os quatro papéis da API, mas o fluxo de viagens e despesas do aplicativo é exclusivo para colaboradores; os demais são orientados a usar o painel web. A sessão usa armazenamento seguro no aparelho e refresh com retry único.

```bash
cd /home/pedro/Documents/IDP/Producao-em-Computacao/credly-web/mobile
npm install
cp .env.example .env
npm run start
```

No Android Emulator, a URL padrão documentada é `http://10.0.2.2:8000`. No iOS Simulator use `http://127.0.0.1:8000`; em aparelho físico, use o IP LAN da máquina de desenvolvimento.

Quando “Manter-me conectado” está habilitado, access e refresh tokens ficam no Expo SecureStore, apoiado pelo Keychain no iOS e Keystore no Android. Quando desabilitado, os tokens permanecem somente em memória. Senhas nunca são persistidas.

Verificações Mobile:

```bash
npm run mobile:typecheck
npm run mobile:test
```

As histórias S4-11, S4-13 e S4-14 adicionam navegação, captura/compactação/envio da nota e registro de despesa com resultado da política. Consulte [o README do app](mobile/README.md) para o fluxo, comandos e dependências do backend ainda abertas.

## Recuperação de senha e SSO

As telas de recuperação, código e redefinição estão implementadas e acessíveis. Porém, a API atual não publica endpoints para essas operações. O frontend informa essa indisponibilidade de forma explícita e não simula sucesso em produção.

O botão SSO também permanece desabilitado porque OAuth Microsoft/Google ainda não existe no contrato do backend.

## Backend local

No repositório irmão `credly-server`, siga o README oficial. Com Docker Compose:

```bash
cd /home/pedro/Documents/IDP/Producao-em-Computacao/credly-server
docker compose up -d db redis
docker compose run --build --rm api uv run --no-sync alembic upgrade head
docker compose run --build --rm api uv run --no-sync python -m app.db.seed
docker compose up --build -d api
```

Configure `JWT_SECRET_KEY` localmente conforme o README do backend; nunca versione a chave. O seed oficial de desenvolvimento usa a senha local `123456`:

| Papel | E-mail local | Tenant | Rota esperada |
| --- | --- | --- | --- |
| Colaborador | `colaborador@empresaa.com` | Empresa A | `/app/colaborador` |
| Admin / Gestor | `admin@empresaa.com` | Empresa A | `/app/admin` |
| Financeiro | `financeiro@empresaa.com` | Empresa A | `/app/financeiro` |
| Colaborador | `colaborador@empresab.com` | Empresa B | `/app/colaborador` |
| Admin / Gestor | `admin@empresab.com` | Empresa B | `/app/admin` |
| Financeiro | `financeiro@empresab.com` | Empresa B | `/app/financeiro` |
| Super Admin | `admin@credly.com` | Plataforma global | `/app/super-admin` |

Essas contas são somente para o banco local populado pelo seed oficial. Não há conta `gestor` separada nem dois admins com permissões individuais diferentes porque o backend ainda não suporta esse modelo.

## Identidade e responsividade

O logo oficial foi obtido do componente de marca do arquivo Figma e está em `src/assets/credly-wordmark.png`. A landing e autenticação foram construídas para 320, 375, 768, 1024 e 1440 px, com navegação por teclado, foco visível, mensagens anunciáveis e suporte a `prefers-reduced-motion`.

## Qualidade

```bash
npm run lint
npm run typecheck
npm test -- --run
npm run build
```

Os testes cobrem interface, validação, recuperação sem contexto, navegação, os quatro papéis, tenants, proteção por papel e permissão, tratamento de 403, precedência das permissões da API, login HTTP, Bearer token, refresh/retry único, refresh concorrente, falha de rede, armazenamento seguro Mobile, limpeza de sessão e logout.

O bundle Android pode ser verificado com `npx expo export --platform android --output-dir dist` dentro de `mobile/`. A auditoria npm do app Mobile pode reportar avisos moderados transitivos do Expo; não aplique o downgrade automático para Expo 46 sugerido pelo npm em um projeto Expo 57.

## Limitações conhecidas

- O backend ainda não configura CORS; use o proxy `/api` ou um reverse proxy no mesmo domínio.
- Recuperação de senha e SSO não possuem endpoints.
- Registro não possui endpoint nem tela no Figma fornecido.
- O backend ainda não fornece permissões granulares nem endpoints dos módulos internos; os cards autenticados são demonstrações sem ações mutáveis.
- A API não possui uma rota com tenant na URL. O isolamento depende do `tenant_id` da sessão e precisa ser aplicado por todas as queries do backend.
- O nome da empresa operadora da plataforma não foi confirmado nos materiais; o frontend usa somente “Credly”.
- O Web persiste tokens em `localStorage`; o checkbox de persistência ainda não controla esse comportamento. Ver seção de sessão.

## Dashboard do Super Admin — S6-16

A [documentação do dashboard](docs/s6-16-super-admin.md) descreve a rota, o contrato da API e as verificações. Use o endpoint da Onda 2 do servidor para obter os agregados globais.

Relatório atualizado da Onda 2: [docs/pignata/onda-2-relatorio.md](docs/pignata/onda-2-relatorio.md).

---

## Consolidação e Entregas das Sprints 5 e 6 (`Prototipo_Final`)

A branch `Prototipo_Final` reúne e unifica todas as entregas das Sprints 4, 5 e 6 do frontend `credly-web` em um release integrado, tipado e com alta resiliência.

### 1. Entregas da Sprint 5
- **Painel de Aprovação de Viagens (S5-09):** Rota `/app/admin/aprovacoes` permitindo aos Gestores e equipe Financeira:
  - Listar viagens submetidas aguardando prestação de contas;
  - Filtrar por status, colaborador ou destino;
  - Inspecionar cada despesa individualmente com status de conformidade da política e comprovantes anexos;
  - Aprovar solicitações com 1 clique ou reprovar informando justificativa obrigatória.

### 2. Entregas da Sprint 6
- **Dashboard do Gestor Financeiro (S6-06):** Rota `/app/admin/dashboard` exibindo os principais indicadores de gestão do tenant:
  - Distribuição gráfica de gastos por categoria (Hospedagem, Alimentação, Transporte, etc.);
  - Evolução histórica de despesas mês a mês;
  - Volume de viagens aguardando aprovação e tempo médio decorrido até a aprovação;
  - Isolamento estrito de dados multi-tenant baseado no token JWT da sessão ativa.
- **Módulo Preditivo de Gastos com IA/WMA (S6-13):** Projeção inteligente de despesas futuras para os próximos meses calculada por Média Móvel Ponderada (WMA), auxiliando no planejamento orçamentário.
- **Dashboard do Super Admin (S6-16):** Rota `/app/super-admin/dashboard` exibindo agregados globais e saúde dos tenants.
- **Acessibilidade WCAG 2.1 AA (S6-14):** Conformidade completa de acessibilidade com navegação por teclado, rótulos e contraste nos painéis e formulários.
- **Homologação e Confiabilidade (S6-07):** Suíte de testes unitários e de integração validada (`npm test`), além de tipagem estrita com TypeScript (`npm run typecheck` e `npm run build` passando com zero erros).

### 3. Resiliência e Modo Demonstração Offline (Zero `ECONNREFUSED`)
Para permitir testes manuais e demonstrações fluidas mesmo quando o backend `credly-server` estiver temporariamente desligado, todos os serviços do frontend contam com fallbacks interativos em memória:
- **Empresa (`/app/admin/empresa`):** Visualização e edição cadastral (razão social, CNPJ, domínio) sem quebras.
- **Políticas de Reembolso (`/app/admin/policies`):** Exibição de regras de teto e comprovantes com possibilidade de criar/editar novas regras.
- **Simulador de Políticas (`/app/admin/policies/simulador`):** Teste em tempo real de despesas hipotéticas avaliando regras corporativas (conforme, alerta ou violação).
- **Onboarding (`/app/admin/onboarding`):** Assistente guiado em 4 etapas com salvamento de progresso e persistência de dados.
- **Aprovações (`/app/admin/aprovacoes`):** Carga de viagens demo realistas (Joinville, Curitiba, Ribeirão Preto) com suporte a ações interativas de aprovação e reprovação.

---

## Como Rodar o Frontend na Branch `Prototipo_Final`

### No Linux / WSL (Ambiente Oficial do Node)
```bash
cd /mnt/c/Users/Luk/Documents/Credly/credly-web

# Instalar dependências (caso necessário)
npm install

# Iniciar o servidor de desenvolvimento Vite
npm run dev
```

### No Windows PowerShell (Chamando o Node via WSL)
```powershell
wsl -e bash -c "cd /mnt/c/Users/Luk/Documents/Credly/credly-web && npm run dev"
```

Acesse no navegador: **`http://localhost:5173`**.
