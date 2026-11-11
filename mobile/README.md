# Credly Mobile — Sprint 4 (S4-11, S4-13 e S4-14)

O app Expo/React Native fica no repositório `credly-web`. Nesta etapa, o acesso mobile é exclusivo para o papel `colaborador`; Admin, Financeiro e Super Admin recebem uma orientação para usar o painel web.

## Rodar

```bash
cd mobile
npm ci
cp .env.example .env
npm start
```

Configure `EXPO_PUBLIC_API_BASE_URL` para um endereço alcançável pelo dispositivo. `10.0.2.2:8000` vale para Android Emulator; em aparelho físico use o IP da máquina na rede. O servidor e o MinIO precisam publicar endereços alcançáveis pelo celular para o upload por URL pré-assinada.

## Build de homologação (S6-07)

`APP_VARIANT=homolog` gera o app "Credly (Homolog)" (`com.credly.mobile.homolog`), instalável ao lado do app de produção, apontando para `EXPO_PUBLIC_API_BASE_URL=https://homolog.<dominio>/api`. O APK sai do workflow manual `.github/workflows/homolog.yml` (opção `apk`) como artefato do GitHub Actions. Passo a passo, build local e distribuição: [`docs/homologacao-web.md`](../docs/homologacao-web.md).

## Fluxo implementado

1. Login existente da S1-09, sessão restaurada pelo SecureStore, Bearer token e refresh único no 401.
2. Navegação entre viagens abertas, captura da nota, formulário de despesa e resultado. A lista de viagens é um seletor mínimo; a experiência completa de viagens pertence à S4-12/S4-15.
3. Câmera ou galeria; a permissão de câmera é explicada e, se negada, a galeria continua disponível.
4. Conversão para JPEG, redução a no máximo 2048 px e compressão até caber no limite de 10 MB.
5. `POST /uploads/receipts` gera nova URL pré-assinada a cada tentativa. O app faz `PUT` direto do arquivo ao Object Storage com progresso, sem enviar a imagem pela API. Falha preserva a foto para nova tentativa.
6. Categorias são consultadas em `GET /categories`. O formulário envia valor em BRL, data, categoria e a `object_key` (quando houver) em `POST /trips/{id}/expenses`. O resultado usa apenas `policy_status` e `policy_reasons` recebidos da API.

Não há categorias, viagens, políticas ou resultados simulados em produção. A foto pode ser omitida porque o backlog deixou a obrigatoriedade condicionada à regra; a tela avisa sobre essa possibilidade e mostra o motivo retornado pela API.

## Dependências do backend ainda abertas

- Na branch `merge` analisada, `GET /categories` está restrito a Admin. Colaboradores recebem 403. O formulário mostra o bloqueio, sem fallback local; o backend precisa permitir leitura das categorias do próprio tenant.
- `POST /uploads/receipts` existe na branch S4-03 do servidor, ainda não na branch principal consultada.
- `GET /trips` e `POST /trips/{id}/expenses` precisam ser integrados com autenticação, persistência e avaliação real no backend. As branches S4-02/S4-04 consultadas ainda contêm respostas mockadas em uma árvore `credly-server-main/`; não foram tratadas como API oficial pronta.
- Os tipos das novas rotas são provisórios até a S4-09 publicar o Swagger final. Não afirmar que foram gerados do OpenAPI antes dessa entrega.

## Verificar

```bash
npm run typecheck
npm run lint
npm test -- --watch=false
npx expo export --platform android --output-dir dist
```

O CI executa essas verificações quando arquivos de `mobile/` mudam. Câmera, permissões e upload direto precisam ainda de um teste em aparelho real com o backend integrado.
