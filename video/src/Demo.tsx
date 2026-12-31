import React from "react";
import {
  AbsoluteFill,
  Easing,
  Img,
  Sequence,
  continueRender,
  delayRender,
  interpolate,
  staticFile,
  useCurrentFrame,
} from "remotion";
import bevan from "../../web/fonts/bevan-400.woff2";
import zilla from "../../web/fonts/zilla-slab-500.woff2";
import zillaBold from "../../web/fonts/zilla-slab-700.woff2";
import arteJson from "../public/arte.json";

// Mesmos planos, fontes e silhuetas do painel (web/ui.css, paleta Bebop).
const INK = "#000";
const TOM = {
  voce: ["#c9b822", "#d8d279"],
  anda: ["#6f7bf2", "#a4a6ff", "#d1cfff"],
  dia: ["#d9dafb", "#e4e5fd"],
} as const;
type Tom = keyof typeof TOM;
const CARTAZ = "Bevan, Rockwell, Georgia, serif";
const TEXTO = "'Zilla Slab', Rockwell, Georgia, serif";
const VAO = 10;

const fontes = delayRender("fontes");
Promise.all(
  [
    new FontFace("Bevan", `url(${bevan})`),
    new FontFace("Zilla Slab", `url(${zilla})`, { weight: "400 600" }),
    new FontFace("Zilla Slab", `url(${zillaBold})`, { weight: "700" }),
  ].map((f) => f.load().then((x) => document.fonts.add(x))),
).then(() => continueRender(fontes));

// O corte do painel: rápido no meio, sem mola.
const corte = (f: number, de = 0, dur = 14) =>
  interpolate(f, [de, de + dur], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.7, 0, 0.2, 1),
  });

const ARTE = arteJson as unknown as Record<string, [number, number, string]>;
const Arte: React.FC<{ nome: string; style?: React.CSSProperties }> = ({ nome, style }) => {
  const [w, h, d] = ARTE[nome];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ position: "absolute", overflow: "visible", ...style }}>
      <path d={d} fill={INK} />
    </svg>
  );
};

// Entra cortando da direita; a cena anterior fica embaixo até ser coberta.
const Corte: React.FC<{ primeiro?: boolean; children: React.ReactNode }> = ({ primeiro, children }) => {
  const f = useCurrentFrame();
  const t = primeiro ? 1 : corte(f);
  return (
    <AbsoluteFill style={{ clipPath: `inset(0 0 0 ${(1 - t) * 100}%)`, background: INK }}>
      {children}
      {t < 1 ? <div style={{ position: "absolute", top: 0, bottom: 0, width: 16, left: `${(1 - t) * 100}%`, background: INK }} /> : null}
    </AbsoluteFill>
  );
};

type Cam = { s: number; x: number; y: number };
const S = (s: number, x: number, y: number): Cam => ({ s, x, y });

