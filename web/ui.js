"use strict";

// Componentes do painel. Cada função devolve DOM pronto e não conhece worktree,
// agente nem API: as telas (app.js, graph.js) só combinam estas peças. A cor
// nunca é escolhida aqui: quem usa informa a condição em "tom" (ver ui.css).
// Exemplos de todas as peças em componentes.html.

const $ = (s, el = document) => el.querySelector(s);
const PROPS = new Set(["checked", "value", "disabled", "selected", "hidden", "open"]);

// h monta elementos sempre por textContent/propriedades: nomes de branch e
// caminhos nunca viram HTML.
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (PROPS.has(k)) el[k] = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : String(kid));
  }
  return el;
}

const SVG_NS = "http://www.w3.org/2000/svg";

function svg(tag, attrs, ...kids) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null) el.setAttribute(k, String(v));
  for (const kid of kids.flat(Infinity)) if (kid != null) el.append(kid instanceof Node ? kid : String(kid));
  return el;
}

function plural(n, one, many) {
  return n + " " + (n === 1 ? one : many);
}

// ---------- madeira: galhos gerados ----------
// Mesma semente, mesmo galho: redesenhar a tela não muda a árvore de ninguém.

const MADEIRA = (() => {
  function semente(texto) {
    let x = 2166136261;
    for (let i = 0; i < texto.length; i++) x = Math.imul(x ^ texto.charCodeAt(i), 16777619);
    return x >>> 0;
  }

  function sorteio(s) {
    let a = typeof s === "string" ? semente(s) : s;
    const prox = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return {
      entre: (min, max) => min + (max - min) * prox(),
      inteiro: (min, max) => min + Math.floor((max - min + 1) * prox()),
    };
  }

  function suave(p) {
    const f = (n) => Math.round(n * 10) / 10;
    let d = `M${f(p[0][0])} ${f(p[0][1])}`;
    for (let i = 0; i < p.length - 1; i++) {
      const [a, b, c, e] = [p[Math.max(i - 1, 0)], p[i], p[i + 1], p[Math.min(i + 2, p.length - 1)]];
      d += `C${f(b[0] + (c[0] - a[0]) / 6)} ${f(b[1] + (c[1] - a[1]) / 6)} ${f(c[0] - (e[0] - b[0]) / 6)} ${f(c[1] - (e[1] - b[1]) / 6)} ${f(c[0])} ${f(c[1])}`;
    }
    return d;
  }

  // Pontos de a até b numa curva; tremor deixa a linha com cara de madeira.
  function eixo(a, b, curva, n = 9, R = null, tremor = 0) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const cx = (a[0] + b[0]) / 2 - dy * curva, cy = (a[1] + b[1]) / 2 + dx * curva;
    return Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n, u = 1 - t;
      const j = R && i > 0 && i < n ? tremor : 0;
      return [
        u * u * a[0] + 2 * t * u * cx + t * t * b[0] + (j ? R.entre(-j, j) : 0),
        u * u * a[1] + 2 * t * u * cy + t * t * b[1] + (j ? R.entre(-j, j) : 0),
      ];
    });
  }

  // Contorno que afina de w1 a w2 ao longo dos pontos.
  function corpo(p, w1, w2, R) {
    const um = [], dois = [], fim = p.length - 1;
    p.forEach(([x, y], i) => {
      const a = p[Math.max(i - 1, 0)], b = p[Math.min(i + 1, fim)];
      const dx = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dx, dy) || 1;
      const w = (w1 + (w2 - w1) * (i / fim) ** 0.7) / 2;
      const k1 = w * R.entre(0.86, 1.16), k2 = w * R.entre(0.86, 1.16);
      um.push([x - (dy / m) * k1, y + (dx / m) * k1]);
      dois.push([x + (dy / m) * k2, y - (dx / m) * k2]);
    });
    return suave(um) + "L" + suave(dois.reverse()).slice(1) + "Z";
  }

  // Galho com raminhos. Devolve o contorno e a linha do meio (por onde a seiva corre).
  function galhada(a, b, { w1 = 22, w2 = 6, curva = 0.15, s = 1, ramos = 3, porte = 1 } = {}) {
    const R = sorteio(s), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const p = eixo(a, b, curva, 10, R, Math.min(5, L * 0.014));
    let d = corpo(p, w1, w2, R);
    for (let k = 0; k < ramos; k++) {
      const i = R.inteiro(3, 8);
      const ang = Math.atan2(p[i + 1][1] - p[i - 1][1], p[i + 1][0] - p[i - 1][0]) + (k % 2 ? 1 : -1) * R.entre(0.55, 1);
      const l = R.entre(0.16, 0.27) * L * porte;
      const w = (w1 + (w2 - w1) * (i / 10) ** 0.7) * 0.55;
      const q = eixo(p[i], [p[i][0] + Math.cos(ang) * l, p[i][1] + Math.sin(ang) * l], R.entre(-0.2, 0.2), 5, R, 1.5);
      const torto = ang + (R.entre(0, 1) < 0.5 ? -0.7 : 0.7);
      const ponta = [q[3][0] + Math.cos(torto) * l * 0.45, q[3][1] + Math.sin(torto) * l * 0.45];
      d += corpo(q, w, 1.6, R) + corpo(eixo(q[3], ponta, 0.1, 4), w * 0.5, 1.2, R);
    }
    return { d, meio: suave(p) };
  }

  // Tronco em pé, do chão até o alto, com raízes.
  function tronco(x, chao, alto, w, s, ponta = 0.86) {
    const R = sorteio(s);
    const p = Array.from({ length: 8 }, (_, i) => [x + (i > 0 && i < 7 ? R.entre(-4, 4) : 0), chao + 6 - ((chao + 6 - alto) * i) / 7]);
    let d = corpo(p, w * 1.35, w * ponta, R);
    for (const [lado, l] of [[-1, 2.1], [1, 2.3], [-1, 1.25], [1, 1.1]])
      d += corpo(eixo([x + lado * w * 0.2, chao - w * 0.75], [x + lado * l * w, chao + 8], lado * 0.16, 6), w * 0.62, 6, R);
    return d;
  }

  return { semente, sorteio, suave, eixo, corpo, galhada, tronco };
})();

