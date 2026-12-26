#!/usr/bin/env bash
# Runs tools/history.mjs with a mainnet endpoint: `--rpc <url>` if given, else ETH_RPC_URL from the
# environment, else from .envrc.local. See mk/40-history.mk.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

case " $* " in
  *" --rpc "*) ;;
  *)
    if [ -z "${ETH_RPC_URL:-}" ] && [ -f .envrc.local ]; then
      set +u
      # shellcheck disable=SC1091
      . ./.envrc.local
      set -u
    fi
    export ETH_RPC_URL="${ETH_RPC_URL:-}"
    ;;
esac
exec node tools/history.mjs "$@"
