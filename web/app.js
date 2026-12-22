"use strict";

const $ = (s, el = document) => el.querySelector(s);
const PROPS = new Set(["checked", "value", "disabled", "selected", "hidden"]);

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
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : String(kid));
  }
  return el;
}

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
    h("span", { class: "t" }, (ev.t || new Date().toLocaleTimeString()) + " "),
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
        h(
          "div",
          { class: "empty" },
          h("h3", {}, "Não foi possível ler as worktrees."),
          h(
            "p",
            {},
            "Confira se o servidor está em execução e tente atualizar.",
          ),
          h("button", { onclick: refresh }, "Tentar novamente"),
        ),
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
  $("#vault-status").textContent = state.demo
    ? "Conexões de exemplo com o Obsidian."
    : state.vaultError
      ? "Vault: " + state.vaultError
      : state.vault
        ? "Conectado ao Obsidian, notas geradas em " + vaultScope() + "/worktrees/."
        : "Vault não configurado. Defina vault.path no config.json para conectar.";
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
  renderStale();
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

function plural(n, one, many) {
  return n + " " + (n === 1 ? one : many);
}

function repoDir(key) {
  const r = state && state.repos.find((x) => x.key === key);
  return r ? r.dir : key;
}

// ---------- nova feature ----------

function renderRepoRows() {
  const tbody = $("#repo-rows");
  tbody.replaceChildren();
  for (const r of state.repos) {
    const s =
      sel[r.key] ||
      (sel[r.key] = { checked: false, mode: "new", base: r.base, branch: "" });
    const input = h("input", {
      "aria-label": "Origem ou branch de " + r.dir,
      name: "branch-" + r.key,
      list: "dl-" + r.key,
      spellcheck: "false",
      autocomplete: "off",
      value: s.mode === "new" ? s.base : s.branch,
      placeholder: s.mode === "new" ? r.base : "branch local ou origin/…",
      disabled: !s.checked,
      oninput: (e) => {
        if (s.mode === "new") s.base = e.target.value;
        else s.branch = e.target.value;
        schedulePlan();
      },
      onfocus: () => loadBranches(r.key),
    });
    const mode = h(
      "select",
      {
        "aria-label": "Modo de " + r.dir,
        name: "mode-" + r.key,
        disabled: !s.checked,
        onchange: (e) => {
          s.mode = e.target.value;
          renderRepoRows();
          schedulePlan();
        },
      },
      h(
        "option",
        { value: "new", selected: s.mode === "new" },
        "nova branch a partir de",
      ),
      h(
        "option",
        { value: "existing", selected: s.mode === "existing" },
        "branch existente",
      ),
    );
    const cb = h("input", {
      type: "checkbox",
      "aria-label": "Selecionar " + r.dir,
      checked: s.checked,
      disabled: !!r.error,
      onchange: (e) => {
        s.checked = e.target.checked;
        if (s.checked) loadBranches(r.key);
        renderRepoRows();
        schedulePlan();
      },
    });
    tbody.append(
      h(
        "tr",
        { class: s.checked ? "" : "off" },
        h("td", {}, cb),
        h(
          "td",
          {},
          h("div", {}, h("strong", {}, r.dir)),
          r.error
            ? h("div", { class: "err" }, r.error)
            : h(
                "div",
                { class: "muted mono" },
                r.main + (r.mainBranch ? " · " + r.mainBranch : ""),
              ),
        ),
        h("td", {}, mode),
        h("td", {}, input, h("datalist", { id: "dl-" + r.key })),
      ),
    );
    fillDatalist(r.key);
  }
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
    $("#plan").replaceChildren(
      h(
        "p",
        { class: "help" },
        "Prévia visual: criação desativada. No modo normal, a prévia mostra pastas, branches e portas antes de criar.",
      ),
    );
    return;
  }
  const req = buildReq();
  const box = $("#plan");
  if (!req.feature || !req.repos.length) {
    lastPlan = null;
    box.replaceChildren(
      h(
        "p",
        { class: "muted" },
        "Dê um nome e marque ao menos um repo para ver a prévia.",
      ),
    );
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
      box.replaceChildren(h("p", { class: "err" }, e.message));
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
  const rows = plan.items.map((it) =>
    h(
      "tr",
      {},
      h("td", {}, repoDir(it.repo)),
      h("td", { class: "mono" }, it.folder || ""),
      h(
        "td",
        { class: "mono" },
        it.branch || "",
        it.newBranch && it.mode === "new"
          ? h("span", { class: "muted" }, " (nova)")
          : null,
      ),
      h(
        "td",
        { class: "mono muted" },
        it.startPoint || (it.mode === "existing" ? "local" : ""),
      ),
      h("td", { class: "mono" }, it.port || ""),
      h(
        "td",
        {},
        it.problems.length
          ? it.problems.map((p) => h("div", { class: "err" }, p))
          : h("span", { class: "okc" }, "ok"),
      ),
    ),
  );
  const meta = h(
    "div",
    { class: "plan-meta muted" },
    req.tasks
      ? h(
          "div",
          {},
          "tasks: ",
          h("span", { class: "mono" }, plan.tasksDir),
          plan.tasksExists ? " (já existe, mantida)" : " (nova)",
        )
      : null,
    req.workspace
      ? h(
          "div",
          {},
          "workspace: ",
          h("span", { class: "mono" }, plan.workspace),
          plan.workspaceExists
            ? h("span", { class: "warnc" }, " (já existe, não será alterado)")
            : " (novo)",
        )
      : null,
    plan.problems.map((p) => h("div", { class: "err" }, p)),
  );
  $("#plan").replaceChildren(
    h(
      "table",
      { class: "grid" },
      h(
        "thead",
        {},
        h(
          "tr",
          {},
          ["Repo", "Pasta", "Branch", "Origem", "Porta", "Status"].map((t) =>
            h("th", {}, t),
          ),
        ),
      ),
      h("tbody", {}, rows),
    ),
    meta,
  );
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

// Palco: uma worktree em foco e as outras na fila, por estado. A remoção
// continua valendo para a feature inteira.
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
// ---------- palco ----------

let foco = null; // chave da worktree escolhida; null segue a primeira da fila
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
  ["removida", (n) => plural(n, "removida", "removidas")],
];

