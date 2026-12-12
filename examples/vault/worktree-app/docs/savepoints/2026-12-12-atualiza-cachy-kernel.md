---
date: 2026-12-12
type: savepoint
repo: sistema
worktree: "[[worktree-app/worktrees/atualiza-cachy.kernel--sistema]]"
---

# Atualiza CachyOS: kernel

## Estado

`paru -Syu` concluído na pai `dev/atualiza-cachy`: 246 pacotes. O
`linux-cachyos` foi de 7.3.7-2 para 7.3.8-1, mas o sistema ainda roda o
7.3.7-2. O `snap-pac` registrou snapshots antes e depois.

## Próximos passos

1. Reiniciar e conferir `uname -r`, Wi-Fi, GPU e áudio.
2. Se não subir, rollback pelo snapper; se nem isso, kernel antigo no boot.
3. Mesclar `.kernel` na pai e a pai em `main`.

Veja o modelo em [[worktree-app/docs/arquitetura/branches-empilhadas]].
