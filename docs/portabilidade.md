# Portabilidade

O app roda em Linux, Windows e WSL. Cada célula abaixo é um **teste** automatizado, uma
**limitação** documentada ou está **pendente**. Nada aqui é marcado como testado sem teste
que o cubra.

Legenda: **teste** = coberto por teste automatizado · **limitação** = comportamento
conhecido e aceito · **pendente** = ainda sem evidência.

| Caso | CachyOS (máquina real) | Arch puro (container) | Windows (CI) | WSL |
|---|---|---|---|---|
| Caminhos e links simbólicos | **teste**: `TestRemoveManualJunctionKeepsMain`, `TestSnapshotDoesNotFollowSymlinkOut`, `FuzzWithin` | **teste**: os mesmos testes da coluna CachyOS, suíte verde no container (2026-12-12) | **teste**: job `test-windows`; junction sai com `rmdir /s`; o teste de symlink é pulado (exige privilégio) | **pendente** |
| Permissões (`0700`/`0600`) | **teste**: `TestStateFilesArePrivate` | **teste**: os mesmos testes da coluna CachyOS, suíte verde no container (2026-12-12) | **limitação**: vale a ACL da pasta; o teste é pulado | **pendente**: em `/mnt/c` os modos não são aplicados |
| Encerramento de processos | **limitação**: o app nunca encerra agentes; só mata o próprio `git diff` quando já leu o bastante (`diff.go`) | igual | igual | igual |
| Sinais do sistema | **limitação**: sem tratamento de `SIGINT`/`SIGTERM`; o processo cai e o SO solta a trava | igual | **limitação**: o SO fecha o handle da trava | igual ao Linux |
| Filesystem (case, caminhos longos) | **teste**: `samePath`/`pathKey` diferenciam maiúsculas; **limitação**: se o git falha em caminho longo (`node_modules`), a pasta é apagada direto, nunca com lock | **teste**: os mesmos testes da coluna CachyOS, suíte verde no container (2026-12-12) | **teste**: `samePath` ignora maiúsculas no Windows; `removeTree` usa `rmdir /s` | **limitação**: em `/mnt/c` o filesystem não diferencia maiúsculas e o app trata como Linux |
| Descoberta de agentes | **teste**: `TestCollectAgentsLivenessAndCounts` com `/proc` simulado (`procRoot`) | **teste**: os mesmos testes da coluna CachyOS, suíte verde no container (2026-12-12) | **limitação**: não há `/proc`; só aparecem agentes com registro de hook | **pendente**: `/proc` do WSL é o do Linux |
| Trava entre instâncias (`op.lock`) | **teste**: `TestOpLockAcrossProcesses`, `TestHoldOpLock` (`flock`) | **teste**: os mesmos testes da coluna CachyOS, suíte verde no container (2026-12-12) | **teste**: os mesmos, com `CreateFile` exclusivo (`lock_windows.go`) | **pendente**: `flock` não protege entre Windows e WSL no mesmo arquivo em `/mnt/c` |

## Diferenças conhecidas

- **Terminal (`>_`)**: o padrão só liga no WSL com distro conhecida. No Linux nativo fica
  desligado até você preencher `terminal` na configuração.
- **Abrir pasta**: Explorer no Windows; no WSL também, com o caminho convertido por
  `wslpath`; no Linux nativo, `xdg-open` (sem o `xdg-utils` instalado, responde erro 500
  dizendo o que falta). O WSL é reconhecido pelo kernel (`microsoft` no release) ou por
  `WSL_DISTRO_NAME`. **teste**: `TestIsWSL`, `TestOpenFolderNativeLinux` e
  `TestOpenFolderWSL`, com kernel e comandos simulados, e `TestFolderCommandWindows` no CI;
  em WSL real segue **pendente** (#44).
- **Subcomando `run`**: só existe no Linux/WSL; no Windows avisa e sai.
- **Agentes sem hook**: dependem de `/proc`. Sem ele (Windows) só os que instalaram o hook
  aparecem.
- **Abrir o navegador**: `xdg-open` no Linux, `rundll32` no Windows, `open` no macOS.
- **macOS**: não está na matriz e não tem job de CI.

## Como reproduzir

```sh
go vet ./... && go test -count=1 ./...     # na máquina
scripts/test-arch.sh                       # container Arch, usuário comum
scripts/test-wsl.sh                        # dentro de um WSL (ext4 e /mnt/c)
```

Ambientes registrados: CachyOS com `linux-cachyos` 7.3.8-1 e git 2.56.1 (suíte verde em
2026-12-12); Arch puro no container `archlinux:latest` com go 1.27.5 e git 2.56.1 (suíte verde em
2026-12-12); Windows pelo job `test-windows` do CI. O WSL precisa de uma máquina Windows e está na #44.
