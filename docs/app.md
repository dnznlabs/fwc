# The page

What the dapp does and where, for a developer. It describes the tree as it is; what is still owed is in [the roadmap](ROADMAP.md).

## One document

The dapp is one HTML document with no dependencies. `app/build.mjs` builds it from `app/src/`:

| File | What it holds |
|:--|:--|
| `index.html` | The head, the order the other files are inlined in, and the page itself: routes, views and the one path every action takes. |
| `theme.css` | The whole look, with the brand's tokens and its one font file inline. |
| `layout.html` | The frame around the views: header, navigation, footer, status. |
| `eth.js` | Keccak-256 and the ABI codec. |
| `model.js` | General logic with no DOM: the escape, link and name checks, store keys, the log reader. The same in every dapp built this way. |
| `dao.js` | What the page decides about FWC with no DOM and no network: units, the proposal codec, the routes a buy can take, the vault's sums, error sentences, and logs as events. |
| `wallet.js` | The page's side of the wallet: the account, the chain, one send, and the wallet menu's rows. |
| `wc44/` | The wallet library, `@dnzn/wc44` 0.1.3 as published: `wc44.js` and `qr.js`. It finds the wallets in the browser (EIP-6963), reaches a wallet on a phone over the WalletConnect relay, and keeps the session across a reload. The build wraps each file as a plain script, `WC44` and `QR`. |
| `chain.js` | The one port to the chain: FWC's addresses, the batched read that builds the page's state, and one function per action. |
| `history.js` | The last 90 days of events and a few older facts, as data. See History. |

Each file is a plain script that defines one global (`Eth`, `Model`, `Dao`, `Wallet`, `Chain`, `Activity`), and a module for the tests, which import it. The scripts share one scope, so the build parses them together and stops on a name two of them declare.

## Pages

Routes are the URL's fragment. Content is 985px wide at most; below that width the navigation folds into a menu and two-column layouts stack.

| Route | Page |
|:--|:--|
| `#/` | Collections: what the vault holds, by collection, and recent activity. |
| `#/c/<collection>` and `#/c/<collection>/<id>` | One collection, with the keeper for S02; one piece. |
| `#/shares` | Buy, sell and ragequit; the visitor's position and delegate; the members. `#/coin` and `#/members` open it too. |
| `#/m/<address>` | One member. |
| `#/govern` | The discussion, and proposals: write one from a template, vote, queue, execute. `#/dao` opens it too. |
| `#/assets` | What the DAO owns. `#/vault` opens it too. |
| `#/activity` | Every event, with a filter by kind. |
| `#/about` | What FWC is, the ETH it holds, its contracts and contributors. |
| `#/settings` | Reached from the wallet menu. See Settings. |

The header holds the mark, the navigation, the theme button (light, dark, or the system's) and the wallet button with its menu. Under it a quiet line says which block the page is true of. The footer names the commit the page was built from and links to the Discord and the repository (icons) and the ERC. The About page links to the zFi pages as the other way to reach the same contracts. A page opens with a small label above its title; a section header carries a "view all" link or nothing.

## Reads

`Chain.createRpcChain().read()` builds the whole state of the page in two calls to Multicall3's `aggregate3`, each a single `eth_call`:

1. The block and its time, the DAO with its members, proposals and chat (one call to the DAO helper), the DAO's config, the vault's and the DAO's ETH, the sale's `paused`, the pool's reserves and the DAO's liquidity in it, the ETH price from Chainlink, the keeper's seven views, the vault's `balanceOf` in each collection, and `ownerOf` for each token id the page knows of (see What the vault holds).
2. For what the first call found: each held pass's refundable ETH, pending and claimed fees and `tokenURI`; each MiniChain token's `tokenURI`; each member's name and delegate.

A connected account adds one more batched call for its ETH, shares, votes, allowance and delegate, and one for what it may cast on each open proposal (see Who may vote).

The page reads again every 45 seconds unless a field has focus or a transaction is in flight, and when the visitor presses Refresh. Refresh reads in place: the page is not reloaded and nothing typed is lost.

### Where a read goes

Every read is asked of one transport, `pageRead` in `index.html`, handed to `chain.js` as `reader`. `Model.readOrder` decides the order and nothing else does:

| Setting | Order |
|:--|:--|
| Wallet first (the default) | The connected wallet, then an endpoint. |
| Endpoint first | An endpoint, then the connected wallet. |

- A connected wallet is asked only when it is on the page's chain. With no wallet connected, an endpoint answers under either setting.
- With no wallet connected and no public endpoint answering, a wallet in this browser is asked without being connected (`Wallet.idle`), as the last resort. That is what loads the page in a browser that blocks a contract's page from the network and gives it only a wallet, as Freedom does. Each wallet is asked its chain before every read and skipped when it is on another, and each ask has a time limit. It hands over no account, and it is not used while the visitor has set an endpoint of their own.
- The header, the navigation and what the last visit read are drawn before a wallet or the network is asked anything. If nothing answers, the page says why and offers Connect, where there is a browser wallet, and Try again. Connecting a browser wallet reads the chain again at once.
- "An endpoint" is the visitor's own if they set one, and then the public endpoints are never asked. Otherwise it is the four in `Chain.RPCS`, which `test/chain.test.mjs` names, starting from the one that answered last.
- A source that fails or takes over 12 seconds passes the read to the next (`Model.readThrough`). A contract's revert is an answer and is not asked of another source.
- The visitor's own endpoint must be https, or http on their own machine, and carry no login (`Model.endpoint`). It is asked which chain it is before it is saved. If it does not answer when the page starts, that visit reads the public endpoints and says so.

### The status line

Under the header's rule, right-aligned and quiet, the page says "as of block N" with a refresh button beside it. Hovering it names what answered the last read ("your wallet" or the endpoint's host); Settings says the same in full. The chain is not named: the page is built for one. Settings is reached from the wallet menu.

