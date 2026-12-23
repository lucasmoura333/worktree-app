#!/usr/bin/env sh
# Valida o app dentro de um WSL real. Rode no WSL, na raiz do repo: scripts/test-wsl.sh
# Roda a suíte duas vezes: com os temporários no ext4 do WSL e em /mnt/c (drvfs, onde
# modos de permissão e flock se comportam diferente). Mande a saída inteira para a #44.
# Uma falha em /mnt/c não derruba o script: ela é o resultado que a matriz precisa.
set -u

cd "$(dirname "$0")/.."

echo "== $(go version) / $(git --version) / $(uname -r) / distro=${WSL_DISTRO_NAME:-?} =="
if ! grep -qi microsoft /proc/version 2>/dev/null; then
  echo "AVISO: isto não parece um WSL (/proc/version sem 'microsoft')."
fi
echo "wslpath: $(command -v wslpath || echo AUSENTE) -> $(wslpath -w "$PWD" 2>&1)"

echo "== vet =="
go vet ./... || exit 1

echo "== testes com temporários no ext4 (TMPDIR=${TMPDIR:-/tmp}) =="
go test -count=1 ./...
ext4=$?

echo "== testes com temporários em /mnt/c (drvfs) =="
if [ -d /mnt/c ] && drv=$(mktemp -d /mnt/c/wt-test.XXXXXX 2>/dev/null); then
  echo "TMPDIR=$drv ($(stat -f -c %T "$drv" 2>/dev/null))"
  TMPDIR="$drv" go test -count=1 ./... 2>&1 | grep -E '^(--- FAIL|FAIL|ok|panic)' 
  rm -rf "$drv"
else
  echo "/mnt/c indisponível; célula drvfs fica pendente."
fi
exit "$ext4"