// Imagem 2x (2560x1440) em quadro 1280x720 com aproximação lenta até um ponto.
const Shot: React.FC<{ src: string; from: Cam; to: Cam; dur: number }> = ({ src, from, to, dur }) => {
  const f = useCurrentFrame();
  const t = interpolate(f, [14, dur * 0.7], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  const v = (k: keyof Cam) => from[k] + (to[k] - from[k]) * t;
  return (
    <AbsoluteFill style={{ overflow: "hidden", background: INK }}>
      <Img
        src={staticFile(src)}
        style={{ width: 1280, height: 720, transformOrigin: `${v("x")}px ${v("y")}px`, transform: `scale(${v("s")})` }}
      />
    </AbsoluteFill>
  );
};

// Título em cartaz: a faixa preta corta o pé das letras, como no painel.
type Texto = { tom: Tom; title: string; sub?: string; direita?: boolean };
const Legenda: React.FC<Texto> = ({ tom, title, sub, direita }) => {
  const f = useCurrentFrame();
  const a = corte(f, 8);
  const b = corte(f, 13);
  return (
    <div style={{ position: "absolute", [direita ? "right" : "left"]: 0, bottom: 0, width: 760, color: INK, border: `0 solid ${INK}`, borderTopWidth: VAO, [direita ? "borderLeftWidth" : "borderRightWidth"]: VAO, background: INK, clipPath: `inset(0 ${(1 - a) * 100}% 0 0)` }}>
      <div style={{ background: TOM[tom][0], height: 66, overflow: "hidden", padding: "12px 28px 0", font: `400 46px/1.2 ${CARTAZ}`, letterSpacing: "-0.02em", whiteSpace: "nowrap" }}>
        {title}
      </div>
      {sub ? (
        <div style={{ marginTop: VAO, background: TOM[tom][1], padding: "12px 28px 16px", font: `500 23px/1.3 ${TEXTO}`, clipPath: `inset(0 ${(1 - b) * 100}% 0 0)` }}>
          {sub}
        </div>
      ) : null}
    </div>
  );
};

type Plano = { src: string; from: Cam; to: Cam };
const Scene: React.FC<Texto & { dur: number; shots: Plano[] }> = ({ dur, shots, ...leg }) => {
  const per = Math.floor(dur / shots.length);
  return (
    <AbsoluteFill>
      {shots.map((s, i) => (
        <Sequence key={s.src} from={i * per}>
          <Corte primeiro={i === 0}>
            <Shot {...s} dur={per} />
          </Corte>
        </Sequence>
      ))}
      <Legenda {...leg} />
    </AbsoluteFill>
  );
};

const Faixa: React.FC<{ cor: string; de: number; style: React.CSSProperties; children?: React.ReactNode }> = ({ cor, de, style, children }) => {
  const t = corte(useCurrentFrame(), de);
  return (
    <div style={{ position: "absolute", overflow: "hidden", background: cor, color: INK, clipPath: `inset(0 ${(1 - t) * 100}% 0 0)`, ...style }}>{children}</div>
  );
};

const Intro: React.FC = () => {
  const f = useCurrentFrame();
  const letra: React.CSSProperties = { font: `400 170px/1 ${CARTAZ}`, letterSpacing: "-0.03em", padding: "24px 0 0 44px", whiteSpace: "nowrap" };
  const voo = interpolate(f, [22, 60], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
  return (
    <AbsoluteFill style={{ background: INK }}>
      <Faixa cor={TOM.voce[0]} de={0} style={{ left: 0, top: 0, width: 1280, height: 176 }}>
        <div style={letra}>worktree</div>
      </Faixa>
      <Faixa cor={TOM.anda[0]} de={5} style={{ left: 0, top: 186, width: 640, height: 176 }}>
        <div style={letra}>app</div>
      </Faixa>
      <Faixa cor={TOM.anda[1]} de={10} style={{ left: 0, top: 372, width: 640, height: 348 }}>
        <div style={{ padding: "34px 40px 0 48px", font: `700 38px/1.25 ${TEXTO}` }}>
          Várias tarefas em paralelo, uma tela para criar, acompanhar e remover git worktrees.
        </div>
      </Faixa>
      <Faixa cor={TOM.dia[0]} de={8} style={{ left: 650, top: 186, width: 630, height: 534 }}>
        <Arte nome="figueira" style={{ width: 760, left: -40, bottom: -26 }} />
      </Faixa>
      <Arte nome="beija" style={{ width: 150, left: 470 + (1 - voo) * 900, top: 214 - (1 - voo) * 160 }} />
    </AbsoluteFill>
  );
};

const PALETAS = [
  ["quadros-queimada.png", "Queimada"],
  ["quadros-madrugada.png", "Madrugada"],
  ["quadros-mata.png", "Mata"],
  ["quadros-cerrado.png", "Cerrado"],
] as const;

const Paletas: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: INK }}>
      {PALETAS.map(([src, nome], i) => {
        const t = corte(f, 6 + i * 7);
        return (
          <div key={src} style={{ position: "absolute", left: (i % 2) * 645, top: Math.floor(i / 2) * 320, width: 635, height: 310, overflow: "hidden", clipPath: `inset(0 0 0 ${(1 - t) * 100}%)` }}>
            <Img src={staticFile(src)} style={{ width: 635, display: "block", marginTop: -32 }} />
            <div style={{ position: "absolute", right: 0, bottom: 0, background: INK, color: "#fff", padding: "8px 18px", font: `400 22px/1.2 ${CARTAZ}` }}>{nome}</div>
          </div>
        );
      })}
      <div style={{ position: "absolute", left: 28, bottom: 20, color: "#fff", font: `400 34px/1.2 ${CARTAZ}` }}>Cinco paletas, o mesmo desenho</div>
    </AbsoluteFill>
  );
};

