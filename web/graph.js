"use strict";

// Visão Mapa: as notas do Vault viram um bosque. Cada frente é uma árvore com o
// nome no chão; worktrees são as copas; savepoints, diários e notas brotam do
// tronco, dos mais antigos embaixo aos mais novos em cima. Worktree que nenhuma
// frente liga é uma muda, plantada na última fileira. As mesmas notas dão sempre
// o mesmo desenho. Estado na URL: no (seleção), center, depth, mentions, diario.

const KIND_LABEL = {
  worktree: "Worktree",
  kanban: "Frente",
  savepoint: "Savepoint",
  diario: "Diário",
  doc: "Outra nota",
};
const LARGURA = 960; // do bosque inteiro, em unidades do SVG
const NOMES_ATE = 24; // acima disto, só frentes e worktrees mostram o nome
const mapa = { seq: 0, timer: 0, zoom: 1, chave: "", grafo: null, bosque: null };

const semMd = (id) => (id || "").replace(/\.md$/i, "");

function graphParams() {
  const p = new URLSearchParams(location.search);
  return {
    sel: p.get("no") || "",
    center: p.get("center") || "",
    depth: p.get("depth") === "2" ? 2 : 1,
    mentions: p.get("mentions") !== "0",
    diario: p.get("diario") === "1",
  };
}

function setGraphParams(patch, push) {
  const p = new URLSearchParams(location.search);
  p.set("view", "map");
  p.delete("wt");
  for (const [k, v] of Object.entries(patch)) {
    if (v === "" || v == null) p.delete(k);
    else p.set(k, v);
  }
  history[push ? "pushState" : "replaceState"](null, "", "?" + p);
  renderFeatures();
}

// Abre o mapa numa nota e nas ligações dela (usado pelo leitor).
function showInGraph(id) {
  view = "map";
  foco = null;
  setGraphParams({ center: id, no: id }, true);
  window.scrollTo({ top: 0 });
}

function renderGraph(box, items) {
  const opt = graphParams();
  if (!state?.vault || previewOnly()) {
    box.replaceChildren(
      UI.estado("vazio", ["O mapa vem", "do Vault"], "Defina vault.path no config.json para ver frentes, worktrees e notas ligadas."),
    );
    return;
  }
  const seeds = opt.center ? [opt.center] : items.map(({ wt }) => wt.connection?.note).filter(Boolean);
  if (!seeds.length) {
    box.replaceChildren(
      UI.estado("busca", ["Nada", "no mapa"], "Nenhuma worktree com nota no Vault para esta busca.", [UI.botao("Limpar busca", limparFiltros, { tipo: "primary" })]),
    );
    return;
  }
  // Selecionar um nó só repinta; o grafo só é relido quando a pergunta muda.
  const chave = JSON.stringify([seeds, opt.depth, opt.mentions, opt.diario]);
  if (mapa.grafo && mapa.chave === chave) {
    pintarMapa(box, opt);
    return;
  }
  if (!mapa.grafo) box.replaceChildren(UI.estado("carregando", ["Lendo", "as notas"]));
  clearTimeout(mapa.timer);
  // A busca re-renderiza a cada tecla: espera parar de digitar.
  mapa.timer = setTimeout(() => lerGrafo(box, seeds, opt, chave, false), mapa.grafo ? 180 : 0);
}

async function lerGrafo(box, seeds, opt, chave, refresh) {
  const seq = ++mapa.seq;
  const q = new URLSearchParams();
  for (const s of seeds) q.append("seed", s);
  q.set("depth", opt.depth);
  q.set("mentions", opt.mentions ? "1" : "0");
  q.set("diario", opt.diario ? "1" : "0");
  if (refresh) q.set("refresh", "1");
  try {
    const g = await getJSON("/api/graph?" + q);
    if (seq !== mapa.seq || view !== "map") return;
    if (!g.nodes.length) throw new Error("Esta nota não está em " + vaultScope() + ".");
    Object.assign(mapa, { grafo: g, chave, bosque: plantar(g, opt.center) });
    pintarMapa(box, graphParams());
  } catch (err) {
    if (seq !== mapa.seq || view !== "map") return;
    mapa.grafo = null;
    box.replaceChildren(
      UI.estado("erro", ["O mapa", "não abriu"], err.message, [
        UI.botao("Tentar de novo", () => lerGrafo(box, seeds, opt, chave, true), { tipo: "primary" }),
        opt.center ? UI.botao("Ver o bosque todo", () => setGraphParams({ center: "", no: "" }, true)) : null,
      ]),
    );
  }
}

