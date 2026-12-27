#!/usr/bin/env bash
# The whole release, in order, each step skipped when the chain already shows it was done:
#
#   1. App deployed, owned by the deployer, and deployments/<chain>.json written to say where.
#   2. The page this commit builds.
#   3. The page uploaded and App pointed at it, unless App serves it already.
#   4. The chain read back: the page is this tree's, the owner is the deployer, nothing is locked.
#   5. The record checked: the chain holds the contract this tree builds.
#
# Run it again at any time. A run that stopped is picked up where it stopped; a run at a later
# commit finds App there and offers to upload that commit's page.
#
# THIS SCRIPT NEVER CHANGES WHO OWNS A CONTRACT AND NEVER LOCKS ONE. It makes two kinds of call:
# the creation of App, and setChunks. test/release.test.mjs fails on any other, here or in the forge
# scripts. Ownership moves by hand, after the DAO votes for it: docs/ROADMAP.md, M07.
#
#   DEPLOYER_ACCOUNT   the foundry keystore account that deploys and owns App: a file name under
#                      ~/.foundry/keystores.
#                      Its passphrase is asked for once. The key itself is never in the environment.
#   RELEASE_CHAIN      the chain to release to. Default 31337, the local fork: a bare `make release`
#                      is a rehearsal. Mainnet is asked for by name: `RELEASE_CHAIN=1 make release`.
#   ETH_RPC_URL        the endpoint a release off the dev chain is sent through. Never printed.
#   RELEASE_RPC        instead of that endpoint, or of the local fork's.
#   APP_VERSION        App's version when it is first deployed. Default v0.1.
#   RECORD_RPC         the public endpoint the record names. The record is published, so it is
#                      never the endpoint above. Default: publicnode's.
#   RELEASE_YES=1      answer yes to every question. On a dev chain only.
#
# Each of the first two is read from the environment, else from .envrc.local.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

say() { printf '\nrelease: %s\n' "$*"; }
stop() { printf 'release: %s\n' "$*" >&2; exit 1; }

# The environment wins over the file, one name at a time: a value given on the command line is the
# caller's, and the file fills in only what is missing.
if [ -f .envrc.local ]; then
  had_account="${DEPLOYER_ACCOUNT:-}"; had_rpc="${ETH_RPC_URL:-}"
  set +u
  # shellcheck disable=SC1091
  . ./.envrc.local
  set -u
  [ -z "$had_account" ] || DEPLOYER_ACCOUNT="$had_account"
  [ -z "$had_rpc" ] || ETH_RPC_URL="$had_rpc"
fi
CHAIN="${RELEASE_CHAIN:-31337}"
dev=0; case "$CHAIN" in 31337|31338) dev=1;; esac
# The dev chain is the local fork and nothing else: ETH_RPC_URL is mainnet's, and is not used for it.
if [ "$dev" = 1 ]; then RPC="${RELEASE_RPC:-http://127.0.0.1:${ANVIL_PORT:-8545}}"; else RPC="${RELEASE_RPC:-${ETH_RPC_URL:-}}"; fi
[ -n "$RPC" ] || stop "ETH_RPC_URL is empty. Set an endpoint in .envrc.local: see docs/development.md"
[ "$dev" = 1 ] || [ "${RELEASE_YES:-}" != 1 ] || stop "RELEASE_YES answers for a dev chain only, and this is chain $CHAIN"
[ -n "${DEPLOYER_ACCOUNT:-}" ] || stop "DEPLOYER_ACCOUNT is empty. Name a foundry keystore account in .envrc.local: a file name under ~/.foundry/keystores"

# The endpoint may carry a key, and cast, forge and make each repeat the URL in an error.
mask() { RPC="$RPC" awk 'BEGIN { u = ENVIRON["RPC"] } { while ((i = index($0, u))) $0 = substr($0, 1, i - 1) "<rpc>" substr($0, i + length(u)); print }'; }
# The build prints every value it substitutes, the Reown project ID among them.
quiet() { grep -v 'WC_PROJECT_ID' | mask; }
ask() {
  [ "${RELEASE_YES:-}" = 1 ] && { printf '%s yes (RELEASE_YES)\n' "$1"; return 0; }
  local a; read -r -p "$1 [y/N] " a || a=
  case "$a" in y|Y|yes) return 0;; *) return 1;; esac
}
# ---- before anything is sent -----------------------------------------------------------------
for t in forge cast jq node; do command -v "$t" >/dev/null 2>&1 || stop "$t is not on PATH: run this through devbox"; done
id=$(cast chain-id --rpc-url "$RPC" 2>/dev/null) || id=
[ "$id" = "$CHAIN" ] || stop "the endpoint answered chain id '${id:-nothing}', not $CHAIN"
# The page names the commit it was built from, and the build refuses to name one for a tree that
# is not that commit. Said here, before a passphrase is asked for.
if [ "$dev" = 0 ]; then
  git diff --quiet HEAD -- || stop "tracked files differ from HEAD. Commit first: the page names its commit"
