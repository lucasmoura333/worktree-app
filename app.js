"use strict";

const HEADERS = { "Content-Type": "application/json", "X-WT": "1" };

async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error((await r.text()) || r.statusText);
  return r.json();
}

async function postJSON(url, body) {
  const r = await fetch(url, {
    method: "POST",
    headers: HEADERS,
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error((await r.text()) || r.statusText);
  return r.json();
}

let state = null;
// Pasta do Vault que o servidor lê e escreve (vault.scope no config).
// Prévia sem leitor/mapa (a prévia estática do GitHub Pages lê as notas de exemplo).
const previewOnly = () => !!(state && state.demo && !state.docsPreview);
const vaultScope = () => (state && state.vaultScope) || "worktree-app";
let busy = false;
const sel = {}; // repo -> { checked, mode, base, branch }
const branches = {}; // repo -> [{ name, remote, date }]

// ---------- log ----------

function logLine(ev) {
  const box = $("#log-body");
  const cmd = /^git /.test(ev.msg || "") ? " cmd" : "";
  const line = h(
    "div",
    { class: "l-" + (ev.level || "info") + cmd },
    h("span", { class: "t" }, (ev.t || new Date().toLocaleTimeString("pt-BR")) + " "),
    ev.repo ? h("span", { class: "r" }, "[" + ev.repo + "] ") : null,
    ev.level === "done" ? (ev.ok ? "✔ " : "✖ ") : null,
    h("span", { class: "m" }, ev.msg),
  );
  const atBottom = box.scrollTop + box.clientHeight >= box.scrollHeight - 8;
  box.append(line);
  if (atBottom) box.scrollTop = box.scrollHeight;
  // Recolhida, a barra mostra a última linha; erro abre o painel sozinho.
  const last = $("#log-last");
  last.textContent = (ev.repo ? ev.repo + ": " : "") + ev.msg;
  last.className = "l-" + (ev.level === "done" && !ev.ok ? "error" : ev.level || "info");
  if (ev.level === "error" || (ev.level === "done" && !ev.ok)) toggleLog(true);
}

function toggleLog(open) {
  $("#log-painel").hidden = !open;
  $("#log-toggle").setAttribute("aria-expanded", String(open));
  if (open) $("#log-body").scrollTop = $("#log-body").scrollHeight;
}

function setBusy(v) {
  busy = v;
  document.body.classList.toggle("busy", v);
  $("#log-broto").replaceChildren(...(v ? [UI.broto()] : []));
  updateCreate();
}

// stream lê a resposta NDJSON de uma operação e joga cada evento no log.
async function stream(url, body) {
  if (busy || state?.demo) return false;
  setBusy(true);
  let ok = false;
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify(body),
    });
    if (!r.ok) {
      logLine({ level: "error", msg: (await r.text()) || r.statusText });
      return false;
    }
    const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += value;
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const raw = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!raw) continue;
        const ev = JSON.parse(raw);
        if (ev.level === "done") ok = !!ev.ok;
        logLine(ev);
      }
    }
  } catch (e) {
    logLine({ level: "error", msg: e.message });
  } finally {
    setBusy(false);
    await refresh();
  }
  return ok;
}

// ---------- estado ----------

let lastVaultError = "";

async function refresh() {
  try {
    state = await getJSON("/api/state");
  } catch (e) {
    logLine({ level: "error", msg: "estado: " + e.message });
    $("#updated").textContent = "Atualização falhou";
    if (!state)
      $("#features").replaceChildren(
        UI.estado("erro", ["O servidor", "não responde"], "Confira se o painel está rodando no terminal.", [
          UI.botao("Tentar de novo", refresh, { tipo: "primary" }),
        ]),
      );
    return;
  }
  $("#root").textContent = state.root;
  if (state.demo) {
    $("#root").textContent =
      "Prévia visual · dados de exemplo · repositórios e Vault não são alterados";
  }
  $("#btn-fetch").disabled = !!state.demo;
  $("#updated").textContent =
    "Atualizado " +
    new Date().toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    });
  if (state.vaultError && state.vaultError !== lastVaultError)
    logLine({ level: "error", msg: "Vault: " + state.vaultError });
  lastVaultError = state.vaultError || "";
  const repoFilter = $("#repo-filter");
  const selectedRepo =
    repoFilter.value || new URLSearchParams(location.search).get("repo") || "";
  repoFilter.replaceChildren(
    h("option", { value: "" }, "Todos os repos"),
    ...state.repos.map((r) => h("option", { value: r.key }, r.dir)),
  );
  repoFilter.value = selectedRepo;

  renderRepoRows();
  renderFeatures();
  schedulePlan();
  loadDiag();
}

async function loadBranches(key, force) {
  if (state?.demo) {
    branches[key] = [];
    return;
  }
  if (branches[key] && !force) return;
  try {
    branches[key] = await getJSON(
      "/api/branches?repo=" + encodeURIComponent(key),
    );
  } catch (e) {
    logLine({ level: "error", repo: key, msg: "branches: " + e.message });
    branches[key] = [];
  }
  fillDatalist(key);
}

function fillDatalist(key) {
  const dl = document.getElementById("dl-" + key);
  if (!dl) return;
  const s = sel[key];
  const list = (branches[key] || []).filter(
    (b) => s.mode === "existing" || b.remote,
  );
  dl.replaceChildren(
    ...list.map((b) => h("option", { value: b.name }, b.date)),
  );
}

// Cada repo é uma espécie, pela ordem do config.json.
const ESPECIES = ["cedro", "olmo", "cipreste", "figueira", "abeto", "carvalho", "pinheiro"];
function especie(key) {
  const i = state ? state.repos.findIndex((r) => r.key === key) : 0;
  return ESPECIES[Math.max(i, 0) % ESPECIES.length];
}

function repoDir(key) {
  const r = state && state.repos.find((x) => x.key === key);
  return r ? r.dir : key;
}

// ---------- nova feature ----------

function renderRepoRows() {
  const box = $("#repo-rows");
  const tecla = document.activeElement?.dataset?.k;
  box.replaceChildren(
    ...state.repos.map((r) => {
      const s = sel[r.key] || (sel[r.key] = { checked: false, mode: "new", base: r.base, branch: "" });
      const novo = s.mode === "new";
      const input = h("input", {
        name: "branch-" + r.key,
        "data-k": "branch-" + r.key,
        list: "dl-" + r.key,
        spellcheck: "false",
        autocomplete: "off",
        value: novo ? s.base : s.branch,
        placeholder: novo ? r.base : "branch local ou origin/…",
        oninput: (e) => {
          if (novo) s.base = e.target.value;
          else s.branch = e.target.value;
          schedulePlan();
        },
        onfocus: () => loadBranches(r.key),
      });
      const mode = h(
        "select",
        {
          name: "mode-" + r.key,
          "data-k": "mode-" + r.key,
          onchange: (e) => {
            s.mode = e.target.value;
            renderRepoRows();
            schedulePlan();
          },
        },
        h("option", { value: "new", selected: novo }, "Nova branch"),
        h("option", { value: "existing", selected: !novo }, "Branch existente"),
      );
      const cb = h("input", {
        type: "checkbox",
        "data-k": "repo-" + r.key,
        checked: s.checked,
        disabled: !!r.error,
        onchange: (e) => {
          s.checked = e.target.checked;
          if (s.checked) loadBranches(r.key);
          renderRepoRows();
          schedulePlan();
        },
      });
      return h(
        "div",
        { class: "repo" },
        h(
          "div",
          { class: "repo-nome" },
          UI.opcao(cb, h("b", {}, r.dir), h("span", { "data-plano": r.key }, r.error || "")),
          UI.desenho(especie(r.key), { class: "ponta" }),
        ),
        s.checked
          ? h(
              "div",
              { class: "repo-campos" },
              UI.campo("Modo", mode),
              UI.campo(novo ? "Partir de" : "Branch", [input, h("datalist", { id: "dl-" + r.key })]),
            )
          : null,
      );
    }),
  );
  for (const r of state.repos) fillDatalist(r.key);
  if (tecla) box.querySelector('[data-k="' + CSS.escape(tecla) + '"]')?.focus();
  pintarCriacao();
}

// A cena da criação: uma árvore por repo marcado, com a porta no chão.
function pintarCriacao() {
  const nome = $("#feature").value.trim();
  const marcados = state ? state.repos.filter((r) => sel[r.key]?.checked) : [];
  $("#create-cena").replaceChildren(
    h("div", { class: "nova-grade" }, Array.from({ length: 7 }, () => h("i"))),
    h("p", {}, nome || "sua feature"),
    h(
      "div",
      { class: "nova-mudas" },
      marcados.length
        ? marcados.map((r) => {
            const it = lastPlan?.items.find((x) => x.repo === r.key);
            return h("div", {}, UI.desenho(especie(r.key)), h("b", {}, r.dir), h("span", {}, it?.port ? "porta " + it.port : ""));
          })
        : h("div", {}, UI.desenho("bolotad"), h("b", {}, "Marque um repo"), h("span", {}, "Cada um vira uma árvore")),
    ),
  );
}