// ---------- plantio: onde cada nota fica ----------

const largNome = (n) => n.rotulo.length * 10.6 + 26;
const largNota = (n) => n.rotulo.length * 8.4 + 18;
const curto = (t, n) => (t.length > n ? t.slice(0, n - 1) + "…" : t);

// Divide as notas em árvores: frentes primeiro; o que não chega a uma frente por
// link vira árvore própria (duas notas ou mais) ou muda (uma só).
function arvores(g, center) {
  const nos = new Map(
    g.nodes.map((n) => [n.id, { ...n, rotulo: curto(n.label, n.kind === "worktree" ? 28 : 22), viz: new Set(), links: [], pai: null, raiz: null }]),
  );
  for (const e of g.edges) {
    const a = nos.get(e.from), b = nos.get(e.to);
    a.viz.add(b.id);
    b.viz.add(a.id);
    if (e.kind === "link") {
      a.links.push(b);
      b.links.push(a);
    }
  }
  const crescer = (raizes) => {
    let fronteira = raizes;
    for (const r of raizes) r.raiz = r;
    while (fronteira.length) {
      const prox = [];
      for (const n of fronteira)
        for (const v of n.links)
          if (!v.raiz) {
            v.raiz = n.raiz;
            v.pai = n;
            prox.push(v);
          }
      fronteira = prox;
    }
  };
  const lista = [...nos.values()];
  const raizes = lista.filter((n) => n.kind === "kanban");
  crescer(raizes);
  const soltas = lista.filter((n) => !n.raiz && n.links.length);
  soltas.sort((a, b) => (b.id === center) - (a.id === center) || b.links.length - a.links.length || (a.id < b.id ? -1 : 1));
  for (const n of soltas)
    if (!n.raiz) {
      raizes.push(n);
      crescer([n]);
    }
  return {
    nos,
    mudas: lista.filter((n) => !n.raiz),
    arvores: raizes.map((r) => ({
      raiz: r,
      copas: lista.filter((n) => n.raiz === r && n !== r && n.kind === "worktree"),
      notas: lista.filter((n) => n.raiz === r && n !== r && n.kind !== "worktree").sort((a, b) => (a.label < b.label ? -1 : 1)),
    })),
  };
}

