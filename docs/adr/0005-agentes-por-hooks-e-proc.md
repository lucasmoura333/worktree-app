# ADR 0005: descoberta de agentes por hooks e por `/proc`

> **Status:** aceito. **Origem:** reconstruído do código e do README em 2026-12-12 (revisão #31). As alternativas abaixo são as que a revisão avaliou; o repositório não guarda o registro da escolha original. Se o autor lembrar de outro motivo, corrija aqui.

## Contexto
O painel mostra quais agentes (Claude Code, Codex, agy, opencode) estão vivos em cada worktree e em que estado, e a remoção usa isso para recusar apagar uma pasta em uso.

## Decisão
Duas fontes, juntadas em `agents.go`:
1. **Hooks**: o agente chama o subcomando `hook` a cada evento; ele grava um registro mínimo em `StateDir/agents` (agente, sessão, pasta, estado, horários, pid). Não imprime nada (exceto o JSON que o agy exige), sempre sai com 0 e não grava prompt nem transcript.
2. **`/proc`**: varredura de processos de agente vivos e do cwd de cada um, para achar quem **não** tem hook instalado. A sessão é ligada à worktree pelo cwd.

## Por quê
- O hook dá o **estado** (trabalhando, esperando) que o processo sozinho não mostra, e a sessão a retomar.
- O `/proc` dá a **presença**, mesmo sem hook e mesmo se o hook falhou.
- Juntas, a remoção enxerga agente vivo sem depender de o usuário ter configurado tudo.

## Alternativas descartadas
- **Só hooks**: um agente sem hook, ou com hook quebrado, ficaria invisível e a remoção apagaria a pasta debaixo dele.
- **Só `/proc`**: não dá estado nem sessão, e não existe no Windows.
- **Ler transcripts para inferir estado**: guardaria conteúdo sensível; o consumo lê só campos numéricos (ver `usage.go`).

## Consequências
- No Windows não há `/proc`: só aparecem agentes com hook (ver `docs/portabilidade.md`).
- O comm do Linux corta em 15 caracteres e o Claude às vezes aparece como `node`; `agentComm` trata isso e é testado com `procRoot` simulado.
