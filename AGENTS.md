# FWC

## Overview

The dapp for FWC, a collector DAO: browse what the vault holds, buy and sell shares, and propose,
vote, queue and execute. One HTML document stored on Ethereum mainnet (ERC-8244 `html()`, ERC-5219
`request()`), served at `fwc.wei.limo` (primary) and through a gw44 gateway on a second domain (backup).

- This is an FWC DAO project, MIT, copyright "FWC DAO // fwc.wei". Its builders are contributors to
  the DAO; no tracked file brands it as anyone else's.
- `docs/ROADMAP.md` is the plan and holds the decisions.
- `branding/v1/` is the brand: tokens, favicon, the guide (`brand.html`, and `brand.pdf` on one page), the mark and the dapp's font file.
- `docs/app.md` is the specification of the page as it is.
- The DAO's contracts are mainnet only. Local development runs against an anvil fork of mainnet.

## Repo Structure

| Path | What |
|:--|:--|
| `app/src/` | The dapp's source; `app/*.mjs` build it into `app/dist/` |
| `src/`, `test/*.t.sol`, `scripts/forge/` | `App`, the contract that hosts the page, its tests and its deploy and upload scripts |
| `test/*.test.mjs`, `test/fixtures/` | Node tests of the page and the build, and what they are held to |
| `tools/` | History writer, endpoint measurement, upload checks, and `make parity`'s browser driver in `tools/uat` |
| `mk/`, `procs/`, `scripts/` | Make targets, the `make serve` processes, shell scripts |
| `branding/v1/` | The brand |
| `docs/` | `ROADMAP.md`, `app.md`, `development.md`, `rpc-endpoints.md` |

## Commands

`make help` lists every target. The ones used most:

| Command | What |
|:--|:--|
| `make serve` | The fork, a deploy, the upload, and the dev page on :3000 |
| `make dapp` / `make dapp-nodev` | The dev build / the bundle that ships, with its size |
| `make test` | forge and node suites |
| `make check` | Every local gate |
| `make parity` | Every action sent from the served page to the fork, then reverted |
| `make history` | Bring `app/src/history.js` up to the finalized block |
| `make chain-check` | Does the chain serve the page this tree builds? |
| `make release` | The whole deploy, re-runnable, on the fork unless `RELEASE_CHAIN=1`. Never changes an owner, never locks |

## Conventions

- Conventional commits, subject under 72 characters.
- Docs say what is true now, briefly. How it came to be is in git.
- A secret (an RPC URL with a key, the Reown project ID) lives in `.envrc.local` and no tracked file.

## Gotchas

- Run anything longer than one command through devbox as a script file:
  `devbox run -- bash scripts/<name>.sh`. Never `devbox run -- bash -c '…'`: inside it `$VAR`
  expands to nothing, `${PIPESTATUS[0]}` is a syntax error, and `node` and the other pinned tools
  resolve to the host's copies, not devbox's.
- `devbox run --` starts in the project root, not in the directory it was called from. A script
  finds the root from `BASH_SOURCE` and `cd`s there itself; a measurement meant for another tree is
  run from that tree's own root.
- A commit message of more than one line goes in a file: `git commit -F <file>`. `-m 'a\n\nb'`
  writes the `\n` into the subject.
- `.envrc` and `.envrc.local` are loaded by direnv in an interactive shell only. A tool shell and
  `devbox run` have none of their values: a script sources the file it needs and stops on an empty
  value, `: "${NAME:?}"`.
- A note about the host or the toolchain carries its date and the command that measured it, and is
  measured again when the host changes. An undated one is a guess.
- No tracked file written here holds an absolute path from one machine.

## Contracts and the dev chain

- `src/` contracts, `test/*.t.sol` their tests, `scripts/forge/` forge scripts (`script` in `foundry.toml`).
- `mk/*.mk` hold the make targets, included in name order; `procs/*.yml` the `make serve` processes,
  merged in name order. `build`, `test`, `fmt`, `clean` and `deploy` are double-colon targets, so
  extend one by adding a recipe in a new numbered file rather than editing an existing one.
- `make serve` starts anvil and runs `make deploy`: every `scripts/forge/Deploy*.s.sol`, in name order.
- Addresses are read from `broadcast/*/<chain>/run-latest.json`, never hard-coded. `make addresses`
  prints them and flags any with no code on the chain.
- `lib/` are submodules pinned to a tag. `forge install` would move them. A fresh clone or a new
  `git worktree` leaves them empty: `make setup` checks them out. `serve`, `build`, `test` and
  `deploy` only check that they are there — they never fetch or update — because forge given an
  empty `lib/` clones each dependency's default branch rather than the pin.