function plantar(g, center) {
  const { nos, mudas, arvores: todas } = arvores(g, center);
  const nomes = g.nodes.length <= NOMES_ATE;
  const passo = nomes ? 86 : 50;

  // Medidas de cada árvore, com o chão em y = 0 e o tronco em x = 0.
  for (const t of todas) {
    const lados = { "-1": [], 1: [] };
    for (const n of [...t.notas.filter((n) => n.pai === t.raiz), ...t.notas.filter((n) => n.pai !== t.raiz)]) {
      const doPai = n.pai !== t.raiz && n.pai.lado;
      n.lado = doPai || (lados[-1].length <= lados[1].length ? -1 : 1);
      lados[n.lado].push(n);
      n.dx = n.lado * (nomes ? 178 - (lados[n.lado].length % 2) * 26 : lados[n.lado].length % 2 ? 118 : 200);
      n.dy = -(nomes ? 84 : 64) - (lados[n.lado].length - 1) * passo - (n.lado > 0 ? passo * 0.3 : 0);
    }
    const linhas = Math.max(lados[-1].length, lados[1].length);
    t.garfo = -Math.max(150, linhas ? 84 + linhas * passo : 0);
    const fileiras = [[]];
    let soma = 0;
    for (const n of t.copas) {
      n.larg = Math.max(156, largNome(n) + 22);
      if (soma + n.larg > 640 && fileiras[0].length) {
        fileiras.unshift([]);
        soma = 0;
      }
      fileiras[0].push(n);
      soma += n.larg;
    }
    let larg = Math.max(260, t.notas.length ? (nomes ? 2 * (178 + 78) : 500) : 0);
    fileiras.reverse().forEach((f, j) => {
      const total = f.reduce((s, n) => s + n.larg, 0);
      let x = -total / 2;
      f.forEach((n, i) => {
        n.dx = x + n.larg / 2;
        n.dy = t.garfo - 76 - j * 210 - (f.length > 1 ? (i % 2 ? 0 : 44) : 20);
        x += n.larg;
      });
      larg = Math.max(larg, total + 10);
    });
    t.larg = Math.min(LARGURA, larg);
    t.alto = t.copas.length ? -t.garfo + 76 + (fileiras.length - 1) * 210 + 44 + 176 : -t.garfo + 150;
    t.corpo = Math.min(54, (t.larg * 0.94) / (Math.max(4, curto(t.raiz.label, 26).length) * 0.66));
  }

  // Fileiras de árvores, uma embaixo da outra, cada uma com o seu chão.
  const andares = [];
  for (const t of todas) {
    let a = andares.find((x) => x.larg + t.larg <= LARGURA);
    if (!a) andares.push((a = { larg: 0, arvores: [] }));
    a.arvores.push(t);
    a.larg += t.larg;
  }
  const celulas = [], CHAO = 84, VAO = 10;
  let y = 0;
  const ceu = (alto, cols, k) => {
    const linhas = Math.max(1, Math.round(alto / 196));
    for (let l = 0; l < linhas; l++)
      for (let c = 0; c < cols; c++) {
        const w = (LARGURA - VAO * (cols - 1)) / cols, a = (alto - VAO * (linhas - 1)) / linhas;
        celulas.push({ x: c * (w + VAO), y: y + l * (a + VAO), w, h: a, c, l: celulas.length ? k + l : l, base: [1, 3, 2, 4, 1, 2, 3][(c * 3 + l * 5 + k) % 7] });
      }
    return linhas;
  };
  let k = 0;
  for (const a of andares) {
    const alto = Math.max(...a.arvores.map((t) => t.alto));
    k += ceu(alto + 8, 5, k);
    a.chao = y + alto;
    const sobra = (LARGURA - a.larg) / a.arvores.length;
    let x = 0;
    for (const t of a.arvores) {
      t.x = x + (t.larg + sobra) / 2;
      x += t.larg + sobra;
      Object.assign(t.raiz, { x: t.x, y: a.chao + 46, ax: t.x, ay: a.chao + t.garfo });
      for (const n of [...t.copas, ...t.notas]) {
        // A placa nunca sai da folha do mapa.
        const meia = n.kind === "worktree" ? largNome(n) / 2 : 40;
        n.x = Math.min(LARGURA - meia - 4, Math.max(meia + 4, t.x + n.dx));
        n.y = a.chao + n.dy;
        n.ax = n.x;
        n.ay = n.y;
      }
    }
    y = a.chao + CHAO;
  }
  // Mudas: sem ligação com frente nenhuma, em ordem, quatro por fileira.
  const canteiros = [];
  for (let i = 0; i < mudas.length; i += 4) {
    const f = mudas.slice(i, i + 4), cols = Math.max(f.length, 3);
    y += VAO;
    k += ceu(140, cols, k);
    f.forEach((n, j) => {
      const w = (LARGURA + VAO) / cols;
      Object.assign(n, { muda: true, x: j * w + (w - VAO) / 2, y: y + 162 });
      n.ax = n.x;
      n.ay = y + 60;
    });
    canteiros.push(y + 136);
    y += 188;
  }
  return { nos, todas, andares, celulas, canteiros, nomes, alto: y };
}

// ---------- desenho ----------

