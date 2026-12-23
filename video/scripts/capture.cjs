// Captura as telas do vídeo (public/*.png) do painel montado por sandbox.sh.
// A linha "pronto:" do sandbox traz as três variáveis:
//   WT_URL=… WT_ROOT_REAL=… WT_STATE_REAL=… pnpm capture
// Com --site, refaz só docs/painel.png e web/og.png, a partir da prévia:
//   worktree-app -demo -no-open &   WT_URL=http://127.0.0.1:7788/ pnpm capture --site
// Sem CHROME_PATH, usa o Chromium do Playwright (npx playwright-core install chromium).
//
// Nada é clicado além de abrir quadros, menus e janelas: nenhum terminal,
// agente ou operação roda.
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright-core");

const OUT = path.join(__dirname, "..", "public");
const REPO = path.join(__dirname, "..", "..");
const U = process.env.WT_URL || "http://127.0.0.1:7795/";
// Caminho exibido no lugar dos reais, para não vazar o da sua máquina.
const ROOT_LABEL = process.env.WT_ROOT_LABEL || "~/projetos";
const REAL = [process.env.WT_ROOT_REAL, process.env.WT_STATE_REAL].filter(Boolean);

async function abrir(browser, width, height, scale) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: scale,
    locale: "pt-BR",
    reducedMotion: "reduce",
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror", e.message));
  return page;
}

async function pronto(page) {
  await page.waitForSelector("#features *");
  await page.waitForSelector("#agents-bar:not([hidden])");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
}

async function site(browser) {
  const og = await abrir(browser, 1280, 640, 1);
  await og.goto(U);
  await pronto(og);
  await og.screenshot({ path: path.join(REPO, "web", "og.png") });
  const painel = await abrir(browser, 1440, 1060, 2);
  await painel.goto(U);
  await pronto(painel);
  await painel.screenshot({ path: path.join(REPO, "docs", "painel.png") });
  console.log("ok web/og.png docs/painel.png");
}

async function video(browser) {
  const page = await abrir(browser, 1280, 720, 2);
  const mask = () =>
    page.evaluate(
      ({ label, real }) => {
        const r = document.querySelector("#root");
        if (r) r.textContent = label;
        if (!real.length) return;
        const fix = (s) => real.reduce((acc, p) => acc.split(p).join(label), s);
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          if (real.some((p) => n.nodeValue.includes(p))) n.nodeValue = fix(n.nodeValue);
        }
        for (const el of document.querySelectorAll("input, textarea")) if (el.value) el.value = fix(el.value);
      },
      { label: ROOT_LABEL, real: REAL },
    );
  const shot = async (name) => {
    await page.waitForTimeout(500);
    await mask();
    await page.evaluate(() => document.activeElement?.blur());
    await page.screenshot({ path: path.join(OUT, name + ".png") });
    console.log("ok", name);
  };
  const ir = async (query) => {
    await page.goto(U + query);
    await pronto(page);
  };
  const quadro = (nome) => page.locator("#features button", { hasText: nome }).first();
  const botao = (nome) => page.locator("#foco button", { hasText: nome }).first();
  const fechar = () => page.keyboard.press("Escape");

  // Silhuetas que o próprio vídeo desenha (abertura e fim), de web/arte.js
  await ir("?view=cards");
  const arte = await page.evaluate(() =>
    Object.fromEntries(["figueira", "seca", "corvo", "beija", "folha"].map((n) => [n, ARTE[n]])),
  );
  fs.writeFileSync(path.join(OUT, "arte.json"), JSON.stringify(arte));

  // Quadros, nas cinco paletas
  for (const cores of ["queimada", "madrugada", "mata", "cerrado", "bebop"]) {
    await ir("?view=cards");
    await page.locator(`#cores [data-cores="${cores}"]`).click();
    await shot(cores === "bebop" ? "quadros" : "quadros-" + cores);
  }
  await page.evaluate(() => window.scrollTo(0, 330));
  await shot("quadros-2");

  // Uma worktree aberta, com a fila ao lado e o menu de agentes
  await page.evaluate(() => window.scrollTo(0, 0));
  await quadro("checkout-novo").click();
  await page.waitForSelector("#foco");
  await shot("foco");
  await page.locator("#foco summary", { hasText: "Mais" }).click();
  await botao("Retomar claude").evaluate((el) => el.scrollIntoView({ block: "center" }));
  await shot("foco-mais");

  // Comparar e snapshots
  await botao("Comparar").click();
  await page.waitForSelector("#dlg .diff-out details");
  await shot("comparar");
  await page.locator("#dlg .diff-out summary").first().click();
  await page.waitForTimeout(500); // o conteúdo entra depois do clique
  await page.locator("#dlg .diff-out details").first().evaluate((el) => el.scrollIntoView({ block: "start" }));
  await shot("comparar-arquivo");
  await fechar();
  await botao("Ver snapshots").click();
  await page.waitForSelector("#dlg[open]");
  await shot("snapshots");
  await fechar();

  // Nova worktree, com o plano pronto
  await page.click("#btn-new");
  await page.fill("#feature", "busca-rapida");
  for (const cb of await page.locator("#repo-rows input[type=checkbox]").all()) await cb.check();
  await page.waitForSelector("#btn-create:not([disabled])");
  await shot("criar");
  await fechar();

  // Leitor; openDoc é global no app.js e os caminhos são do Vault de examples/
  for (const [nome, doc] of [
    ["leitor-savepoint", "docs/savepoints/2026-11-14-checkout-pix"],
    ["leitor-fluxo", "docs/arquitetura/fluxo-de-worktrees"],
  ]) {
    await page.evaluate((d) => openDoc(d), "worktree-app/" + doc);
    await page.waitForTimeout(900);
    await shot(nome);
  }
  await page.evaluate(() => {
    const r = document.querySelector("#reader-body");
    r.scrollTop = r.scrollHeight;
  });
  await shot("leitor-anexos");
  await fechar();

  await ir("?view=map");
  await page.waitForTimeout(1200);
  await shot("mapa");
  await page.evaluate(() => window.scrollTo(0, 520));
  await shot("mapa-2");
  await ir("?view=diag");
  await page.waitForTimeout(1500);
  await shot("diagnostico");
}

(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  await (process.argv.includes("--site") ? site : video)(browser);
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
