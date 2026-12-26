APP_PORT ?= 3000
# One SSTORE2 chunk, in bytes. The build reports against it and the upload cuts at it.
MAX_CHUNK ?= 24000
# The largest gzip a build may write: three chunks, the limit docs/ROADMAP.md sets. Raising it is a
# decision about gas.
GZIP_BUDGET ?= 72000
# Only for a project with no App to read the version from. With scripts/forge/DeployApp.s.sol
# present the version is App's own constructor argument and this is never passed.
PAGE_VERSION ?= 0.1alpha
export APP_PORT MAX_CHUNK

BUILD_FLAGS = --chain $(CHAIN_ID) --max-chunk $(MAX_CHUNK) --budget $(GZIP_BUDGET) \
  $(if $(wildcard scripts/forge/DeployApp.s.sol),,--set VERSION=$(PAGE_VERSION))

.PHONY: dapp dapp-nodev parity

# The footer names the commit the page was built from. `app/commit.mjs` refuses to name HEAD for a
# tree that is not HEAD, and the build then stops instead of printing a hash that lies. The dev
# bundle never ships and neither does anything built for a dev chain, so those name HEAD with a
# warning: `make serve` has to start on the edits somebody is trying out.
COMMIT_FLAGS =
ifneq ($(filter $(CHAIN_ID),31337),)
COMMIT_FLAGS = --dev
endif

dapp: ## Build app/dist against the deployed addresses, dev overrides kept
	@c=$$(node app/commit.mjs --dev 2>/dev/null) || { node app/commit.mjs --dev; exit 1; }; \
	node app/build.mjs --dev $(BUILD_FLAGS) --set COMMIT=$$c

dapp-nodev: ## Same, without the dev overrides: the bundle that ships
	@c=$$(node app/commit.mjs $(COMMIT_FLAGS) 2>/dev/null) || { node app/commit.mjs $(COMMIT_FLAGS); exit 1; }; \
	node app/build.mjs $(BUILD_FLAGS) --set COMMIT=$$c

test::
	bash tools/node-test.sh test/*.test.mjs

clean::
	rm -rf app/dist

deploy::
	@$(MAKE) --no-print-directory dapp
	@echo "dapp: http://localhost:$(APP_PORT)/?rpc=$(RPC)&from=$(SENDER)  (dev build: no wallet needed)"

# Needs the dev stack up ('make serve') and a browser: `npx playwright-core install chromium` once
# per machine, or UAT_CHROME naming a Chromium binary. Snapshots the chain and reverts it when it ends, so anything
# sent from elsewhere while it runs is rolled back with it.
parity: ## Send every action from the served page on the dev chain, then revert the chain
	npm ci --prefix tools/uat
	node tools/uat/parity.mjs --base http://127.0.0.1:$(APP_PORT) --rpc $(RPC) --from $(SENDER) $(PARITY_FLAGS)