const lista = (nomes) =>
  nomes.length > 2 ? nomes.slice(0, 2).join(", ") + " e mais " + (nomes.length - 2) : nomes.join(" e ");

// situacao resume a worktree num grupo da fila, numa frase e na ação que
// resolve. Vale a primeira que casar: o que trava vem antes do que anda.
function situacao(wt, removida) {
  if (removida) return { grupo: "removida", texto: "Removida, histórico preservado" };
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
    return { grupo: "voce", texto: a.agent + " espera você", since: a.since, acao: terminal };
  if (liveCount(wt.path) > 1)
    return { grupo: "voce", texto: liveCount(wt.path) + " agentes na mesma pasta", acao: terminal };
  if ((a = agente("working")))
    return { grupo: "anda", texto: a.agent + " trabalhando", since: a.since, acao: terminal };
  if ((a = agente("running")))
    return { grupo: "anda", texto: a.agent + " ativo, sem hook", acao: terminal };
  if (wt.missingFiles.length)
    return {
      grupo: "voce",
      texto: (wt.missingFiles.length === 1 ? "Falta " : "Faltam ") + lista(wt.missingFiles),
      acao: preparar("Copiar arquivos locais", false),
    };
  if (wt.missingDeps.length)
    return {
      grupo: "voce",
      texto: (wt.missingDeps.length === 1 ? "Falta instalar " : "Faltam instalar ") + lista(wt.missingDeps),
      acao: preparar("Instalar dependências", true),
    };
  if (wt.unpushed > 0)
    return { grupo: "voce", texto: plural(wt.unpushed, "commit", "commits") + " fora do remoto", acao: comparar };
  if (wt.unpushed < 0)
    return { grupo: "voce", texto: "Não deu para conferir os commits", acao: code };
  if (wt.dirty > 0)
    return { grupo: "anda", texto: plural(wt.dirty, "alteração", "alterações") + " sem commit", acao: code };
  a = agente("done");
  return { grupo: "dia", texto: a ? "Em dia, " + a.agent + " concluiu" : "Em dia", acao: code };
}

function fraseDe(s) {
  return [s.texto, s.since ? [" ", h("span", { "data-since": s.since }, haQuanto(s.since))] : null].flat();
}

// O nome vira cartaz: quebra nos separadores, em até três linhas parecidas.
function linhasDoNome(nome) {
  const partes = nome.split(/[-_/\s]+/).filter(Boolean);
  while (partes.length > 3) {
    let menor = 0;
    for (let i = 1; i < partes.length - 1; i++)
      if ((partes[i] + partes[i + 1]).length < (partes[menor] + partes[menor + 1]).length) menor = i;
    partes.splice(menor, 2, partes[menor] + "-" + partes[menor + 1]);
  }
  return partes.length ? partes : [nome];
}

function galho() {
  return svg(
    "svg",
    { class: "galho", viewBox: "0 0 1000 160", preserveAspectRatio: "xMaxYMid slice", "aria-hidden": "true" },
    [
      "M1000 84 C860 62 720 100 560 90 C420 82 240 108 0 88 C240 118 420 98 560 112 C720 128 860 104 1000 150 Z",
      "M700 100 C672 66 640 58 612 22 C650 46 700 54 734 100 Z M430 96 C400 122 360 122 330 154 C346 116 380 104 404 92 Z M890 88 C880 50 900 34 896 4 C920 34 912 60 926 92 Z M240 102 C214 84 190 84 168 60 C200 72 236 78 262 100 Z",
      "M612 22 C590 20 578 8 574 -4 C594 -4 610 6 612 22 Z M330 154 C312 158 296 152 286 142 C304 136 322 140 330 154 Z M168 60 C150 62 134 54 126 42 C146 38 162 46 168 60 Z M660 62 C640 66 622 60 612 48 C632 44 652 48 660 62 Z M200 78 C186 90 168 92 154 86 C166 74 184 70 200 78 Z",
    ].map((d) => svg("path", { d })),
  );
}

