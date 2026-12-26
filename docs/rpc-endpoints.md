Read 2026-12-22T04:00:52Z by `tools/rpc-depth.mjs`.

Each span and each depth was attempted **3 times**; a bold figure is the one answered on *every* attempt, which is the only one a page may count on. A fraction means the endpoint is a pool whose backends disagree.

**Quiet gap before the first call of each endpoint: 5 s.** A burst figure taken straight after another run of this tool measures this tool, and the gap belongs to the address these calls come from rather than to this process -- a peer's run spends it too. If something else was talking to these endpoints inside that window, the burst column is confounded and should be re-read, not explained.

Logs were filtered on `0xE7Aa6cA3a9Ca3fe92a425dFeaD24900B9BF49853`.

| chain | endpoint | role | span, reliable / ever | refused past it | depth, blocks back | states about itself | block time | burst | CORS |
|:--|:--|:--|--:|:--|--:|:--|--:|:--|:--|
| 1 | `https://ethereum-rpc.publicnode.com` | doc | **1,000** / 10,000 | 10,000: -32602 Archive requests require a personal token. Get one at: https://www.allnodes.com/publicnode | none | -- | 12.12 s over 100 | 40/40 answered - one window, this chain is shorter than a span | * |
| 1 | `https://eth.drpc.org` | doc | **100** / 100 | 200: 35 ranges over 100 blocks are not supported on free plan | **5,000,000** | -- | 12.12 s over 100 | 40/40 answered | * |
| 1 | `https://1rpc.io/eth` | doc | none / 50 | 50: -32000 method not available | **50,000** (at an unreliable width) | -- | 12.12 s over 100 | 12/40 answered - -32000 log query range must not exceed 25 blocks - limit stated, no number | * |
| 1 | `https://rpc.mevblocker.io` | doc | **200** / 10,000 | 100: no answer in 20s | **1,000,000** | -- | no answer in 20s | 40/40 answered | * |

### https://ethereum-rpc.publicnode.com (chain 1)

| figure | reading | command |
|:--|:--|:--|
| chain id | 1 | `cast chain-id --rpc-url https://ethereum-rpc.publicnode.com` |
| head | 26,683,409 | `cast block-number --rpc-url https://ethereum-rpc.publicnode.com` |
| widest reliable span | 1,000 | `cast rpc eth_getLogs '{"fromBlock":"0x1972429","toBlock":"0x1972811","address":"0xE7Aa6cA3a9Ca3fe92a425dFeaD24900B9BF49853"}' --rpc-url https://ethereum-rpc.publicnode.com` |
| oldest block served | 26,682,409 | `cast rpc eth_getLogs '{"fromBlock":"0x1970101","toBlock":"0x19704e9","address":"0xE7Aa6cA3a9Ca3fe92a425dFeaD24900B9BF49853"}' --rpc-url https://ethereum-rpc.publicnode.com` |
| block time | 12.12 s | `cast block 26683409 --json --rpc-url https://ethereum-rpc.publicnode.com  # timestamp, and the same for block 26683309` |
| burst | 40/40 answered | `40 x eth_getLogs, 4 in flight, windows of 1000 between blocks 26682409 and 26683409` |
| CORS | * | `curl -s -D- -o/dev/null -H 'origin: https://fwc.wei.limo' -H 'content-type: application/json' --data '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}' https://ethereum-rpc.publicnode.com` |

### https://eth.drpc.org (chain 1)

| figure | reading | command |
|:--|:--|:--|
| chain id | 1 | `cast chain-id --rpc-url https://eth.drpc.org` |
| head | 26,683,411 | `cast block-number --rpc-url https://eth.drpc.org` |
| widest reliable span | 100 | `cast rpc eth_getLogs '{"fromBlock":"0x19727af","toBlock":"0x1972813","address":"0xE7Aa6cA3a9Ca3fe92a425dFeaD24900B9BF49853"}' --rpc-url https://eth.drpc.org` |
| oldest block served | 21,683,411 | `cast rpc eth_getLogs '{"fromBlock":"0x14adcd3","toBlock":"0x14add37","address":"0xE7Aa6cA3a9Ca3fe92a425dFeaD24900B9BF49853"}' --rpc-url https://eth.drpc.org` |
| block time | 12.12 s | `cast block 26683411 --json --rpc-url https://eth.drpc.org  # timestamp, and the same for block 26683311` |
| burst | 40/40 answered | `40 x eth_getLogs, 4 in flight, windows of 100 between blocks 21683411 and 26683411` |
| CORS | * | `curl -s -D- -o/dev/null -H 'origin: https://fwc.wei.limo' -H 'content-type: application/json' --data '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}' https://eth.drpc.org` |

### https://1rpc.io/eth (chain 1)

| figure | reading | command |
|:--|:--|:--|
| chain id | 1 | `cast chain-id --rpc-url https://1rpc.io/eth` |
| head | 26,683,412 | `cast block-number --rpc-url https://1rpc.io/eth` |
| widest reliable span | -- | `cast rpc eth_getLogs '{"fromBlock":"0x19727e2","toBlock":"0x1972814","address":"0xE7Aa6cA3a9Ca3fe92a425dFeaD24900B9BF49853"}' --rpc-url https://1rpc.io/eth` |
| oldest block served | 26,633,412 | `cast rpc eth_getLogs '{"fromBlock":"0x19664c4","toBlock":"0x19664f6","address":"0xE7Aa6cA3a9Ca3fe92a425dFeaD24900B9BF49853"}' --rpc-url https://1rpc.io/eth` |
| block time | 12.12 s | `cast block 26683412 --json --rpc-url https://1rpc.io/eth  # timestamp, and the same for block 26683312` |
| burst | 12/40 answered | `40 x eth_getLogs, 4 in flight, windows of 50 between blocks 26633412 and 26683412` |
| CORS | * | `curl -s -D- -o/dev/null -H 'origin: https://fwc.wei.limo' -H 'content-type: application/json' --data '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}' https://1rpc.io/eth` |

### https://rpc.mevblocker.io (chain 1)

| figure | reading | command |
|:--|:--|:--|
| chain id | 1 | `cast chain-id --rpc-url https://rpc.mevblocker.io` |
| head | 26,683,417 | `cast block-number --rpc-url https://rpc.mevblocker.io` |
| widest reliable span | 200 | `cast rpc eth_getLogs '{"fromBlock":"0x1972751","toBlock":"0x1972819","address":"0xE7Aa6cA3a9Ca3fe92a425dFeaD24900B9BF49853"}' --rpc-url https://rpc.mevblocker.io` |
| oldest block served | 25,683,417 | `cast rpc eth_getLogs '{"fromBlock":"0x187e5d9","toBlock":"0x187e6a1","address":"0xE7Aa6cA3a9Ca3fe92a425dFeaD24900B9BF49853"}' --rpc-url https://rpc.mevblocker.io` |
| block time | no answer in 20s | `cast block 26683417 --json --rpc-url https://rpc.mevblocker.io  # timestamp, and the same for block 26683317` |
| burst | 40/40 answered | `40 x eth_getLogs, 4 in flight, windows of 200 between blocks 25683417 and 26683417` |
| CORS | * | `curl -s -D- -o/dev/null -H 'origin: https://fwc.wei.limo' -H 'content-type: application/json' --data '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}' https://rpc.mevblocker.io` |
