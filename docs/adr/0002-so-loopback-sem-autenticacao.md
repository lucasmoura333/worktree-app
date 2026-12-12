# ADR 0002: só `127.0.0.1`, sem autenticação

> **Status:** aceito. **Origem:** reconstruído do código e do README em 2026-12-12 (revisão #31). As alternativas abaixo são as que a revisão avaliou; o repositório não guarda o registro da escolha original. Se o autor lembrar de outro motivo, corrija aqui.

## Contexto
O servidor executa `git` e abre terminais com os poderes do usuário. Quem consegue comandá-lo já consegue o mesmo no computador.

## Decisão
Escuta apenas em loopback (`config.go` recusa outro `listen`). Não há login nem token. A defesa é o `guard`: `Host` em lista fechada (contra DNS rebinding) e `X-WT: 1` em todo método que não seja GET (contra CSRF).

## Por quê
- Um login protegeria de quem já está na máquina com o mesmo usuário, o que está fora do modelo de ameaças (ver `SECURITY.md`).
- O que o modelo precisa impedir é que uma **página de outro site** no navegador do usuário comande o servidor. `Host` e `X-WT` resolvem isso sem estado de sessão: um site externo só enviaria `X-WT` com preflight CORS, que o servidor nunca libera.
- Sem credencial, não há segredo para guardar nem vazar.

## Alternativas descartadas
- **Token por sessão na URL ou em cookie**: protege contra um caso que o modelo não inclui e cria um segredo que acaba em histórico e em logs.
- **Checar `Origin`**: clientes locais (curl, scripts) não mandam `Origin`; o `X-WT` já cobre o caso do navegador.
- **Escutar em `0.0.0.0` com autenticação**: abriria a máquina à rede para um programa que executa comandos.

## Consequências
- Expor o servidor por proxy reverso desfaz as proteções; o `SECURITY.md` diz isso.
- Outro processo do mesmo usuário continua fora do escopo.
