#!/usr/bin/env bash
# Removes the dev chain's deploy logs when they belong to a chain that is gone.
#
# Every `make serve` is a new fork, so a log from the last one names transactions this chain never
# saw. Most are harmless, but a deploy that died part-way leaves a log with a transaction and no
# receipt, which tools/broadcast.mjs rightly refuses to read -- and then every later start stops at
# that refusal before deploying anything. A log is stale when the chain does not know its first
# transaction; a log the running chain does know is left alone, so a second deploy onto a live
# chain is still refused by `make deploy`.
#
#   RPC        the dev chain (mk/10-forge.mk exports nothing; procs/10-chain.yml passes it)
#   CHAIN_ID   its id; only that chain's logs are looked at
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
: "${RPC:?stale-logs: RPC is empty}" "${CHAIN_ID:?stale-logs: CHAIN_ID is empty}"

for f in broadcast/*/"$CHAIN_ID"/run-latest.json; do
  [ -f "$f" ] || continue
  hash=$(jq -r '.transactions[0].hash // empty' "$f")
  if [ -n "$hash" ] && [ "$(cast rpc eth_getTransactionByHash "$hash" --rpc-url "$RPC" 2>/dev/null)" != null ]; then continue; fi
  echo "stale-logs: $(dirname "$f") is from a chain that is gone; removing it"
  rm -rf "$(dirname "$f")"
done
