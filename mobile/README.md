# Credly Mobile

Aplicativo Expo do colaborador. O fluxo de despesas usa as viagens, categorias,
políticas e URLs privadas fornecidas pelo `credly-server`; não possui dados
demonstrativos.

## Execução

```bash
npm install
cp .env.example .env
npm run start
```

Para Android Emulator, mantenha `EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:8000`.
Em aparelho físico, use o IP da máquina na rede local e configure o backend e o
MinIO conforme o README do servidor.

## Registro offline

- O formulário carrega viagens abertas e categorias ativas da API e mantém uma
  cópia local para uso sem conexão.
- Valor, categoria, data e URI privada da foto ficam no armazenamento interno
  com estado `aguardando_envio`.
- A foto é copiada para o diretório privado do aplicativo; não é registrada em
  logs nem enviada pela API.
- O NetInfo dispara a sincronização quando a internet retorna.
- Cada item mantém uma UUID estável usada no upload e no cadastro da despesa.
- A fila só remove o item após resposta de sucesso. A foto local é apagada após
  a sincronização.
- `conforme`, `alerta`, `violacao` e seus motivos aparecem somente após a API
  avaliar e persistir a despesa.

## Verificação

```bash
npm run typecheck
npm test -- --runInBand
```
