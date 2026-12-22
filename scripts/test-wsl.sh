#!/usr/bin/env sh
# Valida o app dentro de um WSL real. Rode no WSL, na raiz do repo: scripts/test-wsl.sh
# Roda a suíte duas vezes: com os temporários no disco do WSL e em /mnt/c (drvfs, onde
# modos de permissão e flock se comportam diferente). Mande a saída inteira para a #44.
# Uma falha em /mnt/c não derruba o script: ela é o resultado que a matriz precisa.
set -u

cd "$(dirname "$0")/.." || exit 1

for cmd in go git; do
  command -v "$cmd" >/dev/null || { echo "ERRO: '$cmd' não está no PATH."; exit 1; }
done

echo "== $(go version) / $(git --version) / $(uname -r) / distro=${WSL_DISTRO_NAME:-?} =="
if ! grep -qi microsoft /proc/version 2>/dev/null; then
  echo "AVISO: isto não parece um WSL (/proc/version sem 'microsoft')."
fi
if [ "$(id -u)" = 0 ]; then
  echo "AVISO: rodando como root; os testes de permissão não provam nada. Use um usuário comum."
fi
if command -v wslpath >/dev/null; then
  echo "wslpath: $PWD -> $(wslpath -w "$PWD" 2>&1)"
else
  echo "wslpath: AUSENTE"
fi

echo "== vet =="
go vet ./... || exit 1

# GOTMPDIR vence o TMPDIR no t.TempDir() do Go: definido, tiraria os testes de /mnt/c.
unset GOTMPDIR
tmp=${TMPDIR:-/tmp}

echo "== testes com temporários no WSL (TMPDIR=$tmp, $(stat -f -c %T "$tmp")) =="
go test -count=1 ./...
wsl=$?

echo "== testes com temporários em /mnt/c (drvfs) =="
if [ ! -d /mnt/c ]; then
  echo "/mnt/c não existe; célula drvfs fica pendente."
elif drv=$(mktemp -d /mnt/c/wt-test.XXXXXX); then
  trap 'rm -rf "$drv"' EXIT
  trap 'exit 130' INT TERM
  echo "TMPDIR=$drv ($(stat -f -c %T "$drv"))"
  TMPDIR="$drv" go test -count=1 ./...
  echo "resultado em /mnt/c: código $?"
else
  echo "sem permissão para criar pasta em /mnt/c; célula drvfs fica pendente."
fi

echo "resultado no disco do WSL: código $wsl"
exit "$wsl"