function buildReq() {
  return {
    feature: $("#feature").value.trim(),
    repos: state
      ? state.repos
          .filter((r) => sel[r.key] && sel[r.key].checked)
          .map((r) => {
            const s = sel[r.key];
            return {
              key: r.key,
              mode: s.mode,
              base: s.mode === "new" ? s.base : "",
              branch: s.mode === "existing" ? s.branch : "",
            };
          })
      : [],
    install: $("#opt-install").checked,
    fetch: $("#opt-fetch").checked,
    tasks: $("#opt-tasks").checked,
    workspace: $("#opt-ws").checked,
  };
}

let planTimer = 0;
let planSeq = 0;
let lastPlan = null;

function schedulePlan() {
  ++planSeq;
  lastPlan = null;
  updateCreate();
  clearTimeout(planTimer);
  planTimer = setTimeout(runPlan, 250);
}

async function runPlan() {
  if (state?.demo) {
    $("#plan").replaceChildren(h("p", {}, "Prévia visual: criação desativada."));
    pintarCriacao();
    return;
  }
  const req = buildReq();
  const box = $("#plan");
  if (!req.feature || !req.repos.length) {
    lastPlan = null;
    for (const el of document.querySelectorAll("[data-plano]"))
      if (!state.repos.find((r) => r.key === el.dataset.plano)?.error) el.replaceChildren();
    box.replaceChildren(h("p", {}, "Dê um nome e marque ao menos um repo."));
    pintarCriacao();
    updateCreate();
    return;
  }
  const seq = ++planSeq;
  let plan;
  try {
    plan = await postJSON("/api/plan", req);
  } catch (e) {
    if (seq === planSeq) {
      lastPlan = null;
      box.replaceChildren(UI.aviso(e.message));
      updateCreate();
    }
    return;
  }
  if (seq !== planSeq) return;
  lastPlan = plan;
  renderPlan(plan, req);
  updateCreate();
}

function renderPlan(plan, req) {
  for (const it of plan.items) {
    const partes = ["Pasta " + (it.folder || "?"), it.branch ? "branch " + it.branch : "", it.port ? "porta " + it.port : ""];
    $('[data-plano="' + CSS.escape(it.repo) + '"]')?.replaceChildren(
      partes.filter(Boolean).join(", "),
      ...it.problems.map((p) => UI.aviso(p)),
    );
  }
  const novas = plan.items.filter((it) => it.newBranch).length;
  const linhas = [
    plural(plan.items.length, "pasta", "pastas") + (novas ? " e " + plural(novas, "branch nova", "branches novas") : ""),
    req.tasks ? plan.tasksDir + (plan.tasksExists ? " já existe e fica como está" : " será criada") : null,
    req.workspace ? plan.workspace + (plan.workspaceExists ? " já existe e fica como está" : " será criado") : null,
  ].filter(Boolean);
  $("#plan").replaceChildren(
    h("p", {}, linhas.flatMap((l, i) => (i ? [h("br"), l] : [l]))),
    ...plan.problems.map((p) => UI.aviso(p)),
  );
  pintarCriacao();
}

function updateCreate() {
  $("#btn-create").disabled = busy || state?.demo || !lastPlan || !lastPlan.ok;
}

async function create() {
  const req = buildReq();
  logLine({ level: "info", msg: "criando " + req.feature + "…" });
  const ok = await stream("/api/create", req);
  if (ok) {
    $("#create-dlg").close();
    $("#feature").value = "";
    schedulePlan();
  }
}

// ---------- features ----------

const VIEWS = ["cards", "map", "archived", "diag"];
const viewFrom = (p) =>
  VIEWS.includes(p.get("view")) ? p.get("view") : location.hash === "#diagnostico" ? "diag" : "cards";
let view = viewFrom(new URLSearchParams(location.search));
function notePath(value) {
  return (value || "").replace(/^\[\[|\]\]$/g, "").split("|")[0];
}
function noteLabel(value) {
  const path = notePath(value);
  return path.split("/").pop() || "";
}
function noteHref(value) {
  return (
    "obsidian://open?vault=" +
    encodeURIComponent(state.vault || "") +
    "&file=" +
    encodeURIComponent(notePath(value))
  );
}
function docLink(value, label) {
  if (previewOnly() && value)
    return h(
      "span",
      { class: "doc-link", title: notePath(value) },
      label || noteLabel(value),
    );
  return value && state.vault
    ? h(
        "a",
        {
          class: "doc-link",
          href: noteHref(value),
          title: notePath(value) + " · clique lê aqui, Ctrl+clique abre no Obsidian",
          "data-note": value,
        },
        label || noteLabel(value),
      )
    : null;
}
function updatedLabel(value) {
  const date = new Date(value);
  return value && !Number.isNaN(+date)
    ? date.toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Estado desta leitura";
}
// ---------- worktrees ----------

// Visão geral: um quadro por worktree, em grupos por estado. Abrir um quadro
// põe a worktree no palco, com as outras na fila ao lado.
let foco = new URLSearchParams(location.search).get("wt"); // null: visão geral
let maisAberto = false;

const chaveDe = (wt) => wt.path || wt.repo + "/" + wt.feature;

function itensAtivos() {
  return (state?.features || []).flatMap((f) => f.worktrees.map((wt) => ({ wt, f })));
}

function haQuanto(since) {
  const t = new Date(since);
  if (Number.isNaN(+t) || t.getFullYear() < 2000) return "";
  const min = Math.floor((Date.now() - t) / 60000);
  if (min < 1) return "há menos de 1 min";
  if (min < 60) return "há " + min + " min";
  const horas = Math.floor(min / 60);
  return horas < 48 ? "há " + horas + " h" : "há " + Math.floor(horas / 24) + " dias";
}

function assinaturaAgentes() {
  return JSON.stringify([
    agentsState.agents.filter((a) => a.alive).map((a) => [a.path, agentKey(a), a.state, a.since]),
    agentsState.liveByPath || {},
  ]);
}

const GRUPOS = [
  ["voce", (n) => (n === 1 ? "1 pede você" : n + " pedem você")],
  ["anda", (n) => n + " em andamento"],
  ["dia", (n) => n + " em dia"],
  ["fim", (n) => plural(n, "removida", "removidas")],
];

const lista = (nomes) =>
  nomes.length > 2 ? nomes.slice(0, 2).join(", ") + " e mais " + (nomes.length - 2) : nomes.join(" e ");

const DIAS_PARADA = 14;

// situacao resume a worktree num grupo, numa frase e na ação que resolve. Vale a
// primeira que casar: o que trava vem antes do que anda.
function situacao(wt, removida) {
  if (removida) return { grupo: "fim", texto: "Removida, histórico preservado" };
  const vivos = liveAgentsIn(wt.path);
  const agente = (st) => vivos.find((a) => a.state === st);
  const code = { rotulo: "Abrir no Code", id: "code", run: () => openPath(wt.path, "editor") };
  const terminal = state.terminal
    ? { rotulo: "Abrir terminal", id: "terminal", run: () => launchTerminal(wt.path, "", false) }
    : code;
  const comparar = { rotulo: "Comparar", id: "comparar", livre: true, run: () => openDiff(wt) };
  const preparar = (rotulo, install) => ({
    rotulo,
    id: install ? "deps" : "arquivos",
    run: () => stream("/api/setup", { repo: wt.repo, path: wt.path, install }),
  });
  let a;
  if (wt.error) return { grupo: "voce", texto: "Não deu para ler o estado", acao: code };
  if ((a = agente("waiting")))
    return { grupo: "voce", texto: a.agent + " espera você", since: a.since, agente: a, acao: terminal };
  if (liveCount(wt.path) > 1)
    return { grupo: "voce", texto: liveCount(wt.path) + " agentes na mesma pasta", agente: vivos[0], acao: terminal };
  if ((a = agente("working")))
    return { grupo: "anda", texto: a.agent + " trabalhando", since: a.since, agente: a, acao: terminal };
  if ((a = agente("running")))
    return { grupo: "anda", texto: a.agent + " ativo, sem hook", agente: a, acao: terminal };
  a = agente("done");
  if (wt.missingFiles.length)
    return {
      grupo: "voce",
      texto: (wt.missingFiles.length === 1 ? "Falta " : "Faltam ") + lista(wt.missingFiles),
      agente: a,
      acao: preparar("Copiar " + (wt.missingFiles.length === 1 ? wt.missingFiles[0] : "arquivos locais"), false),
    };
  if (wt.missingDeps.length)
    return {
      grupo: "voce",
      texto: (wt.missingDeps.length === 1 ? "Falta instalar " : "Faltam instalar ") + lista(wt.missingDeps),
      agente: a,
      acao: preparar("Instalar dependências", true),
    };
  if (wt.unpushed > 0)
    return { grupo: "voce", conta: "commits", texto: plural(wt.unpushed, "commit", "commits") + " só nesta máquina", agente: a, acao: comparar };
  if (wt.unpushed < 0) return { grupo: "voce", texto: "Não deu para conferir os commits", agente: a, acao: code };
  if (wt.dirty > 0)
    return { grupo: "anda", conta: "alteracoes", texto: plural(wt.dirty, "alteração", "alterações") + " sem commit", agente: a, acao: code };
  if (a) return { grupo: "dia", texto: a.agent + " concluiu", agente: a, acao: code };
  const dias = wt.touchedAt ? Math.floor((Date.now() - new Date(wt.touchedAt)) / 864e5) : 0;
  if (dias > DIAS_PARADA) return { grupo: "dia", texto: "Parada há " + dias + " dias", parada: true, acao: code };
  return { grupo: "dia", texto: "Em dia", acao: code };
}