const Outro: React.FC = () => {
  const linhas = [
    ["Claude Code, Codex, opencode e agy no mesmo painel", TOM.voce[1]],
    ["Só em 127.0.0.1: nada de push, só git fetch", TOM.anda[1]],
    ["MIT + Commons Clause, em github.com/lucasmoura333/worktree-app", TOM.dia[1]],
  ] as const;
  const letra: React.CSSProperties = { font: `400 104px/1 ${CARTAZ}`, letterSpacing: "-0.03em", padding: "30px 0 0 44px", whiteSpace: "nowrap" };
  return (
    <AbsoluteFill style={{ background: INK }}>
      <Faixa cor={TOM.voce[0]} de={4} style={{ left: 0, top: 0, width: 1280, height: 124 }}>
        <div style={letra}>Branch out.</div>
      </Faixa>
      <Faixa cor={TOM.anda[0]} de={9} style={{ left: 0, top: 134, width: 1280, height: 124 }}>
        <div style={letra}>Stay connected.</div>
      </Faixa>
      <Faixa cor={TOM.dia[0]} de={12} style={{ left: 800, top: 268, width: 480, height: 452 }}>
        <Arte nome="seca" style={{ height: 430, left: 70, bottom: -10 }} />
        <Arte nome="corvo" style={{ height: 120, left: 60, top: 26 }} />
      </Faixa>
      {linhas.map(([texto, cor], i) => (
        <Faixa key={texto} cor={cor} de={16 + i * 6} style={{ left: 0, top: 268 + i * 154, width: 790, height: 144, display: "flex", alignItems: "center" }}>
          <div style={{ paddingLeft: 48, font: `700 30px/1.25 ${TEXTO}` }}>{texto}</div>
        </Faixa>
      ))}
    </AbsoluteFill>
  );
};

// Quadros do terminal (public/term, gerados por scripts/terminal-frames.py a
// partir de um tmux real numa worktree de exemplo). Cada número é quanto o
// quadro fica na tela, em unidades de TERM_UNIT frames.
const TERM_HOLDS = [3, 1, 1, 1, 1, 1, 5, 1, 1, 1, 1, 1, 1, 1, 5, 1, 1, 6];
const TERM_UNIT = 4;
const TERM_LEN = TERM_HOLDS.reduce((a, b) => a + b, 0) * TERM_UNIT;

const TerminalScene: React.FC<Texto> = (leg) => {
  const f = useCurrentFrame();
  const t = Math.max(0, f - 16);
  let acc = 0;
  let idx = TERM_HOLDS.length - 1;
  for (let i = 0; i < TERM_HOLDS.length; i++) {
    acc += TERM_HOLDS[i] * TERM_UNIT;
    if (t < acc) {
      idx = i;
      break;
    }
  }
  return (
    <AbsoluteFill style={{ background: TOM.voce[0] }}>
      <Arte nome="seca" style={{ height: 420, right: 40, bottom: -10 }} />
      <Img src={staticFile(`term/term-${String(idx).padStart(2, "0")}.png`)} style={{ position: "absolute", left: 90, top: 60, width: 1100 }} />
      <Legenda {...leg} />
    </AbsoluteFill>
  );
};

