# BRSUPER Snapshot

Serviço independente para receber snapshots capturados pelo userscript e armazená-los no Supabase.

## Arquitetura

1. O userscript captura HTML e manifesto no navegador.
2. A Vercel autentica a ingestão e cria um registro `pending`.
3. A API gera URLs temporárias de upload para o bucket privado `snapshots`.
4. O userscript envia os arquivos diretamente ao Supabase Storage.
5. O userscript chama o endpoint de conclusão e o registro passa para `ready`.

Os arquivos não atravessam o corpo da Function da Vercel. Isso evita transformar HTML/Base64 grande em uma única requisição para a Function.

## Endpoints

### `GET /api/health`

Verifica a disponibilidade da API e informa apenas se as variáveis necessárias estão configuradas.

### `POST /api/snapshots/init`

Header:

```
Authorization: Bearer <SNAPSHOT_INGEST_TOKEN>
Content-Type: application/json
```

Body:

```json
{
  "name": "ixc_busca_cliente",
  "sourceUrl": "https://sistema.exemplo.com/clientes",
  "capturedAt": "2026-12-13T12:00:00.000Z",
  "extractorVersion": "1.0.0",
  "htmlBytes": 245000,
  "manifestBytes": 12000
}
```

Retorna `snapshotId` e URLs temporárias para upload do HTML e, se informado, do manifesto.

### `POST /api/snapshots/complete`

Header de autorização igual ao endpoint de inicialização.

Body:

```json
{
  "snapshotId": "UUID retornado pelo init",
  "htmlUploaded": true,
  "manifestUploaded": true
}
```

O cliente só deve marcar cada arquivo como enviado depois de receber uma resposta HTTP 2xx do Storage.

## Variáveis de ambiente da Vercel

Configure em Production, Preview e Development:

- `SUPABASE_URL`: URL do projeto Supabase.
- `SUPABASE_SECRET_KEY`: chave secreta nova do Supabase. Alternativamente, `SUPABASE_SERVICE_ROLE_KEY` para compatibilidade.
- `SNAPSHOT_INGEST_TOKEN`: token aleatório privado usado pelo userscript para autenticar a ingestão.

Nunca coloque a chave secreta do Supabase no userscript, no GitHub ou em variáveis `NEXT_PUBLIC_*`.

## Banco de dados e Storage

Aplique a migration em `supabase/migrations` ao projeto Supabase. A API cria o bucket privado `snapshots` na primeira inicialização de upload, com limite de 25 MiB e tipos HTML/JSON.

A tabela `public.snapshots` tem RLS habilitado e não concede acesso a `anon` nem `authenticated`. Somente o servidor Vercel usa a chave secreta.

## Limites iniciais

- HTML: até 25 MiB.
- Manifesto: até 25 MiB.
- URLs assinadas são temporárias.
- O endpoint `complete` confia no cliente autenticado para informar que os uploads terminaram; a próxima iteração pode validar a existência e o tamanho dos objetos no Storage antes de marcar como `ready`.
