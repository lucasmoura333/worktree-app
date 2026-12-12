---
date: 2026-12-12
type: savepoint
repo: sistema
worktree: "[[worktree-app/worktrees/atualiza-cachy.kernel--sistema]]"
---

# Atualiza CachyOS: kernel

## Estado

`paru -Syu` concluído na pai `dev/atualiza-cachy`: 246 pacotes. O
`linux-cachyos` foi de 7.3.7-2 para 7.3.8-1. O `snap-pac` registrou
snapshots antes e depois.

Reiniciado: `uname -r` dá `7.3.8-1-cachyos`. Wi-Fi conectado (`wlan0`),
GPU no `amdgpu` (RX 580) e áudio pelo PipeWire 1.6.12. O log de erros do
boot não mostra nada ligado ao kernel novo.

## Próximos passos

1. ~~Reiniciar e conferir `uname -r`, Wi-Fi, GPU e áudio.~~ Feito.
2. Mesclar `.kernel` na pai e a pai em `main`.

Se um problema aparecer depois, o plano de volta é o rollback pelo snapper.

Veja o modelo em [[worktree-app/docs/arquitetura/branches-empilhadas]].
