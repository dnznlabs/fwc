# Anvil's first dev account: public, deterministic, worthless. Override RPC, CHAIN_ID, SEND_FLAGS
# and OWNER together to point the same targets at a real network. `deploy` refuses the default
# OWNER anywhere but the dev chain: its key is public.
ANVIL_PORT ?= 8545
RPC        ?= http://127.0.0.1:$(ANVIL_PORT)
CHAIN_ID   ?= 31337
SENDER     ?= 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266
SEND_FLAGS ?= --unlocked --sender $(SENDER)
# `DeployApp.s.sol` requires OWNER with no default, and `make deploy` passes no environment,
# so default it to the dev sender here. A real deploy exports it.
OWNER      ?= $(SENDER)
export ANVIL_PORT OWNER

# `--slow` waits for each receipt before the next send. Without it forge can file a hash under the
# wrong transaction in the log, and every address and block below is read from that log.
FORGE_SEND := --rpc-url $(RPC) --broadcast --slow $(SEND_FLAGS)
# "Name address" for every contract created by any deploy script on this chain, CREATE and CREATE2
# alike, and nothing at all when the log's transactions and receipts do not join.
DEPLOYED    = node tools/broadcast.mjs --chain $(CHAIN_ID)

# $(call HAS_CODE,<chain id>,<rpc>): stop when an address this chain's logs name already holds code.
# A second deploy moves every CREATE address, and a second CREATE2 is a collision that burns the
# whole gas forwarded to it. A log left by a chain that has since restarted names addresses with
# no code, so it falls through.
define HAS_CODE
if ls broadcast/*/$(1)/run-latest.json >/dev/null 2>&1; then \
  list=$$(node tools/broadcast.mjs --chain $(1)) || exit 1; \
  echo "$$list" | while read -r name addr; do \
    [ -n "$$addr" ] || continue; \
    [ "$$(cast codesize $$addr --rpc-url $(2))" = 0 ] || \
      { echo "deploy: chain $(1) at $(2) already has $$name at $$addr — restart the chain for a fresh one"; exit 1; }; \
  done || exit 1; \
fi
endef

# Listed, not read from .gitmodules, so an empty lib/ is told apart from a project that has none.
# A later mk/ file that pins another submodule appends to it: LIBS += lib/<name>
LIBS := lib/forge-std

# The pin devbox.json carries. A forge off the host PATH lints by its own version's rules and
# measures gas by its own, so a figure taken outside devbox is not this project's figure.
FORGE_PIN := $(shell sed -n 's/.*"foundry@\([^"]*\)".*/\1/p' devbox.json)

# The suite size, from the suite forge is about to run. Plain `forge test --list` prints a line per
# suite and a blank one between them — 26 lines for 19 tests — so it is never the thing to count.
TEST_COUNT    = forge test --list --json | tail -1 | jq '[.[]|.[]|length]|add'
# Rows, not lines: the file forge writes ends without a newline, so `wc -l` is one short.
SNAPSHOT_ROWS = grep -c '' .gas-snapshot

.PHONY: setup libs tools serve build test fmt clean deploy addresses check snapshot snapshot-check counts coverage slither

setup: ## Fetch the pinned submodules
	git submodule update --init --recursive

# Checks, never fetches. On an empty lib/ forge clones each dependency's default branch instead of
# the pin; an update here would drag a deliberately moved submodule back to it.
libs:
	@for d in $(LIBS); do \
	  [ -n "$$(ls -A $$d 2>/dev/null)" ] || \
	    { echo "$$d is empty — the pinned submodules are not checked out. Run 'make setup' first."; exit 1; }; \
	done

# Every gate's result is a statement about a toolchain, so the toolchain is checked before the gate
# runs rather than read off the result afterwards. Not a prerequisite of fmt, clean, setup, libs or
# addresses: none of them produces a figure a version could change.
tools: ## Prove forge, cast, jq and node are the pinned ones, and print which
	@[ -n "$(FORGE_PIN)" ] || { echo "tools: devbox.json names no foundry@<version>"; exit 1; }
	@for t in forge cast jq node slither; do \
	  command -v $$t >/dev/null 2>&1 || \
	    { echo "tools: $$t is not on PATH — run this through 'devbox run --'"; exit 1; }; \
	done
	@v=$$(forge --version | head -1); \
	  case "$$v" in \
	    *" $(FORGE_PIN)"*) ;; \
	    *) echo "tools: $$v is not the pinned foundry $(FORGE_PIN) — run this through 'devbox run --'"; \
	       exit 1;; \
	  esac
	@forge --version | head -1; cast --version | head -1; jq --version; echo "node $$(node --version)"; echo "slither $$(slither --version)"