// Um pássaro por agente em foco: pousado espera ou terminou, voando trabalha.
function passaro(voando) {
  return voando
    ? svg(
        "svg",
        { class: "passaro voa", viewBox: "0 0 240 150", "aria-hidden": "true" },
        svg("path", { d: "M4 80 L34 68 C58 58 90 60 142 70 C172 76 200 82 238 74 L208 90 L232 104 C190 106 150 100 120 94 C84 96 50 90 4 80 Z" }),
        svg("path", { class: "asa", d: "M84 72 C98 40 132 12 190 0 C166 30 152 52 148 78 Z" }),
        svg("path", { class: "asa", d: "M96 74 C96 46 104 26 126 6 C124 34 128 52 140 78 Z" }),
      )
    : svg(
        "svg",
        { class: "passaro", viewBox: "0 0 200 180", "aria-hidden": "true" },
        svg("path", { d: "M14 64 L42 52 C48 34 72 30 86 47 C98 62 124 78 144 104 L198 166 L182 171 L138 146 C120 158 84 156 66 132 C54 116 50 92 48 74 Z" }),
        svg("path", { class: "pernas", d: "M94 148 L88 180 M112 150 L108 180" }),
        svg("circle", { class: "olho", cx: 60, cy: 54, r: 4 }),
      );
}

function detalhes(wt, f) {
  const out = [];
  if (wt.error) out.push(wt.error);
  const git = [wt.dirty > 0 ? plural(wt.dirty, "alteração", "alterações") : "Sem alterações"];
  if (wt.ahead) git.push(plural(wt.ahead, "commit", "commits") + " à frente");
  if (wt.behind) git.push(plural(wt.behind, "commit", "commits") + " atrás");
  if (wt.unpushed > 0) git.push(wt.unpushed + " fora do remoto");
  if (!wt.upstream) git.push("sem upstream");
  if (!wt.error) out.push(git.join(", "));
  if (wt.missingFiles.length) out.push("Arquivos que faltam: " + wt.missingFiles.join(", "));
  if (wt.missingDeps.length) out.push("Dependências que faltam: " + wt.missingDeps.join(", "));
  if (wt.linkedDeps.length) out.push("Dependências por link: " + wt.linkedDeps.join(", "));
  if (wt.branch && !wt.branch.includes(f.name)) out.push("A branch não leva o nome da pasta");
  return out;
}

function acoesDe(wt, f, s) {
  const b = (id, rotulo, run, attrs = {}) =>
    h("button", { "data-k": "acao-" + id, onclick: run, ...attrs }, rotulo);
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
  const botoes = (l) => l.filter((x) => x && x[0] !== principal.id).map((x) => b(...x));
  const agentes = state.terminal
    ? (state.agentNames || []).flatMap((ag) => [
        b("novo-" + ag, "Abrir " + ag, () => launchTerminal(wt.path, ag, false)),
        paintResume(
          b("retomar-" + ag, "Retomar " + ag, () => launchTerminal(wt.path, ag, true), {
            "data-resume-path": wt.path,
            "data-resume-agent": ag,
          }),
        ),
      ])
    : [];
  return h(
    "div",
    { class: "acoes" },
    b("principal", principal.rotulo, principal.run, { class: "primary" + (principal.livre ? "" : " act") }),
    botoes(visiveis),
    h(
      "details",
      { open: maisAberto, ontoggle: (e) => (maisAberto = e.target.open) },
      h("summary", { "data-k": "mais" }, "Mais"),
      h(
        "div",
        { class: "acoes" },
        botoes(mais),
        agentes,
        b("remover", "Remover feature", () => openRemove(f), { class: "danger act" }),
      ),
    ),
  );
}

