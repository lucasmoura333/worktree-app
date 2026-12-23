#!/usr/bin/env bash
# Monta o cenário de exemplo do vídeo e sobe o painel nele: repos descartáveis,
# oito worktrees, um snapshot e três "agentes" (cópias do sleep, nenhum agente
# de verdade). Só escreve na pasta indicada, que precisa ser nova ou vazia.
#
#   scripts/sandbox.sh <pasta> [porta]     # Ctrl+C encerra o painel e os agentes
set -euo pipefail

[ $# -ge 1 ] || { echo "uso: $0 <pasta-nova> [porta]" >&2; exit 2; }
mkdir -p "$1"
base=$(cd "$1" && pwd)
port=${2:-7795}
[ -z "$(ls -A "$base")" ] || { echo "a pasta $base não está vazia" >&2; exit 2; }
src=$(cd "$(dirname "$0")/../.." && pwd)
root=$base/projetos
export HOME=$base GIT_CONFIG_GLOBAL=$base/.gitconfig
unset WT_STATE_DIR XDG_STATE_HOME
mkdir -p "$root" "$base/bin" "$base/origens"
git config --global user.name exemplo
git config --global user.email exemplo@example.invalid
git config --global init.defaultBranch dev

(cd "$src" && HOME=$(getent passwd "$(id -u)" | cut -d: -f6) go build -o "$base/bin/worktree-app" .)
cp -r "$src/examples/vault" "$base/vault"

put() { mkdir -p "$(dirname "$1")"; cat > "$1"; }
commit() { git -C "$1" add -A; git -C "$1" commit -qm "$2"; }

# repo <pasta>: origem bare + clone em <pasta>/dev, com .env ignorado
repo() {
  git init -q --bare "$base/origens/$1.git"
  git clone -q "$base/origens/$1.git" "$root/$1/dev" 2>/dev/null
  printf '.env\n' > "$root/$1/dev/.gitignore"
}
repo meu-web
put "$root/meu-web/dev/src/checkout/carrinho.ts" <<'TS'
import { Item } from "../catalogo/item";

export type Carrinho = { itens: Item[]; cupom?: string };

export function total(c: Carrinho) {
  return c.itens.reduce((soma, i) => soma + i.preco * i.qtd, 0);
}

export function finalizar(c: Carrinho) {
  return pagarComCartao(total(c));
}
TS
put "$root/meu-web/dev/src/catalogo/item.ts" <<< 'export type Item = { id: string; preco: number; qtd: number };'
put "$root/meu-web/dev/src/busca/indice.ts" <<< 'export const indice = new Map<string, string[]>();'
repo meu-api
put "$root/meu-api/dev/login/auditoria.go" <<< 'package login'
put "$root/meu-api/dev/webhook/envio.go" <<< 'package webhook'
for r in meu-web meu-api; do
  commit "$root/$r/dev" "esqueleto"
  git -C "$root/$r/dev" push -q origin dev
  printf 'PORT=5170\n' > "$root/$r/dev/.env"
done

# wt <repo> <feature> [sem-env]
wt() {
  local p=$root/$1/dev.$2
  git -C "$root/$1/dev" worktree add -q --no-track -b "dev.$2" "$p" origin/dev
  [ "${3:-}" = sem-env ] || cp "$root/$1/dev/.env" "$p/.env"
}
wt meu-web checkout-novo
wt meu-web busca-global
wt meu-web menu-lateral
wt meu-web tema-escuro
wt meu-api auditoria-login
wt meu-api webhook-retry sem-env
wt meu-api cupom-frete
wt meu-api relatorio-vendas

c=$root/meu-web/dev.checkout-novo
put "$c/src/checkout/carrinho.ts" <<'TS'
import { Item } from "../catalogo/item";
import { cobrarPix } from "./pix";

export type Carrinho = { itens: Item[]; cupom?: string };

export function total(c: Carrinho) {
  const bruto = c.itens.reduce((soma, i) => soma + i.preco * i.qtd, 0);
  return c.cupom ? bruto * 0.9 : bruto;
}

export async function finalizar(c: Carrinho, meio: "pix" | "cartao") {
  if (meio === "pix") return cobrarPix(total(c));
  return pagarComCartao(total(c));
}
TS
put "$c/src/checkout/pix.ts" <<'TS'
export async function cobrarPix(valor: number) {
  const qr = await fetch("/api/pix", { method: "POST", body: JSON.stringify({ valor }) });
  return qr.json();
}
TS
put "$root/meu-web/dev.busca-global/src/busca/indice.ts" <<< 'export const indice = new Map<string, Set<string>>();'
put "$root/meu-web/dev.busca-global/src/busca/termos.ts" <<< 'export const termos = (s: string) => s.toLowerCase().split(/\s+/);'
put "$root/meu-api/dev.cupom-frete/frete/cupom.go" <<< 'package frete'
commit "$root/meu-api/dev.cupom-frete" "frete: cupom por região"
# Parada há um mês: commit antigo, já no remoto, e .git da worktree com a mesma data.
t=$root/meu-web/dev.tema-escuro
velho=$(date -d '32 days ago' +%Y-%m-%dT12:00:00)
put "$t/src/tema.ts" <<< 'export const tema = "escuro";'
GIT_AUTHOR_DATE=$velho GIT_COMMITTER_DATE=$velho commit "$t" "tema escuro"
git -C "$t" push -q -u origin dev.tema-escuro
touch -d "$velho" "$t/.git"

cat > "$base/config.json" <<JSON
{
  "root": "$root",
  "listen": "127.0.0.1:$port",
  "stateDir": "$base/estado",
  "vault": { "path": "$base/vault", "scope": "worktree-app", "savepoints": "$base/vault/worktree-app/docs/savepoints" },
  "folderPattern": "dev.{feature}",
  "branchPattern": "dev.{feature}",
  "terminal": ["true", "{title}", "{path}", "{distro}", "{cmd}"],
  "repos": [
    { "key": "web", "dir": "meu-web", "main": "dev", "base": "origin/dev", "copy": [".env"] },
    { "key": "api", "dir": "meu-api", "main": "dev", "base": "origin/dev", "copy": [".env"] }
  ]
}
JSON

# agente <nome> <worktree> <evento> <minutos>: processo com o nome do agente e
# o registro feito pelo próprio hook. O setsid solta o hook de quem chamou o
# script, para ele não achar o pid de um agente real.
pids=()
agente() {
  [ -x "$base/bin/$1" ] || cp "$(command -v sleep)" "$base/bin/$1"
  (cd "$2" && exec "$base/bin/$1" 86400) & pids+=($!)
  printf '{"session_id":"demo-%s","cwd":"%s",%s}' "$(basename "$2" | tr . -)" "$2" "$3" > "$base/evento.json"
  (setsid sh -c "sleep 0.3; '$base/bin/worktree-app' hook --config '$base/config.json' --agent $1 < '$base/evento.json'" &)
  sleep 0.8
  local reg
  reg=$(ls -t "$base/estado/agents/"*.json | head -1)
  sed -i -E "s/\"since\":\"[^\"]+\"/\"since\":\"$(date -u -d "$4 min ago" +%Y-%m-%dT%H:%M:%SZ)\"/" "$reg"
}
trap 'kill "${pids[@]}" 2>/dev/null || true' EXIT
agente claude "$c" '"hook_event_name":"Notification","notification_type":"permission_prompt"' 4
agente codex "$root/meu-web/dev.menu-lateral" '"hook_event_name":"UserPromptSubmit"' 12
agente claude "$root/meu-api/dev.auditoria-login" '"hook_event_name":"Stop"' 25

"$base/bin/worktree-app" -config "$base/config.json" -no-open & pids+=($!)
url=http://127.0.0.1:$port
curl -fsS --retry 20 --retry-connrefused --retry-delay 1 -o /dev/null "$url/api/state"
post() { curl -fsS -o /dev/null -H 'X-WT: 1' -H 'Content-Type: application/json' -d "$2" "$url/api/$1"; }
for x in web/menu-lateral/checkout api/cupom-frete/checkout web/busca-global/checkout api/webhook-retry/seguranca; do
  IFS=/ read -r r f frente <<< "$x"
  post connections "{\"repo\":\"$r\",\"feature\":\"$f\",\"front\":\"worktree-app/docs/kanbans/$frente\"}"
done
post snapshot "{\"repo\":\"web\",\"path\":\"$c\",\"note\":\"antes de trocar o pagamento\"}"
echo "pronto: WT_URL=$url/ WT_ROOT_REAL=$root WT_STATE_REAL=$base/estado"
wait