function desenharBosque(b, sel, infoDe) {
  const eleito = b.nos.get(sel);
  const tomDe = (n) => {
    const s = n && n.kind === "worktree" && infoDe(n)?.s;
    return s && s.grupo !== "fim" ? s.grupo : "dia";
  };
  const perto = (n) => !!eleito && (n === eleito || eleito.viz.has(n.id));

  // O campo assume a cor do nó: forte no quadro dele, média ao redor, clara no resto.
  const dentro = (c, n) => n.ax >= c.x - 5 && n.ax < c.x + c.w + 5 && n.ay >= c.y - 5 && n.ay < c.y + c.h + 5;
  const casa = eleito && b.celulas.find((c) => dentro(c, eleito));
  const vizinhas = eleito ? [...eleito.viz].map((id) => b.nos.get(id)) : [];
  const celulas = b.celulas.map((c) => {
    let cor = "dia-" + c.base;
    if (eleito) {
      const lado = casa && Math.max(Math.abs(c.c - casa.c), Math.abs(c.l - casa.l)) === 1;
      cor = tomDe(eleito) + (c === casa ? "-1" : lado || vizinhas.some((n) => dentro(c, n)) ? "-2" : "-3");
    }
    return svg("rect", { class: "cor " + cor, x: c.x, y: c.y, width: c.w, height: c.h });
  });

  const madeira = [], seiva = [];
  const ligar = (de, para, medidas) => {
    const g = MADEIRA.galhada(de, para.pt, { s: para.id, ...medidas });
    madeira.push(svg("path", { d: g.d }));
    if (eleito && (para.n === eleito || para.de === eleito) && perto(para.n) && perto(para.de))
      seiva.push(svg("path", { class: "seiva cor-linha " + tomDe(eleito) + "-3", d: g.meio }));
  };
  for (const a of b.andares) {
    const R = MADEIRA.sorteio("chao" + a.chao);
    const topo = Array.from({ length: 9 }, (_, i) => [(i * LARGURA) / 8, a.chao + 4 + R.entre(-5, 5)]);
    madeira.push(svg("path", { d: MADEIRA.suave(topo) + `L${LARGURA} ${a.chao + 84}L0 ${a.chao + 84}Z` }));
    for (const t of a.arvores) {
      const grosso = Math.min(58, 30 + (t.copas.length + t.notas.length) * 2.4);
      const garfo = a.chao + t.garfo;
      madeira.push(svg("path", { d: MADEIRA.tronco(t.x, a.chao, garfo - 4, grosso, t.raiz.id, t.copas.length ? 0.86 : 0.5) }));
      // Frente sem worktree: o tronco termina em ramos finos, sem copa.
      if (!t.copas.length)
        for (const [i, [dx, dy]] of [[-92, -84], [-26, -128], [44, -112], [104, -66]].entries())
          ligar([t.x, garfo + 8], { pt: [t.x + dx, garfo + dy], id: t.raiz.id + i }, { w1: grosso * 0.4, w2: 2.5, curva: dx > 0 ? -0.16 : 0.16, ramos: 3 });
      for (const n of t.copas) {
        const pt = [n.x, n.y + 10];
        // Toda copa nasce do tronco; a ligação com a nota aparece como cipó.
        ligar([t.x, garfo + 14], { pt, id: n.id, n, de: t.raiz }, { w1: grosso * (t.copas.length > 1 ? 0.74 : 0.86), w2: 10, curva: n.dx > 0 ? -0.14 : 0.14, ramos: 2 });
      }
      for (const n of t.notas) {
        const pt = [n.x, n.y - 22];
        if (n.pai === t.raiz) ligar([t.x + n.lado * grosso * 0.2, n.y + 22], { pt, id: n.id, n, de: n.pai }, { w1: 17, w2: 4, curva: -0.16 * n.lado, ramos: 1 });
        else ligar([n.pai.ax, n.pai.ay], { pt, id: n.id, n, de: n.pai }, { w1: 7, w2: 3, curva: 0.12, ramos: 0 });
      }
    }
  }
  for (const y of b.canteiros) madeira.push(svg("rect", { x: 0, y, width: LARGURA, height: 54 }));

  // Ligações que não couberam na madeira: cipó (link) e pontos soltos (menção).
  const fios = [];
  for (const e of mapa.grafo.edges) {
    const a = b.nos.get(e.from), c = b.nos.get(e.to);
    const naMadeira = (x, y) => x.pai === y && (x.kind !== "worktree" || y === x.raiz);
    if (e.kind === "link" && (naMadeira(a, c) || naMadeira(c, a))) continue;
    const viva = eleito && (a === eleito || c === eleito);
    if (!viva && !b.nomes) continue;
    fios.push(
      svg("path", {
        class: "fio-" + (e.kind === "link" ? "link" : "mencao") + (viva ? " vivo" : ""),
        d: MADEIRA.suave(MADEIRA.eixo([a.ax, a.ay], [c.ax, c.ay], a.ax < c.ax ? 0.14 : -0.14, 6)),
      }),
    );
  }

  return svg(
    "svg",
    { class: "bosque", viewBox: `0 0 ${LARGURA} ${Math.ceil(b.alto)}`, role: "group", "aria-label": "Mapa de notas" },
    celulas,
    madeira,
    fios,
    seiva,
    [...b.nos.values()].map((n) => desenharNo(n, b, n === eleito, perto(n), infoDe(n), tomDe(n))),
  );
}