### Settings

`#/settings` holds the read order, the visitor's own endpoint, what answered the last read, how far the page's history reaches, and the public endpoints with which one is asked first.

### ETH held

"ETH held" on the About page is the vault's ETH plus the treasury's, and the figure per million shares follows from it. ETH that an S02 pass could refund and fees not yet claimed are not held: they are listed with the S02 collection and counted nowhere else. Pieces are not priced. The DAO's liquidity in the pool is not counted either.

### What the DAO owns

The Assets page (`#/assets`; `#/vault` still opens it) lists what the DAO owns by kind: funds, collections, contracts. Funds are by token, in the treasury (the DAO contract itself) and in the vault. No contract lists the tokens an address holds, so `read()` asks `balanceOf` for the DAO's share token and for each entry of `Chain.TOKENS`, and the page shows the ones with a balance. A token the DAO comes to hold is a line in that table. Under it is the DAO's liquidity in FWC's pool, as the ETH and shares it would come back as (`Dao.poolStake`): it takes a proposal to withdraw, so it is in no total.

### What the vault holds

Neither collection can list what an address holds, so the page works from ids:

1. The ids come from history: every piece the vault ever received, from `history.js` and from the events read since (`Dao.known`). `read()` asks `ownerOf` for those ids only: ten today.
2. The same call reads the vault's `balanceOf` in each collection. `vault.missing` is how many pieces the known ids did not account for. It is 0 unless a piece arrived that history has not seen.
3. When it is above 0 after the newer events have been read, the page scans once per load in the background: `Chain.scan()` asks `ownerOf` for S02 ids 0 to 639 and MiniChain ids 0 to 512, 160 to a call. What it finds is kept in the browser under a key that names the chain and the build, and used from then on. Refresh allows one more scan.

The scan's upper ids are literals in `chain.js`. A piece with a higher id is counted in `missing` but not shown until `history.js` is written again.

## Sends

Every action goes through `send` in `chain.js`: it refuses without an account, refuses a wallet on another chain, simulates the call from the visitor's address with `eth_call`, sets a gas limit half again over the node's estimate, and only then asks the wallet to sign. The margin is there because a purchase forwards through several contracts and runs out on a bare estimate. A call that would revert costs a sentence on the page and not a failed transaction. `Dao.errText` turns a wallet refusal, a known contract error or anything else into that sentence.

Outside `pageRead`, this page's own code asks the wallet to send a transaction and, as the last thing before it, which chain it is on, and nothing else; its accounts are the library's to ask. A browser wallet that answers another chain is not asked to sign. `test/page.test.mjs` holds that. A phone wallet is never asked for a read.

## The wallet

The wallet menu lists each wallet in the browser and, where the build has a Reown project ID and the browser has the cryptography the relay needs, "phone wallet". Choosing that draws a QR code in the menu, with links that open the wallet apps when the page is itself on a phone, and a cancel. The relay is contacted only then, or when a session or pairing was stored from before. A session survives a reload, and the page asks for it again whenever it comes back into view. A browser wallet on another chain is asked back to the page's chain by the library, and a send is refused until it is there. The Reown project ID is a build value (`WC_PROJECT_ID`, from `WC44_REOWN_PROJECT_ID` in the environment or `.envrc.local`); a build with none says `none`, offers browser wallets only, and is refused for any chain but the dev one.