fi
# The keystore file itself, not `cast wallet list`, which prints each name with an 0x before it.
[ -f "${FOUNDRY_KEYSTORES:-$HOME/.foundry/keystores}/$DEPLOYER_ACCOUNT" ] \
  || stop "no keystore account named '$DEPLOYER_ACCOUNT' under ~/.foundry/keystores: 'cast wallet import' makes one"

# The passphrase is held in a file only this user can read, in memory where the host has it, and
# removed however the script ends. The dev page is put back too: the release build replaces it.
if [ -d /dev/shm ]; then secret=$(mktemp -d /dev/shm/release.XXXXXX); else secret=$(mktemp -d); fi
chmod 700 "$secret"
trap 'rm -rf "$secret"; make --no-print-directory dapp >/dev/null 2>&1 || true' EXIT
read -r -s -p "Passphrase for $DEPLOYER_ACCOUNT: " pass || stop "no passphrase given"
printf '\n'
(umask 077; printf '%s' "$pass" > "$secret/pass")
unset pass
DEPLOYER=$(cast wallet address --account "$DEPLOYER_ACCOUNT" --password-file "$secret/pass" 2>/dev/null) \
  || stop "the passphrase does not open '$DEPLOYER_ACCOUNT'"
SIGN=(--account "$DEPLOYER_ACCOUNT" --password-file "$secret/pass" --sender "$DEPLOYER")

head=$(cast block-number --rpc-url "$RPC")
carried=$(sed -n 's/^], {"block":\([0-9]*\),.*/\1/p' app/src/history.js)
[ -n "$carried" ] || stop "app/src/history.js names no block: 'make history' writes it"
say "chain $CHAIN at block $head · commit $(git rev-parse --short HEAD)"
if [ "$dev" = 1 ]; then
  echo "         A REHEARSAL on the local fork. Mainnet is 'RELEASE_CHAIN=1 make release'"
  # The deployer's real account holds nothing a fork needs to spend, so the fork gives it some.
  if [ "$(cast balance "$DEPLOYER" --rpc-url "$RPC")" = 0 ]; then
    cast rpc anvil_setBalance "$DEPLOYER" 0x8AC7230489E80000 --rpc-url "$RPC" >/dev/null
    echo "         the fork gives the deployer 10 ETH"
  fi
else
  echo "         THIS IS CHAIN $CHAIN, NOT A REHEARSAL. Every send spends real ETH"
fi
echo "         deployer $DEPLOYER ($DEPLOYER_ACCOUNT), holding $(cast balance "$DEPLOYER" --rpc-url "$RPC" -e) ETH"
echo "         gas $(cast gas-price --rpc-url "$RPC" | awk '{ printf "%.2f", $1 / 1e9 }') gwei"
echo "         the page carries history to block $carried, $((head - carried)) blocks back"
# About a day. Past it a visitor's first read is slower than it has to be: 'make history', commit.
if [ $((head - carried)) -gt 7200 ]; then
  ask "         That is more than a day. Release anyway, without running 'make history' first?" || stop "stopped. Run 'make history', commit, and run this again"
fi

owner_of() { cast call "$1" 'owner()(address)' --rpc-url "$RPC"; }
# Read after every step that sends, and before the first: the two things this script must never move.
hold() {
  local o l
  o=$(owner_of "$app"); l=$(cast call "$app" 'locked()(bool)' --rpc-url "$RPC")
  [ "$o" = "$DEPLOYER" ] || stop "App $app is owned by $o, not by the deployer $DEPLOYER. This script sends only as the owner, and never changes who that is"
  [ "$l" = false ] || stop "App $app is locked"
}