function placa(x, y, w, a, texto, classe, cls) {
  return svg(
    "g",
    { class: "placa " + cls },
    svg("rect", { class: classe, x: x - w / 2, y: y - a / 2, width: w, height: a }),
    svg("text", { x, y: y + a * 0.17, "text-anchor": "middle" }, texto),
  );
}

function desenharNo(n, b, atual, perto, info, tom) {
  const t = b.todas.find((x) => x.raiz === n);
  const art = [];
  let rotulo;
  if (t) {
    const texto = curto(n.label, 26), w = Math.min(LARGURA, texto.length * t.corpo * 0.64 + 28);
    rotulo = placa(n.x, n.y, w, 60, texto, atual ? "cor dia-3" : "terra", "frente" + (atual ? " atual" : ""));
    rotulo.lastChild.style.fontSize = t.corpo.toFixed(1) + "px";
    rotulo.lastChild.setAttribute("y", n.y + t.corpo * 0.34);
  } else if (n.kind === "worktree") {
    const s = info?.s, fim = s?.grupo === "fim";
    const base = n.muda ? n.y - 24 : n.y + 4;
    if (fim) {
      const tc = UI.toco();
      for (const [k, v] of Object.entries({ x: n.x - 60, y: base - 84, width: 120, height: 86 })) tc.setAttribute(k, v);
      art.push(tc);
    } else if (tom === "voce") art.push(n.muda ? UI.posto("seca", n.x, base, 106) : UI.posto("seca", n.x, base, 84, { corte: 376 }));
    else if (tom === "anda") art.push(n.muda ? UI.posto("rala", n.x, base, 108) : UI.posto("rala", n.x, base + 14, 116, { corte: 560 }));
    else art.push(UI.posto(especie(info?.wt.repo), n.x, base, n.muda ? 106 : 122));
    if (s?.agente && !fim) {
      const voa = trabalha(s.agente), nome = UI.bichoDe(s.agente.agent);
      const bx = n.x + (n.muda ? 74 : voa ? 78 : 34), by = base - (n.muda ? 40 : voa ? 62 : 74);
      art.push(
        voa
          ? svg("g", { class: "voando " + nome }, nome === "corvo" ? [svg("g", { class: "arte" }, UI.posto("sobe", bx, by, 58)), svg("g", { class: "arte" }, UI.posto("desce", bx, by, 58))] : UI.posto(nome, bx, by, 54))
          : UI.posto(nome, bx, by, 58),
      );
    }
    rotulo = placa(n.x, n.y, largNome(n), 34, n.rotulo, atual ? "" : fim ? "terra" : "cor " + tom + "-1", "worktree" + (atual ? " atual" : "") + (fim ? " acabou" : ""));
  } else {
    const y = n.muda ? n.y - 40 : n.y + 26;
    if (n.kind === "savepoint") art.push(UI.posto("folha", n.x, y, 50, { gira: ((MADEIRA.semente(n.id) % 40) - 20) }));
    else if (n.kind === "diario") art.push(UI.posto("bolota", n.x, y - 4, 44));
    else art.push(svg("circle", { class: "brotinho", cx: n.x, cy: y - 34, r: 9 }));
    const nome = b.nomes || atual || perto || n.muda;
    rotulo = placa(n.x, n.muda ? n.y : n.y + 42, largNota(n), 26, n.rotulo, atual ? "" : "claro", "nota" + (atual ? " atual" : "") + (nome ? "" : " calada"));
  }
  const abrir = () => (atual ? openDoc(n.id) : selecionarNo(n.id));
  const no = svg(
    "g",
    {
      class: "no",
      tabindex: 0,
      role: "button",
      "aria-pressed": String(atual),
      "aria-label": KIND_LABEL[n.kind] + " " + (n.title || n.label) + (atual ? ", abrir a nota" : ""),
    },
    svg("title", {}, (n.title || n.label) + (atual ? "\nClique para ler" : "")),
    // Área de clique: a silhueta tem vãos entre os galhos.
    t ? null : svg("rect", { class: "alvo", ...(n.kind === "worktree" ? { x: n.x - 56, y: n.y - 134, width: 150, height: 134 } : { x: n.x - 28, y: n.y - (n.muda ? 90 : 26), width: 56, height: 58 }) }),
    art,
    rotulo,
  );
  no.dataset.k = "no-" + n.id;
  no.addEventListener("click", abrir);
  no.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    abrir();
  });
  return no;
}