const UI = (() => {
  const { sorteio, eixo, corpo, galhada } = MADEIRA;

  // ---------- silhuetas ----------

  document.body.prepend(
    svg(
      "svg",
      { class: "defs", width: 0, height: 0, "aria-hidden": "true" },
      Object.entries(ARTE).map(([n, [w, a, d]]) =>
        svg("symbol", { id: "a-" + n, viewBox: `0 0 ${w} ${a}`, overflow: "visible" }, svg("path", { "fill-rule": "evenodd", d })),
      ),
    ),
  );

  const OLHO = () => svg("circle", { class: "olho", cx: 205, cy: 84, r: 20 });

  // Uma silhueta solta. O tamanho vem da classe; "ajuste" é o preserveAspectRatio.
  function desenho(nome, { class: cls = "", ajuste = "xMidYMax meet" } = {}) {
    const [w, a] = ARTE[nome];
    return svg(
      "svg",
      { class: ("arte " + cls).trim(), viewBox: `0 0 ${w} ${a}`, preserveAspectRatio: ajuste, "aria-hidden": "true" },
      svg("use", { href: "#a-" + nome, width: w, height: a }),
      nome === "corvo" ? OLHO() : null,
    );
  }

  // Silhueta dentro de outro SVG: (x, y) é o meio da base e "alt" a altura.
  // "corte" aproveita só o alto do desenho (a copa sem o tronco).
  function posto(nome, x, y, alt, { vira = false, gira = 0, corte } = {}) {
    const [w, a] = ARTE[nome], c = corte || a, k = alt / c, larg = w * k;
    return svg(
      "g",
      { transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})` + (gira ? ` rotate(${gira.toFixed(0)})` : "") + (vira ? " scale(-1 1)" : "") },
      svg(
        "svg",
        { x: -larg / 2, y: -alt, width: larg, height: alt, viewBox: `0 0 ${w} ${c}`, overflow: corte ? "hidden" : "visible" },
        svg("use", { href: "#a-" + nome, width: w, height: a }),
        nome === "corvo" ? OLHO() : null,
      ),
    );
  }

  // Tronco cortado, com as raízes da árvore seca e os anéis à vista.
  function toco(cls = "") {
    const [w, a] = ARTE.seca;
    return svg(
      "svg",
      { class: ("arte toco " + cls).trim(), viewBox: "120 600 500 400", preserveAspectRatio: "xMidYMax meet", "aria-hidden": "true" },
      svg("path", { d: "M262 640 C270 720 262 790 236 850 L300 870 L445 870 L500 850 C468 790 462 720 472 640 Z" }),
      svg("svg", { x: 120, y: 838, width: 500, height: 162, viewBox: "120 838 500 162", overflow: "hidden" }, svg("use", { href: "#a-seca", width: w, height: a })),
      svg("ellipse", { cx: 367, cy: 640, rx: 106, ry: 34 }),
      [92, 72, 55, 39, 25, 12].map((r) => svg("ellipse", { class: "anel", cx: 367, cy: 640, rx: r, ry: r * 0.3, "stroke-width": r > 77 ? 5 : 3 })),
    );
  }

  // Cada agente é um bicho. Voando trabalha; parado espera ou terminou.
  const BICHOS = { claude: "corvo", codex: "beija", agy: "abelha", opencode: "borboleta" };
  const bichoDe = (agente) => BICHOS[agente] || "pomba";

  function bicho(agente, voando, cls = "") {
    const nome = bichoDe(agente);
    if (!voando) return desenho(nome, { class: "bicho " + nome + " " + cls });
    return h(
      "div",
      { class: "bicho voando " + nome + " " + cls, "aria-hidden": "true" },
      nome === "corvo" ? [desenho("sobe"), desenho("desce")] : desenho(nome),
    );
  }

  const FOLHA = "M0 0C4 -15 16 -26 34 -30C40 -12 28 4 8 6C5 5 2 3 0 0Z";

  // O ramo de um quadro. A folhagem diz o estado e os bichos trazem os números:
  // formigas são alterações sem commit, frutos são commits só nesta máquina e o
  // caracol é a branch atrás da base.
  function ramo({ estado, semente = "", formigas = 0, frutos = 0, caracol = false, pousado } = {}) {
    const R = sorteio(semente || estado);
    const p = eixo([200 + R.inteiro(-8, 8), 226], [226 + R.inteiro(-14, 26), 30 + R.inteiro(0, 22)], -0.1, 10, R, 3);
    const nos = [svg("path", { d: corpo(p, 17, 4, R) })];
    const pontas = (frutos ? [4, 2, 5, 7, 8] : [2, 4, 5, 7, 8]).map((i, k) => {
      const lado = k % 2 ? 1 : -1;
      const l = [124, 64, 88, 46, 40][k] * R.entre(0.85, 1.12) * (lado < 0 ? 1 : 0.72);
      const ang = ((-90 + lado * R.entre(46, 66)) * Math.PI) / 180;
      const q = eixo(p[i], [p[i][0] + Math.cos(ang) * l, p[i][1] + Math.sin(ang) * l * 0.9], 0.12 * lado, 7, R, 2);
      nos.push(svg("path", { d: corpo(q, [12, 8, 8, 6, 5][k], 2, R) }));
      return { q, lado };
    });
    if (estado === "voce") {
      for (const { q, lado } of pontas.slice(0, 4)) {
        const ang = Math.atan2(q[5][1] - q[3][1], q[5][0] - q[3][0]) - lado * 0.75;
        nos.push(svg("path", { d: corpo(eixo(q[4], [q[4][0] + Math.cos(ang) * 30, q[4][1] + Math.sin(ang) * 30], 0.1, 4), 4, 1.2, R) }));
      }
    } else {
      for (const { q } of [...pontas, { q: p.slice(4) }]) {
        const [a, b] = [q[q.length - 2], q[q.length - 1]];
        const g = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI + R.entre(15, 31);
        nos.push(svg("path", { d: FOLHA, transform: `translate(${b[0].toFixed(0)} ${b[1].toFixed(0)}) rotate(${g.toFixed(0)}) scale(.5)` }));
      }
    }
    for (let k = 0; k < Math.min(frutos, 5); k++) {
      const [x, y] = pontas[0].q[2 + k], cabo = 16 + (k % 2) * 9;
      nos.push(svg("path", { class: "cabo", d: `M${x.toFixed(0)} ${y.toFixed(0)}v${cabo}` }), svg("circle", { cx: x, cy: y + cabo + 6, r: 7.5 }));
    }
    for (let k = 0; k < Math.min(formigas, 6); k++)
      nos.push(posto("formiga", 166 - k * 25, 204 - (k % 2) * 8, 30, { gira: 84 + R.inteiro(-10, 10) }));
    if (caracol) nos.push(posto("caracol", 262, 206, 32, { vira: true }));
    if (pousado) {
      const [x, y] = pontas[2].q[6];
      nos.push(posto(bichoDe(pousado), x - 2, y + 9, bichoDe(pousado) === "corvo" ? 70 : 54));
    }
    return svg("svg", { class: "ramo", viewBox: "52 0 248 220", preserveAspectRatio: "xMaxYMax meet", "aria-hidden": "true" }, nos);
  }

  // A linha da grade engrossa e vira galho: grossa no tronco, fina na ponta.
  function viga(semente, { w1 = 34, w2 = 9, brotos = 5 } = {}) {
    const R = sorteio("viga" + semente);
    const p = Array.from({ length: 17 }, (_, i) => [1410 - (i * 1430) / 16, 15 + (i > 0 && i < 16 ? R.entre(-4, 4) : 0)]);
    let d = corpo(p, w1, w2, R);
    for (let k = 0; k < brotos; k++) {
      const [x, y] = p[R.inteiro(2, 14)], l = R.entre(22, 40);
      d += corpo(eixo([x, y], [x - l * 0.9, y + l * 0.62], 0.15, 5), 8, 1.5, R);
    }
    return svg("svg", { class: "viga", viewBox: "0 0 1400 30", preserveAspectRatio: "none", "aria-hidden": "true" }, svg("path", { d }));
  }

  // Progresso: um galho que cresce enquanto a operação roda.
  function broto() {
    const { d } = galhada([-6, 26], [292, 10], { w1: 9, w2: 3, curva: 0.05, s: 21, ramos: 0 });
    return svg(
      "svg",
      { class: "broto", viewBox: "0 0 300 40", preserveAspectRatio: "xMinYMid meet", "aria-hidden": "true" },
      svg("path", { d }),
      [40, 86, 128, 172, 214, 256, 290].map((x, i) =>
        svg("path", { d: FOLHA, transform: `translate(${x} ${24 - x * 0.045}) rotate(${i % 2 ? 74 : 8}) scale(.46)` }),
      ),
    );
  }

  // Cenas prontas para telas sem conteúdo e janelas.
  const CENAS = {
    vazio: () => desenho("bolotad", { class: "meio" }),
    carregando: () => [
      desenho("pinheiro", { class: "p1" }),
      desenho("abeto", { class: "p2" }),
      desenho("pinheiro", { class: "p3" }),
      bicho("claude", true, "solto"),
    ],
    erro: () => [desenho("seca", { class: "caida" }), toco("beira")],
    busca: () => desenho("coruja", { class: "cheia", ajuste: "xMidYMid slice" }),
    calmo: () => desenho("figueira", { class: "meio" }),
    removido: () => [toco("meio"), desenho("folhas", { class: "alto" })],
  };
  const cena = (nome) => h("div", { class: "cena " + nome, "aria-hidden": "true" }, CENAS[nome]());

  const ICONES = {
    fechar: "M4 7 L7 4 L12 9 L17 4 L20 7 L15 12 L20 17 L17 20 L12 15 L7 20 L4 17 L9 12 Z",
    voltar: "M14 3 L18 6 L11 12 L18 18 L14 21 L4 12 Z",
    avancar: "M10 3 L6 6 L13 12 L6 18 L10 21 L20 12 Z",
    mais: "M10 3 H14 V10 H21 V14 H14 V21 H10 V14 H3 V10 H10 Z",
    menos: "M3 10 H21 V14 H3 Z",
  };

  function icone(nome) {
    return svg("svg", { class: "icone", viewBox: "0 0 24 24", "aria-hidden": "true" }, svg("path", { d: ICONES[nome] }));
  }

  // ---------- letra ----------

  // Nome vira cartaz: quebra nos separadores, em até três linhas parecidas.
  function linhasDoNome(nome, cabe = 0) {
    if (nome.length <= cabe) return [nome];
    const sep = /\s/.test(nome.trim()) ? " " : "-";
    const partes = nome.split(sep === " " ? /\s+/ : /[-_/]+/).filter(Boolean);
    // "de", "e" e "a" não ficam sozinhos numa linha.
    for (let i = partes.length - 2; i >= 0; i--)
      if (sep === " " && partes[i].length < 3) partes.splice(i, 2, partes[i] + " " + partes[i + 1]);
    while (partes.length > 3) {
      let menor = 0;
      for (let i = 1; i < partes.length - 1; i++)
        if ((partes[i] + partes[i + 1]).length < (partes[menor] + partes[menor + 1]).length) menor = i;
      partes.splice(menor, 2, partes[menor] + sep + partes[menor + 1]);
    }
    return partes.length ? partes : [nome];
  }

  // Título cortado por faixas. texto: string (quebra sozinha) ou lista de linhas.
  // porte "grande" só no foco da tela; "medio" em janelas, estados e leitor.
  function cartaz(texto, { porte = "medio", nivel = 1, id } = {}) {
    const linhas = Array.isArray(texto) ? texto : linhasDoNome(texto, porte === "medio" ? 18 : 0);
    const el = h(
      "div",
      { class: "cartaz " + porte },
      h(
        "h" + nivel,
        { id, "aria-label": Array.isArray(texto) ? texto.join(" ") : texto },
        linhas.map((l) => h("span", { "aria-hidden": "true" }, h("i", {}, l))),
      ),
    );
    // A letra cresce até a linha mais longa caber.
    el.style.setProperty("--letras", Math.max(5, ...linhas.map((l) => l.length)));
    el.style.setProperty("--linhas", linhas.length);
    return el;
  }

  // ---------- controles ----------

  function botao(rotulo, onclick, { tipo = "", icone: nome, class: cls = "", ...attrs } = {}) {
    return h(
      "button",
      {
        type: "button",
        class: [tipo, nome ? "so-icone" : "", cls].filter(Boolean).join(" ") || null,
        "aria-label": nome ? rotulo : null,
        title: nome ? rotulo : null,
        onclick,
        ...attrs,
      },
      nome ? icone(nome) : rotulo,
    );
  }

  const acoes = (...kids) => h("div", { class: "acoes" }, kids);

  function campo(rotulo, controle, ajuda) {
    return h("label", { class: "campo" }, h("span", {}, rotulo), controle, ajuda ? h("small", {}, ajuda) : null);
  }

  function opcao(input, rotulo, ajuda) {
    return h("label", { class: "opcao" }, input, h("span", {}, rotulo, ajuda ? h("small", {}, ajuda) : null));
  }

  // Poucas alternativas exclusivas, todas à vista.
  function escolha(rotulo, itens, atual, aoEscolher) {
    return h(
      "span",
      { class: "escolha", role: "group", "aria-label": rotulo },
      h("span", { "aria-hidden": "true" }, rotulo),
      itens.map(([valor, texto]) =>
        h("button", { type: "button", "aria-pressed": String(valor === atual), onclick: () => aoEscolher(valor) }, texto),
      ),
    );
  }

  // ---------- conteúdo ----------

  function marca(tom, texto, attrs = {}) {
    return h(attrs.onclick ? "button" : "span", { ...attrs, class: "marca", "data-tom": tom }, texto);
  }

  function aviso(texto, tom = "alerta") {
    return h("p", { class: "aviso", "data-tom": tom, role: tom === "alerta" ? "alert" : null }, texto);
  }

  // Item de lista. Com onclick a linha inteira é botão; "lado" recebe uma ação à
  // parte e "ponta" é a silhueta no fim do galho ("toco" para o que acabou).
  function linha({ nome, texto, vivo, atual, onclick, lado, extra, chave, ponta }) {
    const miolo = [
      ponta === "toco" ? toco("ponta") : ponta ? desenho(ponta, { class: "ponta" }) : null,
      h("b", {}, nome),
      texto ? h("span", { class: vivo ? "vivo" : null }, texto) : null,
    ];
    return h(
      "li",
      { class: "linha" },
      onclick
        ? h(
            "button",
            { type: "button", class: "linha-corpo", "data-k": chave, "aria-pressed": atual == null ? null : String(atual), onclick },
            miolo,
          )
        : h("div", { class: "linha-corpo" }, miolo),
      lado || null,
      extra ? h("div", { class: "linha-extra" }, extra) : null,
    );
  }

  const linhas = (...itens) => h("ul", { class: "linhas" }, itens);

  // Lista é galho: o tronco junta o grupo e cada linha brota dele.
  function galhos(...itens) {
    const lis = itens.flat();
    lis.forEach((li, i) =>
      li.prepend(
        svg(
          "svg",
          { class: "nasce", viewBox: "0 0 46 54", preserveAspectRatio: "none", "aria-hidden": "true" },
          svg("path", {
            d: i === lis.length - 1 ? "M7 -1L17 -1C17 16 24 25 46 25L46 29C22 31 8 22 7 -1Z" : "M7 -1L17 -1L17 55L7 55ZM15 2C17 18 26 25 46 25L46 29C26 31 17 38 15 46Z",
          }),
        ),
      ),
    );
    return h("ul", { class: "linhas galhos" }, lis);
  }

  function grupo({ tom, titulo, itens }) {
    return h("section", { class: "grupo", "data-tom": tom }, h("h2", {}, titulo), galhos(itens));
  }

  function dados(pares) {
    return h(
      "dl",
      { class: "dados" },
      pares.filter(([, v]) => v != null && v !== "").map(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]),
    );
  }

  function dobra(rotulo, conteudo, { chave, ...attrs } = {}) {
    return h("details", { ...attrs, class: "dobra" }, h("summary", { "data-k": chave }, rotulo), conteudo);
  }

  // ---------- telas ----------

  // Um quadro da visão geral. O nome abre; a área toda responde ao clique.
  function quadro({ tom, valor, porte, nome, frase, vivo, fatos, botoes, arte, onclick, chave }) {
    return h(
      "article",
      { class: "quadro " + (porte || ""), "data-tom": tom, "data-valor": valor },
      arte,
      h("h3", {}, h("button", { type: "button", class: "quadro-nome", "data-k": chave, onclick }, nome)),
      h("p", { class: vivo ? "frase vivo" : "frase" }, frase),
      fatos && fatos.length ? h("p", { class: "fatos" }, fatos.flatMap((f, i) => (i ? [h("br"), f] : [f]))) : null,
      acoes(botoes),
    );
  }

  // Quadros em fileiras, com um galho entre uma fileira e outra.
  function quadros(itens, porFila, semente) {
    const n = Math.ceil(itens.length / porFila), out = [];
    for (let i = 0, k = 0; k < n; k++) {
      const q = Math.ceil((itens.length - i) / (n - k));
      if (k) out.push(viga(semente + k, { w1: 30, w2: 8, brotos: 4 }));
      out.push(h("div", { class: "fileira" }, itens.slice(i, (i += q))));
    }
    return out;
  }

  // Um plano em foco e a fila ao lado.
  function tela(palco, fila) {
    return h("div", { class: "tela" }, palco, h("div", { class: "fila" }, fila));
  }

  // O plano em foco. "arvore" fica no chão à direita (embaixo, na tela estreita).
  function palco({ tom, rotulo, corte, largo, titulo, arvore, corpo: conteudo, id }) {
    return h(
      "section",
      { id, tabindex: -1, class: "palco" + (corte ? " corte" : "") + (largo ? " largo" : ""), "data-tom": tom, "aria-label": rotulo },
      titulo,
      h("div", { class: "palco-meio" }, h("div", { class: "palco-corpo" }, conteudo), h("div", { class: "arvore", "aria-hidden": "true" }, arvore)),
    );
  }

  const ESTADOS = { vazio: "dia", carregando: "fim", erro: "voce", busca: "dia", calmo: "dia", removido: "fim" };

  // Tela sem conteúdo: diz o que houve e o que fazer.
  function estado(tipo, titulo, texto, botoes) {
    return h(
      "section",
      { class: "estado", "data-tom": ESTADOS[tipo], role: tipo === "erro" ? "alert" : "status" },
      cartaz(titulo),
      cena(tipo),
      h("div", { class: "estado-corpo" }, texto ? h("p", { class: "texto" }, texto) : null, botoes ? acoes(botoes) : null),
    );
  }

  // Espera curta dentro de janela, leitor ou painel.
  function espera(texto) {
    return h("p", { class: "espera", role: "status" }, bicho("claude", true), texto);
  }

  // ---------- janelas ----------

  function fecharFora(dlg) {
    if (dlg.dataset.fora) return;
    dlg.dataset.fora = "1";
    // pointerdown: soltar fora um texto selecionado dentro não fecha a janela.
    dlg.addEventListener("pointerdown", (e) => {
      if (e.target === dlg) dlg.close();
    });
  }

  // Plano que entra pela direita. O tom vem da consequência: "voce" se algo
  // pode se perder, "anda" se começa trabalho, "dia" se só mostra ou ajusta.
  function janela(dlg, { tom = "dia", titulo, corpo: conteudo, botoes, larga = false, arte }) {
    dlg.className = "janela" + (larga ? " larga" : "");
    dlg.dataset.tom = tom;
    dlg.setAttribute("aria-label", [titulo].flat().join(" "));
    dlg.replaceChildren(
      h(
        "header",
        { class: "janela-topo" },
        cartaz(titulo, { nivel: 2 }),
        botao("Fechar", () => dlg.close(), { icone: "fechar", tipo: "quieto" }),
      ),
      h("div", { class: "janela-corpo" }, arte ? h("div", { class: "janela-arte", "aria-hidden": "true" }, arte) : null, conteudo),
      ...(botoes ? [h("footer", { class: "janela-pe", "data-tom": "preto" }, botoes)] : []),
    );
    fecharFora(dlg);
    if (!dlg.open) dlg.showModal();
    return dlg;
  }

  // Pergunta de sim ou não, numa faixa que corta a tela. Resolve true ou false.
  function confirmar({ titulo, texto, acao, tom = "voce", arte }) {
    return new Promise((ok) => {
      const dlg = h(
        "dialog",
        { class: "confirma", "data-tom": tom, "aria-label": titulo },
        cartaz(titulo, { nivel: 2 }),
        h(
          "div",
          { class: "confirma-corpo" },
          h("p", { class: "texto" }, texto),
          acoes(
            botao("Cancelar", () => dlg.close(), { autofocus: true }),
            botao(acao, () => dlg.close("sim"), { tipo: "primary" }),
          ),
        ),
        arte ? h("div", { class: "confirma-arte", "aria-hidden": "true" }, arte) : null,
      );
      dlg.addEventListener("close", () => {
        dlg.remove();
        ok(dlg.returnValue === "sim");
      });
      fecharFora(dlg);
      document.body.append(dlg);
      dlg.showModal();
    });
  }

  return {
    desenho, posto, toco, bicho, bichoDe, ramo, viga, broto, cena, icone, linhasDoNome, cartaz, botao, acoes, campo, opcao,
    escolha, marca, aviso, linha, linhas, galhos, grupo, dados, dobra, quadro, quadros, tela, palco, estado, espera,
    fecharFora, janela, confirmar,
  };
})();

for (const el of document.querySelectorAll("[data-icone]")) el.append(UI.icone(el.dataset.icone));
