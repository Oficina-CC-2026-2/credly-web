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
