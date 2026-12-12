---
date: 2026-12-12
type: savepoint
repo: sistema
worktree: "[[worktree-app/worktrees/atualiza-cachy.kernel--sistema]]"
---

# Atualiza CachyOS: kernel

## Estado

`paru -Syu` concluído na pai `dev/atualiza-cachy`. O kernel mudou de
`7.3.7-2-cachyos`; falta reiniciar e validar.

## Próximos passos

1. Reiniciar e conferir `uname -r`, Wi-Fi, GPU e áudio.
2. Se não subir, escolher o kernel antigo no boot.
3. Mesclar `.kernel` na pai e a pai em `main`.

Veja o modelo em [[worktree-app/docs/arquitetura/branches-empilhadas]].
