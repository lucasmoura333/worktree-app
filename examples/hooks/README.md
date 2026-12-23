# Hooks de agentes

O painel mostra, em cada worktree, se o Claude Code, o Codex, o agy ou o opencode
estão **trabalhando**, **esperando você** ou **concluídos**. Cada agente avisa o
worktree-app por um hook que roda o próprio binário:

```sh
wt-street-linux hook --agent claude|codex|opencode|agy   # lê o JSON do evento no stdin
```

O subcomando não imprime nada, exceto a resposta JSON que o agy exige dos hooks
dele, sempre sai com 0 e grava só
`{agent, session, cwd, state, since, ts, pid}` em
`<stateDir>/agents` (padrão `~/.local/state/worktree-app/agents`, com arquivos 0600).
Prompt, transcript e saída de ferramenta não são gravados.

O hook precisa gravar na mesma pasta que o painel lê. Ele escolhe nesta ordem:

1. `$WT_STATE_DIR`, se definida no ambiente do agente;
2. o `stateDir` do config passado em `--config /caminho/absoluto/config.json`;
3. o `stateDir` do `config.json` ao lado do executável;
4. o padrão (`$XDG_STATE_HOME/worktree-app` ou `~/.local/state/worktree-app`).

Se o seu config define `stateDir` e o binário do hook é uma cópia em outra pasta (como
`~/.local/bin`), acrescente `--config` aos comandos dos exemplos. No plugin do opencode,
que não aceita argumentos, defina `WT_STATE_DIR` com essa mesma pasta. No painel, o
`stateDir` do config vem antes de `WT_STATE_DIR`: se usar os dois, aponte para o mesmo lugar.

Cada um instala nos seus agentes. Os comandos abaixo supõem o binário em
`~/.local/bin/wt-street-linux`.

| arquivo | onde vai |
|---|---|
| `claude-settings.json` | mesclar em `~/.claude/settings.json` (chave `hooks`) |
| `codex-hooks.json` | mesclar em `~/.codex/hooks.json` e aprovar em `/hooks` no Codex |
| `worktree-status.js` | copiar para `~/.config/opencode/plugins/` |
| `agy-hooks.json` | copiar para `~/.gemini/config/hooks.json` (global) ou `.agents/hooks.json` no repo |

Mesclar sem perder os hooks que você já tem (faça backup antes):

```sh
jq -s '.[0] * {hooks: (reduce (.[1].hooks | to_entries[]) as $e (.[0].hooks // {};
  .[$e.key] = ((.[$e.key] // []) + $e.value)))}' \
  ~/.claude/settings.json examples/hooks/claude-settings.json > /tmp/settings.json \
  && mv /tmp/settings.json ~/.claude/settings.json
```

Sem hook, o painel ainda acha os processos dos agentes em `/proc` (Linux/WSL) e
mostra "ativo (sem hook)", sem saber se está esperando você.

| evento | Claude | Codex | opencode | agy |
|---|---|---|---|---|
| trabalhando | UserPromptSubmit, PostToolUse | UserPromptSubmit, PostToolUse | `session.status` busy | PreInvocation, PostToolUse |
| esperando você | Notification (permissão/pergunta) | PermissionRequest | `permission.asked`, `question.asked` | SessionStart (até o primeiro prompt); pedido de permissão **não** é visível |
| concluído | Stop, Notification `idle_prompt` | Stop | `session.idle` | Stop |
| encerrado | SessionEnd | SessionEnd | `session.deleted` | processo morre (detectado em `/proc`) |

O agy não tem evento de permissão: o `PreToolUse` dispara antes da ferramenta e o
hook só grava "trabalhando". Por isso o exemplo **não** instala `PreToolUse` — um
hook ali precisaria responder `allow`/`ask`/`deny` e mudaria as permissões do CLI.
Sem nenhum hook, o painel ainda acha o processo do agy em `/proc` e mostra
"ativo (sem hook)".
