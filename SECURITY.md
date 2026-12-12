# Segurança

## Como reportar

Use **Security → Report a vulnerability** no repositório do GitHub (relato privado).
Se a opção não aparecer, abra uma issue pedindo um canal privado, sem detalhes da falha.
Não publique a falha antes de haver correção.

## Versões com correção

Só a última release recebe correções.

## Modelo de ameaças

O worktree-app é um servidor local que **executa `git`** e abre terminais no seu usuário.
Quem consegue mandar requisições a ele já consegue rodar comandos como você. Por isso o
modelo protege uma coisa: **só você, pelo painel, comanda o servidor**.

**Dentro do escopo**

- Uma página aberta no navegador tentando comandar o servidor (CSRF, DNS rebinding).
- Entrada manipulada (nomes, caminhos, arquivos de snapshot) tentando sair do `root`,
  do `vault.scope` ou virar argumento de `git`.
- Duas operações ao mesmo tempo, na mesma instância ou em instâncias diferentes.
- Vazamento de caminhos, notas, variáveis de ambiente ou segredos pelos endpoints.

**Fora do escopo**

- Outro processo do mesmo usuário (ele já pode rodar `git` direto).
- Quem tem acesso ao seu usuário ou à máquina.
- Expor o servidor fora do loopback. A configuração `listen` só aceita endereço de loopback
  (`127.0.0.1`, `::1` ou `localhost`); fazer proxy reverso por conta própria desfaz as
  proteções abaixo.

## Vetores e controles

| Vetor | Controle | Onde |
|---|---|---|
| Requisição de outro site (CSRF) | Todo método diferente de GET exige o header `X-WT: 1`. Um site externo só o envia com preflight CORS, que o servidor nunca libera. | `server.go`, `guard` |
| DNS rebinding | `Host` só pode ser o endereço de escuta, `127.0.0.1:porta` ou `localhost:porta`. | `server.go`, `guard` |
| `Origin` | Não é checado de propósito: o `X-WT` já impede a requisição de outro site, e clientes locais (curl, scripts) não mandam `Origin`. | — |
| Caminho manipulado | Validadores de caminho, branch e snapshot (com fuzz), `within` para o `root` e para o escopo do Vault, junction tratada na remoção. | `fsutil.go`, `create.go`, `snapshot.go` |
| Argumentos para comandos externos | Nomes começando com `-` são recusados; caminhos vão depois de `--`; o terminal monta argv, sem shell. | `create.go`, `gitx.go`, `terminal.go` |
| Remoção acidental | Sem "forçar", qualquer risco (alterações não commitadas, commits só locais, agente vivo) cancela tudo antes de apagar. Com "forçar" o snapshot sai antes, salvo se o usuário o desmarcar. Worktree trancada é recusada mesmo com "forçar", e o lock é lido de `git worktree list --porcelain`, não do texto do erro. O nome da feature precisa passar por `validFeature` e a pasta ficar dentro do `root`. | `remove.go`, `snapshot.go` |
| Corrida entre operações | Uma operação por vez, inclusive entre instâncias (trava em arquivo). | `lock_unix.go`, `lock_windows.go` |
| Snapshot adulterado | SHA-256 por arquivo, restauração transacional com rollback. | `snapshot.go` |
| Dados que os endpoints expõem | Só caminhos das worktrees conhecidas e metadados; o Vault fica restrito a `vault.scope`; hooks e consumo não guardam prompt nem transcript. | `README.md`, seção Segurança |
| Arquivos de estado | Pastas `0700`, `ops.jsonl`, trava e snapshots `0600` (Unix). | `oplog.go`, `snapshot.go` |

## Limites conhecidos

- No Windows as permissões de arquivo seguem a ACL da pasta do usuário; os modos
  `0700`/`0600` não têm efeito.
- O servidor não tem autenticação: confia no loopback e no usuário local.
