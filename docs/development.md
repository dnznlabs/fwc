# Development

How to set the project up and run it on your own machine.

## What you need

- [devbox](https://www.jetify.com/devbox) and [direnv](https://direnv.net). Everything else — Foundry, Node, Go and the rest — is pinned in `devbox.json` and installed by devbox.
- A mainnet RPC endpoint, for the reason below.

## First run

```sh
git clone --recurse-submodules <this repository>
cd fwc
direnv allow          # installs the pinned tools; slow the first time
make setup            # checks out the pinned libraries under lib/
make test
```

`make help` lists every target.

## Your own settings: `.envrc.local`

Settings that are yours and not the project's go in `.envrc.local` at the root of the checkout. It is ignored by git and loaded by direnv after the project's own `.envrc`. Create it yourself; nothing writes it for you.

```sh
# .envrc.local
export ETH_RPC_URL=https://your-mainnet-endpoint.example
```

Run `direnv allow` again after changing it.

| Variable | What it is for |
|:--|:--|
| `ETH_RPC_URL` | A mainnet endpoint. The DAO's contracts exist only on mainnet, so the local chain is a fork of it, and this is what it forks from. It is also what `cast` and `forge` use when no `--rpc-url` is given. |
| `DEPLOYER_ACCOUNT` | The foundry keystore account `make release` deploys with and `App` is owned by: a file name under `~/.foundry/keystores`. Only a release needs it. |
| `WC44_REOWN_PROJECT_ID` | The Reown project ID a phone wallet connects through. Optional: without it the page offers browser wallets only, which is all the local chain can use. |

**An endpoint with a key in its URL is a secret.** It belongs in `.envrc.local` and nowhere else: never in a tracked file, a command pasted into an issue, or the page's own endpoint table, which is published.

direnv loads these values into an interactive shell only. A script that needs one sources `.envrc.local` itself and stops if the value is empty.

## The local chain

`make serve` starts the local chain, deploys the page's host contract to it, uploads the page and serves it on port 3000.

The local chain is anvil forking mainnet from `ETH_RPC_URL`, at the block mainnet was on when it started. The page reads the real DAO contracts at their real addresses from the fork, and anything you send goes to the fork from anvil's funded accounts. Nothing reaches mainnet.

- **The fork's chain id is 31337, not 1.** A wallet pointed at it cannot replay what it signs onto mainnet, and the deploy log it writes cannot be mistaken for a mainnet one. A contract that reads the chain id, for a signature for example, sees 31337.
- Every start is a new fork: what you sent last time is gone, and `App` is deployed again. The deploy logs of the last fork are removed first (`scripts/stale-logs.sh`), so a start that died part-way does not stop the next one.
- `FORK_BLOCK=<number> make serve` forks at that block, for a run that has to repeat. An old block needs an endpoint that keeps old state.
- `make serve` stops at once, with a message, if `ETH_RPC_URL` is empty or is not a mainnet endpoint.
- The endpoint is not printed: anvil's banner shows `<ETH_RPC_URL>` in its place. It is still in anvil's process arguments while the fork runs, so anyone who can list processes on the machine can read it. Do not paste a process listing anywhere.
- The ports are `ANVIL_PORT` (8545), `APP_PORT` (3000) and `PC_PORT_NUM` (8080, process-compose's own). Set one on the command line if something else holds it: `make serve APP_PORT=3001`.

`http://localhost:3000/?rpc=http://127.0.0.1:8545&from=<address>` is the dev build reading the fork and sending from one of anvil's accounts, with no wallet in the browser. Those two parameters exist in the dev build only; the page that is uploaded ignores them.

`make chain-check`, while it runs, says whether the fork serves the page this tree builds.

`make parity` opens the served page in a headless browser, sends every action the page offers to the fork, prints a row for each, and reverts the fork to where it started. It needs a Chromium: set `UAT_CHROME` to one, or let Playwright find its own.

## A release

`RELEASE_CHAIN=1 make release` is the whole deploy to mainnet, and a bare `make release` rehearses it on the local fork: `App` created and owned by the deployer, its place written to `deployments/<chain>.json`, the page this commit builds, its chunks written and `App` pointed at them, and the chain read back. It asks for the keystore passphrase once and asks before each step that sends.

- Run it again at any time. A step the chain shows as done is skipped, so a run that stopped is picked up where it stopped, and a run at the same commit sends nothing.
- At a later commit it finds `App` and offers to upload that commit's page. That is an update.
- **It never changes who owns a contract and never locks one.** It sends the creation of `App` and `setChunks`, nothing else, and stops if `App` is owned by anyone but the deployer. `test/release.test.mjs` holds the script, the forge scripts and the make recipes to that.
- The tracked tree must be committed first: the page names its commit. Run `make history` and commit before a release, so the page carries events up to it.
- Afterwards, commit `deployments/<chain>.json` and `broadcast/*/<chain>/`.
- The rehearsal needs `make serve` running. The fork gives the deployer ETH, and a second `App` is deployed beside the dev stack's own; restart `make serve` to be rid of it.

## Before a commit

`make check` is the gate: a forced build with no warnings, the tests, the gas snapshot and the formatter.
