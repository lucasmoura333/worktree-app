# Arquitetura

O worktree-app é um binário Go único, sem dependências além da biblioteca padrão
(`go.mod` não tem `require`). Ele serve uma página estática embutida (`go:embed web`) e
uma API JSON em `127.0.0.1`, e faz todo o trabalho real chamando o `git` instalado.

Todo o código está em um único pacote (`package main`). As fronteiras abaixo são de
arquivo e de convenção, não de pacote; a seção "Fronteiras fracas" diz onde isso pesa.

## Camadas

```
navegador (web/)  ──HTTP──▶  server.go  ──▶  operações (create, remove, setup, snapshot…)
                              guard, rotas        │
                              trava, stream       ├──▶ gitx.go / fsutil.go   (git e disco)
                                                  ├──▶ vault*.go, links.go    (notas Obsidian)
                                                  └──▶ oplog.go, snapshot.go  (registro em StateDir)
agentes ──hook──▶ hook.go ──▶ StateDir/agents ──▶ agents.go ◀── /proc
```

| Camada | Arquivos | Responsabilidade |
|---|---|---|
| Borda HTTP | `server.go`, `docs.go`, `graph.go`, `diag.go`, `diff.go` | Rotas, `guard` (Host e `X-WT`), cabeçalhos, leitura do corpo (`decodeJSON`, limite de 1 MiB, campos desconhecidos recusados) |
| Operações | `create.go`, `remove.go`, `setup.go`, `snapshot.go`, `terminal.go` | A regra de cada ação: validar, planejar, executar, desfazer |
| Leitura de estado | `scan.go`, `agents.go`, `usage.go`, `ignored.go` | Montar o que a tela mostra; não alteram nada |
| Acesso ao sistema | `gitx.go`, `fsutil.go`, `lock_*.go`, `run_*.go`, `procattr_*.go` | Chamar `git`, tocar o disco, travar, diferenças entre sistemas |
| Notas | `vault.go`, `vault_views.go`, `links.go`, `workspace.go` | Escrever e ler notas no Vault; gerar o `.code-workspace` |
| Configuração | `config.go`, `ports.go` | Carregar e validar a configuração; escolher portas |

## Fluxo de uma operação

Uma operação que muda estado (`/api/create`, `/api/remove`, `/api/setup`, `/api/snapshot`,
`/api/prune`, `/api/fetch`) passa por `server.stream` (`server.go`), nesta ordem:

1. **HTTP.** `guard` recusa `Host` fora da lista e qualquer não-GET sem `X-WT: 1`.
2. **Trava.** `tryOp` pega o mutex do processo e a trava `StateDir/op.lock` (`flock` no Unix,
   `CreateFile` exclusivo no Windows). Se alguém já opera, responde `409`.
3. **Leitura antes.** `scanState` fotografa o estado e `syncVault` grava o Vault.
   Se o Vault falhar, a remoção é cancelada: o último SHA não pode se perder.
4. **Validação e execução.** `decodeJSON` lê o pedido; a função da operação valida
   (`validFeature`, `validRef`, `within`), planeja e roda o `git`. O contexto é
   `context.WithoutCancel`: a operação termina mesmo se a aba fechar, para não deixar
   worktree pela metade.
5. **Leitura depois.** Invalida o cache de worktrees, `scanState` de novo e `syncVault`.
6. **Registro.** `recordOp` grava uma linha em `StateDir/ops.jsonl` (pedido, duração, log,
   erro) e `streamLog.done` fecha o fluxo NDJSON. Cada evento sai ao vivo para a tela.

As rotas de leitura (`GET`) não esperam pela trava. `handleState` usa `tryOp` só para saber se
há operação em andamento e, se houver, devolve o estado sem gravar o Vault.

## Onde fica o estado

- **Git**: a verdade sobre branches, worktrees e alterações. O app nunca guarda cópia.
- **`StateDir`**: `op.lock`, `ops.jsonl`, `agents/` (registros dos hooks) e `snapshots/`.
  Pastas `0700`, arquivos `0600`.
- **Vault** (opcional): notas Markdown por worktree, restritas a `vault.scope`.
- **`config.json`**: configuração do usuário. O app só lê.

## Decisões

Os ADRs ficam em [`docs/adr/`](adr/):

1. [Binário único com `go:embed` e sem dependências](adr/0001-binario-unico-sem-dependencias.md)
2. [Só `127.0.0.1`, sem autenticação](adr/0002-so-loopback-sem-autenticacao.md)
3. [Chamar o binário `git`](adr/0003-chamar-o-binario-git.md)
4. [Estado em arquivos](adr/0004-estado-em-arquivos.md)
5. [Agentes por hooks e por `/proc`](adr/0005-agentes-por-hooks-e-proc.md)

## Fronteiras fracas

Pontos onde a separação de responsabilidades não segura. Cada um vira issue própria.

1. **Um pacote só.** Nada impede `create.go` de usar um detalhe de `snapshot.go`. A
   fronteira existe só por disciplina e por revisão.
2. **`stream` conhece uma rota.** `server.go` trata `r.URL.Path == "/api/remove"` dentro do
   wrapper genérico de operações. A regra "remoção exige Vault saudável" pertence a
   `remove.go`.
3. **Onde mora `StateDir`.** `stateRoot` e `snapshotsRoot` estão em `snapshot.go`, mas
   `server.go` (trava), `oplog.go` e `diag.go` também dependem deles. A localização do
   estado é da configuração.
4. **Sistema operacional por `runtime.GOOS`.** `server.go` usa `GOOS == "linux"` como
   sinal de "estou no WSL" ao abrir o Explorer; no Linux nativo isso dá erro 500
   (ver `docs/portabilidade.md`). Detectar WSL de verdade, ou isolar em `run_*.go`.
5. **`server.go` acumula papéis**: rotas, `guard`, trava, fluxo NDJSON e orquestração da
   operação. Separar o orquestrador das rotas facilitaria testar a ordem das etapas.
