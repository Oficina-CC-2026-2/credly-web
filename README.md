# Credly Web e Mobile

Frontend React/Vite e aplicativo Expo/React Native do Credly. A entrega da Sprint 4 está em `mobile/`: S4-11, S4-13 e S4-14. Consulte o [guia Mobile](mobile/README.md) e o [relatório de implementação](docs/sprint-4-s4-11-13-14.md).

## Origem e escopo desta branch

A `main` consultada em 20/10/2026 (`905174a`) tem árvore vazia. Para permitir um PR direto para ela, esta branch inclui a base Web de autenticação existente em `feat/frontend-landing-api-integration` (`269065a`) e o Mobile do PR #5 (`83ee327`), com as correções da Sprint 4.

Os módulos Web da Sprint 3, as telas S4-12/S4-15 de `merge-Sprint-4` e a implementação alternativa S4-17 não foram importados. A paginação foi reconciliada pontualmente. Nenhuma dessas branches foi modificada. Ao integrar os outros PRs, preserve seus módulos e reconcilie os arquivos compartilhados; este PR não substitui a revisão dessas entregas.

## Executar o Web

Use Node 22.12+ e npm 10+.

```bash
npm ci
cp .env.example .env.local
npm run dev
```

O Vite publica a interface em `http://localhost:5173`. O proxy `/api` aponta para `http://127.0.0.1:8000`, removendo o prefixo. A equipe de backend deve disponibilizar a API; este repositório não configura banco ou infraestrutura do servidor. Configure `VITE_API_BASE_URL` somente quando houver um endpoint autorizado e compatível (CORS ou proxy no mesmo domínio).

A base Web contém landing page, login por perfil, proteção de rotas e telas de recuperação. Recuperação e SSO dependem de contratos do backend; não simulam sucesso.

## Sessão: comportamento desta branch

- **Web:** access/refresh tokens ficam somente em memória, em `src/features/auth/services/token-store.ts`. Recarregar ou fechar a página encerra a sessão local. Não há gravação em `localStorage` ou `sessionStorage` nesta base. A opção de persistência explica essa limitação.
- **Mobile nativo:** com “Manter-me conectado” ativado (padrão), tokens ficam no Expo SecureStore, com Keychain/Keystore. Desativado, ficam só em memória. Senhas não são persistidas.
- Ambos usam `/auth/login`, `/auth/me`, `/auth/refresh` e `/auth/logout`. A API é responsável pela autorização definitiva.

A auditoria anterior encontrou `localStorage` na branch `codex/sprint-4-pignata-mobile`/PR #5. Essa alteração Web não pertence à base mínima importada aqui. Não foi feita uma migração de armazenamento: este README descreve o código efetivamente entregue nesta branch. Não aplique esta descrição a outras branches sem conferir seu `token-store.ts`.

## Executar o Mobile

```bash
cd mobile
npm ci
cp .env.example .env
npm start
```

Configure `EXPO_PUBLIC_API_BASE_URL` com endereço alcançável pelo celular. O app nativo é exclusivo para `colaborador`; outros perfis recebem orientação para usar o painel Web. O alvo validado automaticamente é Android; execução em aparelhos e iOS continua no checklist manual.

## Verificações

Na raiz:

```bash
npm run lint
npm run typecheck
npm test -- --run
npm run build
```

Em `mobile/`:

```bash
npm ci
npm --prefix tools/openapi ci --ignore-scripts
npm run api:generate
npm run api:check
npm run lint
npm run typecheck
npm test -- --watch=false
npm run export:android
```

O CI verifica Web e Mobile e confere se os tipos gerados correspondem ao snapshot OpenAPI versionado. Exportar o bundle Android não gera APK/AAB nem comprova câmera ou armazenamento em aparelho físico.