const selecionarNo = (id) => setGraphParams({ no: id });

// ---------- tela ----------

const PONTA = { savepoint: "folha", diario: "bolota", kanban: "figueira", doc: "folhas" };

function pintarMapa(box, opt) {
  const { grafo: g, bosque: b } = mapa;
  // As cores vêm das worktrees de agora: ligadas às notas pelo caminho gerado.
  const info = new Map();
  const juntar = (wt, f, removida) => {
    const id = semMd(notePath(wt.connection?.note));
    if (id && !info.has(id)) info.set(id, { wt, f, s: situacao(wt, removida) });
  };
  for (const { wt, f } of itensAtivos()) juntar(wt, f, false);
  for (const wt of state.archived || []) juntar(wt, { name: wt.feature, workspaces: [] }, true);
  const infoDe = (n) => info.get(semMd(n.id));

  const eleito = b.nos.get(opt.sel) || [...b.nos.values()].find((n) => opt.sel && semMd(n.id) === semMd(opt.sel));
  const tecla = document.activeElement?.dataset?.k;
  const rolagem = box.querySelector(".mapa-folha");
  const antes = rolagem ? [rolagem.scrollLeft, rolagem.scrollTop] : null;
  const folha = h("div", { class: "mapa-folha" }, desenharBosque(b, eleito?.id, infoDe));
  const zoom = (z) => {
    const [x, y] = [(folha.scrollLeft + folha.clientWidth / 2) / folha.scrollWidth, (folha.scrollTop + folha.clientHeight / 2) / folha.scrollHeight];
    mapa.zoom = Math.min(3, Math.max(1, z));
    folha.style.setProperty("--zoom", mapa.zoom);
    folha.classList.toggle("perto", mapa.zoom > 1);
    // O centro da vista continua no centro.
    if (folha.isConnected) folha.scrollTo(x * folha.scrollWidth - folha.clientWidth / 2, y * folha.scrollHeight - folha.clientHeight / 2);
  };
  zoom(mapa.zoom);
  const caixa = (nome, on, texto) =>
    UI.opcao(h("input", { type: "checkbox", "data-k": "map-" + nome, checked: on, onchange: (e) => setGraphParams({ [nome]: e.target.checked ? "1" : "0" }) }), texto);

  box.replaceChildren(
    h(
      "div",
      { class: "tela mapa" },
      h(
        "section",
        { class: "mapa-lado", "aria-label": "Mapa de notas" },
        folha,
        h(
          "div",
          { class: "mapa-barra", "data-tom": "preto" },
          UI.escolha("Profundidade", [[1, "1"], [2, "2"]], opt.depth, (d) => setGraphParams({ depth: d === 2 ? "2" : "" })),
          caixa("mentions", opt.mentions, "Menções"),
          caixa("diario", opt.diario, "Diários"),
          UI.botao("Afastar", () => zoom(mapa.zoom / 1.4), { icone: "menos" }),
          UI.botao("Aproximar", () => zoom(mapa.zoom * 1.4), { icone: "mais" }),
          UI.botao("Reler o Vault", () => lerGrafo(box, JSON.parse(mapa.chave)[0], opt, mapa.chave, true), { tipo: "quieto" }),
          h(
            "span",
            { class: "mapa-conta" },
            plural(g.nodes.length, "nota", "notas") + ", " + plural(g.edges.length, "ligação", "ligações") + (g.truncated ? ", cortado para caber" : ""),
          ),
        ),
      ),
      h("div", { class: "fila" }, painelDoMapa(eleito, b, infoDe, opt)),
    ),
  );
  // Tela estreita: abre no nó escolhido, ou no tronco, e não na borda.
  if (antes) folha.scrollTo(...antes);
  else folha.scrollLeft = ((eleito ? eleito.ax : LARGURA / 2) / LARGURA) * folha.scrollWidth - folha.clientWidth / 2;
  if (tecla) box.querySelector('[data-k="' + CSS.escape(tecla) + '"]')?.focus({ preventScroll: true });
}