## Proposals

The DAO stores a proposal's id, not its call. The author posts the call as JSON in the DAO's chat between two markers, and the page proves a chat message belongs to a proposal by computing the id from it: `keccak256(abi.encode(dao, op, to, value, keccak256(data), nonce, config))`. Nothing from chat is shown as a proposal's text unless it hashes to that proposal. `test/dao.test.mjs` checks the hash against three ids taken from mainnet.

`Dao.explain` says in words what a call does, from a table of the functions FWC's contracts expose, and follows a call wrapped in another up to three levels. A line is marked unknown, and drawn so, when the page cannot vouch for it:

- a function outside the table;
- a function in the table called on a contract that is not the FWC contract it belongs to;
- any delegatecall;
- a call wrapped deeper than three levels.

The target, the value and the calldata are printed under the lines as they were submitted. A proposal whose call was not posted in the chat can still be voted on, and the page says it cannot show what it would do.

A chat message that is not a well-formed call is skipped. A member's name is shown only when it is a plain name (`Model.plainName`), and the page's own labels for FWC's contracts come before any name.

## Amounts

A typed amount is digits with at most one point. A comma is refused, not dropped: where it is the decimal mark, `0,5` would be read as 5. A buy takes whichever of the sale and the pool gives more shares ("Most shares", the default), or the sale alone ("Fund the vault"): only the sale's ETH reaches the vault, and the quote says where the ETH goes. While the sale is paused, "Fund the vault" is refused and never falls back to the pool. A buy through the pool fails below 3% under its quote, and never below what the sale would mint for the same ETH. A sale into the pool fails below 3% under its quote. Ragequit claims ETH and every token the page has found that the DAO holds, in the ascending address order the DAO requires, and shows what the typed shares pay of each before it is sent, each token with a box: an unticked one is left out of the call and stays with the DAO. A token the page has not found is claimed when its address is typed into "Another token"; otherwise the DAO keeps the member's cut of it.

No contract lists what an address holds, so tokens are found from logs: every `Transfer` to the DAO or the vault, from any contract (`Dao.paidFilter`). `history.js` carries the tokens found up to its block, the page searches the blocks since on each visit, and what it finds is kept in `localStorage`. Each found token is asked for its balance and its decimals. `Chain.TOKENS` only names the common ones; any other is shown by its address, never by the symbol it gives itself. Most public endpoints refuse a log filter that names no contract; a connected wallet's endpoint usually answers it. When none does, Funds and the Ragequit tab name the blocks that were not searched. A ragequit that would pay nothing is refused.

A ragequit is confirmed before it is sent. `Dao.quitFacts` is the three statements: what is burned, what is paid, and what is not, with what selling would pay instead and the figures as last read. While the boxes are shut the page says why: ragequit is off, the treasury is empty, or no amount that pays is entered. Each box opens the next, the last opens the button, and the button is held for three seconds, by pointer or by Enter or Space; letting go cancels it. A change to the amount, the tokens, the tab or the account clears the boxes.

## What may reach the page

Everything read from the chain is text until `Model.esc` has seen it, and `test/escape.test.mjs` reads every interpolation in the page for that. A token's image is shown only when it is an inline base64 SVG; any other value is dropped (`Chain.tokenMeta`). The page loads nothing from another origin: the font, the mark and every image are in the document.

## History

Activity is the last 90 days, by the chain's clock. `history.js` is the events of the 90 days before the block it names (`Activity.block`, at time `Activity.t`), oldest first, as data. After the list it keeps three things from the DAO's whole life, because the page needs them whole: every piece the vault received (`acquired`), the sender of each chat message (`authors`) and every token that paid the DAO or the vault (`tokens`). A member's page lists their last 90 days too; its count of votes cast comes from the proposals, so it is whole.

`tools/history.mjs` is the only thing that writes it, from `eth_getLogs` with the five filters of `Dao.logFilters`: the DAO's and the keeper's events; every `Transfer` of either collection into the vault; the sale's purchases and the share token's changes of delegate; swaps in FWC's pool; and shares burned. `Dao.events` turns logs into events and `test/dao.test.mjs` holds it to recorded logs: mainnet's for the first two filters, and for shares the receipts of six sends on a fork of mainnet (`test/fixtures/dao/shares.json`). `make history` adds what is newer than the file, up to the finalized block, and builds the dev page again if one was built before; `make history-check` reads everything again, up to the file's own block, and fails unless it would write the same file. The tool keeps each answered window of finalized blocks in `tmp/history-cache/`, so a read that was throttled or stopped resumes; `--no-cache` asks again. Both need an endpoint that keeps old logs.

