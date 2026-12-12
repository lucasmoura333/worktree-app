---
type: doc
---

# Branches empilhadas: exemplo "atualizar o CachyOS"

Modelo de referência para tarefas com subtarefas dependentes. Serve de roteiro
de teste para a hierarquia de branches e de padrão de maturidade: quem trabalha
no projeto (pessoa ou agente) deve conseguir seguir este fluxo sem instrução extra.

## Estrutura

```
main
└── dev/atualiza-cachy              ← upgrade geral (paru -Syu)
    ├── dev/atualiza-cachy.kernel   ← kernel novo, módulos, reboot
    └── dev/atualiza-cachy.nvidia   ← driver, se o upgrade mexer nele
```

- `main` guarda o estado conhecido como bom.
- `dev/<tarefa>` é a tarefa pai e sai de `main`.
- `dev/<tarefa>.<sub>` é subtarefa e sai da **pai**, não de `main`: herda o que já foi feito.

## Passo a passo

1. Criar a pai `atualiza-cachy` com base `main`. Registrar kernel e pacotes
   (`pacman -Q > pacotes-antes.txt`).
2. Rodar `paru -Syu` e registrar o diff de pacotes.
3. Kernel mudou? Criar `dev/atualiza-cachy.kernel` com base na pai: checklist de
   reboot, `dkms` e plano de volta. No CachyOS com `snap-pac`, o pacman tira um
   snapshot antes e depois do upgrade, então a volta é um rollback pelo snapper;
   a entrada do kernel antigo no boot é a segunda opção.
4. Reiniciar e validar (`uname -r`, Wi-Fi, GPU, áudio). Anotar na branch `.kernel`.
5. Mesclar de baixo para cima: `.kernel` na pai, a pai em `main`.

## Caso real (2026-12-12)

| Item | Valor |
|---|---|
| Pacotes atualizados | 246 |
| Kernel | `linux-cachyos` 7.3.7-2 → 7.3.8-1 (reboot pendente) |
| `git` | 2.56.1-1.1 → 2.56.1-2 |
| `mesa` | 26.3.1-5 → 26.3.2-1 |
| Plano de volta | snapshots do `snap-pac` (antes e depois) |

O kernel mudou, então a subtarefa `.kernel` se justifica. O `git` também mudou:
o painel depende dele, e isso entra na matriz de portabilidade (#30).

## Comportamento esperado do painel

| Situação | Resultado |
|---|---|
| Criar `.kernel` | Oferece a pai como base e liga pai → filha no grafo |
| Remover a pai com filhas vivas | Bloqueia e lista as filhas |
| Reboot falhou | `.kernel` fica aberta, a pai não é mesclada, `main` intacta |
| Tudo validado | Sugere a ordem: filhas, pai, `main` |

## Critérios de maturidade

- Toda subtarefa nasce da pai e declara isso na nota.
- Nada é removido nem mesclado fora de ordem.
- Cada bloco termina com savepoint (veja `savepoints/2026-12-12-atualiza-cachy-kernel.md`).
