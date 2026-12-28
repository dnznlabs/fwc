/* The one port the page reads and writes the chain through: FWC's addresses, the batched read that
   builds the page's state, and one function per action. It uses `Eth`, `Model` and `Dao`, and the wallet it
   is handed; it writes no DOM. Imported by test/chain.test.mjs. */
const Chain = (() => {
  const { ZERO } = Dao;
  const A = {
    dao: '0xE7Aa6cA3a9Ca3fe92a425dFeaD24900B9BF49853',
    shares: '0x883d646d0C8202Aa23F01d4aF45E4E73804c3a49',
    vault: '0xB3B3f4f1535305c5f40F9c0d6bCaf38032bF7F8e',
    sale: '0x824d11a46F32cd16cdF46380314343e9697e2491',
    keeper: '0x002d1618D1a198F581a709837f25a88c951D515C',
    pass: '0xb33d806a94B6770C9d309E0842a75f8E6edCd5A6',
    fees: '0x1C175b9F0e8C73eD3e677e1cBb1B5A2DD4373Bfe',
    mini: '0xA6cCB9C99830b8a6BE78f81FcCd4Ea816D06eb31',
    zamm: '0x000000000000040470635EB91b7CE4D132D616eD',
    helper: '0x00000000006631040967E58e3430e4B77921a2db',
    mc3: '0xcA11bde05977b3631167028862bE2a173976CA11',
    weins: '0x0000000000696760E15f265e828DB644A0c242EB',
    usd: '0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419',
  };
  /* The sale keeps its rate as a bytecode constant with no getter, and the pass price is the pass
     contract's remint cost; both are fixed for the life of those contracts. */
  const RATE = 1000000n, PASS_PRICE = 10n ** 18n, POOL_FEE = 30;
  /* Neither collection can list what an address holds. The page asks about the ids history names,
     and only when the vault's balance says there are more does `scan` ask id by id, up to these. */
  const PASS_SCAN = 640, MINI_SCAN = 513, SCAN_STEP = 160;
  /* No contract lists the tokens an address holds. The page finds them from the transfers that
     paid the DAO or the vault (`paid`, and the ones history.js carries) and asks each for its
     balance. These are the ones it knows by name; any other is shown by its address, never by the
     symbol it gives itself. The DAO's own share token is asked about too. */
  const TOKENS = [
    { sym: 'WETH', name: 'Wrapped Ether', address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', dec: 18 },
    { sym: 'USDC', name: 'USD Coin', address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', dec: 6 },
    { sym: 'USDT', name: 'Tether USD', address: '0xdAC17F958D2ee523a2206206994597C13D831ec7', dec: 6 },
    { sym: 'DAI', name: 'Dai', address: '0x6B175474E89094C44Da98b954EedeAC495271d0F', dec: 18 },
    { sym: 'wstETH', name: 'Wrapped stETH', address: '0x7f39C581F595B53c5cb19bD0b3f8dA6c935E2Ca0', dec: 18 },
    { sym: 'rETH', name: 'Rocket Pool ETH', address: '0xae78736Cd615f374D3085123A210448E74Fc6393', dec: 18 },
  ];
  const RPCS = ['https://ethereum-rpc.publicnode.com', 'https://eth.drpc.org', 'https://gateway.tenderly.co/public/mainnet', 'https://rpc.mevblocker.io'];

  const META = '(string,string,string,address,address,address,address)';
  const GOV = '(uint96,uint96,uint96,uint64,uint64,uint16,bool,uint256,uint256,address)';
  const MEMBER = '(address,uint256,uint256,uint16,uint256,address[],uint32[])';
  const PROP = '(uint256,address,uint8,uint48,uint64,uint64,uint256,uint96,uint96,uint96,(bool,address,uint256,bool,uint8,uint256,uint256),(address,uint8,uint256)[])';
  const FULL = `((address,${META},${GOV},(uint256,uint256,uint256,uint256),((address,uint256)[]),${MEMBER}[],${PROP}[],(uint256,string)[]),(address,uint256,uint256,address,uint40,uint256,uint256,uint256,uint256,uint16,uint16,uint256)[],(address,address,uint128,uint64,uint256,uint256,uint256,uint256))`;
  const KEEPER_VIEWS = [['canClaim', 'bool'], ['canRemint', 'bool'], ['pendingFees', 'uint256'], ['untilNextPass', 'uint256'], ['remainingClaims', 'uint256'], ['remainingRemints', 'uint256'], ['stopped', 'bool']];
  const POOL = ['uint112', 'uint112', 'uint32', 'uint256', 'uint256', 'uint256', 'uint256']; // reserves first, liquidity supply last
  const POOL_KEY = '(uint256,uint256,address,address,uint256)';

  /** Pass art is whatever the token returns. Only an inline SVG is ever handed to an <img>. */
  function tokenMeta(uri) {
    try {
      const j = JSON.parse(atob(String(uri).split(',')[1]));
      const trait = k => { const a = (Array.isArray(j.attributes) ? j.attributes : []).find(x => x && x.trait_type === k); return a ? String(a.value) : ''; };
      return { image: /^data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+$/.test(j.image) ? j.image : '', stone: trait('Stone'), cut: trait('Cut'), status: trait('Status') };
    } catch (e) { return { image: '', stone: '', cut: '', status: '' }; }
  }
  const passImage = uri => tokenMeta(uri).image;

  /* ---- mainnet ------------------------------------------------------------------------------- */
  function createRpcChain(o = {}) {
    const wallet = o.wallet, chainId = o.chainId || 1;
    /* Every read is asked of one provider, which the page hands over and which alone knows whether
       a wallet or an endpoint answers. With none given, the table is asked in order. */
    const ends = (o.rpcs || RPCS).map(u => Model.rpcProvider(u, o.fetcher));
    /* Starting from the last that answered: a public endpoint that is down or limited is the common
       failure, and the next one usually is not. */
    let good = 0;
    const reader = o.reader || Model.readThrough(() => ends.map((x, i) => ends[(good + i) % ends.length]), i => { good = (good + i) % ends.length; });
    const rpc = (method, params) => reader.request({ method, params });
    /** aggregate3 with every call allowed to fail: `[ok, data]` per call, in order. */
    async function batch(calls) {
      const hex = await rpc('eth_call', [{ to: A.mc3, data: Eth.enc('aggregate3((address,bool,bytes)[])', [calls.map(c => [c[0], true, c[1]])]) }, 'latest']);
      return Eth.dec(['(bool,bytes)[]'], hex)[0];
    }
    const held = x => x[0] && x[1].length === 66 && BigInt(x[1]) === BigInt(A.vault);
    const one = (r, types, dflt) => { try { return r[0] ? Eth.dec(types, r[1]) : dflt; } catch (e) { return dflt; } };

    async function read() {
      const calls = [
        [A.mc3, Eth.enc('getBlockNumber()')],
        [A.mc3, Eth.enc('getCurrentBlockTimestamp()')],
        [A.helper, Eth.enc('getDAOWithDAICO(address,uint256,uint256,uint256,uint256,address[],address[])', [A.dao, 0, 200, 0, 500, [ZERO], [ZERO]])],
        [A.dao, Eth.enc('config()')],
        [A.mc3, Eth.enc('getEthBalance(address)', [A.vault])],
        [A.mc3, Eth.enc('getEthBalance(address)', [A.dao])],
        [A.sale, Eth.enc('paused()')],
        [A.zamm, Eth.enc('pools(uint256)', [Dao.poolId(A.shares, POOL_FEE)])],
        [A.usd, Eth.enc('latestAnswer()')],
        ...KEEPER_VIEWS.map(([fn]) => [A.keeper, Eth.enc(fn + '()')]),
      ];
      const base = calls.length, k = (o.known && o.known()) || { pass: [], mini: [] };
      calls.push([A.pass, Eth.enc('balanceOf(address)', [A.vault])], [A.mini, Eth.enc('balanceOf(address)', [A.vault])]);
      for (const id of k.pass) calls.push([A.pass, Eth.enc('ownerOf(uint256)', [id])]);
      for (const id of k.mini) calls.push([A.mini, Eth.enc('ownerOf(uint256)', [id])]);
      /* Each token's balance in the DAO and in the vault, the DAO's own shares first. */
      const listed = [{ sym: '', name: 'Shares', address: A.shares, dec: 18 }].concat(TOKENS), tBase = calls.length;
      /* The tokens found and not listed: asked for their decimals too, and for nothing they say of themselves. */
      const tokens = listed.concat(((o.tokens && o.tokens()) || []).filter(a => !listed.some(t => t.address.toLowerCase() === a.toLowerCase())).map(a => ({ sym: '', name: 'Unlisted token', address: a, dec: -1 })));
      for (const t of tokens) calls.push([t.address, Eth.enc('balanceOf(address)', [A.dao])], [t.address, Eth.enc('balanceOf(address)', [A.vault])]);
      const dBaseT = calls.length;
      for (const t of tokens) calls.push([t.address, Eth.enc('decimals()')]);
      /* The DAO's own liquidity in the pool, against the whole of it. */
      const lpAt = calls.length;
      calls.push([A.zamm, Eth.enc('balanceOf(address,uint256)', [A.dao, Dao.poolId(A.shares, POOL_FEE)])]);
      const r = await batch(calls);
      if (!r[2][0]) throw new Error('the DAO could not be read');
      const [full] = Eth.dec([FULL], r[2][1]);
      const b = full[0], config = one(r[3], ['uint256'], [0n])[0];
      const keeper = { address: A.keeper };
      KEEPER_VIEWS.forEach(([fn, t], i) => { keeper[fn] = one(r[9 + i], [t], [t === 'bool' ? false : 0n])[0]; });
      const ids = k.pass.filter((id, i) => held(r[base + 2 + i]));
      const miniIds = k.mini.filter((id, i) => held(r[base + 2 + k.pass.length + i]));
      /* How many pieces the vault holds that the ids asked about did not account for. */
      const missing = Number(one(r[base], ['uint256'], [0n])[0]) - ids.length + Number(one(r[base + 1], ['uint256'], [0n])[0]) - miniIds.length;

      const members = b[5].filter(m => m[1] + m[2] > 0n);
      const second = await batch([
        ...ids.flatMap(id => [[A.pass, Eth.enc('getRemainingLockedEth(uint256)', [id])], [A.fees, Eth.enc('pending(uint256)', [id])], [A.fees, Eth.enc('claimed(uint256)', [id])], [A.pass, Eth.enc('tokenURI(uint256)', [id])]]),
        ...members.map(m => [A.weins, Eth.enc('reverseResolve(address)', [m[0]])]),
        ...miniIds.map(id => [A.mini, Eth.enc('tokenURI(uint256)', [id])]),
        ...members.map(m => [A.shares, Eth.enc('delegates(address)', [m[0]])]),
      ]);
      const dBase = ids.length * 4 + members.length + miniIds.length;
      const minis = miniIds.map((id, i) => Object.assign({ id }, tokenMeta(one(second[ids.length * 4 + members.length + i], ['string'], [''])[0])));
      const lots = ids.map((id, i) => ({
        id, locked: one(second[i * 4], ['uint256'], [0n])[0], pending: one(second[i * 4 + 1], ['uint256'], [0n])[0],
        claimed: one(second[i * 4 + 2], ['uint256'], [0n])[0], image: passImage(one(second[i * 4 + 3], ['string'], [''])[0]),
      }));
      /* A name is shown only when it is a plain one: anything else could be dressed as an address or a label. */
      const names = members.map((m, i) => one(second[ids.length * 4 + i], ['string'], [''])[0]).map(n => Model.plainName(n) ? n : '');
      const pool = one(r[7], ['uint112', 'uint112'], [0n, 0n]);
      const index = Dao.proposalIndex(b[7].map(m => ({ text: m[1] })), A.dao, config);
      return {
        block: Number(one(r[0], ['uint256'], [0n])[0]), time: Number(one(r[1], ['uint256'], [0n])[0]),
        ethUsd: one(r[8], ['int256'], [0n])[0],
        dao: { address: A.dao, name: b[1][0], symbol: b[1][1], shares: b[1][3], config },
        gov: { threshold: b[2][0], ttl: Number(b[2][3]), timelock: Number(b[2][4]), quorumBps: Number(b[2][5]), ragequittable: b[2][6] },
        supply: b[3][0], daoEth: one(r[5], ['uint256'], [0n])[0],
        events: [],
        members: members.map((m, i) => ({ account: m[0], shares: m[1], seat: Number(m[3]), votes: m[4], name: names[i], delegate: one(second[dBase + i], ['address'], [m[0]])[0] })),
        proposals: b[6].map(p => {
          const c = index.get(p[0].toString());
          return {
            id: p[0], proposer: p[1], state: Number(p[2]), createdAt: Number(p[4]), queuedAt: Number(p[5]), snapshotSupply: p[6],
            for: p[7], against: p[8], abstain: p[9], voters: p[11].map(v => ({ voter: v[0], support: Number(v[1]), weight: v[2] })),
            description: c ? c.description : '', call: c ? { op: c.op, to: c.to, value: c.value, data: c.data, nonce: c.nonce } : null,
          };
        }),
        messages: b[7].filter(m => !Dao.decodeProposal(m[1])).map(m => ({ index: Number(m[0]), text: m[1], from: (o.authors || {})[Number(m[0])] || '' })),
        sale: { address: A.sale, paused: one(r[6], ['bool'], [false])[0], rate: RATE, passPrice: PASS_PRICE },
        pool: { eth: pool[0], shares: pool[1], fee: POOL_FEE, lp: one(r[lpAt], ['uint256'], [0n])[0], lpSupply: one(r[7], POOL, [])[6] || 0n },
        vault: { address: A.vault, eth: one(r[4], ['uint256'], [0n])[0], lots, minis, missing },
        keeper,
        tokens: tokens.map((t, i) => Object.assign({}, t, { sym: i ? t.sym : b[1][1], dec: t.dec < 0 ? Math.min(Number(one(r[dBaseT + i], ['uint8'], [0n])[0]), 36) : t.dec, dao: one(r[tBase + i * 2], ['uint256'], [0n])[0], vault: one(r[tBase + i * 2 + 1], ['uint256'], [0n])[0] })),
      };
    }

    /** The tokens that paid the DAO or the vault in `from..to`, and how far back the search got:
        `{ tokens, partial }`, `partial` null for a whole one. */
    async function paid(from, to) {
      const r = await Model.logs(reader, Dao.paidFilter(A), from, to);
      return { tokens: Dao.paid(r.logs), partial: r.partial };
    }
    /** What the DAO holds of the token at `t`, for one the page does not list. */
    async function holds(t) {
      const r = await batch([[t, Eth.enc('balanceOf(address)', [A.dao])], [t, Eth.enc('decimals()')]]);
      return { address: Eth.checksum(t), sym: '', dao: one(r[0], ['uint256'], [0n])[0], dec: Math.min(Number(one(r[1], ['uint8'], [0n])[0]), 36) };
    }
    /** Every id the vault holds, asked one by one in a few batched calls: the slow way, for when
        history did not name them all. */
    async function scan() {
      const out = { pass: [], mini: [] };
      for (const [key, to, n] of [['pass', A.pass, PASS_SCAN], ['mini', A.mini, MINI_SCAN]]) {
        for (let a = 0; a < n; a += SCAN_STEP) {
          const m = Math.min(SCAN_STEP, n - a);
          const r = await batch(Array.from({ length: m }, (x, i) => [to, Eth.enc('ownerOf(uint256)', [a + i])]));
          r.forEach((x, i) => { if (held(x)) out[key].push(a + i); });
        }
      }
      return out;
    }
    /** What happened in `from..to`, as events, and how far back the read got: `{ events, partial,
        wall }`, where `partial` is null for a whole read. `budget` is the requests one filter may
        spend, 12 unless the visitor asked for more. */
    async function since(from, to, budget) {
      const got = [];
      let partial = null, wall = null;
      for (const f of Dao.logFilters(A, POOL_FEE)) {
        const r = await Model.logs(reader, f, from, to, { budget: budget || 12 });
        got.push(...r.logs);
        if (r.partial != null && (partial == null || r.partial > partial)) { partial = r.partial; wall = r.wall; }
      }
      const kept = got.filter(l => partial == null || Number(BigInt(l.blockNumber)) >= partial), times = {};
      for (const n of new Set(kept.filter(l => l.blockTimestamp == null).map(l => Number(BigInt(l.blockNumber))))) {
        const b = await rpc('eth_getBlockByNumber', ['0x' + n.toString(16), false]).catch(() => null);
        if (b) times[n] = Number(BigInt(b.timestamp));
      }
      return { events: Dao.events(kept, A, times, POOL_FEE), partial, wall };
    }

    /** `addr`'s balances, and for each proposal in `ids` the votes it may cast there: `weights[id]`,
        its votes at the block the proposal was opened in, which is all the DAO counts. An id whose
        read failed is left out, so the page does not refuse what it could not check. */
    async function account(addr, ids = []) {
      const snaps = ids.length ? await batch(ids.map(id => [A.dao, Eth.enc('snapshotBlock(uint256)', [id])])) : [];
      const at = snaps.map(x => one(x, ['uint256'], [null])[0]);
      const r = await batch([
        [A.mc3, Eth.enc('getEthBalance(address)', [addr])],
        [A.shares, Eth.enc('balanceOf(address)', [addr])],
        [A.shares, Eth.enc('getVotes(address)', [addr])],
        [A.shares, Eth.enc('allowance(address,address)', [addr, A.zamm])],
        [A.shares, Eth.enc('delegates(address)', [addr])],
        ...at.map(b => [A.shares, Eth.enc('getPastVotes(address,uint48)', [addr, b == null ? 0n : b])]),
      ]);
      const u = i => one(r[i], ['uint256'], [0n])[0], weights = {};
      ids.forEach((id, i) => { const w = at[i] == null ? null : one(r[5 + i], ['uint256'], [null])[0]; if (w != null) weights[id.toString()] = w; });
      return { eth: u(0), shares: u(1), votes: u(2), allowance: u(3), delegate: one(r[4], ['address'], [addr])[0], weights };
    }

    /* Every write is simulated from the visitor's own address first, so a call that would revert
       costs a message on the page and not a failed transaction. */
    async function send(to, data, value = 0n) {
      const from = wallet.acc();
      if (!from) throw new Error('Connect a wallet first.');
      if (await wallet.readChain() !== chainId) throw new Error(chainId === 1 ? 'Switch your wallet to Ethereum mainnet.' : 'Switch your wallet to chain ' + chainId + '.');
      const tx = { from, to, data, value: '0x' + value.toString(16) };
      await rpc('eth_call', [tx, 'latest']);
      /* The gas limit is the page's, half again over the estimate. A buy forwards through several
         contracts, each keeping a 64th back, and a node's bare estimate has run out inside them;
         not every wallet pads its own. With no estimate the wallet is left to choose. */
      try { tx.gas = '0x' + (BigInt(await rpc('eth_estimateGas', [tx])) * 3n / 2n).toString(16); } catch (e) {}
      return wallet.send(tx);
    }
    async function wait(hash) {
      for (let i = 0; i < 150; i++) {
        const r = await rpc('eth_getTransactionReceipt', [hash]).catch(() => null);
        if (r) { if (r.status !== '0x1') throw new Error('the transaction reverted'); return r; }
        await new Promise(res => setTimeout(res, 4000));
      }
      throw new Error('still unconfirmed after ten minutes');
    }
    const deadline = () => Math.floor(Date.now() / 1000) + 600;
    const key = [0, 0, ZERO, A.shares, POOL_FEE];
    const swap = (amount, min, buy) => Eth.enc(`swapExactIn(${POOL_KEY},uint256,uint256,bool,address,uint256)`, [key, amount, min, buy, wallet.acc(), deadline()]);

    return {
      read, account, wait, scan, since, holds, paid,
      acc: () => wallet.acc(),
      disconnect: () => wallet.disconnect(), menuRows: () => wallet.menuRows(), pick: id => wallet.usePick(id), pair: () => wallet.pair(),
      buy: ({ eth, route, minOut }) => route === 'mint' ? send(A.sale, Eth.enc('buy()'), eth) : send(A.zamm, swap(eth, minOut, true), eth),
      approveSell: amount => send(A.shares, Eth.enc('approve(address,uint256)', [A.zamm, amount])),
      sell: ({ shares, minOut }) => send(A.zamm, swap(shares, minOut, false)),
      ragequit: (shares, tokens) => send(A.dao, Eth.enc('ragequit(address[],uint256,uint256)', [tokens, shares, 0])),
      vote: (id, support) => send(A.dao, Eth.enc('castVote(uint256,uint8)', [id, support])),
      chat: text => send(A.dao, Eth.enc('chat(string)', [text])),
      /* The call is posted to chat and the proposal opened in one transaction, so a proposal can
         never exist without the text that explains it. */
      propose: async (c, description) => {
        const [config] = Eth.dec(['uint256'], await rpc('eth_call', [{ to: A.dao, data: Eth.enc('config()') }, 'latest']));
        const id = Dao.proposalId(A.dao, c, config);
        return send(A.dao, Eth.enc('multicall(bytes[])', [[Eth.enc('chat(string)', [Dao.encodeProposal(c, description)]), Eth.enc('openProposal(uint256)', [id])]]));
      },
      queue: id => send(A.dao, Eth.enc('queue(uint256)', [id])),
      execute: c => send(A.dao, Eth.enc('executeByVotes(uint8,address,uint256,bytes,bytes32)', [c.op, c.to, c.value, c.data, c.nonce])),
      claimFees: () => send(A.keeper, Eth.enc('claimFees()')),
      remint: () => send(A.keeper, Eth.enc('remint()')),
      delegate: to => send(A.shares, Eth.enc('delegate(address)', [to])),
      link: (kind, id) => 'https://etherscan.io/' + (kind === 'pass' ? 'nft/' + A.pass + '/' + id : kind === 'mini' ? 'nft/' + A.mini + '/' + id : kind + '/' + id),
    };
  }

  return { A, RPCS, TOKENS, RATE, PASS_PRICE, POOL_FEE, passImage, tokenMeta, createRpcChain };
})();
export default Chain;
