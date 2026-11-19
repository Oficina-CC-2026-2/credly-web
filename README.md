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
| `/app/admin/dashboard` | Dashboard gerencial com métricas de viagens, aprovação, gastos e previsão WMA |
| `/app/admin/aprovacoes` | Painel e Kanban de aprovação de viagens com detalhe de despesas, OCR e decisão |
| `/app/admin/aprovacoes/:tripId` | Detalhe da viagem para aprovação, despesas, comprovantes, OCR e decisão |
| `/app/admin/empresa` | Consulta e edição dos dados cadastrais da empresa |
| `/app/admin/policies` | Gestão das regras das políticas de reembolso do tenant |
| `/app/admin/policies/simulador` | Simulação em tempo real de conformidade de políticas sem registrar despesa |
| `/app/admin/onboarding` | Fluxo corporativo em quatro etapas com progresso recuperável |
| `/app/financeiro` | Área protegida do Financeiro do tenant |
| `/app/super-admin` | Área global protegida do Super Admin |
| `/app/super-admin/tenants` | Gestão, busca, suspensão e reativação de tenants |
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

- o `token-store.ts` mantém o access token só em memória e persiste apenas o refresh token em `localStorage` (`credly:auth:refresh:v1`), quando esse storage está disponível; o item antigo `credly:auth:tokens:v1` é apagado;
- após recarregar a página a sessão é restaurada: o `ApiClient` renova o access token com o refresh token persistido antes da primeira chamada autenticada (`POST /auth/refresh`), e o `AuthProvider` carrega o usuário em `/auth/me`;
- a sessão de demonstração (`VITE_DEMO_MODE=true`) nunca é persistida;
- logout e falha no refresh removem o refresh token do storage e notificam o contexto;
- uma resposta 401 em rota autenticada inicia no máximo um refresh compartilhado;
- a requisição original é repetida apenas uma vez;
- falha no refresh limpa a sessão local;
- a limpeza dos tokens notifica o contexto React e retira imediatamente o usuário de rotas protegidas;
- logout limpa primeiro o estado local e solicita a revogação do refresh token;
- erros do servidor e de rede são convertidos em mensagens seguras para a interface.

O contexto global expõe `user`, `tenant`, `role`, `permissions`, `isAuthenticated`, `isLoading`, `login`, `logout`, `refreshSession`, `hasRole` e `hasPermission`. As rotas não renderizam conteúdo protegido enquanto uma sessão está sendo restaurada. O uso de `localStorage` para o refresh token não oferece a proteção contra leitura por JavaScript de um cookie `httpOnly`.

No Web desta base, o checkbox “Manter-me conectado” não é enviado ao serviço e não controla a persistência (o refresh token sempre é persistido); a mensagem de sessão limitada à aba está desatualizada. Essa divergência de interface permanece registrada para a frente de autenticação. Uma mudança para cookie `httpOnly`, `Secure` e `SameSite` exige contrato e configuração do backend.

## Integração com a API e Regras Corporativas

A aplicação consome a API REST oficial do `credly-server` para a gestão corporativa de despesas e regras de conformidade:

- `GET /policies`: Listagem de políticas ativas do tenant;
- `GET /policies/{policy_id}/rules`: Regras aplicáveis por categoria e teto;
- `POST /policies/{policy_id}/rules`: Cadastro de nova regra de teto ou comprovante obrigatório;
- `PATCH /policies/{policy_id}/rules/{rule_id}`: Atualização de parâmetros da regra;
- `DELETE /policies/{policy_id}/rules/{rule_id}`: Desativação/remoção de regra.

Os payloads mantêm tipagem estrita TypeScript sincronizada com os schemas do backend, com valores monetários em formato decimal e tenant inferido pelo token de autenticação JWT. Versões históricas são apresentadas como somente leitura para conformidade de auditoria.

O frontend consome diretamente os adaptadores HTTP configurados por `VITE_API_BASE_URL`. Os erros da API chegam às telas (estado de erro com nova tentativa); dados de demonstração só aparecem com `VITE_DEMO_MODE=true` (veja "Modo demonstração").


## Aplicativo Mobile

O app React Native/Expo está isolado em `mobile/` e usa o mesmo contrato HTTP do Web. O login reconhece os quatro papéis da API, mas o fluxo de viagens e despesas do aplicativo é exclusivo para colaboradores; os demais são orientados a usar o painel web. A sessão usa armazenamento seguro no aparelho e refresh com retry único. O app mobile não tem modo demonstração: nenhum serviço devolve dados fictícios e os erros da API aparecem nas telas.

```bash
cd mobile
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

O aplicativo mobile contempla navegação nativa, captura com câmera, compactação de fotos de notas, upload direto e registro de despesas integrado com avaliação instantânea de políticas corporativas. Consulte [o README do app](mobile/README.md) para detalhes da arquitetura mobile.

## Recuperação de senha e SSO

As telas de recuperação, código e redefinição estão implementadas e acessíveis. Porém, a API atual não publica endpoints para essas operações. O frontend informa essa indisponibilidade de forma explícita e não simula sucesso em produção.

O botão SSO também permanece desabilitado porque OAuth Microsoft/Google ainda não existe no contrato do backend.

## Backend local

No repositório irmão `credly-server`, siga o README oficial. Com Docker Compose:

```bash
cd ../credly-server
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

