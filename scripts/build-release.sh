#!/usr/bin/env sh
# Compila os binários de uma release e o SHA256SUMS em dist/ (ou na pasta dada).
# Uso: scripts/build-release.sh [pasta]
# Sem cgo o binário Linux é estático e não depende da glibc de quem compila; com
# -trimpath, a mesma versão do Go gera os mesmos bytes em qualquer máquina.
set -eu

cd "$(dirname "$0")/.."
out=${1:-dist}
mkdir -p "$out"

export CGO_ENABLED=0 GOARCH=amd64 GOAMD64=v1
GOOS=linux go build -trimpath -buildvcs=false -o "$out/wt-street-linux" .
GOOS=windows go build -trimpath -buildvcs=false -o "$out/wt-street.exe" .

cd "$out"
sha256sum wt-street-linux wt-street.exe > SHA256SUMS
cat SHA256SUMS
