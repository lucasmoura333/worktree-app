# ADR 0001: binário único com `go:embed` e sem dependências

> **Status:** aceito. **Origem:** reconstruído do código e do README em 2026-12-12 (revisão #31). As alternativas abaixo são as que a revisão avaliou; o repositório não guarda o registro da escolha original. Se o autor lembrar de outro motivo, corrija aqui.

## Contexto
A ferramenta roda na máquina de quem desenvolve, em Windows, Linux e WSL, e mexe em repositórios reais. Instalar e atualizar tem de ser trivial, e o que roda ali precisa ser auditável.

## Decisão
Um executável Go só. A página (`web/`) e o demo estático entram com `go:embed`. `go.mod` não tem `require`: só a biblioteca padrão.

## Por quê
- Não há `node_modules` nem servidor separado: um arquivo copiado e executado.
- Sem dependências, não há cadeia de suprimentos para vigiar num programa que executa `git` e abre terminais.
- Compilar para Windows e Linux é só trocar `GOOS` (o CI faz as duas).

## Alternativas descartadas
- **Front-end com framework e etapa de build**: exigiria Node para compilar e criaria uma segunda base de código para revisar. A página usa JavaScript puro, sob `Content-Security-Policy: default-src 'self'`.
- **App desktop (Electron, Tauri)**: instalador pesado e uma superfície maior, para uma tela que um navegador já resolve.
- **Bibliotecas de terceiros** (roteador, logging): ganho pequeno frente ao custo de auditoria.

## Consequências
- Tudo está em `package main`; as fronteiras são de arquivo (ver "Fronteiras fracas" em `arquitetura.md`).
- Recursos que bibliotecas dariam de graça (`flock`, JSONC, diff) são escritos à mão e testados aqui.
