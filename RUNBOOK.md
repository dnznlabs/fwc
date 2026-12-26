# Runbook

What is live, and how each part is changed.

## What is live

| What | Where |
|:--|:--|
| `App`, the contract that serves the page | `0x8AD7A1047D861d56b2942aFaF30E714361a2214e` on mainnet, recorded in `deployments/1.json` |
| Its owner | The deployer, `0x9dD7fD36bdE18339eF619fAa30Bd372B1D5fdf1A`. Not locked. Ownership moves only by hand, after the DAO votes for it (`docs/ROADMAP.md`, M07) |
| Primary address | `fwc.wei.limo`, through the `fwc.wei` name |
| Backup address | `fwc.dnzn.dev`, a gw44 gateway on GitHub Pages |

## Releasing a new page

1. `make release` rehearses the whole thing on the local fork (`make serve` running).
2. `make history`, and commit. The tracked tree must be clean: the page names its commit.
3. `RELEASE_CHAIN=1 make release`. It finds `App`, builds this commit's page and asks before it uploads.
4. Commit `broadcast/*/1/`.

`docs/development.md` says what the release reads and what it refuses. It never changes an owner and never locks a contract.

Neither address needs anything after a release: both read `App` from the chain on every visit.

## The gateway

It changes only when `deploy/gw44.json`, `deploy/chains.json` or the gw44 version does.

1. Build locally and copy the three lines it prints into `expect:` in `.github/workflows/deploy-gateway.yml`:
   `npx @dnzn/gw44@<version> build --config deploy/gw44.json --chains deploy/chains.json --out tmp/site`
2. Push, then run the `deploy-gateway` workflow from `main`. With `verify-only` ticked, the default, it builds and checks and deploys nothing; untick it to deploy.
3. `npx @dnzn/gw44@<version> get https://fwc.dnzn.dev/` should print the contract above and `200`.

## Checks

| Command | What it says |
|:--|:--|
| `make chain-check CHAIN_ID=1 RPC=<endpoint>` | Whether `App` serves the page this tree builds |
| `make attest` | Whether the chain holds the contract this tree builds |
