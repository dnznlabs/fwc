Read 2026-12-28T03:07:50Z by `tools/rpc-depth.mjs`.

Each span and each depth was attempted **3 times**; a bold figure is the one answered on *every* attempt, which is the only one a page may count on. A fraction means the endpoint is a pool whose backends disagree.

**Quiet gap before the first call of each endpoint: 5 s.** A burst figure taken straight after another run of this tool measures this tool, and the gap belongs to the address these calls come from rather than to this process -- a peer's run spends it too. If something else was talking to these endpoints inside that window, the burst column is confounded and should be re-read, not explained.

Logs were filtered on `0xE7Aa6cA3a9Ca3fe92a425dFeaD24900B9BF49853`.

| chain | endpoint | role | span, reliable / ever | refused past it | depth, blocks back | states about itself | block time | burst | CORS |
|:--|:--|:--|--:|:--|--:|:--|--:|:--|:--|
| 1 | `https://ethereum-rpc.publicnode.com` | doc | **1,000** / 10,000 | 10,000: -32602 Archive requests require a personal token. Get one at: https://www.allnodes.com/publicnode | none | -- | 12.00 s over 100 | 40/40 answered - one window, this chain is shorter than a span | * |
| 1 | `https://eth.drpc.org` | doc | **100** / 100 | 200: 35 ranges over 100 blocks are not supported on free plan | **5,000,000** | -- | 12.00 s over 100 | 40/40 answered | * |
| 1 | `https://gateway.tenderly.co/public/mainnet` | doc | **1,000** / 1,000 | 10,000: -32602 invalid params | **5,000,000** | -- | 12.00 s over 100 | 14/40 answered - -32005 rate limit exceeded - limit stated, no number | * |
| 1 | `https://rpc.mevblocker.io` | doc | **10,000** / 10,000 | 200: no answer in 20s | **5,000,000** | -- | 12.00 s over 100 | 36/40 answered - no answer in 20s | * |

### https://ethereum-rpc.publicnode.com (chain 1)

| figure | reading | command |
|:--|:--|:--|
| chain id | 1 | `cast chain-id --rpc-url https://ethereum-rpc.publicnode.com` |
| head | 26,726,037 | `cast block-number --rpc-url https://ethereum-rpc.publicnode.com` |
| widest reliable span | 1,000 | `cast rpc eth_getLogs '{"fromBlock":"0x197caad","toBlock":"0x197ce95","address":"0xE7Aa6cA3a9Ca3fe92a425dFeaD24900B9BF49853"}' --rpc-url https://ethereum-rpc.publicnode.com` |
| oldest block served | 26,725,037 | `cast rpc eth_getLogs '{"fromBlock":"0x197a785","toBlock":"0x197ab6d","address":"0xE7Aa6cA3a9Ca3fe92a425dFeaD24900B9BF49853"}' --rpc-url https://ethereum-rpc.publicnode.com` |
| block time | 12.00 s | `cast block 26726037 --json --rpc-url https://ethereum-rpc.publicnode.com  # timestamp, and the same for block 26725937` |
| burst | 40/40 answered | `40 x eth_getLogs, 4 in flight, windows of 1000 between blocks 26725037 and 26726037` |
| CORS | * | `curl -s -D- -o/dev/null -H 'origin: https://fwc.wei.limo' -H 'content-type: application/json' --data '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}' https://ethereum-rpc.publicnode.com` |

### https://eth.drpc.org (chain 1)

| figure | reading | command |
|:--|:--|:--|
| chain id | 1 | `cast chain-id --rpc-url https://eth.drpc.org` |
| head | 26,726,039 | `cast block-number --rpc-url https://eth.drpc.org` |
| widest reliable span | 100 | `cast rpc eth_getLogs '{"fromBlock":"0x197ce33","toBlock":"0x197ce97","address":"0xE7Aa6cA3a9Ca3fe92a425dFeaD24900B9BF49853"}' --rpc-url https://eth.drpc.org` |
| oldest block served | 21,726,039 | `cast rpc eth_getLogs '{"fromBlock":"0x14b8357","toBlock":"0x14b83bb","address":"0xE7Aa6cA3a9Ca3fe92a425dFeaD24900B9BF49853"}' --rpc-url https://eth.drpc.org` |
| block time | 12.00 s | `cast block 26726039 --json --rpc-url https://eth.drpc.org  # timestamp, and the same for block 26725939` |
| burst | 40/40 answered | `40 x eth_getLogs, 4 in flight, windows of 100 between blocks 21726039 and 26726039` |
| CORS | * | `curl -s -D- -o/dev/null -H 'origin: https://fwc.wei.limo' -H 'content-type: application/json' --data '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}' https://eth.drpc.org` |

### https://gateway.tenderly.co/public/mainnet (chain 1)

| figure | reading | command |
|:--|:--|:--|
| chain id | 1 | `cast chain-id --rpc-url https://gateway.tenderly.co/public/mainnet` |
| head | 26,726,040 | `cast block-number --rpc-url https://gateway.tenderly.co/public/mainnet` |
| widest reliable span | 1,000 | `cast rpc eth_getLogs '{"fromBlock":"0x197cab0","toBlock":"0x197ce98","address":"0xE7Aa6cA3a9Ca3fe92a425dFeaD24900B9BF49853"}' --rpc-url https://gateway.tenderly.co/public/mainnet` |
| oldest block served | 21,726,040 | `cast rpc eth_getLogs '{"fromBlock":"0x14b8358","toBlock":"0x14b8740","address":"0xE7Aa6cA3a9Ca3fe92a425dFeaD24900B9BF49853"}' --rpc-url https://gateway.tenderly.co/public/mainnet` |
| block time | 12.00 s | `cast block 26726040 --json --rpc-url https://gateway.tenderly.co/public/mainnet  # timestamp, and the same for block 26725940` |
| burst | 14/40 answered | `40 x eth_getLogs, 4 in flight, windows of 1000 between blocks 21726040 and 26726040` |
| CORS | * | `curl -s -D- -o/dev/null -H 'origin: https://fwc.wei.limo' -H 'content-type: application/json' --data '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}' https://gateway.tenderly.co/public/mainnet` |

### https://rpc.mevblocker.io (chain 1)

| figure | reading | command |
|:--|:--|:--|
| chain id | 1 | `cast chain-id --rpc-url https://rpc.mevblocker.io` |
| head | 26,726,042 | `cast block-number --rpc-url https://rpc.mevblocker.io` |
| widest reliable span | 10,000 | `cast rpc eth_getLogs '{"fromBlock":"0x197a78a","toBlock":"0x197ce9a","address":"0xE7Aa6cA3a9Ca3fe92a425dFeaD24900B9BF49853"}' --rpc-url https://rpc.mevblocker.io` |
| oldest block served | 21,726,042 | `cast rpc eth_getLogs '{"fromBlock":"0x14b835a","toBlock":"0x14baa6a","address":"0xE7Aa6cA3a9Ca3fe92a425dFeaD24900B9BF49853"}' --rpc-url https://rpc.mevblocker.io` |
| block time | 12.00 s | `cast block 26726042 --json --rpc-url https://rpc.mevblocker.io  # timestamp, and the same for block 26725942` |
| burst | 36/40 answered | `40 x eth_getLogs, 4 in flight, windows of 10000 between blocks 21726042 and 26726042` |
| CORS | * | `curl -s -D- -o/dev/null -H 'origin: https://fwc.wei.limo' -H 'content-type: application/json' --data '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}' https://rpc.mevblocker.io` |