const trabalha = (a) => a.state === "working" || a.state === "running";

function fraseDe(s) {
  return [s.texto, s.since ? [" ", h("span", { "data-since": s.since }, haQuanto(s.since))] : null].flat();
}

function detalhes(wt, f) {
  const out = [];
  if (wt.error) out.push(wt.error);
  const git = [wt.dirty > 0 ? plural(wt.dirty, "alteração", "alterações") + " sem commit" : "Sem alterações"];
  if (wt.ahead) git.push(plural(wt.ahead, "commit", "commits") + " à frente");
  if (wt.behind) git.push(plural(wt.behind, "commit", "commits") + " atrás");
  if (wt.unpushed > 0) git.push(wt.unpushed + " só nesta máquina");
  if (!wt.upstream) git.push("sem upstream");
  if (!wt.error) out.push(git.join(", "));
  if (wt.missingFiles.length) out.push("Arquivos que faltam: " + wt.missingFiles.join(", "));
  if (wt.missingDeps.length) out.push("Dependências que faltam: " + wt.missingDeps.join(", "));
  if (wt.linkedDeps.length) out.push("Dependências por link: " + wt.linkedDeps.join(", "));
  if (wt.branch && !wt.branch.includes(f.name)) out.push("A branch não leva o nome da pasta");
  return out;
}

const botaoAcao = (id, rotulo, run, attrs = {}) => UI.botao(rotulo, run, { "data-k": "acao-" + id, ...attrs });

function acoesDe(wt, f, s) {
  const act = { class: "act" };
  const principal = s.acao;
  const visiveis = [
    ["code", "Code", () => openPath(wt.path, "editor"), act],
    state.terminal ? ["terminal", "Terminal", () => launchTerminal(wt.path, "", false)] : null,
    ["pasta", "Abrir pasta", () => openPath(wt.path, "explorer"), act],
    ["comparar", "Comparar", () => openDiff(wt)],
  ];
  const mais = [
    ...f.workspaces.map((ws, i) => ["ws" + i, "Abrir workspace", () => openPath(ws, "editor"), act]),
    wt.missingFiles.length
      ? ["arquivos", "Copiar arquivos locais", () => stream("/api/setup", { repo: wt.repo, path: wt.path, install: false }), act]
      : null,
    wt.missingDeps.length
      ? ["deps", "Instalar dependências", () => stream("/api/setup", { repo: wt.repo, path: wt.path, install: true }), act]
      : null,
    ["snapshot", "Snapshot agora", () => takeSnapshot(wt), act],
    ["snapshots", "Ver snapshots", () => openSnapshots(wt)],
    ["conexoes", "Editar conexões", () => editConnections(wt), { disabled: !state.vault || !!state.vaultError }],
  ];
  const botoes = (l) => l.filter((x) => x && x[0] !== principal.id).map((x) => botaoAcao(...x));
  const agentes = state.terminal
    ? (state.agentNames || []).flatMap((ag) => [
        botaoAcao("novo-" + ag, "Abrir " + ag, () => launchTerminal(wt.path, ag, false)),
        paintResume(
          botaoAcao("retomar-" + ag, "Retomar " + ag, () => launchTerminal(wt.path, ag, true), {
            "data-resume-path": wt.path,
            "data-resume-agent": ag,
          }),
        ),
      ])
    : [];
  return [
    UI.acoes(
      botaoAcao("principal", principal.rotulo, principal.run, { tipo: "primary", class: principal.livre ? "" : "act" }),
      botoes(visiveis),
    ),
    UI.dobra("Mais", UI.acoes(botoes(mais), agentes, botaoAcao("remover", "Remover feature", () => openRemove(f), act)), {
      chave: "mais",
      open: maisAberto,
      ontoggle: (e) => (maisAberto = e.target.open),
    }),
  ];
}

// A árvore do palco repete o estado: galho seco pede você, copa rala anda, copa
// da espécie do repo está em dia e toco acabou.
function arvoreDe({ wt, s }) {
  const arvore =
    s.grupo === "voce" ? UI.desenho("seca") : s.grupo === "anda" ? UI.desenho("rala") : s.grupo === "fim" ? UI.toco() : UI.desenho(especie(wt.repo));
  return [arvore, s.agente ? UI.bicho(s.agente.agent, trabalha(s.agente)) : null];
}

function branchOrfa(wt) {
  const c = diagReport?.checks?.find((x) => x.id === "branches");
  return !!wt.branch && !!c && (c.items || []).some((it) => it.repo === wt.repo && it.branch === wt.branch);
}

function palcoDe(x, corte) {
  const { wt, f, s } = x;
  const removida = s.grupo === "fim";
  const c = wt.connection || {};
  const nome = wt.feature || f.name;
  return UI.palco({
    id: "foco",
    tom: s.grupo,
    rotulo: "Em foco: " + nome,
    corte,
    titulo: UI.cartaz(nome, { porte: "grande" }),
    arvore: arvoreDe(x),
    corpo: [
      h("p", { class: s.since ? "frase vivo" : "frase" }, fraseDe(s)),
      h(
        "p",
        { class: "texto" },
        (removida
          ? ["Commit preservado: " + wt.head, "Última leitura: " + updatedLabel(c.updatedAt), branchOrfa(wt) ? "A branch " + wt.branch + " ficou no repo" : null]
          : [...detalhes(wt, f), wt.branch ? "Branch " + wt.branch : "Sem branch, em " + wt.head]
        )
          .concat(wt.repoDir + (wt.port ? ", porta " + wt.port : ""))
          .filter(Boolean)
          .flatMap((d, i) => (i ? [h("br"), d] : [d])),
      ),
      h(
        "p",
        { class: "notas" },
        docLink(c.front, c.front ? "Frente " + noteLabel(c.front) : null),
        docLink(c.lastSavepoint, c.lastSavepoint ? "Savepoint " + noteLabel(c.lastSavepoint) : null),
        docLink(c.note, "Nota da worktree"),
      ),
      removida ? null : h("p", { class: "agent-slot", "data-agent-path": wt.path }),
      removida
        ? UI.acoes(botaoAcao("conexoes", "Editar conexões", () => editConnections(wt), { disabled: !state.vault || !!state.vaultError }))
        : acoesDe(wt, f, s),
    ],
  });
}

function filaDe(itens, atual) {
  const nomes = itens.map(({ wt, f }) => wt.feature || f.name);
  return [
    view === "cards" ? h("div", { "data-tom": "preto" }, UI.botao("Todas em quadros", () => focar(null), { "data-k": "todas" })) : null,
    ...GRUPOS.map(([tom, titulo]) => {
      const meus = itens.filter((x) => x.s.grupo === tom);
      if (!meus.length) return null;
      return UI.grupo({
        tom,
        titulo: titulo(meus.length),
        itens: meus.map((x) => {
          const nome = x.wt.feature || x.f.name;
          const repetido = nomes.filter((n) => n === nome).length > 1;
          return UI.linha({
            nome,
            ponta: tom === "fim" ? "toco" : especie(x.wt.repo),
            texto: tom === "fim" ? x.wt.repoDir : [repetido ? x.wt.repoDir + ": " : null, fraseDe(x.s)].flat(),
            vivo: !!x.s.since,
            chave: "fila-" + chaveDe(x.wt),
            atual: x === atual,
            onclick: () => focar(chaveDe(x.wt)),
          });
        }),
      });
    }),
  ];
}

// Valores vizinhos nunca se repetem: é o que separa um quadro do outro.
const VALORES = { voce: [1, 2, 1], anda: [1, 2], dia: [3, 1, 2, 4] };
const PORTE = { voce: "alto", anda: "medio", dia: "" };
const POR_FILA = { voce: 3, anda: 2, dia: 4 };

