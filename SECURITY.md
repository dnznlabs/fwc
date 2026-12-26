# Security

The FWC dapp is one HTML page stored on Ethereum and a contract, `App`, that serves it. It holds no funds and has no server. It builds transactions for a member's wallet to sign.

## Reporting

Use the repository's private report: Security, then "Report a vulnerability". Do not open a public issue or post in the Discord. Say what you did, what happened, and the address or transaction if there is one.

If the page itself is at fault, the DAO is still reachable through the zFi pages linked from About. Use those until a fix is uploaded.

## What was reviewed

Agents reviewed the page and `App.sol` on 2026-12-23, from four angles: what each transaction is built from, what untrusted data can make the page show, who can change the contract and whether the upload is what the tree builds, and how the page handles the wallet and stale state. What they found was fixed or is listed below. There has been no external audit.

## What the page relies on

- **The wallet** shows the final transaction. The page simulates every call first and says what it does, but the wallet's prompt is the last word.
- **The endpoint** it reads through, for balances, quotes, proposal state and the gas estimate. A dishonest one can show wrong figures. It cannot change where a transaction goes: every target is a constant in the page, and a proposal's call is matched to its id by hash.
- **The vendored wallet library**, `@dnzn/wc44`, as tested in its own project.
- **The DAO's contracts.** The page is a front end to them and adds no rule of its own.

## What it does not rely on

- Anything from the chain, an endpoint or a wallet reaches the page as escaped text. `test/escape.test.mjs` reads every interpolation for it.
- The page makes no request but JSON-RPC to its endpoints, the wallet, and the WalletConnect relay for a phone wallet.
- A proposal's words are only shown for a call that hashes to that proposal. A call the page cannot vouch for is marked as unknown.
- Nothing in the URL or the browser's storage chooses a transaction's target, amount or recipient.
- The wallet library's record of the wallet's chain. A browser wallet is asked its chain as the last thing before each send, and one on another chain is not asked to sign.

## Known limits

Not fixed, and accepted for mainnet (`docs/ROADMAP.md`, M05).

**The page**

- A proposal's description is not part of its id. Someone who posts the same call first, with other words, has their words shown as the title. The call shown is still the true one.
- A read is not tied to the block a transaction landed in. Behind a lagging endpoint, the sale that follows an approval can fail its simulation, and old figures can show for a moment after "Done".
- While a transaction is unresolved the page takes no other action. One replaced or cancelled in the wallet is waited on for ten minutes.
- One failed part of a combined read is drawn as zero or "no", not as unknown.
- An error from a wallet or an endpoint is shown in its own words.
- The page reads the newest 200 proposals and 500 messages. Past that, a newer proposal's call may not be found.
- Activity is read up to the newest block, so an event in a block that is later replaced can stay listed until reload.
- A swap's deadline is ten minutes by the device's clock.
- The page finds the DAO's tokens from the transfers that paid it: the ones `history.js` carries, and a search of the blocks since on each visit. Most public endpoints refuse that search. When none answers, the page names the blocks it could not search, and a token that arrived in them is claimed in a ragequit only when the member adds its address.
- A token sent to the DAO without a `Transfer` event to it is never found.

**The contract and the upload**

- `transferOwnership` moves ownership in one step to any non-zero address. The move to the DAO uses the two-step handover.
- `lock()` checks that every pointer is a chunk, not that the page they make loads. It is one-way, and the plan never calls it.
- `html()` costs more gas per chunk as chunks are added: about 4.7M at three, 12M at six. An endpoint with a low call limit would fail first.
- `make upload-calldata` reads chunk code at the newest block, not a finalised one.
- `make chain-check` compares the inflated page. Bytes after the gzip stream would pass it; `make upload-verify` compares the stored bytes.
