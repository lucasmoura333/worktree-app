# Changelog

Mudanças relevantes por versão. Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/);
versões seguem [SemVer](https://semver.org/lang/pt-BR/). Detalhes completos em cada
[release](https://github.com/lucasmoura333/worktree-app/releases).

## [Não lançado]

### Alterado
- Licença passa de MIT para MIT com Commons Clause (não permite vender o software).

## [0.5.0] - 2026-12-23

Layout novo em todas as telas, "Abrir pasta" no Linux nativo e binários prontos para baixar
em cada versão.

### Alterado
- Layout novo em todas as telas. As worktrees são quadros separados por estado (pedem você,
  em andamento, em dia); clicar abre uma e deixa as outras numa fila ao lado. Diagnóstico
  virou tela própria e Atividade, uma barra fixa embaixo.
- Mapa redesenhado como bosque: frente é árvore, worktree é copa, savepoint é folha.
- Árvores e bichos mostram o estado, sempre junto do texto. Origem em `docs/arte.md`.
- Cinco paletas novas (Bebop, Queimada, Madrugada, Mata e Cerrado) no lugar dos quatro
  modelos visuais.
- Worktree em dia sem atividade há mais de 14 dias aparece como parada (campo `touchedAt` em
  `/api/state`).
- Confirmações usam uma janela do próprio painel no lugar da caixa do navegador.
- Peças da interface reunidas em `web/ui.js` e `web/ui.css`, com referência em
  `/componentes.html`.
- "Terminal" abre direto mesmo com agente vivo na worktree; a confirmação continua ao abrir
  outro agente.
- A prévia (`-demo` e online) mostra agentes de exemplo.
- GIF, vídeo e imagem de compartilhamento refeitos com o layout novo.
  `video/scripts/sandbox.sh` monta o cenário das capturas.

### Adicionado
- Publicação automática: enviar uma tag `vX.Y.Z` testa, compila e publica a release com
  `wt-street-linux`, `wt-street.exe` e `SHA256SUMS` (#53).
- `scripts/test-wsl.sh` roda a validação num WSL real (#46, #52). O resultado ainda não foi
  registrado (#44).

### Corrigido
- Na prévia online, clicar numa nota abre o leitor em vez do link `obsidian://`.
- Em janelas de até 1400 px, a árvore do topo não cobre mais o texto "em dia".
- O hook dos agentes respeita o `stateDir` do `config.json` ao lado do executável, ou do
  indicado em `hook --config`. Antes gravava sempre na pasta padrão e o painel não via os
  estados. `WT_STATE_DIR` continua valendo primeiro no hook (#50).
- "Abrir pasta" funciona no Linux nativo, com `xdg-open`; antes todo Linux era tratado como
  WSL e o botão respondia erro 500 (#41, #49).

## [0.4.0] - 2026-12-12

Ciclo da v0.4.0: respostas a uma revisão externa (segurança, portabilidade,
arquitetura e uso real), integradas na branch `dev/revisao` (#32).

### Adoção: como o projeto passou a usar o próprio modelo

A revisão apontou que o app era difícil de adotar porque ninguém, nem o autor, o usava
para o próprio trabalho. Neste ciclo ele passou a ser usado de ponta a ponta: as mudanças
saíram em **branches empilhadas** (`main → dev/revisao → dev/revisao.<item>`), um PR
pequeno por item, e a versão sai uma vez só. O primeiro caso real documentado é a
atualização de kernel no CachyOS, com savepoint e plano de volta por snapshot
(`examples/vault/worktree-app/docs/arquitetura/branches-empilhadas.md`, #33).

### Documentação e testes
- Segurança: `SECURITY.md`, testes por vetor e correção da worktree trancada em outro idioma (#34, #29).
  A restauração de snapshot recusa link, hardlink, fuga de caminho e pai que é link
  (symlink e junction), com teste no CI do Windows (#43). Reporte privado de
  vulnerabilidade ligado no repositório.
- Portabilidade: matriz de plataformas e `scripts/test-arch.sh` (container Arch), com a
  coluna Arch preenchida (#35, #30). A validação no WSL ficou para depois (#44; script
  em #46).
- Arquitetura: visão geral e ADRs das decisões principais (#36, #31). As cinco fronteiras
  fracas viraram issues (#38 a #42).

### Corrigido
- Worktree trancada não é mais apagada quando o git responde em outro idioma (#34).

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

[0.4.0]: https://github.com/lucasmoura333/worktree-app/compare/v0.3.2...v0.4.0
[0.3.2]: https://github.com/lucasmoura333/worktree-app/compare/v0.3.1...v0.3.2
[0.3.1]: https://github.com/lucasmoura333/worktree-app/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/lucasmoura333/worktree-app/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/lucasmoura333/worktree-app/releases/tag/v0.2.0