## Considerações Técnicas de Operação

- **Comunicação Segura:** Em ambiente de desenvolvimento local, o Vite atua como proxy reverso para `/api`, roteando as requisições ao backend sem bloqueios de CORS. Em produção, recomenda-se reverse proxy ou configuração de CORS em `CORS_ORIGINS`.
- **Isolamento Multi-tenant:** A aplicação adota isolamento de dados rigoroso, onde todas as requisições autenticadas transportam o token JWT da sessão, sendo o contexto do tenant validado e isolado em nível de banco de dados.
- **Sessão do Usuário:** Tokens de acesso e refresh são armazenados de forma segura, com renovação automática transparente via refresh token.

## Dashboard do Super Admin

A [documentação técnica do dashboard do super admin](docs/s6-16-super-admin.md) descreve a rota `/app/super-admin/dashboard`, o contrato da API (`GET /super-admin/dashboard/metrics`) e as verificações de governança global entre múltiplos tenants.

---

## Módulos do Sistema e Funcionalidades do Produto

A versão consolidada em `Prototipo_Final` reúne todos os módulos do frontend `credly-web` em uma arquitetura moderna, tipada e com alta resiliência.

### 1. Painel de Aprovações e Gestão de Viagens
Rota `/app/admin/aprovacoes` e `/app/admin/aprovacoes/:tripId`:
- **Kanban Interativo de Viagens:** Visualização clara das viagens em diferentes etapas do fluxo de prestação de contas;
- **Quadro em quatro colunas:** Aguardando, Em análise, Aprovado e Rejeitado; ao abrir uma viagem aguardando, o detalhe mostra as despesas e leva à revisão completa (`/app/admin/aprovacoes/:tripId`);
- **Auditoria Detalhada de Despesas:** Inspeção detalhada de cada despesa da viagem com status de conformidade de políticas e visualização de comprovantes fiscais (com extração inteligente de OCR);
- **Decisão com 1 Clique:** Aprovação ágil de solicitações conformes ou reprovação estruturada com justificativa obrigatória registrada para auditoria.

### 2. Dashboard Executivo e Inteligência de Gastos
Rota `/app/admin/dashboard` (Financeiro: `/app/financeiro/dashboard`; `/app/admin/dashboard/indicadores` redireciona para a mesma tela). Uma única tela consome `GET /analytics/dashboard` e `POST /analytics/forecasts/recalculate`: por padrão, a janela móvel de 6 meses com previsão de 3; com "Do mês" e "Até o mês", os indicadores de um período fechado (sem previsão). Só o Admin vê os atalhos para revisar as viagens da fila.
- **Indicadores Gerenciais (KPIs):** Total gasto no período, solicitações pendentes com o valor na fila, tempo médio decorrido até a aprovação (e por mês, num período fechado) e a fila das viagens mais antigas;
- **Distribuição por Categorias:** Gráficos visuais discriminando despesas de Hospedagem, Alimentação, Transporte e Outros;
- **Evolução Histórica de Gastos:** Análise comparativa mensal para acompanhamento de tendências;
- **Módulo Preditivo de Gastos (WMA):** Projeção inteligente de despesas para os meses subsequentes calculada por Média Móvel Ponderada (*Weighted Moving Average*), apoiando o planejamento orçamentário;
- **Isolamento Multi-tenant Estrito:** Garantia de segregação total dos dados corporativos por empresa.

### 3. Painel Global de Super Admin
Rota `/app/super-admin/dashboard` e `/app/super-admin/tenants`:
- Visão executiva consolidada de todos os tenants corporativos ativos na plataforma;
- Monitoramento de volume total de usuários, viagens e despesas transacionadas no ecossistema;
- Gestão de ciclo de vida das empresas (ativação, suspensão e reativação de tenants).

### 4. Acessibilidade e Experiência do Usuário (WCAG 2.1 AA)
- Conformidade completa de acessibilidade com suporte integral a navegação por teclado, foco visível, contraste de cores e anotações ARIA em todos os fluxos críticos.

### 5. Modo demonstração (`VITE_DEMO_MODE`)
Por padrão o frontend usa somente a API real: quando uma chamada falha, a tela mostra o erro (e, onde há, o botão para tentar novamente), e o login com a API fora do ar falha. Para demonstrações sem o backend `credly-server`, defina `VITE_DEMO_MODE=true` (por exemplo em `.env.local`) e reinicie o servidor de desenvolvimento. Com a flag ligada, o login com a API indisponível cria uma sessão fictícia (nunca persistida) e os serviços abaixo devolvem dados de demonstração em memória quando a API falha:
- **Empresa (`/app/admin/empresa`):** Visualização e edição cadastral (razão social, CNPJ, domínio) sem quebras;
- **Políticas de Reembolso (`/app/admin/policies`):** Exibição de regras de teto e comprovantes com possibilidade de criar/editar novas regras;
- **Simulador de Políticas (`/app/admin/policies/simulador`):** Teste em tempo real de despesas hipotéticas avaliando regras corporativas (conforme, alerta ou violação);
- **Onboarding (`/app/admin/onboarding`):** Assistente guiado em 4 etapas com salvamento de progresso e persistência de dados;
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
