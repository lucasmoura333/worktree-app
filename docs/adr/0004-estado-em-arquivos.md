# ADR 0004: estado em arquivos (`StateDir`) em vez de banco

> **Status:** aceito. **Origem:** reconstruído do código e do README em 2026-12-12 (revisão #31). As alternativas abaixo são as que a revisão avaliou; o repositório não guarda o registro da escolha original. Se o autor lembrar de outro motivo, corrija aqui.

## Contexto
O app precisa lembrar de poucas coisas: um histórico de operações, registros de agentes, snapshots e uma trava. O resto da verdade já vive no git e no Vault.

## Decisão
Arquivos simples em `StateDir`: `ops.jsonl` (uma linha por operação, com rotação), `agents/` (um registro pequeno por sessão), `snapshots/` (patch, tar e hashes) e `op.lock`. Pastas `0700`, arquivos `0600`.

## Por quê
- O que é derivável do git não é guardado; assim não há cópia que fique velha.
- Arquivos pequenos se inspecionam e se apagam à mão, e o snapshot é, por natureza, um arquivo restaurável.
- A trava entre instâncias precisa funcionar por arquivo de qualquer forma (`flock`/`CreateFile`), e o SO a solta se o processo morrer.
- Sem banco, não há motor embutido nem migração (ADR 0001).

## Alternativas descartadas
- **SQLite**: exigiria cgo ou uma dependência, e as consultas são simples demais para compensar.
- **Estado só em memória**: perderia o histórico e os registros dos hooks, que são escritos por outro processo (o próprio binário, no subcomando `hook`).

## Consequências
- Sem transação entre arquivos: a integridade do snapshot vem de SHA-256 e de restauração com rollback (`snapshot.go`).
- Escritas concorrentes dependem da trava de operação (um de cada vez) e de `O_EXCL`/anexação nos pontos que importam.
- No Windows os modos `0700`/`0600` não se aplicam (ver `docs/portabilidade.md`).