# ---- 1. App -----------------------------------------------------------------------------------
say "1/5 App"
app=
if ls broadcast/*/"$CHAIN"/run-latest.json >/dev/null 2>&1; then
  list=$(node tools/broadcast.mjs --chain "$CHAIN") || stop "the deploy logs for chain $CHAIN cannot be read"
  app=$(printf '%s\n' "$list" | awk '$1 == "App" { print $2 }')
fi
if [ -n "$app" ] && [ "$(cast codesize "$app" --rpc-url "$RPC")" = 0 ]; then
  # A dev chain that restarted leaves a log naming an address with nothing at it. Anywhere else
  # that is the wrong endpoint or the wrong log, and deploying a second App is not the answer.
  [ "$dev" = 1 ] || stop "the deploy log names App at $app, and chain $CHAIN has no code there"
  app=
fi
# The dev stack deploys an App of its own, owned by a dev account. A rehearsal deploys another.
if [ -n "$app" ] && [ "$dev" = 1 ] && [ "$(owner_of "$app")" != "$DEPLOYER" ]; then
  echo "         the dev stack's App at $app is not the deployer's: the rehearsal deploys its own"
  app=
fi
if [ -n "$app" ]; then
  echo "         App is at $app already"
else
  ask "         Deploy App, version ${APP_VERSION:-v0.1}, owned by $DEPLOYER?" || stop "stopped before deploying"
  OWNER="$DEPLOYER" APP_VERSION="${APP_VERSION:-v0.1}" \
    forge script scripts/forge/DeployApp.s.sol --rpc-url "$RPC" --broadcast --slow "${SIGN[@]}" 2>&1 | mask
  list=$(node tools/broadcast.mjs --chain "$CHAIN") || stop "the deploy ran, and its log cannot be read"
  app=$(printf '%s\n' "$list" | awk '$1 == "App" { print $2 }')
  [ -n "$app" ] || stop "the deploy ran, and its log names no App"
  echo "         App deployed at $app"
fi
hold

# The record of where App is, written once, as soon as there is an App: a build off a dev chain is
# checked against it. It is published, so the endpoint it names is a public one and never the one
# this script sends through. A record that names this App already is left as it is, so a run at a
# later commit does not move the commit it was deployed from.
if [ "$dev" = 1 ]; then records=tmp/release; record_rpc=$RPC; else records=deployments; record_rpc="${RECORD_RPC:-https://ethereum-rpc.publicnode.com}"; fi
recorded=$(jq -r '.contracts.App.address // empty' "$records/$CHAIN.json" 2>/dev/null | tr 'A-F' 'a-f') || recorded=
if [ "$recorded" = "$(printf '%s' "$app" | tr 'A-F' 'a-f')" ]; then
  echo "         $records/$CHAIN.json records it already"
else
  mkdir -p "$records"
  make --no-print-directory record CHAIN_ID="$CHAIN" RPC="$record_rpc" ATTEST_DIR="$records" 2>&1 | mask | grep -E '^(attest|record|make)' \
    || stop "the record was not written: run 'make record CHAIN_ID=$CHAIN RPC=<a public endpoint>' to see why"
fi

# ---- 2. the page ------------------------------------------------------------------------------
say "2/5 the page this commit builds"
make --no-print-directory dapp-nodev CHAIN_ID="$CHAIN" RPC="$RPC" 2>&1 | quiet | grep -E '^(dapp: raw|build:|commit:|make)' \
  || stop "the build printed no size line: run 'make dapp-nodev CHAIN_ID=$CHAIN' to see why"
jq -e --arg c "$CHAIN" '.dev == false and .chain == $c' app/dist/build.json >/dev/null \
  || stop "app/dist is not a non-dev build for chain $CHAIN"

# ---- 3. the upload ----------------------------------------------------------------------------
say "3/5 the upload"
served() { node tools/chain-doc.mjs --app "$app" --rpc "$RPC" --chain "$CHAIN" --expect app/dist/index.html 2>&1 | mask; }
# 3 is a page that was read and is another one. Anything else was no reading, and is not a reason
# to pay for an upload.
seen=0; said=$(served) || seen=$?
if [ "$seen" = 0 ]; then
  echo "         App serves this page already: nothing to send"
elif [ "$seen" != 3 ]; then
  printf '%s\n' "$said" | tail -1
  stop "the page App serves could not be read, so nothing was sent. Run this again"
else
  n=$(cast call "$app" 'chunkCount()(uint256)' --rpc-url "$RPC")
  if [ "$n" = 0 ]; then echo "         App serves nothing yet"; else echo "         App serves another page, in $n chunks"; fi
  ask "         Write this page's chunks and point App at them?" || stop "stopped before uploading"
  make --no-print-directory chunks CHAIN_ID="$CHAIN" RPC="$RPC" OWNER="$DEPLOYER" OWNER_SEND="${SIGN[*]}" 2>&1 | mask
fi

# ---- 4. the chain, read back ------------------------------------------------------------------
say "4/5 the chain, read back"
# An endpoint can answer from a block or two back just after a send, so another page is read again.
for wait in 0 5 10 20; do
  sleep "$wait"; seen=0; said=$(served) || seen=$?
  [ "$seen" = 3 ] || break
done
printf '%s\n' "$said"
case "$seen" in
  0) ;;
  3) stop "App does not serve the page this tree builds";;
  *) stop "the page could not be read back. What was sent stands: run this again, and it sends nothing if the page is there";;
esac
hold
echo "         owner $(owner_of "$app") · not locked"

# ---- 5. the record, checked --------------------------------------------------------------------
say "5/5 the record"
make --no-print-directory attest ATTEST_DIR="$records" 2>&1 | mask
if [ "$dev" = 1 ]; then
  echo "         a dev chain: the record is in $records, and nothing is to be committed"
else
  echo "         commit deployments/$CHAIN.json and broadcast/*/$CHAIN/"
fi

say "done. App $app on chain $CHAIN serves commit $(git rev-parse --short HEAD), owned by $DEPLOYER."
