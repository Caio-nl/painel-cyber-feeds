#!/bin/bash
# Verificações que têm de passar antes de qualquer mudança entrar na main. Sem rede, roda em segundos.
# Uso: bash scripts/check.sh   (no CI roda a cada push e pull request; localmente também)
cd "$(dirname "$0")/.." || exit 1
failed=()

run() { echo "== $1"; shift; "$@" || failed+=("$*"); }

run "testes das defesas" node scripts/test.mjs
run "build de ponta a ponta com feeds simulados" node scripts/smoke.mjs

# Nenhum binário no repositório: só texto (código, JSON, Markdown, YAML).
echo "== binários"
bins=$(git diff --numstat "$(git hash-object -t tree /dev/null)" HEAD | awk -F'\t' '$1=="-"{print $3}')
if [ -n "$bins" ]; then echo "binário versionado: $bins"; failed+=("binários"); fi

# Segredos em todo o histórico, se o gitleaks estiver instalado (no CI sempre está).
if command -v gitleaks >/dev/null 2>&1; then run "gitleaks" gitleaks git --redact --no-banner .
else echo "== gitleaks: não instalado aqui, pulado (o CI roda)"; fi

if [ ${#failed[@]} -gt 0 ]; then printf 'FALHOU: %s\n' "${failed[@]}"; exit 1; fi
echo "tudo passou"
