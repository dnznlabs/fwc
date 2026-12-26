# FWC · roadmap

The dapp for FWC, a collector DAO, stored on Ethereum mainnet as one HTML document and served from the chain. It does what members do today on the zfi dao and coin pages, in FWC's own brand, on a contract the DAO can come to own.

| Milestone | Goal | Status |
|:--|:--|:--|
| M01 — Source | A source tree that builds, tests and fits the size budget | done |
| M02 — Reads and settings | Reads go where the visitor says, and the vault's holdings are found from history | done |
| M03 — Wallet | Browser and phone wallets through wc44 | done; a phone wallet is tried in M06 |
| M04 — Parity | Every action works against a fork of mainnet | done |
| M05 — Review | An agent review of the contract and the page, with findings closed or accepted | done |
| M06 — Mainnet | The page is live at both addresses, owned by the deployer | live; `RUNBOOK.md` says where. What is left is below |
| M07 — Adoption | The DAO votes to adopt the dapp and owns it; updates go through a proposal | not started |

[app.md](app.md) says what the page does. [development.md](development.md) says how to run it.

## What is left

### M06 — Mainnet

- Private vulnerability reporting switched on for the repository, which `SECURITY.md` points to.
- A second, staging `App` and a `next` subname for it, if the gateway resolves one (Open questions, 1).
- Both origins added to the Reown project's allowlist, and a phone wallet connected on each. The dev chain cannot show this: a phone wallet has no network 31337.
- Claiming fees, from the keeper and by proposal, tried when fees are pending. The fork had none.
- History rewritten to one commit, then a release from it, so the commit in the page's footer is one a reader can open; then the repository made public.

### M07 — Adoption

- A `setChunks` proposal rehearsed on the fork with the DAO as `App`'s owner (Open questions, 4).
- A proposal asks the DAO to adopt the dapp. Ownership of `App` moves only after it passes, by hand, in a recorded step. Nothing transfers automatically. The move is a handover: the DAO's proposal calls `requestOwnershipHandover()` and the deployer completes it, so an address that cannot call `App` never comes to own it.
- From then on an update is: any key writes the chunks; the deployer points the staging `App` at them; members try the page at the staging address; one proposal calls `setChunks` on `App` with the same pointers.
- `lock()` is never called, and ownership is never renounced: a fault found after release is fixed with a new upload.

## Decisions

1. **Two addresses, one contract.** `fwc.wei.limo` is primary. The gw44 gateway is the backup and exists while the repository is held by its current owner; if the DAO moves the repository, that domain goes with the old owner.
2. **Mainnet only.** The DAO's contracts exist nowhere else. The gateway has one route, `/`, and no `/<chain>/` prefix.
3. **No Sepolia deployment.** There is no DAO there to read, so it would prove only the upload, which the fork proves too.
4. **Local development is a fork.** anvil forks mainnet with chain id 31337, so nothing signed for it replays on mainnet. `make parity` sends every action from the served page to the fork and reverts it.
5. **`/brand` is not on chain.** The brand stays in `branding/v1`, with a PDF the page links to.
6. **Collections are curated in source,** not read from the vault's contents. A new collection is a release, so a token dropped on the vault is never shown by default.
7. **Owner is the deployer until the DAO adopts it** (M07).
8. **Updates are chunks first, one call second.** The page served never moves until `setChunks`.
9. **If the page breaks, the DAO is still reachable** through the zfi pages. That is the recovery path for a bad release.
10. **Private until M06,** then public with a clean history. MIT, FWC DAO // fwc.wei.
11. **Planning is this file.**
12. **The wallet library is trusted as tested in its own project.** wc44 is vendored as published and not re-tested here beyond a browser wallet on the fork.
13. **Parity is judged by what members need,** not line by line against the zfi pages. What is found missing is added as it is asked for.
14. **History needs no upkeep.** The page carries events up to its release, reads what is newer when it loads, and offers Load older for what one read does not reach. Nobody runs anything between releases.

## Size

The page is stored gzipped in chunks of 24,000 bytes and the budget is three: `make dapp-nodev` refuses a build over 72,000 bytes and prints the figure. What keeps it there:

- one font file, `branding/v1/assets/jetbrains-mono-500-subset.woff2`: JetBrains Mono at a fixed Medium (500), 110 glyphs, 5,056 bytes. Any character outside it renders in the system monospace;
- the mark is a drawn path, and there are no raster images;
- the wallet library is the only dependency;
- `app/src/history.js` grows with every event it carries.

## Open questions

1. **Whether a subname resolves.** The public gateway serves whatever contract the name's "recipient" record in wei domains points at. Still to confirm: that a `next` subname can carry its own record, which makes `next.fwc.wei.limo` the staging address. If not, staging is a second name or the gw44 gateway pointed at the staging `App`.
2. **Whether voters can check an update.** `make upload-calldata` is the check, and it needs a checkout. The page could decode a `setChunks` proposal on its own `App` and compare the pointers with the staging `App`'s.
3. **Who holds `fwc.wei` after adoption.** The name decides what the primary address serves, the same as `App`'s owner does.
4. **What the DAO's proposal can carry.** A `setChunks` call with three pointers is small; to be confirmed on the fork with the DAO as `App`'s owner.
5. **Whether history leaves the page.** Past events are carried in the page and grow with use. If they come to crowd the three chunks, they move to their own on-chain data, or the page carries only the recent ones. Share purchases, sales and delegations from before `app/src/history.js` first read them (about 60) are not carried.
