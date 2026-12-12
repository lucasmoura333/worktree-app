# ADR 0003: chamar o binário `git` em vez de uma biblioteca

> **Status:** aceito. **Origem:** reconstruído do código e do README em 2026-12-12 (revisão #31). As alternativas abaixo são as que a revisão avaliou; o repositório não guarda o registro da escolha original. Se o autor lembrar de outro motivo, corrija aqui.

## Contexto
O app cria e remove worktrees, lê status, branches e diffs, e precisa agir como o `git` do usuário: mesma configuração, ganchos e credenciais.

## Decisão
Toda operação de git é um `exec` do `git` instalado (`gitx.go`), com `GIT_TERMINAL_PROMPT=0`. Leituras de estado usam saída estável para máquina (`--porcelain`, `-z`). O diff roda com `GIT_OPTIONAL_LOCKS=0` para não criar `index.lock`.

## Por quê
- `git worktree` é o recurso central, e o `git` instalado é a implementação de referência dele.
- O comportamento fica igual ao que o usuário vê no terminal, incluindo `.gitignore`, configuração e `worktree lock`.
- Menos código para manter e nenhuma dependência (ADR 0001).

## Alternativas descartadas
- **go-git**: seria uma dependência (ADR 0001) e reimplementa o git; o risco é divergir do git real em casos de borda (`worktree`, hooks, configuração). Não medimos a cobertura de `worktree` do go-git; verificar antes de reabrir esta decisão.
- **libgit2 (cgo)**: quebra o binário único e a compilação cruzada.

## Consequências
- **Dependência do idioma e da versão do git.** Texto de erro muda com o idioma; um bug real nasceu assim e foi corrigido no #34: o lock era detectado por `locked working tree` na mensagem, e com o git em pt-BR a pasta de uma worktree trancada era apagada. Regra daqui em diante: decidir por saída de máquina (`--porcelain`, códigos de saída), nunca por texto de erro.
- Nomes que o git leria como opção são recusados antes (`validRef`, `validFeature`) e caminhos vão depois de `--`.