function quadroDe(x, i) {
  const { wt, f, s } = x;
  const nome = wt.feature || f.name;
  const tom = s.grupo;
  const fatos = [
    wt.dirty > 0 && s.conta !== "alteracoes" ? plural(wt.dirty, "alteração", "alterações") + " sem commit" : null,
    wt.unpushed > 0 && s.conta !== "commits" ? plural(wt.unpushed, "commit", "commits") + " só nesta máquina" : null,
    wt.behind ? plural(wt.behind, "commit", "commits") + " atrás" : null,
    wt.repoDir + (wt.port ? ", porta " + wt.port : ""),
  ].filter(Boolean);
  const segundo =
    s.acao.id === "code"
      ? null
      : s.acao.id === "terminal" && tom === "voce"
        ? ["comparar", "Comparar", () => openDiff(wt)]
        : ["code", "Code", () => openPath(wt.path, "editor"), { class: "act" }];
  const b = (id, rotulo, run, attrs) => UI.botao(rotulo, run, { "data-k": "q-" + chaveDe(wt) + "-" + id, ...attrs });
  const voa = s.agente && trabalha(s.agente);
  let arte;
  if (tom === "dia") {
    const ave = s.agente ? UI.bicho(s.agente.agent, false, "topo-arvore") : null;
    arte = [
      UI.desenho(especie(wt.repo), { class: "especie" + (ave ? " baixa" : ""), ajuste: "xMaxYMax meet" }),
      ave,
      s.parada ? [UI.desenho("teia", { class: "teia" }), h("div", { class: "fio", "aria-hidden": "true" }, UI.desenho("aranha"))] : null,
    ];
  } else {
    // No máximo três bichos: com agente, alterações e commits, o caracol sai.
    const cheio = !!s.agente && wt.dirty > 0 && wt.unpushed > 0;
    arte = [
      UI.ramo({
        estado: tom,
        semente: chaveDe(wt),
        formigas: wt.dirty,
        frutos: Math.max(wt.unpushed, 0),
        caracol: wt.behind > 0 && !cheio,
        pousado: s.agente && !voa ? s.agente.agent : null,
      }),
      voa ? UI.bicho(s.agente.agent, true) : null,
    ];
  }
  return UI.quadro({
    tom,
    valor: VALORES[tom][i % VALORES[tom].length],
    porte: PORTE[tom],
    nome,
    frase: fraseDe(s),
    vivo: !!s.since,
    fatos: fatos.slice(0, 2),
    chave: "abrir-" + chaveDe(wt),
    onclick: () => focar(chaveDe(wt)),
    arte,
    botoes: [
      b("principal", s.acao.id === "code" ? "Code" : s.acao.rotulo, s.acao.run, {
        tipo: tom === "dia" ? "" : "primary",
        class: s.acao.livre ? "" : "act",
      }),
      segundo ? b(...segundo) : null,
    ],
  });
}

// Faixa de cima: a mesma árvore atravessa os três estados, com os agentes nela.
function copa(porGrupo) {
  const partes = porGrupo.map(([tom, titulo, itens]) => ({
    tom,
    texto: titulo(itens.length),
    peso: tom === "dia" ? 3.4 : 3,
    aves: itens.map((x) => x.s.agente).filter((a) => a && tom !== "dia"),
  }));
  const andaI = partes.findIndex((p) => p.tom === "anda");
  if (andaI >= 0) partes.splice(andaI + 1, 0, { tom: "anda", valor: 3, peso: 1.2, aves: [] });
  if (!partes.some((p) => p.tom === "dia")) partes.push({ tom: "dia", peso: 3.4, aves: [] });
  const total = partes.reduce((n, p) => n + p.peso, 0);
  const aves = [];
  let antes = 0;
  for (const p of partes) {
    p.aves.slice(0, 2).forEach((a, i) => {
      const voa = trabalha(a);
      const el = UI.bicho(a.agent, voa, i ? "segunda" : "");
      el.style.setProperty("--x", ((antes + p.peso * (i ? 0.62 : voa ? 0.2 : 0.46)) / total) * 100 + "%");
      aves.push(el);
    });
    antes += p.peso;
  }
  return h(
    "div",
    { class: "copa" },
    partes.map((p) => {
      const el = p.texto
        ? h(
            "button",
            {
              type: "button",
              "data-tom": p.tom,
              "data-valor": p.tom === "anda" ? 2 : null,
              "data-k": "copa-" + p.tom,
              onclick: () => $("#g-" + p.tom).scrollIntoView({ block: "start", behavior: "smooth" }),
            },
            p.texto,
          )
        : h("div", { class: "so-largo", "data-tom": p.tom, "data-valor": p.valor });
      el.style.setProperty("flex-grow", p.peso);
      return el;
    }),
    h(
      "div",
      { class: "copa-arte", "aria-hidden": "true" },
      UI.desenho("figueira"),
      svg(
        "svg",
        { viewBox: "0 0 1400 214", preserveAspectRatio: "none", class: "copa-galho" },
        svg("path", { d: MADEIRA.galhada([1180, 196], [20, 128], { w1: 42, w2: 5, curva: 0.07, s: 21, ramos: 6, porte: 0.34 }).d }),
      ),
      aves,
    ),
  );
}

function visaoGeral(itens) {
  const porGrupo = GRUPOS.map(([tom, titulo]) => [tom, titulo, itens.filter((x) => x.s.grupo === tom)]).filter(([, , l]) => l.length);
  return h(
    "div",
    { class: "geral" },
    copa(porGrupo),
    porGrupo.map(([tom, titulo, meus]) => [
      UI.viga(tom, { w1: tom === "dia" ? 34 : 44, w2: 10, brotos: 5 }),
      h(
        "section",
        { id: "g-" + tom, class: "quadros", "aria-label": titulo(meus.length) },
        h("h2", { class: "sr-only" }, titulo(meus.length)),
        UI.quadros(meus.map(quadroDe), POR_FILA[tom], tom),
      ),
    ]),
  );
}

function focar(chave) {
  const mudou = chave !== foco, antes = foco;
  foco = chave;
  if (mudou) maisAberto = false;
  saveFilters(mudou);
  renderFeatures(mudou && !!chave);
  // Quem abriu um quadro lá embaixo começa a ler do começo.
  if (mudou) {
    window.scrollTo({ top: 0 });
    // O botão usado sumiu com a troca: o teclado segue para o quadro aberto e, na volta, para o quadro de onde saiu.
    const destino = chave ? $("#foco") : document.querySelector('[data-k="' + CSS.escape("abrir-" + antes) + '"]');
    if (document.activeElement === document.body) destino?.focus({ preventScroll: !!chave });
  }
  else $("#foco")?.scrollIntoView({ block: "nearest" });
}

function limparFiltros() {
  $("#search").value = $("#repo-filter").value = "";
  saveFilters();
  renderFeatures();
}

function vazio(query, repo) {
  if (query || repo)
    return UI.estado("busca", ["Nada com", query ? "esse nome" : "esse filtro"], "Procurei em nome, branch, frente e savepoint.", [
      UI.botao("Limpar busca", limparFiltros, { tipo: "primary" }),
    ]);
  if (view === "archived")
    return UI.estado("removido", ["Nada", "removido"], "O que você remover aparece aqui, com o commit preservado.", [
      UI.botao("Ver worktrees", () => irPara("cards")),
    ]);
  return UI.estado("vazio", ["Nenhuma", "worktree ainda"], "Crie a primeira para separar uma tarefa das outras.", [
    UI.botao("Nova worktree", openCreate, { tipo: "primary" }),
  ]);
}

function irPara(nova) {
  view = nova;
  foco = null;
  saveFilters(true);
  renderFeatures();
}