function painelDoMapa(n, b, infoDe, opt) {
  const todos = [...b.nos.values()];
  const linhaDe = (x) => {
    const i = x.kind === "worktree" ? infoDe(x) : null;
    return UI.linha({
      nome: x.kind === "savepoint" || x.kind === "diario" ? x.title || x.label : x.label,
      ponta: i ? (i.s.grupo === "fim" ? "toco" : especie(i.wt.repo)) : PONTA[x.kind],
      texto: i ? fraseDe(i.s) : KIND_LABEL[x.kind],
      vivo: !!i?.s.since,
      chave: "lista-" + x.id,
      onclick: () => selecionarNo(x.id),
    });
  };
  const tudo = opt.center ? UI.botao("Ver o bosque todo", () => setGraphParams({ center: "", no: "" }, true)) : null;
  if (!n) {
    const wts = todos.filter((x) => x.kind === "worktree"), outras = todos.filter((x) => x.kind !== "worktree");
    return [
      UI.palco({
        id: "mapa-foco",
        tom: "dia",
        rotulo: "Todas as notas",
        titulo: UI.cartaz("Todas as notas"),
        arvore: UI.desenho("figueira"),
        corpo: [h("p", { class: "frase" }, plural(b.todas.length, "árvore", "árvores") + " e " + plural(wts.length, "worktree", "worktrees")), h("p", {}, "Escolha uma copa, folha ou frente."), tudo],
      }),
      wts.length ? UI.grupo({ tom: "dia", titulo: "Worktrees no mapa", itens: wts.map(linhaDe) }) : null,
      outras.length ? h("div", { class: "grupo", "data-tom": "dia" }, UI.dobra(plural(outras.length, "outra nota", "outras notas"), UI.galhos(outras.map(linhaDe)))) : null,
    ];
  }
  const i = n.kind === "worktree" ? infoDe(n) : null;
  const ativa = i && i.s.grupo !== "fim";
  const viz = [...n.viz].map((id) => b.nos.get(id));
  return [
    UI.palco({
      id: "mapa-foco",
      tom: ativa ? i.s.grupo : "dia",
      rotulo: n.label,
      titulo: UI.cartaz(n.label),
      arvore: i ? arvoreDe(i) : UI.desenho(PONTA[n.kind]),
      corpo: [
        h("p", { class: i?.s.since ? "frase vivo" : "frase" }, i ? fraseDe(i.s) : n.title && n.title !== n.label ? n.title : KIND_LABEL[n.kind]),
        h("p", {}, KIND_LABEL[n.kind] + (viz.length ? ", ligada a " + plural(viz.length, "nota", "notas") : ", sem ligações ainda")),
        UI.acoes(
          ativa
            ? UI.botao(
                "Abrir worktree",
                () => {
                  view = "cards";
                  focar(chaveDe(i.wt));
                },
                { tipo: "primary" },
              )
            : null,
          UI.botao("Ler nota", () => openDoc(n.id), { tipo: ativa ? "" : "primary" }),
          semMd(opt.center) === semMd(n.id) ? null : UI.botao("Só as ligações dela", () => setGraphParams({ center: n.id, no: n.id }, true)),
          tudo || UI.botao("Soltar seleção", () => setGraphParams({ no: "" })),
        ),
      ],
    }),
    viz.length ? UI.grupo({ tom: "dia", titulo: "Ligadas a ela", itens: viz.map(linhaDe) }) : null,
  ];
}