The page reads what is newer itself, after it has drawn: `Chain.since()` asks the same five filters from `Activity.block + 1` to the block just read, through `Model.logs`, with at most 12 requests a filter. The same `Dao.events` decodes them. Once a read is whole, the next asks only for blocks after it.

A read that stops short is kept as far as it got, and Settings says where and why. The Activity page then says how far back it has read and offers **Load older**, which walks further down with 40 requests a filter for each press until it meets `history.js`; the stretch between is then whole and stays so for the visit. New blocks above are added as they come. Until the stretch is whole, proposals opened since `history.js` still appear in Activity, taken from the DAO's state, and chat messages newer than it show no sender.

**The public endpoints serve this read badly.** `docs/rpc-endpoints.md` is the measurement, written by `tools/rpc-depth.mjs`, with the command behind each figure:

| Endpoint | Blocks a request, on every attempt | How far back |
|:--|--:|:--|
| `ethereum-rpc.publicnode.com` | 1,000 | About the last 1,000 blocks; older is refused as an archive request. |
| `eth.drpc.org` | 100 | 5,000,000 blocks. |
| `gateway.tenderly.co/public/mainnet` | 1,000 | 5,000,000 blocks; it refused 26 of 40 in a burst. |
| `rpc.mevblocker.io` | 10,000 (200 on another day) | 5,000,000 blocks, with some requests unanswered in 20 seconds. |

With 12 requests a filter, none of them covers more than a few hours reliably. A wallet's endpoint, or the visitor's own, usually serves 10,000 blocks a request, which is about 16 days in 12 requests. Nothing needs running between releases: `make history` is run when the page is released for another reason, which resets the gap, and until then a visitor sees the newest stretch at once and loads older on request.

A refusal that names a width narrows the next request to it (`Model.rangeCap`); one that names none halves it.

### Share events

A purchase is the sale's own event or a swap of ETH for shares in FWC's pool; a sale is the swap the other way; a burn is a `Transfer` of shares to the zero address, which is what a ragequit does; a delegation is `DelegateChanged`, except the one the token sets by itself when an account first receives shares.


## Who may vote

The DAO counts the votes an account had in the block a proposal was opened in, not the ones it has now. For a connected account, `Chain.account` reads `snapshotBlock(id)` and then `getPastVotes(account, block)` for each proposal open to votes. Where the answer is zero the three vote buttons are disabled, with a line saying the account had no votes when the proposal opened. A read that failed disables nothing.

## When the chain does not answer

A read that fails leaves the page as it was: the last visit's figures if the device has them, and otherwise a line saying why, with Settings still open so another endpoint can be set. The page asks again every 45 seconds.

No refused read is hidden. The status line says "refresh failed" when the last refresh did, and "N reads refused" when a source refused a read since the last refresh began, another having answered it. Either links to Settings, which lists the reads refused on this visit: the time, the source, the method and what it said.

## Stored in the browser

`localStorage` is reached only through the `store` helper, with keys from `Model.storeKey`. Every key starts `fwc:`.

| Key | What |
|:--|:--|
| `fwc:theme` | The chosen theme. |
| `fwc:read-order` | The read order: `wallet` or `endpoint`. |
| `fwc:endpoint.<chain>` | The visitor's own endpoint. |
| `fwc:wallet.<chain>` | The wallet library's record: the session, or a pairing still on offer. |
| `fwc:pieces.<chain>.<build>` | The token ids a scan found the vault holding. A new build starts without it. |
| `fwc:activity.<chain>.<build>` | The events read since `history.js` and the blocks the event and token searches reached, so a visit reads only what is newer. Kept once half an hour and 150 blocks old. A new build starts without it. |
| `fwc:tokens.<chain>` | The tokens found paying the DAO or the vault. Kept across builds. |
| `fwc:last-read.<chain>.<build>` | The last read of the chain. The next visit draws it at once, marked "from your last visit", and the read that follows replaces it. Nothing is sent until that read lands. A new build starts without it. |

A value about a chain is keyed by chain id; a preference is not. `test/page.test.mjs` holds the list.

## Size

The page is stored gzipped in chunks of 24,000 bytes. The budget is three chunks: `make dapp-nodev` refuses a build over 72,000 bytes. The build prints the figure: 69,063 bytes on 2026-12-26, of which the wallet library is about 12,000 and the font about 5,000 and `history.js` about 2,000.

## The dev build

`make dapp` keeps the blocks fenced with `/*DEV*/`; the page that is uploaded has none. They add two query parameters: `?rpc=<url>` reads that endpoint only, and `&from=<address>` sends from it, for a local chain whose accounts are unlocked.
