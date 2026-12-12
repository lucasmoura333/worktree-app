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
   reboot, `dkms`, plano de volta (entrada do kernel antigo no boot).
4. Reiniciar e validar (`uname -r`, Wi-Fi, GPU, áudio). Anotar na branch `.kernel`.
5. Mesclar de baixo para cima: `.kernel` na pai, a pai em `main`.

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