- The toolchain is pinned in `devbox.json`; run forge through devbox, which the `tools`
  prerequisite of `build`, `test`, `deploy`, `check`, `snapshot` and `counts` insists on.
  `forge build` must print neither a `warning[` line nor a `Warning (NNNN):` one — forge's own
  linter writes the first and solc writes the second, and CI refuses both. The linter runs inside
  the build, since `lint_on_build` is forge's default, so nothing runs `forge lint` on its own. A
  pinned library's own deprecations are kept out by `ignored_warnings_from = ["lib"]` in
  `foundry.toml`, not by relaxing the gate. Lint findings differ across foundry versions.
- `make check` is the only command whose result may be quoted as a gate result: a forced build with
  both warning greps, the suite, the gas snapshot, then `forge fmt --check`, in that order. A test
  count is taken after `forge build --force` and never after `forge lint` — after a lint, `forge
  test` can run fewer tests than the suite has, or none at all, and still exit 0.
- `.gas-snapshot` is tracked, and regenerated only by `make snapshot`, never with a `--match` flag
  or a `FOUNDRY_*MATCH_*` variable set: a filtered run silently rewrites the whole file to the rows
  it measured, and a fuzz test's mean gas depends on which tests ran. `make counts` prints the
  suite size, the snapshot's row count and each `src/` contract's runtime size.
- New tests and new mock shapes go in new contracts, so no existing test's gas moves for a reason
  outside the change. A PR that moves snapshot rows of tests it did not touch says so, with the
  cause.
- A new `src/` file gets a line in `coverage-floors` in the same PR, or `make coverage` is red and
  names it. A floor is the measured figure rounded down and one point under; it is raised when
  coverage rises and **never lowered to make a run pass**. A test that pins a measured gas frame
  joins `coverage-skip` with its evidence in the PR — it fails
  `FOUNDRY_OPTIMIZER=false forge test --match-test <name>` and passes `forge test --match-test
  <name>` — and a name there that is no test in the project is a red run, not a silent no-op.
- `make slither` is the static analysis gate, `fail_on: pedantic`, so every result is either fixed
  or triaged into a tracked `slither.db.json` by `devbox run -- slither . --triage-mode`, with one
  line of reason per entry in the PR that adds it. The database matches results by their own
  identity, not by where the checkout lives: one written in a different directory still hides the
  same results, and the absolute paths it records are churn to be left alone. **That identity
  includes the line number**, so an edit above a triaged result, a blank line included, brings it back
  as new and the gate fails. Triage it again, and compare the two databases by each entry's check and
  target, never by their count: the same check on the same target at a new line is a re-keying, and
  anything else is a new decision that needs its reason in the PR. Slither's compile
  rewrites `out/` without the test artifacts, so a test count or a `snapshot --check` behind it
  pays a full rebuild — which is why `make check` runs it last.
- `make mutate` is not in `check` and not in CI — it runs the whole suite once per compiling mutant.
  One run per contract, because a run naming several mutates one contract per source file and drops
  the rest in silence. Run it on its own, with nothing else touching the tree: it edits `src/` in
  place, so a killed run leaves a mutated file behind, and the target refuses to start on a dirty
  `src/` and fails if `src/` is dirty when it ends. Results land under `audits/mutation/<sha>/`,
  one directory and one log per contract. The counts it prints are the whole report; a survivor
  count is not a gate here.
- A test that needs real on-chain bytecode etches it through `BytecodeFixture.etch`, with the byte
  count and codehash the row in `test/fixtures/bytecode/PROVENANCE.md` states, at the contract's own
  canonical address — a fixture at the wrong address, or one that is not what it claims to be, can
  still answer a call. New fixtures are a line in `test/fixtures/bytecode/fixtures` and a run of
  `RPC=<url> BLOCK=<n> devbox run -- tools/bytecode-fixtures.sh` pinned to the block `PROVENANCE.md`
  records, which leaves the tree clean; an unpinned run reads the head and rewrites every row.
- `foundry.lock` is tracked and written by `devbox run -- forge install` with `lib/` checked out,
  which moves no submodule. Untracked, a bare `forge build` on an empty `lib/` writes one and
  leaves the tree dirty — which is what the `clone-without-submodules` CI job exists to catch.
  `tmp/` is ignored scratch and nothing reads it twice.