function renderFeatures(corte = false) {
  for (const b of document.querySelectorAll("nav [data-view]")) {
    if (b.dataset.view === view) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
  const box = $("#features");
  box.hidden = view === "diag";
  $("#diagnostico").hidden = view !== "diag";
  if (!state) return;
  if (view === "diag") {
    renderDiag();
    return;
  }
  const query = $("#search").value.trim().toLocaleLowerCase("pt-BR");
  const repo = $("#repo-filter").value;
  const removidas = view === "archived";
  const items = (
    removidas
      ? (state.archived || []).map((wt) => ({ wt, f: { name: wt.feature, workspaces: [] } }))
      : itensAtivos()
  ).filter(
    ({ wt }) =>
      (!repo || wt.repo === repo) &&
      [wt.feature, wt.branch, wt.repoDir, wt.connection?.front, wt.connection?.lastSavepoint]
        .join(" ")
        .toLocaleLowerCase("pt-BR")
        .includes(query),
  );
  // Mapa: bosque das notas (graph.js). Com ?center= não depende do filtro.
  if (view === "map") {
    renderGraph(box, items);
    return;
  }
  if (!items.length) {
    box.replaceChildren(vazio(query, repo));
    return;
  }
  for (const x of items) x.s = situacao(x.wt, removidas);
  const ordem = GRUPOS.flatMap(([g]) => items.filter((x) => x.s.grupo === g));
  const atual = ordem.find((x) => chaveDe(x.wt) === foco) || (removidas ? ordem[0] : null);
  const tecla = document.activeElement?.dataset?.k;
  box.replaceChildren(atual ? UI.tela(palcoDe(atual, corte), filaDe(ordem, atual)) : visaoGeral(ordem));
  for (const slot of box.querySelectorAll("[data-agent-path]")) pintarAgentes(slot);
  // Redesenhar não pode tirar o teclado de onde estava.
  if (tecla) box.querySelector('[data-k="' + CSS.escape(tecla) + '"]')?.focus({ preventScroll: true });
}

function openCreate() {
  const dlg = $("#create-dlg");
  UI.fecharFora(dlg);
  if (state) renderRepoRows();
  dlg.showModal();
  $("#feature").focus();
}

function editConnections(wt) {
  if (state?.demo) {
    logLine({
      level: "info",
      msg: "Prévia visual: as conexões de exemplo não são gravadas no Vault.",
    });
    return;
  }
  const dlg = $("#dlg");
  const c = wt.connection || {};
  const front = h("input", {
    value: notePath(c.front),
    name: "front",
    autocomplete: "off",
    spellcheck: "false",
    placeholder: vaultScope() + "/docs/kanbans/minha-frente…",
  });
  const savepoint = h("input", {
    value: notePath(c.lastSavepoint),
    name: "savepoint",
    autocomplete: "off",
    spellcheck: "false",
    placeholder: vaultScope() + "/docs/savepoints/2026-11-10-…",
  });
  const error = h("div", { role: "status" });
  const save = h(
    "button",
    {
      class: "primary",
      onclick: async () => {
        save.disabled = true;
        try {
          await postJSON("/api/connections", {
            repo: wt.repo,
            feature: wt.feature,
            front: front.value.trim(),
            lastSavepoint: savepoint.value.trim(),
          });
          dlg.close();
          await refresh();
        } catch (e) {
          error.replaceChildren(UI.aviso(e.message));
        } finally {
          save.disabled = false;
        }
      },
    },
    "Salvar conexões",
  );
  UI.janela(dlg, {
    titulo: ["Conectar", wt.feature],
    corpo: [
      h("p", { class: "texto" }, "Cole o caminho da nota ou um [[wikilink]]. A conexão fica nas propriedades da nota gerada; kanban, diário e savepoint não mudam."),
      UI.campo("Frente ou kanban", front),
      UI.campo("Último savepoint", savepoint),
      error,
    ],
    arte: UI.desenho("folha"),
    botoes: [UI.botao("Cancelar", () => dlg.close()), save],
  });
}

async function openPath(path, how) {
  if (state?.demo) {
    logLine({
      level: "info",
      msg: "Prévia visual: abrir pastas e editores fica disponível com os seus repositórios.",
    });
    return;
  }
  try {
    await postJSON("/api/open", { path, with: how });
  } catch (e) {
    logLine({ level: "error", msg: "abrir: " + e.message });
  }
}

// Ignorados pelo git somem com a worktree sem aparecer como alteração.
function ignoredNote(wt) {
  const el = h("small", {});
  if (state.demo) return el;
  const q = new URLSearchParams({ repo: wt.repo, path: wt.path });
  getJSON("/api/ignored?" + q)
    .then((d) => {
      if (!d.files.length) return;
      const names = d.files.map((f) => (f.note ? `${f.name} (${f.note})` : f.name));
      if (d.more) names.push(`+${d.more}`);
      el.textContent = "Ignorados que somem junto: " + names.join(", ");
    })
    .catch(() => {
      el.textContent = "Não deu para listar os arquivos ignorados";
    });
  return el;
}

function openRemove(f) {
  const dlg = $("#dlg");
  const risky = (wt) =>
    wt.dirty > 0 || wt.unpushed !== 0 || !!wt.error || liveCount(wt.path) > 0;
  const btn = h(
    "button",
    { class: "primary", type: "button" },
    state.demo ? "Prévia, remoção desativada" : "Remover",
  );
  const force = h("input", { type: "checkbox" });
  const delBranch = h("input", { type: "checkbox" });
  const forceBranch = h("input", { type: "checkbox", disabled: true });
  const rmWs = h("input", { type: "checkbox", checked: true });
  const keepSnapshot = h("input", { type: "checkbox", checked: true });
  const checks = f.worktrees.map((wt) => ({
    wt,
    cb: h("input", { type: "checkbox", checked: true }),
  }));
  const update = () => {
    const chosen = checks.filter((c) => c.cb.checked);
    btn.disabled =
      state.demo ||
      !chosen.length ||
      chosen.some((c) => c.wt.locked) ||
      (chosen.some((c) => risky(c.wt)) && !force.checked);
    forceBranch.disabled = !delBranch.checked;
    if (!delBranch.checked) forceBranch.checked = false;
  };
  for (const c of checks) c.cb.addEventListener("change", update);
  force.addEventListener("change", update);
  delBranch.addEventListener("change", update);

  const riscos = (wt) =>
    [
      wt.locked ? "trancada (rode git worktree unlock antes)" : null,
      liveCount(wt.path) > 0 ? plural(liveCount(wt.path), "agente rodando", "agentes rodando") : null,
      wt.error ? "estado indisponível" : null,
      wt.dirty > 0 ? plural(wt.dirty, "alteração sem commit", "alterações sem commit") : null,
      wt.unpushed > 0 ? plural(wt.unpushed, "commit só nesta máquina", "commits só nesta máquina") : null,
      wt.unpushed < 0 && !wt.error ? "não deu para conferir os commits" : null,
    ].filter(Boolean);
  const list = h(
    "div",
    {},
    checks.map(({ wt, cb }) => {
      const r = riscos(wt);
      return h(
        "div",
        { class: "repo" },
        h("div", { class: "repo-nome" }, UI.opcao(cb, h("b", {}, wt.repoDir), "Pasta " + wt.folder), UI.desenho(especie(wt.repo), { class: "ponta" })),
        r.length ? UI.aviso("Risco: " + r.join(", ")) : null,
        ignoredNote(wt),
      );
    }),
  );
  const arriscado = f.worktrees.some(risky);

  btn.addEventListener("click", async () => {
    dlg.close();
    await stream("/api/remove", {
      feature: f.name,
      repos: checks.filter((c) => c.cb.checked).map((c) => c.wt.repo),
      force: force.checked,
      deleteBranch: delBranch.checked,
      forceBranch: forceBranch.checked,
      workspace: rmWs.checked,
      skipSnapshot: !keepSnapshot.checked,
    });
  });

  UI.janela(dlg, {
    tom: "voce",
    titulo: ["Remover", f.name],
    corpo: [
      list,
      h(
        "div",
        {},
        arriscado ? UI.opcao(force, "Remover mesmo assim", "Descarta as alterações e os commits listados acima") : null,
        arriscado ? UI.opcao(keepSnapshot, "Guardar um snapshot antes", "Dá para restaurar depois") : null,
        UI.opcao(delBranch, "Apagar a branch local", "Só se já estiver mesclada (git branch -d)"),
        UI.opcao(forceBranch, "Apagar mesmo sem merge", "git branch -D; o remoto não é tocado"),
        f.workspaces.length ? UI.opcao(rmWs, "Apagar o .code-workspace", "Só se ele apontar apenas para esta feature") : null,
      ),
      f.tasksDir ? h("p", {}, "A pasta " + f.tasksDir + " não é apagada.") : null,
    ],
    arte: UI.toco(),
    botoes: [UI.botao("Cancelar", () => dlg.close()), btn],
  });
  update();
}

// ---------- diagnóstico ----------

let diagReport = null;
let diagErro = "";
let verificacao = null; // id da verificação aberta

function verificacoes() {
  const checks = (diagReport?.checks || []).map((c) => ({ ...c, items: c.items || [] }));
  if (state.stale.length) {
    const repos = [...new Set(state.stale.map((wt) => wt.repo))];
    checks.unshift({
      id: "stale",
      title: "Registros quebrados",
      desc: "O Git ainda lista estas worktrees, mas as pastas não existem mais.",
      items: state.stale.map((wt) => ({
        severity: "warn",
        repo: wt.repo,
        title: wt.folder,
        detail: wt.branch || wt.head,
      })),
      acoes: repos.map((repo) =>
        UI.botao("Limpar registros" + (repos.length > 1 ? " de " + repoDir(repo) : ""), () => stream("/api/prune", { repos: [repo] }), {
          tipo: "primary",
          class: "act",
          title: "git worktree prune",
        }),
      ),
    });
  }
  for (const c of checks) {
    c.atencao = c.items.filter((it) => it.severity !== "info").length;
    c.tom = c.atencao ? "voce" : "dia";
    c.resumo = c.atencao
      ? plural(c.atencao, "ponto", "pontos")
      : c.items.length
        ? plural(c.items.length, "observação", "observações")
        : "Tudo certo";
  }
  return [...checks.filter((c) => c.atencao), ...checks.filter((c) => !c.atencao)];
}

function itemDiag(it) {
  const alvo = itensAtivos().find(({ wt }) => (it.path ? wt.path === it.path : it.feature && wt.repo === it.repo && wt.feature === it.feature));
  return UI.linha({
    nome: it.title,
    ponta: it.repo ? especie(it.repo) : null,
    texto: [it.repo ? repoDir(it.repo) : "", it.feature, it.feature ? "" : it.branch].filter(Boolean).join(", "),
    onclick: alvo
      ? () => {
          view = "cards";
          $("#search").value = $("#repo-filter").value = "";
          focar(chaveDe(alvo.wt));
        }
      : null,
    extra: it.detail || it.hint ? [it.detail ? h("p", {}, it.detail) : null, it.hint ? h("p", {}, h("strong", {}, it.hint)) : null] : null,
  });
}

const VIGIA = { snapshots: "esquilo", branches: "cogumelo", sessions: "corvo" };

function renderDiag(corte = false) {
  const badge = $("#diag-badge");
  const attention = (diagReport?.errors || 0) + (diagReport?.warnings || 0);
  badge.hidden = !attention;
  badge.textContent = attention ? String(attention) : "";
  if (view !== "diag" || !state) return;
  const box = $("#diagnostico");
  const verificar = UI.botao("Verificar de novo", () => loadDiag(true), { "data-k": "verificar" });
  if (!diagReport) {
    box.replaceChildren(
      diagErro
        ? UI.estado("erro", ["Não deu para", "verificar"], diagErro, [verificar])
        : UI.estado("carregando", ["Procurando", "problemas"], "Só leitura, nada é alterado."),
    );
    return;
  }
  const checks = verificacoes();
  const c = checks.find((x) => x.id === verificacao) || checks[0];
  const tecla = document.activeElement?.dataset?.k;
  const vault = state.demo
    ? "Vault de exemplo"
    : state.vaultError
      ? "Vault: " + state.vaultError
      : state.vault
        ? "Vault conectado, notas em " + vaultScope() + "/worktrees/"
        : "Vault não configurado. Defina vault.path no config.json";
  box.replaceChildren(
    UI.tela(
      UI.palco({
        id: "foco",
        tom: c.tom,
        rotulo: "Verificação: " + c.title,
        corte,
        largo: true,
        titulo: UI.cartaz(c.title, { porte: "grande" }),
        arvore: c.atencao ? UI.desenho("seca", { ajuste: "xMinYMax slice" }) : UI.desenho(VIGIA[c.id] || "coruja"),
        corpo: [
          h("p", { class: "frase" }, c.resumo),
          c.desc ? h("p", { class: "texto" }, c.desc) : null,
          c.items.length ? UI.galhos(c.items.map(itemDiag)) : null,
          UI.acoes(c.acoes, verificar),
          diagErro ? UI.aviso(diagErro) : null,
          h(
            "p",
            {},
            "Verificado às " + new Date(diagReport.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
            diagReport.busy ? ", com uma operação em andamento" : "",
            ". Só leitura.",
            h("br"),
            vault,
          ),
        ],
      }),
      [
        ["voce", (n) => (n === 1 ? "1 pede você" : n + " pedem você")],
        ["dia", (n) => n + " em dia"],
      ].map(([tom, titulo]) => {
        const meus = checks.filter((x) => x.tom === tom);
        return meus.length
          ? UI.grupo({
              tom,
              titulo: titulo(meus.length),
              itens: meus.map((x) =>
                UI.linha({
                  nome: x.title,
                  texto: x.resumo,
                  ponta: tom === "voce" ? "seca" : "carvalho",
                  chave: "check-" + x.id,
                  atual: x.id === c.id,
                  onclick: () => {
                    verificacao = x.id;
                    renderDiag(x.id !== c.id);
                    window.scrollTo({ top: 0 });
                  },
                }),
              ),
            })
          : null;
      }),
    ),
  );
  if (tecla) box.querySelector('[data-k="' + CSS.escape(tecla) + '"]')?.focus({ preventScroll: true });
}

async function loadDiag(force) {
  try {
    diagReport = await getJSON("/api/diagnostico" + (force ? "?fresh=1" : ""));
    diagErro = "";
  } catch (e) {
    diagErro = "Não foi possível verificar: " + e.message;
  }
  renderDiag();
}

// ---------- eventos ----------

$("#feature").addEventListener("input", () => {
  schedulePlan();
  pintarCriacao();
});
for (const el of document.querySelectorAll("#opt-fetch, #opt-tasks, #opt-ws")) {
  el.addEventListener("change", schedulePlan);
}
$("#btn-create").addEventListener("click", create);
$("#btn-refresh").addEventListener("click", refresh);
$("#log-toggle").addEventListener("click", () => toggleLog($("#log-painel").hidden));
$("#btn-fetch").addEventListener("click", async () => {
  await stream("/api/fetch", { repos: [] });
  for (const k of Object.keys(branches)) loadBranches(k, true);
});
$("#log-clear").addEventListener("click", () => {
  $("#log-body").replaceChildren();
  $("#log-last").textContent = "Nenhuma operação ainda";
  $("#log-last").className = "";
});

$("#btn-new").addEventListener("click", openCreate);
$("#close-create").addEventListener("click", () => $("#create-dlg").close());
const params = new URLSearchParams(location.search);
$("#search").value = params.get("q") || "";
function saveFilters(push) {
  const p = new URLSearchParams(location.search);
  p.set("view", view);
  if (foco) p.set("wt", foco);
  else p.delete("wt");
  if ($("#search").value) p.set("q", $("#search").value);
  else p.delete("q");
  if ($("#repo-filter").value) p.set("repo", $("#repo-filter").value);
  else p.delete("repo");
  history[push ? "pushState" : "replaceState"](null, "", "?" + p);
}
$("#search").addEventListener("input", () => {
  if (view === "diag") view = "cards";
  foco = null;
  saveFilters();
  renderFeatures();
});
$("#repo-filter").addEventListener("change", () => {
  if (view === "diag") view = "cards";
  foco = null;
  saveFilters();
  renderFeatures();
});
document.querySelectorAll("[data-view]").forEach((button) =>
  button.addEventListener("click", () => irPara(button.dataset.view)),
);
// Cada opção troca só as cores de estado; o desenho é o mesmo.
const CORES = { bebop: "Bebop", queimada: "Queimada", madrugada: "Madrugada", mata: "Mata", cerrado: "Cerrado" };
function applyTheme(theme) {
  const key = Object.hasOwn(CORES, theme) ? theme : "bebop";
  document.body.dataset.cores = key;
  for (const b of document.querySelectorAll("#cores button")) b.setAttribute("aria-pressed", String(b.dataset.cores === key));
}
$("#cores").replaceChildren(
  ...Object.entries(CORES).map(([key, nome]) =>
    h(
      "button",
      {
        type: "button",
        "data-cores": key,
        title: nome,
        "aria-label": nome,
        onclick: () => {
          applyTheme(key);
          try {
            localStorage.setItem("wt-cores", key);
          } catch {}
        },
      },
      h("i"),
      h("i"),
      h("i"),
    ),
  ),
);
try {
  applyTheme(localStorage.getItem("wt-cores"));
} catch {
  applyTheme("bebop");
}
window.addEventListener("popstate", () => {
  const p = new URLSearchParams(location.search);
  view = viewFrom(p);
  foco = p.get("wt");
  $("#search").value = p.get("q") || "";
  $("#repo-filter").value = p.get("repo") || "";
  renderFeatures();
});
// ---------- leitor de notas ----------
// Links com data-note abrem a nota aqui dentro; Ctrl/Cmd/Shift+clique ou botão
// do meio seguem o obsidian:// normal.

const reader = { history: [], pos: -1, seq: 0 };

function readerLink(target, embed) {
  const [path, alias] = target.split("|");
  const label = alias || path.split("#")[0].split("/").pop() || path;
  return h(
    "a",
    {
      class: embed ? "md-embed md-wiki" : "md-wiki",
      href: state?.vault ? noteHref(path) : "#",
      "data-note": path,
      title: path,
    },
    label,
  );
}

function scrollToHeading(anchor) {
  const body = $("#reader-body");
  if (!anchor) {
    $("#reader").scrollTop = 0;
    return;
  }
  const want = anchor.trim().toLowerCase();
  for (const hd of body.querySelectorAll(".md-h")) {
    if (hd.textContent.trim().toLowerCase() === want) {
      hd.scrollIntoView({ block: "start" });
      hd.classList.add("md-target");
      setTimeout(() => hd.classList.remove("md-target"), 1600);
      return;
    }
  }
}

// Nota de worktree só tem propriedades: abaixo delas entram os vínculos e os
// savepoints que falam dela (vinculados pelo frontmatter ou só citados).
function worktreeExtras(doc) {
  const props = Object.fromEntries(
    MD.splitFrontmatter(doc.text.replace(/\r\n?/g, "\n")).props.map(([k, v]) => [
      k,
      (v[0] || "").replace(/^(["'])(.*)\1$/, "$2"),
    ]),
  );
  const link = (value, empty) =>
    value ? readerLink(notePath(value), false) : h("span", { class: "unlinked" }, empty);
  const out = [
    h("h2", { class: "md-h" }, "Vínculos"),
    h(
      "dl",
      { class: "md-props-list md-links" },
      h("dt", {}, "Frente"),
      h("dd", {}, link(props.front, "Não vinculada")),
      h("dt", {}, "Último savepoint"),
      h("dd", {}, link(props.last_savepoint, "Nenhum savepoint declara esta branch")),
      h("dt", {}, "Origem do vínculo"),
      h("dd", {}, { auto: "Automática, pelo frontmatter dos savepoints", manual: "Manual, feita na tela" }[props.link_source] || "Sem registro"),
    ),
  ];
  const ms = doc.mentions || [];
  out.push(
    h("h2", { class: "md-h" }, "Citado em"),
    ms.length
      ? h(
          "ul",
          { class: "md-list md-mentions" },
          ms.map((m) =>
            h(
              "li",
              {},
              h("span", { class: "md-mention-date" }, m.date || ""),
              " ",
              readerLink(m.path + "|" + m.title, false),
              " ",
              h(
                "span",
                {
                  class: m.linked ? "md-tag" : "md-mention-kind",
                  title: m.linked
                    ? "declara branch/worktree no frontmatter"
                    : "só cita no texto; não vincula",
                },
                m.linked ? "vinculado" : "menção",
              ),
            ),
          ),
        )
      : h(
          "p",
          { class: "unlinked" },
          props.branch
            ? "Nenhum savepoint cita " + props.branch + "."
            : "Worktree em detached: só aparece aqui se um savepoint declarar worktree: no frontmatter.",
        ),
  );
  return out;
}

async function openDoc(link, push = true) {
  const target = notePath(link);
  const [path, anchor] = target.split("#");
  const dlg = $("#reader");
  const seq = ++reader.seq;
  $("#reader-title").textContent = path.split("/").pop();
  $("#reader-path").textContent = path;
  $("#reader-meta").textContent = "Carregando…";
  $("#reader-obsidian").href = noteHref(path);
  if (!dlg.open) dlg.showModal();
  if (push) {
    reader.history = reader.history.slice(0, reader.pos + 1);
    reader.history.push(target);
    reader.pos = reader.history.length - 1;
  }
  $("#reader-back").disabled = reader.pos <= 0;
  $("#reader-fwd").disabled = reader.pos >= reader.history.length - 1;
  const body = $("#reader-body");
  try {
    const doc = await getJSON("/api/doc?path=" + encodeURIComponent(path));
    if (seq !== reader.seq) return;
    const readerCfg = (state && state.reader) || {};
    const asset = (url) => "/api/asset?doc=" + encodeURIComponent(doc.path) + "&path=" + encodeURIComponent(url);
    body.replaceChildren(MD.render(doc.text, { wiki: readerLink, assets: doc.assets || {}, asset, reader: readerCfg }));
    if (doc.path.startsWith(vaultScope() + "/worktrees/")) {
      // Vínculos e citações primeiro; as 19 propriedades geradas descem fechadas.
      body.prepend(...worktreeExtras(doc));
      const props = body.querySelector(".md-props");
      if (props) {
        props.open = false;
        body.append(props);
      }
    }
    $("#reader-path").textContent = doc.path;
    $("#reader-obsidian").href = noteHref(doc.path);
    const when = doc.modified ? new Date(doc.modified).toLocaleString("pt-BR") : "";
    $("#reader-meta").textContent =
      (doc.source === "docs" ? "~/projects/docs, original" : "Vault") + (when ? ", editado em " + when : "");
    scrollToHeading(anchor);
  } catch (err) {
    if (seq !== reader.seq) return;
    body.replaceChildren(UI.estado("erro", ["Não deu", "para abrir"], err.message));
    $("#reader-meta").textContent = "";
  }
}

document.addEventListener("click", (e) => {
  const a = e.target.closest("a[data-note]");
  if (!a || previewOnly() || !state?.vault) return;
  if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  openDoc(a.dataset.note);
});
UI.fecharFora($("#reader"));
$("#reader-folha").append(UI.desenho("folha"));
$("#reader-back").addEventListener("click", () => {
  if (reader.pos > 0) openDoc(reader.history[--reader.pos], false);
});
$("#reader-fwd").addEventListener("click", () => {
  if (reader.pos < reader.history.length - 1) openDoc(reader.history[++reader.pos], false);
});
$("#reader-close").addEventListener("click", () => $("#reader").close());
$("#reader-map").addEventListener("click", () => {
  const id = $("#reader-path").textContent;
  $("#reader").close();
  if (id) showInGraph(id);
});
$("#reader").addEventListener("close", () => {
  reader.history = [];
  reader.pos = -1;
});

// ---- Agentes: estado vindo de /api/agents (hooks + /proc), sem git nem Vault.

const AGENT_LABEL = {
  working: "trabalhando",
  waiting: "esperando você",
  done: "concluiu",
  running: "ativo, sem hook",
  ended: "encerrado",
};
let agentsState = { agents: [], counts: {} };
const agentSeen = new Map(); // agente/sessão -> último estado (para avisar)
let agentTimer = 0;
let agentSig = "";

function agentKey(a) {
  return a.agent + "/" + (a.session || "pid" + a.pid);
}

function liveAgentsIn(path) {
  return agentsState.agents.filter((a) => a.alive && a.path === path);
}

function liveCount(path) {
  const n = agentsState.liveByPath?.[path];
  return n == null ? liveAgentsIn(path).length : n;
}

function fmtTokens(n) {
  if (!n) return "0";
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "k";
  return String(n);
}

// Consumo vindo de /api/agents. Para quem não tem fonte numérica (agy) ou
// sessão ainda sem consumo (opencode), o painel diz isso em vez de esconder.
function usageLabel(a) {
  const u = a.usage;
  if (!u) return a.agent === "agy" || a.agent === "opencode" ? "consumo indisponível" : "";
  const parts = [];
  if (u.in) parts.push("↑" + fmtTokens(u.in));
  if (u.out) parts.push("↓" + fmtTokens(u.out));
  if (u.hasCost) parts.push("US$" + Number(u.costUsd || 0).toFixed(2));
  return parts.join(" ") || "sem consumo";
}

function usageTitle(a) {
  const u = a.usage;
  if (u) {
    const parts = ["tokens: " + (u.in || 0) + " entrada, " + (u.out || 0) + " saída"];
    if (u.cacheRead) parts.push("cache lido " + u.cacheRead);
    if (u.cacheWrite) parts.push("cache escrito " + u.cacheWrite);
    if (u.reasoning) parts.push("raciocínio " + u.reasoning);
    if (u.hasCost) parts.push("custo estimado US$ " + Number(u.costUsd || 0).toFixed(4));
    if (u.source) parts.push("fonte " + u.source);
    return parts.join(" · ");
  }
  if (a.agent === "agy") return "tokens indisponíveis: o agy guarda a sessão em blob protobuf";
  if (a.agent === "opencode") return "consumo indisponível: sessão sem mensagens ou opencode CLI ausente";
  return "sem consumo registrado para esta sessão";
}

const TOM_AGENTE = { waiting: "voce", working: "anda", running: "anda", done: "dia" };

function pintarAgentes(slot) {
  const mine = liveAgentsIn(slot.dataset.agentPath);
  const n = liveCount(slot.dataset.agentPath);
  slot.replaceChildren(
    ...mine.map((a) => {
      const label = AGENT_LABEL[a.state] || a.state;
      const u = usageLabel(a);
      const title =
        a.agent + " " + label + (a.since ? " desde " + new Date(a.since).toLocaleTimeString("pt-BR") : "") +
        (a.session ? "\nsessão " + a.session : "") + "\n" + usageTitle(a);
      return UI.marca(TOM_AGENTE[a.state], a.agent + " " + label + (u ? ", " + u : ""), { title });
    }),
    ...(n > 1
      ? [
          UI.marca("alerta", n + " agentes vivos aqui", {
            title:
              mine.map((a) => a.agent + "/" + (a.session || a.pid)).join("\n") +
              "\nDuas sessões na mesma worktree podem sobrescrever o trabalho uma da outra.",
          }),
        ]
      : []),
  );
}

// ---- Comparar: diff só leitura contra a base ou contra outra worktree.

function patchLines(text) {
  const box = h("div", { class: "diff-lines" });
  for (const line of text.split("\n")) {
    const cls = line.startsWith("@@")
      ? "hunk"
      : line.startsWith("+") && !line.startsWith("+++")
        ? "add"
        : line.startsWith("-") && !line.startsWith("---")
          ? "del"
          : /^(diff --git|index |--- |\+\+\+ |new file|deleted file|similarity|rename |Binary)/.test(line)
            ? "meta"
            : "";
    box.append(h("div", { class: cls }, line || " "));
  }
  return box;
}

function splitPatch(patch) {
  const byPath = new Map();
  for (const chunk of patch.split(/^(?=diff --git )/m)) {
    const m = /^diff --git a\/.* b\/(.*)$/m.exec(chunk);
    if (m) byPath.set(m[1], chunk);
  }
  return byPath;
}

async function openDiff(wt) {
  const dlg = $("#dlg");
  const others = state.features
    .flatMap((f) => f.worktrees)
    .filter((o) => o.repo === wt.repo && o.path !== wt.path);
  const target = h(
    "select",
    {},
    h("option", { value: "base" }, "A base do repo, com o que não foi commitado"),
    others.map((o) => h("option", { value: o.path }, o.folder + " · " + (o.branch || o.head))),
  );
  const out = h("div", { class: "diff-out" }, UI.espera("Carregando…"));
  const load = async () => {
    out.replaceChildren(UI.espera("Carregando…"));
    try {
      const q = new URLSearchParams({ repo: wt.repo, path: wt.path, against: target.value });
      const d = await getJSON("/api/diff?" + q);
      const chunks = splitPatch(d.patch);
      const add = d.files.reduce((n, f) => n + f.add, 0);
      const del = d.files.reduce((n, f) => n + f.del, 0);
      out.replaceChildren(
        ...[
          h(
            "p",
            { class: "texto" },
            d.fromLabel + " contra " + d.toLabel,
            h("br"),
            plural(d.files.length, "arquivo", "arquivos") + ", " + plural(add, "linha nova", "linhas novas") + ", " + plural(del, "removida", "removidas"),
          ),
          d.dirtyTo
            ? UI.aviso("A outra worktree tem " + plural(d.dirtyTo, "alteração", "alterações") + " sem commit, fora desta comparação.")
            : null,
          d.truncated || d.filesCut
            ? UI.aviso("Comparação grande: a lista ou o conteúdo foi cortado. Abra no editor para ver tudo.")
            : null,
          d.files.length || d.untracked.length ? null : h("p", { class: "frase" }, "Sem diferenças."),
          h(
            "div",
            {},
            d.files.map((f) => {
              const det = UI.dobra(
                [
                  h("code", {}, f.oldPath ? f.oldPath + " agora " + f.path : f.path),
                  h("span", { class: "diff-conta" }, f.binary ? "binário" : "+" + f.add + " −" + f.del),
                ],
                null,
              );
              det.addEventListener("toggle", () => {
                if (det.open && det.children.length === 1)
                  det.append(chunks.has(f.path) ? patchLines(chunks.get(f.path)) : h("p", {}, "Conteúdo fora do corte."));
              });
              return det;
            }),
            d.untracked.length
              ? UI.dobra(
                  plural(d.untracked.length, "arquivo novo sem git add", "arquivos novos sem git add"),
                  h("ul", {}, d.untracked.map((n) => h("li", {}, h("code", {}, n)))),
                )
              : null,
          ),
        ].filter(Boolean),
      );
    } catch (e) {
      out.replaceChildren(UI.aviso("Não deu para comparar: " + e.message));
    }
  };
  target.addEventListener("change", load);
  UI.janela(dlg, {
    titulo: ["Comparar", wt.feature || wt.folder],
    larga: true,
    corpo: [UI.campo("Contra", target), out],
  });
  load();
}

// ---- Snapshots: retrato local do patch, dos untracked e dos commits fora do remoto.

function snapBytes(n) {
  if (!n) return "0 B";
  if (n < 1024) return n + " B";
  if (n < 1048576) return Math.round(n / 1024) + " KB";
  return (n / 1048576).toFixed(1) + " MB";
}

async function takeSnapshot(wt) {
  await stream("/api/snapshot", { repo: wt.repo, path: wt.path, reason: "manual" });
}

function snapName(s) {
  return String(s.dir || "").split(/[\\/]/).filter(Boolean).pop() || "";
}

async function restoreSnapshot(wt, s) {
  const when = updatedLabel(s.createdAt);
  const ok = await UI.confirmar({
    titulo: "Restaurar o snapshot?",
    texto: "Volta ao retrato de " + when + ". A worktree precisa estar limpa.",
    acao: "Restaurar",
    arte: UI.desenho("esquilo"),
  });
  if (!ok) return;
  $("#dlg").close();
  await stream("/api/snapshot/restore", {
    repo: wt.repo,
    path: wt.path,
    snapshot: snapName(s),
  });
}

async function openSnapshots(wt) {
  const dlg = $("#dlg");
  const out = h("div", {}, UI.espera("Carregando…"));
  UI.janela(dlg, {
    titulo: ["Snapshots", wt.feature || wt.folder],
    corpo: [
      h("p", { class: "texto" }, "Restaurar exige a worktree limpa. Segredos e dependências ficam de fora; commits guardados aparecem como comando."),
      out,
    ],
    arte: UI.desenho("esquilo"),
    botoes: [
      UI.botao("Fechar", () => dlg.close()),
      UI.botao("Snapshot agora", async () => {
        await takeSnapshot(wt);
        load();
      }, { tipo: "primary", class: "act" }),
    ],
  });
  const load = async () => {
    try {
      const list = await getJSON("/api/snapshots?" + new URLSearchParams({ repo: wt.repo, path: wt.path }));
      out.replaceChildren(
        list.length
          ? UI.galhos(
              list.map((s) =>
                UI.linha({
                  nome: updatedLabel(s.createdAt),
                  texto: s.reason === "pre-remove" ? "Antes de remover" : "Manual",
                  lado: UI.botao("Restaurar", () => restoreSnapshot(wt, s), { class: "act" }),
                  extra: h(
                    "p",
                    {},
                    [
                      (s.branch || s.head) + ", " + snapBytes(s.bytes),
                      s.omitted?.length ? plural(s.omitted.length, "arquivo omitido", "arquivos omitidos") : "",
                      s.hasBundle ? "com commits guardados" : "",
                      s.agents?.length ? "sessões " + s.agents.map((a) => a.agent + "/" + a.session).join(", ") : "",
                    ]
                      .filter(Boolean)
                      .join(", "),
                  ),
                }),
              ),
            )
          : h("p", { class: "frase" }, "Nenhum snapshot desta worktree ainda."),
      );
    } catch (e) {
      out.replaceChildren(UI.aviso("Não deu para listar: " + e.message));
    }
  };
  load();
}

async function launchTerminal(path, agent, resume) {
  if (agent && !resume) {
    const live = liveAgentsIn(path);
    if (live.length) {
      const names = [...new Set(live.map((a) => a.agent))].join(", ");
      const ok = await UI.confirmar({
        titulo: "Abrir outro agente?",
        texto: names + (live.length > 1 ? " já estão" : " já está") + " nesta worktree. Duas sessões na mesma pasta podem sobrescrever o trabalho uma da outra.",
        acao: "Abrir " + agent,
        arte: UI.bicho(live[0].agent, false),
      });
      if (!ok) return;
    }
  }
  try {
    await postJSON("/api/terminal", { path, agent, resume });
    logLine({
      level: "ok",
      msg: (agent ? agent + (resume ? " (retomar)" : "") : "terminal") + " aberto em " + path,
    });
  } catch (e) {
    logLine({ level: "error", msg: "terminal: " + e.message });
  }
}

// O "↺ retomar" só vale com sessão registrada do agente na worktree
// (agentsState.resumable, mesmo critério do servidor). O menu não é
// redesenhado a cada poll: paintAgents só religa/desliga o botão existente.
function paintResume(btn) {
  const { resumePath: path, resumeAgent: ag } = btn.dataset;
  const ok = (agentsState.resumable?.[path] || []).includes(ag);
  btn.disabled = !ok;
  btn.title = ok
    ? "Retomar a última sessão de " + ag + " nesta worktree"
    : "Nenhuma sessão de " + ag + " registrada nesta worktree";
  return btn;
}

function paintAgents() {
  const live = agentsState.agents.filter((a) => a.alive);
  const c = agentsState.counts || {};
  const bar = $("#agents-bar");
  const parts = [
    ["waiting", c.waiting],
    ["working", c.working],
    ["done", c.done],
    ["running", c.running],
  ].filter(([, n]) => n > 0);
  bar.replaceChildren(
    ...(parts.length
      ? parts.map(([st, n]) =>
          UI.marca(TOM_AGENTE[st], n + " " + AGENT_LABEL[st], {
            title: live
              .filter((a) => a.state === st)
              .map((a) => a.agent + " em " + (a.feature || a.folder))
              .join("\n"),
            onclick: () => {
              const alvo = live.find((x) => x.state === st && itensAtivos().some(({ wt }) => wt.path === x.path));
              if (!alvo) return;
              view = "cards";
              $("#search").value = $("#repo-filter").value = "";
              focar(alvo.path);
            },
          }),
        )
      : [h("span", {}, "Nenhum agente ativo")]),
  );
  bar.hidden = false;
  // A tela só é redesenhada quando algum agente muda de estado; entre uma
  // mudança e outra, o poll troca apenas os textos.
  const sig = assinaturaAgentes();
  if ((view === "cards" || view === "map") && sig !== agentSig) renderFeatures();
  agentSig = sig;
  for (const slot of document.querySelectorAll("[data-agent-path]")) pintarAgentes(slot);
  for (const el of document.querySelectorAll("[data-since]")) el.textContent = haQuanto(el.dataset.since);
  for (const btn of document.querySelectorAll("[data-resume-agent]")) paintResume(btn);
}

function notifyTransitions() {
  const on =
    localStorage.getItem("wt-notify") === "1" && window.Notification?.permission === "granted";
  for (const a of agentsState.agents) {
    const k = agentKey(a);
    const prev = agentSeen.get(k);
    agentSeen.set(k, a.state);
    if (on && prev && prev !== "waiting" && a.state === "waiting" && a.alive) {
      new Notification(a.agent + " esperando você", { body: a.feature || a.folder, tag: k });
    }
  }
}

async function pollAgents() {
  clearTimeout(agentTimer);
  if (state?.demo && agentsState.agents.length) return; // exemplo fixo: uma leitura basta
  if (!document.hidden) {
    try {
      agentsState = await getJSON("/api/agents");
      notifyTransitions();
      paintAgents();
    } catch {
      /* sem a barra o painel continua funcionando */
    }
  }
  if (!state?.demo) agentTimer = setTimeout(pollAgents, 3000);
}

function setupNotify() {
  const b = $("#btn-notify");
  if (!window.Notification) return;
  const paint = () => {
    const on = localStorage.getItem("wt-notify") === "1" && Notification.permission === "granted";
    b.textContent = on ? "Avisando" : "Avisar";
    b.setAttribute("aria-pressed", String(on));
  };
  b.hidden = false;
  b.addEventListener("click", async () => {
    if (localStorage.getItem("wt-notify") === "1") localStorage.removeItem("wt-notify");
    else if ((await Notification.requestPermission()) === "granted")
      localStorage.setItem("wt-notify", "1");
    paint();
  });
  paint();
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) pollAgents();
});

setupNotify();
$("#features").replaceChildren(UI.estado("carregando", ["Lendo as", "worktrees"], "Branch, alterações e notas de cada repo."));
refresh().then(pollAgents);