function palco({ wt, f, s }, corte) {
  const removida = s.grupo === "removida";
  const c = wt.connection || {};
  const nome = wt.feature || f.name;
  const linhas = linhasDoNome(nome);
  const vivos = removida ? [] : liveAgentsIn(wt.path);
  const ave = ["waiting", "working", "running", "done"].map((st) => vivos.find((a) => a.state === st)).find(Boolean);
  const el = h(
    "section",
    { id: "foco", class: "palco g-" + s.grupo + (corte ? " corte" : ""), "aria-label": "Em foco: " + nome },
    h(
      "div",
      { class: "cartaz" },
      h("h1", { "aria-label": nome }, linhas.map((l) => h("span", { "aria-hidden": "true" }, h("i", {}, l)))),
      h("div", { class: "cena" }, galho(), ave ? passaro(ave.state === "working" || ave.state === "running") : null),
    ),
    h(
      "div",
      { class: "ficha" },
      h("p", { class: "frase" }, fraseDe(s)),
      removida
        ? h("p", { class: "fatos" }, "Commit preservado: " + wt.head, h("br"), "Última leitura: " + updatedLabel(c.updatedAt))
        : h("p", { class: "fatos" }, detalhes(wt, f).flatMap((d, i) => (i ? [h("br"), d] : [d]))),
      h(
        "p",
        { class: "fatos" },
        wt.repoDir + (wt.port ? ", porta " + wt.port : ""),
        h("br"),
        wt.branch ? "Branch " + wt.branch : "Sem branch, em " + wt.head,
      ),
      h(
        "p",
        { class: "notas" },
        docLink(c.front, c.front ? "Frente " + noteLabel(c.front) : null),
        docLink(c.lastSavepoint, c.lastSavepoint ? "Savepoint " + noteLabel(c.lastSavepoint) : null),
        docLink(c.note, "Nota da worktree"),
        removida ? null : h("span", { class: "agent-slot", "data-agent-path": wt.path }),
      ),
      removida
        ? h(
            "div",
            { class: "acoes" },
            h(
              "button",
              { "data-k": "acao-conexoes", disabled: !state.vault || !!state.vaultError, onclick: () => editConnections(wt) },
              "Editar conexões",
            ),
          )
        : acoesDe(wt, f, s),
    ),
  );
  el.style.setProperty("--letras", Math.max(5, ...linhas.map((l) => l.length)));
  el.style.setProperty("--linhas", linhas.length);
  return el;
}

function fila(itens, atual) {
  const nomes = itens.map(({ wt, f }) => wt.feature || f.name);
  return h(
    "div",
    { class: "fila" },
    GRUPOS.map(([g, titulo]) => {
      const meus = itens.filter((x) => x.s.grupo === g);
      if (!meus.length) return null;
      return h(
        "section",
        { class: "g-" + g },
        h("h2", {}, titulo(meus.length)),
        h(
          "ul",
          {},
          meus.map((x) => {
            const nome = x.wt.feature || x.f.name;
            const repetido = nomes.filter((n) => n === nome).length > 1;
            return h(
              "li",
              {},
              h(
                "button",
                {
                  "data-k": "fila-" + chaveDe(x.wt),
                  "aria-pressed": String(x === atual),
                  onclick: () => focar(chaveDe(x.wt)),
                },
                h("b", {}, nome),
                h("span", {}, g === "removida" ? x.wt.repoDir : [repetido ? x.wt.repoDir + ": " : null, fraseDe(x.s)].flat()),
              ),
            );
          }),
        ),
      );
    }),
  );
}

function focar(chave) {
  const mudou = chave !== $("#foco")?.dataset.chave;
  foco = chave;
  if (mudou) maisAberto = false;
  saveFilters();
  renderFeatures(mudou);
  // Empilhado (tela estreita), o palco fica acima da fila: volta até ele.
  const el = $("#foco");
  if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: "start" });
}

function vazio(query, repo) {
  const filtrado = query || repo;
  const [titulo, texto] = filtrado
    ? ["Nenhuma worktree encontrada", "Ajuste a busca ou o filtro de repo."]
    : view === "archived"
      ? ["Nenhuma worktree removida", "As notas das worktrees removidas ficam no Vault e aparecem aqui."]
      : ["Nenhuma worktree ainda", "Crie a primeira para trabalhar numa tarefa sem misturar com as outras."];
  return h(
    "div",
    { class: "empty" },
    h("h1", {}, titulo),
    h("p", {}, texto),
    !filtrado && view !== "archived"
      ? h("button", { class: "primary", onclick: openCreate }, "Nova worktree")
      : null,
  );
}

function renderFeatures(corte = false) {
  for (const b of document.querySelectorAll("nav [data-view]")) {
    if (b.dataset.view === view) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
  const box = $("#features");
  box.hidden = view === "diag";
  $("#diagnostico").hidden = view !== "diag";
  if (!state || view === "diag") return;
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
  // Mapa: grafo local das notas (graph.js). Com ?center= não depende do filtro.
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
  const atual = ordem.find((x) => chaveDe(x.wt) === foco) || ordem[0];
  const tecla = document.activeElement?.dataset?.k;
  const el = palco(atual, corte);
  el.dataset.chave = chaveDe(atual.wt);
  box.replaceChildren(h("div", { class: "palco-fila" }, el, fila(ordem, atual)));
  for (const slot of box.querySelectorAll("[data-agent-path]")) {
    const n = liveCount(slot.dataset.agentPath);
    const mine = liveAgentsIn(slot.dataset.agentPath);
    slot.replaceChildren(...mine.map(agentChip), ...(n > 1 ? [concurrentChip(n, mine)] : []));
  }
  // Redesenhar não pode tirar o teclado de onde estava.
  if (tecla) box.querySelector('[data-k="' + CSS.escape(tecla) + '"]')?.focus({ preventScroll: true });
}

function openCreate() {
  $("#create-dlg").showModal();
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
  const error = h("p", { class: "err", role: "status" });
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
          error.textContent = e.message;
        } finally {
          save.disabled = false;
        }
      },
    },
    "Salvar conexões",
  );
  dlg.replaceChildren(
    h("h3", {}, "Conectar " + wt.feature),
    h(
      "p",
      { class: "help" },
      "Cole o caminho da nota ou um [[wikilink]]. As conexões são salvas nas propriedades da nota gerada. Kanban, diário e savepoint continuam com seu próprio conteúdo.",
    ),
    h("label", { class: "field" }, "Frente / Kanban", front),
    h("label", { class: "field" }, "Último savepoint", savepoint),
    error,
    h(
      "div",
      { class: "row end" },
      h("button", { onclick: () => dlg.close() }, "Cancelar"),
      save,
    ),
  );
  dlg.showModal();
}

