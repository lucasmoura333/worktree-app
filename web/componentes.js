"use strict";

// Página de referência: /componentes.html mostra cada peça de ui.js com o nome
// da função que a cria. Mudou a peça, mudou aqui, porque o código é o mesmo.

const CORES = ["bebop", "queimada", "madrugada", "mata", "cerrado"];
const nada = () => {};

const mostra = (titulo, texto, ...kids) => h("section", { class: "mostra" }, h("h2", {}, titulo), h("p", {}, texto), kids);
const lado = (...kids) => h("div", { class: "lado" }, kids);
const plano = (tom, ...kids) => h("div", { class: "plano", "data-tom": tom }, kids);

function quadroDe(tom, porte, nome, frase, arte, botoes) {
  return UI.quadro({ tom, porte, nome, frase, arte, onclick: nada, botoes });
}

const legenda = (nome, texto) => h("figure", {}, UI.desenho(nome), h("figcaption", {}, texto));

function pecas() {
  const primario = (t) => UI.botao(t, nada, { tipo: "primary" });
  return [
    mostra(
      "Tons",
      "Cada plano tem uma cor e preto. data-tom diz o que o plano significa; data-valor escolhe o valor, de 1 (mais forte) em diante.",
      [["voce", 2], ["anda", 3], ["dia", 4]].map(([tom, n]) =>
        h("div", { class: "tons" }, Array.from({ length: n }, (_, i) => i + 1).map((v) => h("div", { "data-tom": tom, "data-valor": v }, h("b", {}, tom), " " + v))),
      ),
      lado(
        plano("fim", h("b", {}, "fim"), "Já saiu da lista"),
        plano("alerta", h("b", {}, "alerta"), "Leia antes de continuar"),
        plano("claro", h("b", {}, "claro"), "Leitura longa"),
      ),
    ),
    mostra(
      "Quadro",
      "UI.quadro. A árvore repete o estado: galho seco pede você, ramo com brotos está em andamento, copa cheia está em dia. Entre as fileiras, UI.viga.",
      UI.quadros(
        [
          quadroDe("voce", "alto", "checkout", "claude espera você", [UI.ramo({ estado: "voce", semente: "a", formigas: 3, pousado: "claude" })], [primario("Abrir terminal"), UI.botao("Comparar", nada)]),
          quadroDe("anda", "alto", "busca", "2 alterações sem commit", [UI.ramo({ estado: "anda", semente: "b", formigas: 2 })], [primario("Code")]),
          quadroDe("dia", "", "relatorio", "Em dia", [UI.desenho("olmo", { class: "especie" })], [UI.botao("Code", nada)]),
          quadroDe("dia", "", "auditoria", "Em dia", [UI.desenho("cedro", { class: "especie" })], [UI.botao("Code", nada)]),
        ],
        2,
        "ref",
      ),
    ),
    mostra(
      "Palco e fila",
      "UI.tela, UI.palco, UI.grupo, UI.galhos e UI.linha. Um item em foco, os outros em galhos ao lado.",
      UI.tela(
        UI.palco({
          tom: "voce",
          rotulo: "Exemplo",
          id: "exemplo",
          titulo: UI.cartaz("checkout-novo", { porte: "grande", nivel: 3 }),
          arvore: [UI.desenho("seca"), UI.bicho("claude", false)],
          corpo: [h("p", { class: "frase vivo" }, "claude espera você há 4 min"), h("p", { class: "texto" }, "3 alterações sem commit"), UI.acoes(primario("Abrir terminal"), UI.botao("Comparar", nada))],
        }),
        [
          UI.grupo({
            tom: "voce",
            titulo: "2 pedem você",
            itens: [
              UI.linha({ nome: "checkout-novo", texto: "app", atual: true, onclick: nada, ponta: "cedro" }),
              UI.linha({ nome: "webhook-retry", texto: "Falta .env", onclick: nada, ponta: "olmo" }),
            ],
          }),
          UI.grupo({ tom: "dia", titulo: "1 em dia", itens: [UI.linha({ nome: "relatorio", texto: "Em dia", onclick: nada, ponta: "olmo" })] }),
        ],
      ),
    ),
    mostra(
      "Controles",
      "UI.botao, UI.campo, UI.opcao, UI.escolha, UI.marca, UI.aviso, UI.dobra e UI.dados. Funcionam em qualquer tom, sem regra nova.",
      lado(
        ["voce", "anda", "dia", "claro", "fim"].map((tom) =>
          plano(
            tom,
            UI.acoes(primario("Principal"), UI.botao("Secundário", nada), UI.botao("Desligado", nada, { disabled: true })),
            UI.campo("Campo", h("input", { placeholder: "checkout-novo" }), "Ajuda curta"),
            UI.opcao(h("input", { type: "checkbox", checked: true }), "Opção marcada", "O que ela faz"),
            UI.escolha("Escolha", [["1", "Um"], ["2", "Dois"]], "1", nada),
            UI.marca(tom, "marca"),
            UI.aviso("Um aviso diz o que houve e o que fazer."),
            UI.dobra("Dobra", h("p", {}, "Conteúdo guardado.")),
            UI.dados([["Branch", "dev.checkout"], ["Porta", "5183"]]),
          ),
        ),
      ),
    ),
    mostra(
      "Estados",
      "UI.estado(tipo, título, texto, botões) para tela sem conteúdo e UI.espera para espera curta dentro de uma janela.",
      lado(
        UI.estado("carregando", ["Lendo"], "Só leitura."),
        UI.estado("vazio", ["Nada ainda"], "Crie a primeira.", [primario("Nova worktree")]),
        UI.estado("busca", ["Sem resultado"], "Tente outro nome.", [UI.botao("Limpar busca", nada)]),
        UI.estado("erro", ["Não abriu"], "O servidor não respondeu.", [primario("Tentar de novo")]),
        UI.estado("calmo", ["Tudo certo"], "Nenhum problema."),
        UI.estado("removido", ["Removida"], "O histórico ficou."),
      ),
      plano("dia", UI.espera("Carregando…"), UI.broto()),
    ),
    mostra(
      "Confirmação",
      "UI.confirmar devolve uma promessa e substitui window.confirm. UI.janela monta as janelas laterais.",
      plano(
        "voce",
        UI.botao("Abrir confirmação", () =>
          UI.confirmar({ titulo: "Abrir outro agente?", texto: "Duas sessões na mesma pasta podem sobrescrever o trabalho uma da outra.", acao: "Abrir", arte: UI.desenho("corvo") }),
        ),
      ),
    ),
    mostra(
      "Flora e fauna",
      "Cada silhueta tem um sentido só. Origem e licença em docs/arte.md.",
      h(
        "div",
        { class: "bichos", "data-tom": "dia" },
        [
          ["cedro", "Repo 1"], ["olmo", "Repo 2"], ["cipreste", "Repo 3"], ["figueira", "Repo 4"], ["abeto", "Repo 5"], ["carvalho", "Repo 6"], ["pinheiro", "Repo 7"],
          ["seca", "Pede você"], ["rala", "Em andamento"], ["folha", "Savepoint"], ["bolota", "Nota diária"],
          ["corvo", "claude"], ["beija", "codex"], ["abelha", "agy"], ["borboleta", "opencode"], ["pomba", "Outro agente"],
          ["formiga", "Alteração sem commit"], ["caracol", "Atrás da base"], ["aranha", "Parada há mais de 14 dias"], ["esquilo", "Snapshots"], ["coruja", "Diagnóstico e busca"], ["cogumelo", "Branch órfã"],
        ].map(([n, t]) => legenda(n, t)),
      ),
    ),
  ];
}

function pintarCores(nome) {
  document.body.dataset.cores = nome;
  $("#cores").replaceChildren(
    ...CORES.map((c) =>
      h("button", { type: "button", "data-cores": c, "aria-label": "Cores " + c, "aria-pressed": String(c === nome), onclick: () => pintarCores(c) }, h("i"), h("i"), h("i")),
    ),
  );
}

let salva = null;
try {
  salva = localStorage.getItem("wt-cores");
} catch {
  /* sem armazenamento: fica a paleta padrão */
}
pintarCores(CORES.includes(salva) ? salva : "bebop");
$("#main").append(...pecas());
