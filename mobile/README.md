# Credly Mobile

Aplicativo móvel oficial do **Credly** desenvolvido em React Native e Expo, projetado para oferecer uma experiência fluida e moderna aos colaboradores corporativos no lançamento de despesas, prestação de contas de viagens e auditoria de comprovantes fiscais.

---

## Recursos e Funcionalidades do Produto

- **Autenticação Segura:** Login corporativo com JWT, refresh token automático e armazenamento protegido no dispositivo via Expo SecureStore (utilizando Apple Keychain no iOS e Android Keystore no Android).
- **Gestão de Viagens:** Visualização e acompanhamento de viagens abertas e finalizadas, organizadas por período e destino.
- **Captura Inteligente de Comprovantes:**
  - Suporte à captura via câmera do aparelho ou importação da galeria de fotos;
  - Redimensionamento automático e compressão otimizada de imagens para upload rápido;
  - Upload direto para o Object Storage (MinIO/S3) utilizando URLs pré-assinadas geradas pela API.
- **Auditoria Fiscal com OCR e QR Code SEFAZ:**
  - Extração automatizada de dados de comprovantes fiscais (valor, data, estabelecimento e itens);
  - Leitura direta via QR Code de NFC-e nos portais da SEFAZ com fallback transparente para pipeline de OCR;
  - Acompanhamento em tempo real do processamento através de selos dinâmicos (`Processando`, `Validado`, `Revisar`, `Leitura falhou`).
- **Conferência e Correção Manual Lado a Lado:**
  - Tela comparativa exibindo os dados extraídos pelo OCR contra os dados informados pelo colaborador;
  - Ajuste simplificado com 1 toque para manter ou corrigir valores antes do encerramento da viagem.
- **Avaliação Instantânea de Políticas:**
  - Validação imediata de regras de teto, categoria e necessidade de comprovante após o registro de cada despesa, fornecendo feedback instantâneo ao colaborador.

---

## Como Executar Localmente

### Pré-requisitos
- Node.js 22+ e npm
- Expo Go instalado no smartphone (iOS ou Android) ou emulador Android Studio / simulador iOS
- `credly-server` em execução

### Passo a Passo

```bash
# Entrar no diretório mobile
cd mobile

# Instalar dependências
npm install

# Configurar variáveis de ambiente
cp .env.example .env

# Iniciar o servidor Expo
npm start
```

### Configuração de Rede
Edite o arquivo `.env` para apontar `EXPO_PUBLIC_API_BASE_URL` para o endereço alcançável pelo seu dispositivo:
- **No Emulador Android:** `http://10.0.2.2:8000`
- **No Simulador iOS:** `http://127.0.0.1:8000`
- **Em Aparelho Físico (via Wi-Fi):** Utilize o IP local da sua máquina de desenvolvimento (ex.: `http://192.168.1.100:8000`).

### Upload de notas e endereço do Object Storage

O app não envia a imagem para a API. `POST /uploads/receipts` devolve uma URL pré-assinada (`PUT`, expira em 5 min)
e o app grava o arquivo direto no MinIO/S3 com os `required_headers` (`Content-Type` e `Content-Length` do arquivo).
O host dessa URL vem do `CREDLY_OBJECT_STORAGE_ENDPOINT` do **credly-server** e entra na assinatura (cabeçalho
`host`): o app não pode trocá-lo, então o endpoint precisa ser alcançável pelo dispositivo. O mesmo vale para a
URL de leitura de `POST /uploads/receipts/read` (pré-visualização da nota).

O padrão do servidor (`http://localhost:9000`) só funciona no simulador iOS. Ajuste o `.env` do credly-server:

| Onde o app roda | `CREDLY_OBJECT_STORAGE_ENDPOINT` | Porta 9000 do MinIO |
| :--- | :--- | :--- |
| Simulador iOS | `http://localhost:9000` | `MINIO_HOST_IP=127.0.0.1` (padrão) |
| Emulador Android | `http://10.0.2.2:9000` | `MINIO_HOST_IP=127.0.0.1` (padrão; `10.0.2.2` é o loopback da máquina) |
| Aparelho físico (Wi-Fi) | `http://IP_LAN_DA_MAQUINA:9000` | `MINIO_HOST_IP=0.0.0.0` |
| Homologação/produção | `https://<dominio-do-storage>` | publicada pelo proxy reverso |

Depois de alterar o endpoint, recrie a API (`docker compose up -d api`) para que as novas URLs sejam assinadas
com o host certo. O bucket continua privado; só a URL temporária autoriza o upload. Builds standalone do Android
bloqueiam HTTP sem TLS: fora do desenvolvimento (Expo Go/dev client), use um endpoint HTTPS.

Sintoma de endpoint errado: o registro da despesa funciona, mas o envio da nota falha com "Não foi possível enviar
a nota. Confira a conexão e tente novamente." ou a pré-visualização não abre.

---

## Contrato da API

`openapi/credly-server.json` é o snapshot do `/openapi.json` do backend e `src/api/generated.ts` é o cliente de tipos
gerado dele; `src/api/contract.ts` liga esses tipos às rotas que os serviços chamam. Para atualizar:

```bash
npm --prefix tools/openapi ci                                        # uma vez
node scripts/openapi.mjs --source=http://127.0.0.1:8000/openapi.json # baixa o snapshot e atualiza a proveniência
npm run api:generate                                                 # regenera src/api/generated.ts
npm run api:check                                                    # falha se generated.ts divergir do snapshot
npm run typecheck                                                    # aponta serviços que divergem do novo contrato
```

---

## Selos de Acompanhamento de Comprovantes

| Selo | Significado |
| :--- | :--- |
| **Processando** | O comprovante está na fila de extração automatizada de OCR ou consulta SEFAZ. |
| **Validado** | Comprovante processado e dados conferidos com sucesso pelo sistema. |
| **Revisar** | Divergência identificada entre os dados extraídos e informados; requer conferência do colaborador. |
| **Leitura falhou** | Não foi possível extrair dados automaticamente do documento fiscal; os dados informados manualmente são mantidos. |

---

## Homologação e Distribuição

A geração de pacotes de homologação pode ser realizada configurando `APP_VARIANT=homolog`:
```bash
# Gerar pacote de teste
APP_VARIANT=homolog npx expo export --platform android --output-dir dist
```
Para mais detalhes sobre o pipeline de homologação e empacotamento, consulte a [Documentação de Homologação](../docs/homologacao-web.md).

---

## Verificação e Qualidade

O projeto conta com suíte automatizada de testes e checagem de tipos estrita:

```bash
# Validação de tipagem TypeScript
npm run typecheck

# Análise estática de código
npm run lint

# Execução da suíte de testes unitários e de componentes
npm test -- --watch=false
```
