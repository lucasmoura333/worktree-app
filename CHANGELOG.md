# Changelog

Mudanças relevantes por versão. Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/);
versões seguem [SemVer](https://semver.org/lang/pt-BR/). Detalhes completos em cada
[release](https://github.com/lucasmoura333/worktree-app/releases).

## [Não lançado]

Ciclo da v0.4.0: respostas a uma revisão externa (segurança, portabilidade,
arquitetura e uso real), integradas na branch `dev/revisao`.

### Adoção: como o projeto passou a usar o próprio modelo

A revisão apontou que o app era difícil de adotar porque ninguém, nem o autor, o usava
para o próprio trabalho. Neste ciclo ele passou a ser usado de ponta a ponta: as mudanças
saíram em **branches empilhadas** (`main → dev/revisao → dev/revisao.<item>`), um PR
pequeno por item, e a versão sai uma vez só. O primeiro caso real documentado é a
atualização de kernel no CachyOS, com savepoint e plano de volta por snapshot
(`examples/vault/worktree-app/docs/arquitetura/branches-empilhadas.md`, #33).

### Documentação e testes
- Segurança: `SECURITY.md`, testes por vetor e correção do lock em outro idioma (#34).
- Portabilidade: matriz de plataformas e `scripts/test-arch.sh` (container Arch) (#35).
- Arquitetura: visão geral e ADRs das decisões principais (#36).

## [0.3.2] - 2026-11-27

### Adicionado
- Diagnóstico do workspace, só leitura (#26).
- Histórico de operações em `ops.jsonl` (#24).
- Aviso de arquivos ignorados antes de remover (#23).

### Corrigido
- Uma operação por vez também entre instâncias, via `op.lock` (#25).
- Fuzz dos validadores de caminho, branch e snapshot (#22).

## [0.3.1] - 2026-11-26

### Corrigido
- Worktree trancada ou com agente vivo não é mais apagada sem "forçar" (#19).
- Snapshots com SHA-256, gravação atômica e restauração transacional (#20).
- Caminhos e testes no Windows; CI em `windows-latest` (#21).

## [0.3.0] - 2026-11-25

### Adicionado
- Prévia online: export estático do painel e do Vault (#11).

### Corrigido
- Snapshots: valor negativo no config vira erro (#4).
- "↺ retomar" só habilita com sessão registrada (#5, #7).

## [0.2.0] - 2026-11-24

### Adicionado
- Status dos agentes no painel via hooks (#1).
- Terminal e agente pelo card, "Comparar…" e snapshots.
- CI com `go vet`, `go test -race` e build Linux/Windows (#2).

[Não lançado]: https://github.com/lucasmoura333/worktree-app/compare/v0.3.2...dev/revisao
[0.3.2]: https://github.com/lucasmoura333/worktree-app/compare/v0.3.1...v0.3.2
[0.3.1]: https://github.com/lucasmoura333/worktree-app/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/lucasmoura333/worktree-app/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/lucasmoura333/worktree-app/releases/tag/v0.2.0