// Linha do tempo (frames a 30 fps).
type Part = { dur: number; el: (dur: number) => React.ReactNode };
const cena = (dur: number, tom: Tom, title: string, sub: string, shots: Plano[], direita = false): Part => ({
  dur,
  el: (d) => <Scene dur={d} tom={tom} title={title} sub={sub} shots={shots} direita={direita} />,
});
const PARTS: Part[] = [
  { dur: 90, el: () => <Intro /> },
  cena(160, "voce", "Primeiro, o que pede você", "Cada worktree é um quadro. Galho seco pede você, copa fina está em andamento, copa cheia está em dia.", [
    { src: "quadros.png", from: S(1, 640, 360), to: S(1.3, 0, 60) },
    { src: "quadros-2.png", from: S(1, 640, 0), to: S(1.15, 1280, 0) },
  ]),
  cena(120, "voce", "Uma aberta, o resto na fila", "Estado do git, notas, agente e ações da worktree em foco.", [
    { src: "foco.png", from: S(1, 640, 360), to: S(1.1, 1280, 0) },
  ]),
  cena(120, "anda", "Uma feature, vários repos", "Worktree, .env copiado e o plano na tela antes de criar.", [
    { src: "criar.png", from: S(1, 640, 0), to: S(1.2, 1280, 0) },
  ]),
  cena(90, "voce", "Abrir ou retomar um agente", "Terminal, agente novo ou a última sessão.", [
    { src: "foco-mais.png", from: S(1, 0, 0), to: S(1.2, 0, 480) },
  ], true),
  { dur: 30 + TERM_LEN, el: () => <TerminalScene tom="voce" title="Já na worktree certa" sub="Uma aba nova do terminal, na pasta e na branch dela." /> },
  cena(150, "dia", "Comparar worktrees", "Contra a base, com o que não foi commitado, ou contra outra worktree. Só leitura.", [
    { src: "comparar.png", from: S(1, 640, 0), to: S(1.15, 1280, 0) },
    { src: "comparar-arquivo.png", from: S(1, 640, 0), to: S(1.2, 200, 0) },
  ]),
  cena(100, "dia", "Um retrato antes de mexer", "Snapshot do patch, dos arquivos novos e dos commits locais. Segredos ficam de fora.", [
    { src: "snapshots.png", from: S(1, 640, 0), to: S(1.2, 1280, 0) },
  ]),
  cena(110, "dia", "O contexto vem junto", "O savepoint do Obsidian fica ligado à worktree e à frente.", [
    { src: "leitor-savepoint.png", from: S(1, 640, 0), to: S(1.2, 200, 0) },
  ]),
  cena(120, "dia", "Notas com imagens e anexos", "SVG, PDF e CSV abrem no próprio painel.", [
    { src: "leitor-fluxo.png", from: S(1, 640, 0), to: S(1.15, 200, 0) },
    { src: "leitor-anexos.png", from: S(1, 640, 0), to: S(1.15, 200, 0) },
  ]),
  cena(140, "anda", "O mapa é um bosque", "Cada frente é uma árvore, a worktree é a copa e o savepoint é a folha.", [
    { src: "mapa.png", from: S(1, 640, 0), to: S(1.15, 300, 0) },
    { src: "mapa-2.png", from: S(1, 640, 0), to: S(1.15, 300, 0) },
  ]),
  { dur: 110, el: () => <Paletas /> },
  { dur: 120, el: () => <Outro /> },
];

export const TOTAL = PARTS.reduce((n, p) => n + p.dur, 0);

export const Demo: React.FC = () => {
  let at = 0;
  return (
    <AbsoluteFill style={{ background: INK }}>
      {PARTS.map((p, i) => {
        const from = at;
        at += p.dur;
        // 14 frames a mais: a cena seguinte corta por cima desta.
        return (
          <Sequence key={i} from={from} durationInFrames={p.dur + (i < PARTS.length - 1 ? 14 : 0)}>
            <Corte primeiro={i === 0}>{p.el(p.dur)}</Corte>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
