# FWC

The dapp for FWC, a collector DAO whose members buy NFTs by vote and hold them in one vault. It shows what the vault holds, buys and sells shares, and writes, votes on, queues and executes proposals.

It is one HTML document stored on Ethereum mainnet and served straight from the chain:

| Where | What |
|:--|:--|
| [`fwc.wei.limo`](https://fwc.wei.limo) | primary: the `fwc.wei` name, through the public gateway |
| [`fwc.dnzn.dev`](https://fwc.dnzn.dev) | backup: a [gw44](https://github.com/dnznlabs/gw44) gateway that reads the same contract in the visitor's browser |
| [`0x8AD7…214e`](https://etherscan.io/address/0x8AD7A1047D861d56b2942aFaF30E714361a2214e) | `App`, the contract that holds the page (ERC-8244 `html()`, ERC-5219 `request()`) |

There is no server. The page talks to public RPC endpoints or your own, to your wallet, and to nothing else but the WalletConnect relay when you use a phone wallet.

## Run it

You need [devbox](https://www.jetify.com/devbox), [direnv](https://direnv.net) and a mainnet RPC endpoint. [docs/development.md](docs/development.md) has the first run.

```sh
make serve    # a local fork of mainnet, and the page on http://localhost:3000
make test     # the contract and page tests
make check    # the contract gates: build, tests, gas, format, coverage, slither
```

## Check what is served

`make chain-check CHAIN_ID=1 RPC=<endpoint>`, run at the commit the page's footer names, says whether the chain serves the page this source builds. It needs the Reown project ID the page was built with, which is in the page's source.

## Read more

| Document | What |
|:--|:--|
| [docs/app.md](docs/app.md) | What the page does and how |
| [docs/development.md](docs/development.md) | Setting up, the local chain, a release |
| [docs/ROADMAP.md](docs/ROADMAP.md) | What is left, and the decisions made |
| [RUNBOOK.md](RUNBOOK.md) | What is live, and how each part is changed |
| [SECURITY.md](SECURITY.md) | Reporting a problem, and the known limits |
| [branding/v1](branding/v1) | The brand; the guide on one page is [`brand.pdf`](branding/v1/brand.pdf) |

## Licence

MIT, FWC DAO // fwc.wei. See [LICENSE](LICENSE). The typeface is JetBrains Mono, under the [SIL Open Font License](branding/v1/assets/OFL.txt). The vendored wallet library keeps [its own MIT licence](app/src/wc44/LICENSE).