- The secret scan in CI is the `betterleaks-tree` hook, `pre-commit run betterleaks-tree
  --hook-stage manual --all-files`, which reads every file under the root rather than a staged diff;
  the commit-time hook scans the diff and prints `scanned ~0 bytes` under `--all-files`, so the job
  asserts the scanned figure before trusting the result. `lib/` is the only allowlisted path in
  `.betterleaks.toml`. A newly vendored directory gets a path entry of its own; a finding is never
  turned off by rule id, which would disable it in `src/` too.
- **Run the tree hook with `BETTERLEAKS_CONFIG` unset.** A value in that variable *replaces* this
  project's `.betterleaks.toml` rather than adding to it, so the `lib/` allowlist above is not read
  and the vendored dependencies come back as findings; on a machine whose shell exports it, unset it
  for the run. **What CI's scan covers is secrets, never a private identity term set:** the job runs
  in a clone, where nothing exports that variable, so a term list kept outside the repository is not
  part of any gate here.
- A review that did not see CI run says "CI not run" rather than treating a green badge from an
  earlier head as this head's. A change that touches only Markdown starts no run at all
  (`paths-ignore`), so there is no run to wait for and nothing to quote.

## The dapp

- `app/src/index.html` is the dapp: no dependency but the vendored wallet library, and no network but JSON-RPC to the endpoints in
  `Chain.RPCS`, the wallet it asks to sign, and the WalletConnect relay for a phone wallet. The build inlines `theme.css`, `layout.html`, `eth.js`
  (keccak and the ABI codec), `model.js` (general), `dao.js` (FWC's own logic), `wallet.js`,
  `chain.js` (the port to the chain) and `history.js` into it. `docs/app.md` says what each does.
- The page finds the DAO's and the vault's tokens from logs, not from a list: `history.js` carries the ones up to its block and the page searches the blocks since. `Chain.TOKENS` only gives the common ones a name.
- `app/src/history.js` is written by `make history` and never by hand. Run it before a release:
  the page reads what is newer from logs, and public endpoints serve that badly.
- `theme.css` and `layout.html` are the look. The script emits classes and looks up ids, and state is a class (`warn`, `bad`, `err`, `on`).
- `app/build.mjs` inlines `/*@inline file@*/`, substitutes every `__NAME__` token, strips the
  `/*DEV*/` fences unless `--dev`, minifies, and writes `app/dist/` (gitignored). It refuses to emit a
  bundle with an unresolved token, comments included. A deployed contract's token is its name,
  uppercased, between double underscores.
  Addresses come from the deploy logs through `tools/broadcast.mjs` (`CREATE` and `CREATE2`; a log it
  refuses stops the build), and `<NAME>_BLOCK` is the block that contract was created in.
- `make dapp` is the dev build `make serve` hosts on :3000; `?rpc=<url>&from=<address>` reads and
  sends without a wallet. `make dapp-nodev` is the bundle that ships.
- Every `<script>` stays inline and attribute-free: `src`, `type="module"`, `defer` and `async` are
  refused by the build (`app/inline-scripts.mjs`), because contract hosting breaks on them silently.
- The scripts share one global scope, so the build also parses them, alone and together
  (`app/parse-scripts.mjs`): a name two of them declare stops the build instead of the page.
- The build minifier strips leading whitespace on every line, template literals included.
- gzip output depends on the node build's zlib. Build through devbox when the bytes matter.
- Node tests are `test/*.test.mjs`.

### What reads, what signs, what prints

- Reads go through `pageRead()` (`reader` in `chain.js`) and nothing else, logs through `Model.logs`,
  sends through `send` in `chain.js`. By default a connected browser wallet on the page's chain
  answers reads first and the endpoints in `Chain.RPCS` are the fallback; a wallet nobody
  connected is the last resort, through `Wallet.idle`; a phone wallet is never
  asked for a read. Outside `pageRead` the page asks the wallet for `eth_sendTransaction`, and for
  `eth_chainId` just before it, and nothing else, and `test/page.test.mjs` holds that.
- Every value from a provider, the chain or a host page reaches HTML through `esc` or `ext`; a
  resolved name passes `Model.plainName` in `chain.js` before the page sees it.
  `test/escape.test.mjs` reads every interpolation in the page for it: a new template escapes what
  it prints, or adds a line to that test saying why it need not.
- The public endpoints are `Chain.RPCS`, measured in `docs/rpc-endpoints.md` and named by
  `test/chain.test.mjs`. The table and the test change together, with a new measurement.
- Logic that needs no DOM goes in `model.js` (general) or `dao.js` (FWC's own), and
  `test/model.test.mjs` and `test/dao.test.mjs` fail on a function there that no test names. A test that lifts a region out of `index.html` asserts both of that region's
  anchors.
- The wallet is `wallet.js` over `app/src/wc44/`, which is `@dnzn/wc44` 0.1.3 vendored as published
  (`wc44.js`, `qr.js`, its licence): the library discovers the browser's wallets, pairs a phone
  wallet over the relay, resumes a session and holds it to the page's chain; `wallet.js` is the
  account, the chain, one send and the menu's rows. Never edit the vendored files: replace them
  from the package. The build wraps each as a classic script (`/*@module NAME file@*/`,
  `asScript` in `app/bundle.mjs`) between vendor fences, and `test/page.test.mjs` reads the
  document without them. `mk/25-wc44.mk` reads the Reown project ID from `WC44_REOWN_PROJECT_ID`
  or an untracked `.envrc.local`; with none the build carries `none`, offers browser wallets
  only, and is refused off a dev chain. `wallet.js` writes no DOM and reads no page global, the page reads it only through
  `Wallet`, and `test/wallet.test.mjs` fails on a function there that no test names. The rules
  about wallet asks and the store in `test/page.test.mjs` read the inlined document, so they hold
  whichever source file the code sits in.
- `localStorage` is reached only through the `store` helper, with every key from `Model.storeKey`, which prefixes it `fwc:`:
  a value read from or about a chain is keyed by chain id, and a preference (`theme`, `read-order`)
  is not. The wallet's session is keyed by chain.

### What a task that touches a form, the ABI or copy carries

- A form or the ABI: each contract refusal the form can reach has a test that the validator refuses
  the same input with the encoder's arithmetic; contract constants are read at boot and a copied
  literal is pinned by a test; every formatted value fed back into an input passes
  `parse(format(x)) == x`; an ABI change sweeps all of `app/` and prefers an added getter to a
  changed struct. `tools/abi-vectors.sh` regenerates `test/fixtures/abi/` from `cast`, which is the
  oracle `test/abi.test.mjs` asserts against; never hand-edit a `.hex` file.
- User-facing copy: the sentences are drafted in the plan, each one that states contract behaviour is
  listed in a "Reference check" table with its `src/` line, the shipped text is quoted in the handoff
  from the built bundle, and a generated table is diffed against `forge inspect <Contract> abi`.

## The contract-hosted dapp

- `src/App.sol` hosts the dapp: ERC-8244 `html()` returns the document, ERC-5219 `request()` serves
  it to web3:// gateways. The bytes are SSTORE2 chunks uploaded by `scripts/forge/Chunks.s.sol`.
- `make deploy` deploys `App` (`scripts/forge/DeployApp.s.sol`), builds the non-dev bundle, uploads
  it, then rebuilds the dev bundle for :3000.
- Any change under `app/` makes the deployed document stale until `make dapp-nodev && make chunks`.
- The gzip bootstrap in `App.html()` is load-bearing byte for byte and `test_gzipBootstrap` pins it.
  To allow a `<script>` with attributes, change the bootstrap first and re-measure in a real wallet.
- `make chain-doc` writes the document the chain returns to `app/chain/index.html` and hashes it,
  inflating the gzip payload so the hash is the page's and not the bootstrap wrapper's.
  `cast call … "html()(string)"` does not produce it: cast escapes the string.
- **`make chain-check` is the equality**: it builds the non-dev bundle, compares the inflated
  document on chain with it, and rebuilds the dev bundle whatever the result. A pass is the only
  evidence that the chain serves the page this tree builds.
- **`App`'s owner on the dev chain is anvil's *second* account**, not the deployer. One key deploys
  and another owns, so the project rehearses the split it has in production; `make chunks` signs
  with `OWNER_SEND`, not the deployer's flags.
- **`App` has no `addChunk`.** The chunks are written outside it with `SSTORE2.write`, so the page it
  serves does not move until the one `setChunks`, and a run that stops part-way leaves the old page up.
  `setChunks` and `lock()` both refuse a pointer that is not a chunk, and a chunk that holds no bytes.
- **`make chunks` cannot run where a vault owns `App`** -- there is no key to broadcast with. There, any
  funded key runs `make chunks-write`, every signer runs `make upload-calldata APP=0x… POINTERS=0x…,0x…`
  on their own checkout and compares the one call it prints, and `make upload-verify` with the same
  arguments says whether it landed. `App` would accept the pointers in the wrong order; that check is
  what does not.
- `make chunk-check` measures one chunk against this chain's code and gas limits before an
  upload; `make gateway-check` asks whether a browser pointed at a real gateway receives the page.
- `lock()` is one-way.
