#!/usr/bin/env bash
# The dev chain: anvil forking mainnet, so the DAO's contracts answer at their real addresses.
#
#   ETH_RPC_URL   a mainnet endpoint to fork from. Read from the environment, else from .envrc.local.
#   FORK_BLOCK    optional: fork at this block rather than the head, for a run that must repeat.
#   ANVIL_PORT    the port to listen on (mk/10-forge.mk exports it).
#
# The fork keeps chain id 31337, not 1: every dev-only rule in mk/ and app/ keys on it, the deploy
# log lands under broadcast/*/31337/ and can never be mistaken for a mainnet one, and a wallet
# pointed here cannot replay what it signs onto mainnet.
#
# The endpoint may carry a key, so it is never printed: anvil's banner names it, and the banner is
# rewritten on the way out.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

if [ -z "${ETH_RPC_URL:-}" ] && [ -f .envrc.local ]; then
  set +u
  # shellcheck disable=SC1091
  . ./.envrc.local
  set -u
fi
if [ -z "${ETH_RPC_URL:-}" ]; then
  echo "anvil-fork: ETH_RPC_URL is empty. Set a mainnet endpoint in .envrc.local: see docs/development.md" >&2
  exit 1
fi
: "${ANVIL_PORT:?anvil-fork: ANVIL_PORT is empty}"

id=$(cast chain-id --rpc-url "$ETH_RPC_URL" 2>/dev/null) || id=
if [ "$id" != 1 ]; then
  echo "anvil-fork: ETH_RPC_URL answered chain id '${id:-nothing}', not 1. The DAO is on mainnet only" >&2
  exit 1
fi

args=(--host 0.0.0.0 --port "$ANVIL_PORT" --fork-url "$ETH_RPC_URL" --chain-id 31337)
[ -z "${FORK_BLOCK:-}" ] || args+=(--fork-block-number "$FORK_BLOCK")

# `exec` with the filter as a process substitution, so the signal process-compose sends reaches
# anvil itself and not a pipeline's shell.
exec anvil "${args[@]}" > >(ETH_RPC_URL="$ETH_RPC_URL" awk '
  { i = index($0, ENVIRON["ETH_RPC_URL"])
    if (i) $0 = substr($0, 1, i - 1) "<ETH_RPC_URL>" substr($0, i + length(ENVIRON["ETH_RPC_URL"]))
    print; fflush() }') 2>&1