# PC_DISABLE_TUI when stdout is not a terminal: process-compose's TUI needs a terminfo entry and
# exits 2 without one, which is every log file, pipe and CI step.
serve: libs ## Start the dev stack: anvil, a deploy, and whatever else procs/ holds
	[ -t 1 ] || export PC_DISABLE_TUI=true; \
	process-compose $(addprefix -f ,$(sort $(wildcard procs/*.yml))) up

# Double-colon: later mk/ files add their own recipe to the same target, run in file order. The
# libs prerequisite belongs to these rules alone, and runs before any of them.
build:: libs tools ## Compile
	forge build

# tools/ here, test/ in mk/20-dapp.mk. Through tools/node-test.sh because `node --test` exits 0 on a
# skipped test and on a `{ todo: true }` one whose body throws; that script turns both red.
test:: libs tools ## Run the test suites
	forge test
	bash tools/node-test.sh tools/*.test.mjs

fmt:: ## Check formatting
	forge fmt --check

clean:: ## Remove build artifacts
	forge clean

# The endpoint is asked which chain it is before anything is sent or compared: RPC and CHAIN_ID are
# two variables, and one of them left at its default is a deploy to, or a check of, the wrong chain.
ON_CHAIN = id=$$(cast chain-id --rpc-url $(RPC) 2>/dev/null); [ "$$id" = "$(CHAIN_ID)" ] || \
  { echo "$@: $(RPC) answered chain id '$$id', not $(CHAIN_ID)"; exit 1; }

.PHONY: stale-logs
stale-logs: tools ## Remove dev-chain deploy logs left by a chain that is gone
	@RPC=$(RPC) CHAIN_ID=$(CHAIN_ID) bash scripts/stale-logs.sh

# Every scripts/forge/Deploy*.s.sol, each with its own broadcast log. LC_ALL=C because glob order is
# locale-dependent, and deploy order decides the addresses.
deploy:: libs tools ## Deploy to the chain at RPC (anvil by default)
	@cast block-number --rpc-url $(RPC) >/dev/null 2>&1 || \
	  { echo "deploy: no chain at $(RPC) — 'make serve' starts one"; exit 1; }
	@$(ON_CHAIN)
	@[ "$(CHAIN_ID)" = 31337 ] || [ "$(origin OWNER)" != file ] || \
	  { echo "deploy: OWNER is the dev default, whose key is public, and chain $(CHAIN_ID) is not the dev chain: pass OWNER=0x…"; exit 1; }
	@$(call HAS_CODE,$(CHAIN_ID),$(RPC))
	@for s in $$(LC_ALL=C ls scripts/forge/Deploy*.s.sol); do forge script $$s $(FORGE_SEND) || exit 1; done

# The broadcast log outlives the chain, so each address is checked for code rather than trusted.
# The reader runs first and on its own: as the left side of a pipe its exit status is discarded —
# make's shell has no `pipefail` — and a log it refuses would print nothing and exit 0.
addresses: ## Print deployed addresses, flagging any with no code on chain
	@ls broadcast/*/$(CHAIN_ID)/run-latest.json >/dev/null 2>&1 || \
	  { echo "addresses: no deployment on chain $(CHAIN_ID) — run 'make deploy' first"; exit 1; }
	@list=$$($(DEPLOYED)) || exit 1; \
	echo "$$list" | while read -r name addr; do \
	  [ -n "$$addr" ] || continue; \
	  a=$$(cast to-check-sum-address $$addr); \
	  code=$$(cast code $$a --rpc-url $(RPC) 2>/dev/null); \
	  case "$$code" in 0x|"") note="  (no code at $(RPC) — stale, redeploy)";; *) note="";; esac; \
	  printf '%-14s %s%s\n' $$name $$a "$$note"; \
	done

# The one order whose result can be quoted, and the only command whose result may be: a forced
# build first, because a warm out/ prints nothing to assert on and a bare `forge lint` leaves the
# suite forge will list at the handful of files it touched; then the suite; then the snapshot; then
# formatting. Double-colon, so a later mk/ file appends its gate after these rather than editing
# this recipe.
check:: libs tools ## Every local gate, in order, on a forced build
	@log=$$(mktemp); trap 'rm -f "$$log"' EXIT; \
	  forge build --force >"$$log" 2>&1; rc=$$?; cat "$$log"; \
	  [ $$rc -eq 0 ] || { echo "check: forge build failed"; exit 1; }; \
	  grep -q 'Compiler run successful' "$$log" || { echo "check: no compile ran — nothing to assert on"; exit 1; }; \
	  ! grep -q 'warning\[' "$$log" || { echo "check: forge lint finding"; exit 1; }; \
	  ! grep -q 'Warning (' "$$log" || { echo "check: solc warning"; exit 1; }
	forge test
	@$(MAKE) --no-print-directory snapshot-check
	forge fmt --check
	@$(MAKE) --no-print-directory coverage
	@$(MAKE) --no-print-directory slither

# Its own target because CI runs it as a step of its own, and `check` runs it in order.
# `forge snapshot --check` alone is not the gate: it exits 0 when the file holds a row for a test
# that no longer exists, so the row count is compared with the suite size as well.
snapshot-check: libs tools ## Fail if .gas-snapshot is not this suite's, row for row
	forge snapshot --check
	@t=$$($(TEST_COUNT)); r=$$($(SNAPSHOT_ROWS)); \
	  [ "$$t" = "$$r" ] || \
	    { echo "snapshot-check: .gas-snapshot has $$r rows for $$t tests — run 'make snapshot'"; exit 1; }

# No filter, ever: a fuzz test's mean gas depends on which tests ran, and a filtered run rewrites
# the whole file to the rows it happened to measure without saying so.
snapshot: libs tools ## Rewrite .gas-snapshot from the whole suite
	@[ -z "$${FOUNDRY_MATCH_TEST}$${FOUNDRY_MATCH_CONTRACT}$${FOUNDRY_MATCH_PATH}$${FOUNDRY_NO_MATCH_TEST}$${FOUNDRY_NO_MATCH_CONTRACT}$${FOUNDRY_NO_MATCH_PATH}" ] || \
	  { echo "snapshot: a FOUNDRY_*MATCH_* filter is set — the snapshot is the whole suite or nothing"; exit 1; }
	forge build --force
	forge snapshot

# The three numbers a PR quotes about size, by the same commands the gates use. Contracts under
# src/ only: the sizes table also lists every library the build pulled out of lib/. The row count
# goes through a variable because on an empty .gas-snapshot `grep -c` prints 0 and exits 1, so a
# `|| echo 0` fallback fires as well and prints the count twice.
counts: libs tools ## Test count, snapshot rows, and the runtime size of each src/ contract
	@echo "tests $$($(TEST_COUNT))"
	@r=$$($(SNAPSHOT_ROWS) 2>/dev/null); echo "snapshot rows $${r:-0}"
	@sizes=$$(forge build --sizes) || { echo "$$sizes"; echo "counts: build failed"; exit 1; }; \
	  names=$$(grep -hoE '^[[:space:]]*(abstract[[:space:]]+)?(contract|library|interface)[[:space:]]+[A-Za-z0-9_]+' \
	            src/*.sol | awk '{ print $$NF }' | tr '\n' ' '); \
	  echo "$$sizes" | awk -v names="$$names" \
	    'BEGIN { n = split(names, a, " "); for (i = 1; i <= n; i++) want[a[i]] = 1 } \
	     $$1 == "|" && want[$$2] { printf "%s runtime %s B\n", $$2, $$4 }'

# The coverage gate, floored per src/ file on lines and branches. Why a subset of the suite may
# be excluded, what the membership test for that list is, and why no figure in it is a test
# count: all of it is in the script, beside the two files it reads — coverage-floors
# and coverage-skip.
coverage: libs tools ## Coverage gate — floors lines and branches per src/ file
	bash scripts/coverage-floor.sh

# Last in `check` and single-colon: Slither runs its own
# `forge build --build-info --skip ./test/** --force`, which leaves out/ holding no test
# artifacts, so anything that reads out/ behind it pays a full rebuild. `fail_on: pedantic` in
# slither.config.json makes an untriaged result a non-zero exit; a result is fixed, or triaged
# into slither.db.json with its reason in the PR that adds it.
slither: libs tools ## Static analysis gate — every result fixed or triaged
	slither .