function renderStale() {
  const card = $("#stale-card");
  card.hidden = !state.stale.length;
  const byRepo = {};
  for (const wt of state.stale)
    (byRepo[wt.repo] = byRepo[wt.repo] || []).push(wt);
  $("#stale").replaceChildren(
    ...Object.entries(byRepo).map(([repo, list]) =>
      h(
        "div",
        { class: "feature" },
        h(
          "div",
          { class: "fhead" },
          h("h3", {}, repoDir(repo)),
          h("div", { class: "spacer" }),
          h(
            "button",
            {
              class: "small act",
              onclick: () => stream("/api/prune", { repos: [repo] }),
            },
            "git worktree prune",
          ),
        ),
        list.map((wt) =>
          h(
            "div",
            { class: "mono muted" },
            wt.folder + " · " + (wt.branch || wt.head),
          ),
        ),
      ),
    ),
  );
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
  const el = h("div", { class: "warnc" });
  if (state.demo) return el;
  const q = new URLSearchParams({ repo: wt.repo, path: wt.path });
  getJSON("/api/ignored?" + q)
    .then((d) => {
      if (!d.files.length) return;
      const names = d.files.map((f) => (f.note ? `${f.name} (${f.note})` : f.name));
      if (d.more) names.push(`+${d.more}`);
      el.textContent = "ignorados que somem junto: " + names.join(", ");
    })
    .catch(() => {
      el.textContent = "não deu para listar os arquivos ignorados";
    });
  return el;
}

