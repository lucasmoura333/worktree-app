# Vídeo de demonstração

Projeto [Remotion](https://www.remotion.dev/) que gera o `docs/demo.gif` do README
a partir de capturas reais do painel rodando com o Vault de [`examples/`](../examples/README.md).

Requer Node 22, pnpm e ffmpeg (para o GIF).

```sh
cd video
pnpm install
pnpm studio      # edita e pré-visualiza no navegador
pnpm render      # out/demo.mp4 (1280x720, 30 fps)
pnpm gif         # ../docs/demo.gif (680 px, 8 fps)
```

Se o Remotion não achar um Chrome, passe `--browser-executable=/caminho/do/chrome`
no `render`.

## Regravar as telas

As imagens ficam em `public/` (2560x1440, viewport 1280x720 com escala 2). O
cenário é montado do zero numa pasta nova, só com repos de exemplo:

```sh
scripts/sandbox.sh /tmp/wt-video     # sobe o painel em 127.0.0.1:7795
```

Ele cria oito worktrees, um snapshot e três agentes de mentira (cópias do
`sleep` chamadas `claude` e `codex`, com o estado gravado pelo próprio hook).
Nunca grave a sessão de um agente de verdade: a tela inicial mostra conta e
organização. A última linha do script traz as variáveis da captura:

```sh
WT_URL=… WT_ROOT_REAL=… WT_STATE_REAL=… pnpm capture
```

O `capture.cjs` troca os caminhos reais por `~/projetos` (`WT_ROOT_LABEL` muda o
texto) e nunca abre terminal nem roda operação. Sem `CHROME_PATH`, ele usa o
Chromium do Playwright (`npx playwright-core install chromium`).

`docs/painel.png` e `web/og.png` saem da prévia:

```sh
worktree-app -demo -no-open &
WT_URL=http://127.0.0.1:7788/ pnpm capture --site
```

Cenas, legendas e enquadramento estão em `src/Demo.tsx` (`PARTS`).

## Terminal

Um tmux headless com um bash limpo na worktree de exemplo, capturado em ANSI e
convertido com [rich](https://github.com/Textualize/rich):

```sh
python3 scripts/terminal-frames.py <worktree> /tmp/term
node scripts/capture-terminal.cjs /tmp/term   # public/term/*.png + frames.txt
```

Os tempos de `frames.txt` entram em `TERM_HOLDS` no `src/Demo.tsx`.
