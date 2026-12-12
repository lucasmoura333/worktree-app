#!/usr/bin/env sh
# Roda vet e testes num container Arch Linux limpo, como usuário comum (como
# root, os testes de permissão não provam nada). Uso: scripts/test-arch.sh
# Precisa de Docker acessível ao seu usuário e de rede (baixa go e git).
set -eu

cd "$(dirname "$0")/.."

docker run --rm -v "$PWD":/src:ro archlinux:latest sh -euc '
  pacman -Syu --noconfirm --needed go git >/dev/null
  useradd -m tester
  su tester -c "
    set -eu
    cp -r /src ~/w && cd ~/w
    git config --global user.name ci
    git config --global user.email ci@example.invalid
    git config --global init.defaultBranch main
    git config --global --add safe.directory \"*\"
    echo \"== \$(go version) / \$(git --version) / \$(uname -r) ==\"
    go vet ./...
    go test -count=1 ./...
  "
'