function openRemove(f) {
  const dlg = $("#dlg");
  const risky = (wt) =>
    wt.dirty > 0 || wt.unpushed !== 0 || !!wt.error || liveCount(wt.path) > 0;
  const btn = h(
    "button",
    { class: "danger solid", type: "button" },
    state.demo ? "Prévia · remoção desativada" : "Remover",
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

  const list = h(
    "ul",
    {},
    checks.map(({ wt, cb }) =>
      h(
        "li",
        {},
        h(
          "label",
          {},
          cb,
          h("strong", {}, wt.repoDir),
          h("span", { class: "mono" }, wt.folder),
        ),
        risky(wt) || wt.locked
          ? h(
              "div",
              { class: "err" },
              [
                wt.locked
                  ? "trancada (git worktree unlock antes)"
                  : null,
                liveCount(wt.path) > 0
                  ? plural(liveCount(wt.path), "agente rodando", "agentes rodando")
                  : null,
                wt.error ? "status indisponível" : null,
                wt.dirty > 0
                  ? plural(
                      wt.dirty,
                      "alteração não commitada",
                      "alterações não commitadas",
                    )
                  : null,
                wt.unpushed > 0
                  ? plural(
                      wt.unpushed,
                      "commit fora de qualquer remoto",
                      "commits fora de qualquer remoto",
                    )
                  : null,
                wt.unpushed < 0 && !wt.error
                  ? "não deu para conferir commits fora do remoto"
                  : null,
              ]
                .filter(Boolean)
                .join(" · "),
            )
          : null,
        ignoredNote(wt),
      ),
    ),
  );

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

  dlg.replaceChildren(
    ...[
      h("h3", {}, "Remover " + f.name),
      list,
      h(
        "label",
        {},
        force,
        "forçar (descarta alterações e commits locais listados acima)",
      ),
      h(
        "label",
        { class: "sub" },
        keepSnapshot,
        "salvar um snapshot antes de remover (só vale com “forçar”)",
      ),
      h(
        "label",
        {},
        delBranch,
        "apagar a branch local (git branch -d, só se já estiver mesclada)",
      ),
      h(
        "label",
        { class: "sub" },
        forceBranch,
        "forçar (git branch -D, apaga mesmo sem merge; o remoto não é tocado)",
      ),
      f.workspaces.length
        ? h(
            "label",
            {},
            rmWs,
            "apagar o .code-workspace se ele só apontar para esta feature",
          )
        : null,
      f.tasksDir
        ? h("p", { class: "muted" }, f.tasksDir + " não é apagada.")
        : null,
      h(
        "div",
        { class: "row end" },
        h("button", { type: "button", onclick: () => dlg.close() }, "Cancelar"),
        btn,
      ),
    ].filter(Boolean),
  );
  update();
  dlg.showModal();
}

// ---------- diagnóstico ----------

let diagReport = null;

function diagChip(cls, n, one, many) {
  return h(
    "span",
    { class: "diag-chip d-" + cls },
    h("b", {}, String(n)),
    " " + (n === 1 ? one : many),
  );
}

function diagItem(it) {
  const meta = [it.repo, it.feature, it.branch].filter(Boolean).join(" · ");
  return h(
    "li",
    { class: "diag-item d-" + (it.severity || "info") },
    h("span", { class: "diag-dot", "aria-hidden": "true" }),
    h(
      "div",
      { class: "diag-item-body" },
      h("strong", {}, it.title),
      meta ? h("span", { class: "diag-meta" }, meta) : null,
      it.detail ? h("p", { class: "diag-detail" }, it.detail) : null,
      it.hint ? h("p", { class: "diag-hint" }, it.hint) : null,
    ),
  );
}

function diagCheck(c) {
  const items = c.items || [];
  return h(
    "section",
    { class: "diag-check" },
    h(
      "div",
      { class: "diag-check-head" },
      h("h3", {}, c.title),
      h(
        "span",
        { class: "group-count" },
        items.length ? plural(items.length, "item", "itens") : "ok",
      ),
    ),
    c.desc ? h("p", { class: "muted diag-desc" }, c.desc) : null,
    items.length
      ? h("ul", { class: "diag-list" }, items.map(diagItem))
      : h("p", { class: "diag-ok" }, "Nada por aqui."),
  );
}

function renderDiag() {
  if (!diagReport) return;
  const badge = $("#diag-badge");
  const attention = (diagReport.errors || 0) + (diagReport.warnings || 0);
  badge.hidden = !attention;
  badge.textContent = attention ? String(attention) : "";
  $("#diag-updated").textContent = diagReport.at
    ? "Verificado " +
      new Date(diagReport.at).toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";
  const chips = [
    diagChip("err", diagReport.errors || 0, "erro", "erros"),
    diagChip("warn", diagReport.warnings || 0, "aviso", "avisos"),
    diagChip("info", diagReport.infos || 0, "info", "infos"),
  ];
  if (diagReport.busy)
    chips.push(h("span", { class: "diag-note" }, "operação em andamento"));
  $("#diag-summary").replaceChildren(...chips);
  $("#diag-body").replaceChildren(...(diagReport.checks || []).map(diagCheck));
}

async function loadDiag(force) {
  try {
    diagReport = await getJSON("/api/diagnostico" + (force ? "?fresh=1" : ""));
    renderDiag();
  } catch (e) {
    $("#diag-body").replaceChildren(
      h("p", { class: "err" }, "Não foi possível verificar: " + e.message),
    );
  }
}

// ---------- eventos ----------

$("#feature").addEventListener("input", schedulePlan);
for (const el of document.querySelectorAll("#opt-fetch, #opt-tasks, #opt-ws")) {
  el.addEventListener("change", schedulePlan);
}
$("#btn-create").addEventListener("click", create);
$("#btn-refresh").addEventListener("click", refresh);
$("#log-toggle").addEventListener("click", () => toggleLog($("#log-painel").hidden));
$("#diag-refresh").addEventListener("click", () => loadDiag(true));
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
function saveFilters() {
  const p = new URLSearchParams(location.search);
  p.set("view", view);
  if ($("#search").value) p.set("q", $("#search").value);
  else p.delete("q");
  if ($("#repo-filter").value) p.set("repo", $("#repo-filter").value);
  else p.delete("repo");
  history.replaceState(null, "", "?" + p + location.hash);
}
$("#search").addEventListener("input", () => {
  if (view === "diag") view = "cards";
  saveFilters();
  renderFeatures();
});
$("#repo-filter").addEventListener("change", () => {
  if (view === "diag") view = "cards";
  saveFilters();
  renderFeatures();
});
document.querySelectorAll("[data-view]").forEach((button) =>
  button.addEventListener("click", () => {
    view = button.dataset.view;
    saveFilters();
    renderFeatures();
  }),
);
const themeKeys = ["palco", "street", "neo", "grunge", "frasurbane"];
// Cada opção troca só as três cores de estado; o desenho é o mesmo.
function applyTheme(theme) {
  const key = themeKeys.includes(theme) ? theme : "palco";
  document.body.dataset.cores = key;
  $("#theme").value = key;
}
try {
  applyTheme(localStorage.getItem("wt-cores"));
} catch {
  applyTheme("palco");
}
$("#theme").addEventListener("change", (e) => {
  applyTheme(e.target.value);
  try {
    localStorage.setItem("wt-cores", e.target.value);
  } catch {}
});
window.addEventListener("popstate", () => {
  const p = new URLSearchParams(location.search);
  view = viewFrom(p);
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
      h("dd", {}, link(props.front, "não vinculada")),
      h("dt", {}, "Último savepoint"),
      h("dd", {}, link(props.last_savepoint, "nenhum savepoint declara esta branch")),
      h("dt", {}, "Origem do vínculo"),
      h("dd", {}, { auto: "automática (frontmatter dos savepoints)", manual: "manual (tela)" }[props.link_source] || "—"),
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
  $("#reader-meta").textContent = "carregando…";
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
      (doc.source === "docs" ? "~/projects/docs (canônico)" : "Vault") + (when ? " · editado " + when : "");
    scrollToHeading(anchor);
  } catch (err) {
    if (seq !== reader.seq) return;
    body.replaceChildren(h("p", { class: "err" }, "Não deu para abrir: " + err.message));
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
  done: "concluído",
  running: "ativo (sem hook)",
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
// sessão ainda sem consumo (opencode), o card mostra "—" em vez de esconder.
function usageLabel(a) {
  const u = a.usage;
  if (!u) return a.agent === "agy" || a.agent === "opencode" ? "—" : "";
  const parts = [];
  if (u.in) parts.push("↑" + fmtTokens(u.in));
  if (u.out) parts.push("↓" + fmtTokens(u.out));
  if (u.hasCost) parts.push("US$" + Number(u.costUsd || 0).toFixed(2));
  return parts.join(" ") || "—";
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

function concurrentChip(n, live) {
  return h(
    "span",
    {
      class: "agent-chip concurrent",
      title:
        live.map((a) => a.agent + "/" + (a.session || a.pid)).join("\n") +
        "\nDuas sessões na mesma worktree podem sobrescrever o trabalho uma da outra.",
    },
    n + " agentes vivos aqui",
  );
}

function agentChip(a) {
  const label = AGENT_LABEL[a.state] || a.state;
  const u = usageLabel(a);
  return h(
    "span",
    {
      class: "agent-chip " + a.state,
      title:
        a.agent +
        " · " +
        label +
        (a.since ? " desde " + new Date(a.since).toLocaleTimeString("pt-BR") : "") +
        (a.session ? "\nsessão " + a.session : "") +
        "\n" +
        usageTitle(a),
    },
    a.agent + " " + label,
    u ? h("span", { class: "agent-usage" }, " " + u) : null,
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
    h("option", { value: "base" }, "a base do repo (com o que não foi commitado)"),
    others.map((o) => h("option", { value: o.path }, o.folder + " · " + (o.branch || o.head))),
  );
  const out = h("div", { class: "diff-out" }, h("p", { class: "muted" }, "Carregando…"));
  const load = async () => {
    out.replaceChildren(h("p", { class: "muted" }, "Carregando…"));
    try {
      const q = new URLSearchParams({ repo: wt.repo, path: wt.path, against: target.value });
      const d = await getJSON("/api/diff?" + q);
      const chunks = splitPatch(d.patch);
      const add = d.files.reduce((n, f) => n + f.add, 0);
      const del = d.files.reduce((n, f) => n + f.del, 0);
      out.replaceChildren(h("div", {},
        h(
          "p",
          { class: "sub" },
          d.fromLabel + " → contra " + d.toLabel + " · ",
          plural(d.files.length, "arquivo", "arquivos"),
          " · ",
          h("span", { class: "diff-add" }, "+" + add),
          " ",
          h("span", { class: "diff-del" }, "−" + del),
        ),
        d.dirtyTo
          ? h("p", { class: "warn" }, "A outra worktree tem " + d.dirtyTo + " alterações sem commit, que não entram nesta comparação.")
          : null,
        d.truncated || d.filesCut
          ? h("p", { class: "warn" }, "Diff grande: a lista ou o patch foram cortados. Abra no editor para ver tudo.")
          : null,
        d.files.length || d.untracked.length ? null : h("p", { class: "muted" }, "Sem diferenças."),
        d.files.map((f) => {
          const det = h(
            "details",
            { class: "diff-file" },
            h(
              "summary",
              {},
              h("span", { class: "mono" }, f.oldPath ? f.oldPath + " → " + f.path : f.path),
              " ",
              f.binary
                ? h("span", { class: "muted" }, "binário")
                : [h("span", { class: "diff-add" }, "+" + f.add), " ", h("span", { class: "diff-del" }, "−" + f.del)],
            ),
          );
          det.addEventListener(
            "toggle",
            () => {
              if (det.open && det.children.length === 1)
                det.append(
                  chunks.has(f.path)
                    ? patchLines(chunks.get(f.path))
                    : h("p", { class: "muted" }, "Patch fora do corte."),
                );
            },
          );
          return det;
        }),
        d.untracked.length
          ? h(
              "details",
              { class: "diff-file" },
              h("summary", {}, plural(d.untracked.length, "arquivo novo sem git add", "arquivos novos sem git add")),
              h("ul", {}, d.untracked.map((n) => h("li", { class: "mono" }, n))),
            )
          : null,
      ));
    } catch (e) {
      out.replaceChildren(h("p", { class: "warn" }, "Não deu para comparar: " + e.message));
    }
  };
  target.addEventListener("change", load);
  dlg.replaceChildren(
    h("h3", {}, "Comparar " + (wt.feature || wt.folder)),
    h("label", {}, "Contra ", target),
    out,
    h("div", { class: "row" }, h("button", { onclick: () => dlg.close() }, "Fechar")),
  );
  dlg.classList.add("wide");
  dlg.addEventListener("close", () => dlg.classList.remove("wide"), { once: true });
  dlg.showModal();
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
  if (!window.confirm("Restaurar o snapshot de " + when + "? A worktree precisa estar limpa."))
    return;
  $("#dlg").close();
  await stream("/api/snapshot/restore", {
    repo: wt.repo,
    path: wt.path,
    snapshot: snapName(s),
  });
}

async function openSnapshots(wt) {
  const dlg = $("#dlg");
  const out = h("div", { class: "snap-list" }, h("p", { class: "muted" }, "Carregando…"));
  const load = async () => {
    try {
      const q = new URLSearchParams({ repo: wt.repo, path: wt.path });
      const list = await getJSON("/api/snapshots?" + q);
      out.replaceChildren(
        list.length
          ? h(
              "ul",
              {},
              list.map((s) =>
                h(
                  "li",
                  {},
                  h(
                    "div",
                    {},
                    h("strong", {}, updatedLabel(s.createdAt)),
                    h(
                      "span",
                      { class: "muted" },
                      " · " + (s.reason === "pre-remove" ? "antes de remover" : "manual"),
                    ),
                  ),
                  h(
                    "div",
                    { class: "muted" },
                    (s.branch || s.head) + " · " + snapBytes(s.bytes),
                    s.omitted && s.omitted.length
                      ? " · " + plural(s.omitted.length, "arquivo omitido", "arquivos omitidos")
                      : "",
                    s.hasBundle ? " · bundle de commits" : "",
                  ),
                  s.agents && s.agents.length
                    ? h(
                        "div",
                        { class: "muted" },
                        "sessões: " + s.agents.map((a) => a.agent + "/" + a.session).join(", "),
                      )
                    : null,
                  h(
                    "button",
                    { class: "act", onclick: () => restoreSnapshot(wt, s) },
                    "Restaurar",
                  ),
                ),
              ),
            )
          : h("p", { class: "muted" }, "Nenhum snapshot para esta worktree."),
      );
    } catch (e) {
      out.replaceChildren(h("p", { class: "warn" }, "Não deu para listar: " + e.message));
    }
  };
  dlg.replaceChildren(
    h("h3", {}, "Snapshots " + (wt.feature || wt.folder)),
    h(
      "p",
      { class: "muted" },
      "Restaurar exige a worktree limpa. Segredos, deps e o copy do repo ficam de fora. Commits do bundle só aparecem como comando.",
    ),
    out,
    h(
      "div",
      { class: "row end" },
      h("button", { onclick: () => takeSnapshot(wt) }, "Snapshot agora"),
      h("button", { onclick: () => dlg.close() }, "Fechar"),
    ),
  );
  dlg.classList.add("wide");
  dlg.addEventListener("close", () => dlg.classList.remove("wide"), { once: true });
  dlg.showModal();
  load();
}

async function launchTerminal(path, agent, resume) {
  if (agent && !resume) {
    const live = liveAgentsIn(path);
    if (live.length) {
      const names = [...new Set(live.map((a) => a.agent))].join(", ");
      const ok = window.confirm(
        "Já há " +
          plural(live.length, "agente vivo", "agentes vivos") +
          " nesta worktree (" +
          names +
          "). Duas sessões na mesma árvore podem sobrescrever o trabalho uma da outra. Abrir outra mesmo assim?",
      );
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
          h(
            "button",
            {
              class: "agent-chip " + st,
              title: live
                .filter((a) => a.state === st)
                .map((a) => a.agent + " em " + (a.feature || a.folder))
                .join("\n"),
              onclick: () => {
                const alvo = live.find(
                  (x) => x.state === st && itensAtivos().some(({ wt }) => wt.path === x.path),
                );
                if (!alvo) return;
                view = "cards";
                $("#search").value = $("#repo-filter").value = "";
                focar(alvo.path);
              },
            },
            n + " " + AGENT_LABEL[st],
          ),
        )
      : [h("span", {}, "Nenhum agente ativo")]),
  );
  bar.hidden = false;
  // O palco só é redesenhado quando algum agente muda de estado; entre uma
  // mudança e outra, o poll troca apenas os textos.
  const sig = assinaturaAgentes();
  if (view === "cards" && sig !== agentSig) renderFeatures();
  agentSig = sig;
  for (const slot of document.querySelectorAll("[data-agent-path]")) {
    const path = slot.dataset.agentPath;
    const mine = live.filter((a) => a.path === path);
    const n = liveCount(path);
    const nodes = mine.map(agentChip);
    if (n > 1) nodes.push(concurrentChip(n, mine));
    slot.replaceChildren(...nodes);
  }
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
refresh().then(pollAgents);
