#!/usr/bin/env sh
# Imprime a seção de uma versão do CHANGELOG.md; falha se ela não existir.
# Uso: scripts/release-notes.sh v0.4.0
set -eu

cd "$(dirname "$0")/.."
version=${1#v}

awk -v head="## [$version]" '
  index($0, head) == 1 { found = 1; inside = 1; next }
  /^## \[/ || /^\[[^]]+\]: / { inside = 0 }
  inside { print; if (NF) filled = 1 }
  END { if (!found || !filled) exit 1 }
' CHANGELOG.md || {
  echo "CHANGELOG.md não tem notas para a versão $version" >&2
  exit 1
}
