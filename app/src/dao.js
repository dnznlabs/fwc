/* Everything the page decides about FWC that needs no DOM and no network: units, the proposal
   codec, the routes a buy can take, and what the vault's figures add up to. It uses `Eth` and
   nothing else, so it is inlined after eth.js. model.js is the general half, the same in every
   dapp; this is the half that knows what a DAO is. Imported by test/dao.test.mjs, which fails on
   a function here that it does not name. */
const Dao = (() => {
  const ZERO = '0x0000000000000000000000000000000000000000';
  const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
  const E18 = 10n ** 18n;
  /* The order is the contract's own enum; the helper returns the index. */
  const STATES = ['Unopened', 'Active', 'Queued', 'Succeeded', 'Defeated', 'Expired', 'Executed'];
  const SUPPORT = { against: 0, for: 1, abstain: 2 };

  /* ---- units ---------------------------------------------------------------------------------- */
  /** A typed decimal as base units, or null when it is not a plain positive number. A comma is
      refused and never dropped: where it is the decimal mark, `0,5` would be read as 5. */
  function parseUnits(s, dec = 18) {
    const t = String(s == null ? '' : s).trim();
    if (!/^\d*\.?\d*$/.test(t) || t === '' || t === '.') return null;
    const [w, f = ''] = t.split('.');
    if (f.length > dec) return null;
    return BigInt(w || '0') * 10n ** BigInt(dec) + BigInt(f.padEnd(dec, '0') || '0');
  }
  /** Base units as a decimal string, truncated (never rounded up) to `dp` places. */
  function fmtUnits(v, dec = 18, dp = 4) {
    v = BigInt(v);
    const neg = v < 0n; if (neg) v = -v;
    const base = 10n ** BigInt(dec), w = v / base;
    let f = (v % base).toString().padStart(dec, '0').slice(0, dp).replace(/0+$/, '');
    return (neg ? '-' : '') + w.toLocaleString('en-US') + (f ? '.' + f : '');
  }
  const fmtEth = (wei, dp = 4) => fmtUnits(wei, 18, dp);
  /** Shares for a label, always to two places so a column of them lines up: 1.25M, 346.19K,
      920.00. Rounded to the nearest hundredth. Exact figures go through fmtUnits. */
  function fmtShares(wei) {
    const v = BigInt(wei), h = den => (v * 100n + den / 2n) / den;
    const two = x => (x / 100n).toLocaleString('en-US') + '.' + String(x % 100n).padStart(2, '0');
    const k = h(10n ** 21n);
    if (k >= 100000n) return two(h(10n ** 24n)) + 'M';
    if (k >= 100n) return two(k) + 'K';
    return two(h(10n ** 18n));
  }
  const trim = (n, dp) => { const p = 10 ** dp; return String(Math.floor(n * p + 1e-9) / p); };
  /** Basis points of `part` in `whole` as a percentage string with one decimal. */
  function pct(part, whole, dp = 1) {
    if (BigInt(whole) === 0n) return '0';
    return (Number(BigInt(part) * 100000n / BigInt(whole)) / 1000).toFixed(dp);
  }
  /** ETH wei at an 8-decimal USD price, as whole dollars with separators. */
  function fmtUsd(wei, usd8) {
    if (!usd8) return '';
    const cents = BigInt(wei) * BigInt(usd8) / 10n ** 24n;
    const d = Number(cents) / 100;
    return '$' + (d >= 100 ? Math.round(d).toLocaleString('en-US') : d.toFixed(d < 0.01 ? 6 : 2));
  }
  const short = a => a ? a.slice(0, 6) + '…' + a.slice(-4) : '';
  const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
  const word = n => WORDS[n] || String(n);
  function ago(sec) {
    sec = Math.max(0, Number(sec));
    if (sec < 90) return 'just now';
    if (sec < 5400) return Math.round(sec / 60) + ' minutes ago';
    if (sec < 129600) return Math.round(sec / 3600) + ' hours ago';
    return Math.round(sec / 86400) + ' days ago';
  }
  function span(sec) {
    sec = Number(sec);
    if (sec % 86400 === 0 && sec >= 86400) return sec / 86400 + (sec === 86400 ? ' day' : ' days');
    if (sec >= 3600) return trim(sec / 3600, 1) + ' hours';
    return Math.round(sec / 60) + ' minutes';
  }

  /* ---- proposals ------------------------------------------------------------------------------
     A proposal's call is not stored by the DAO, only its hash. The author posts the call as JSON in
     the DAO's chat between two delimiters, and a reader proves a chat message belongs to a proposal
     by recomputing the id from it. Nothing from chat is shown as a proposal's text unless it hashes
     to that proposal. */
  function decodeProposal(text) {
    const m = String(text).match(/<<<PROPOSAL_DATA\n([\s\S]*?)\nPROPOSAL_DATA>>>/);
    if (!m) return null;
    try {
      const d = JSON.parse(m[1]);
      const str = v => typeof v === 'string';
      if (!d || d.type !== 'PROPOSAL' || !str(d.nonce) || !/^0x[0-9a-fA-F]{64}$/.test(d.nonce)) return null;
      if (!str(d.to) || !str(d.data) || !/^0x[0-9a-fA-F]{40}$/.test(d.to) || !/^0x([0-9a-fA-F]{2})*$/.test(d.data)) return null;
      if (!(str(d.value) || Number.isSafeInteger(d.value)) || !/^\d+$/.test(String(d.value)) || (d.op !== 0 && d.op !== 1)) return null;
      const value = BigInt(d.value);
      if (value >= 1n << 256n) return null;
      return { op: d.op, to: d.to, value, data: d.data, nonce: d.nonce, description: String(d.description || '') };
    } catch (e) { return null; }
  }
  function encodeProposal(c, description) {
    const safe = String(description).replace(/<<<PROPOSAL_DATA/g, '< <<PROPOSAL_DATA').replace(/PROPOSAL_DATA>>>/g, 'PROPOSAL_DATA>> >');
    const body = { type: 'PROPOSAL', op: c.op, to: c.to, value: c.value.toString(), data: c.data, nonce: c.nonce, description: safe };
    return '<<<PROPOSAL_DATA\n' + JSON.stringify(body, null, 2) + '\nPROPOSAL_DATA>>>';
  }
  /** keccak256(abi.encode(dao, op, to, value, keccak256(data), nonce, config)), as the DAO does. */
  function proposalId(dao, c, config) {
    const dataHash = Eth.keccak(Eth.hexBytes(c.data));
    const enc = Eth.pad(BigInt(dao)) + Eth.pad(c.op) + Eth.pad(BigInt(c.to)) + Eth.pad(c.value) + dataHash + c.nonce.slice(2).toLowerCase() + Eth.pad(config);
    return BigInt('0x' + Eth.keccak(Eth.hexBytes(enc)));
  }
  /** id → the call and description that hash to it, tried under every config up to the current one
      because a config bump changes the id of everything proposed before it. The count of configs
      comes from an endpoint, so it is bounded here: each one is a hash for every message. */
  const MAX_CONFIGS = 64;
  function proposalIndex(messages, dao, config) {
    const map = new Map(), top = Math.min(Number(config), MAX_CONFIGS);
    for (const m of messages) {
      const c = decodeProposal(m.text);
      if (!c) continue;
      /* One message this cannot hash is one proposal without its call, never a page that cannot start. */
      try {
        for (let k = top; k >= 0; k--) {
          const id = proposalId(dao, c, k).toString();
          if (!map.has(id)) map.set(id, c);
        }
      } catch (e) { /* not a call */ }
    }
    return map;
  }
  /** A description without the machine-readable tags other front ends append to it. */
  const plain = d => String(d || '').replace(/<<<[\s\S]*?>>>/g, '').replace(/\s*--- Additional Notes ---\s*/g, '\n\n').trim();
  function tally(p) {
    const cast = p.for + p.against + p.abstain;
    return { cast, turnout: pct(cast, p.snapshotSupply), share: v => p.snapshotSupply > 0n ? Number(v * 10000n / p.snapshotSupply) / 100 : 0 };
  }
  /** What a visitor may do with a proposal, as one word, so the page and the tests agree. */
  function nextStep(p, gov) {
    const s = STATES[p.state];
    if (s === 'Active') return 'vote';
    if (s === 'Succeeded') return p.queuedAt === 0 && gov.timelock > 0 ? 'queue' : 'execute';
    if (s === 'Queued') return 'wait';
    return 'none';
  }
  const bucket = p => { const s = STATES[p.state]; return s === 'Active' ? 'open' : (s === 'Succeeded' || s === 'Queued') ? 'ready' : 'closed'; };

  /* ---- reading and building calls ------------------------------------------------------------
     A proposal is one call. `explain` says in words what a call does, from a short table of the
     functions FWC's own contracts expose, and follows a call wrapped in another (the vault's
     `execute`, the DAO's `setPermit`) one level at a time. A function not in the table is named as
     unknown, never guessed. `n` turns an address into a label. */
  const ids = a => a.map(x => '#' + x).join(', ');
  /* An allowance is in the token's own units, and only ETH and the share token are known here. */
  const allowed = (a, n, A) => same(a[1], ZERO) ? fmtEth(a[2]) + ' Ξ' : same(a[1], A.shares) ? fmtShares(a[2]) + ' shares' : a[2].toLocaleString('en-US') + ' base units of ' + n(a[1]);
  const moved = (a, n) => 'Transfer token #' + a[2] + ' from ' + n(a[0]) + ' to ' + n(a[1]);
  /* signature, the contracts it means this on (keys of the address table), the sentence, and the
     call it wraps if it wraps one. A selector says nothing about what another contract does with it. */
  const CALLS = [
    ['setProposalThreshold(uint96)', ['dao'], a => 'Set the proposal threshold to ' + fmtShares(a[0]) + ' shares'],
    ['setQuorumBps(uint16)', ['dao'], a => 'Set quorum to ' + Number(a[0]) / 100 + '%'],
    ['setAllowance(address,address,uint256)', ['dao'], (a, n, A) => 'Allow ' + n(a[0]) + ' to draw up to ' + allowed(a, n, A)],
    ['setPermit(uint8,address,uint256,bytes,bytes32,address,uint256)', ['dao'], (a, n) => 'Grant ' + n(a[5]) + ' ' + a[6].toLocaleString('en-US') + (a[6] === 1n ? ' use' : ' uses') + ' of this call', a => ({ op: Number(a[0]), to: a[1], value: a[2], data: a[3] })],
    ['execute(address,uint256,bytes)', ['vault'], () => 'Make this call', a => ({ op: 0, to: a[0], value: a[1], data: a[2] })],
    ['sweep()', ['vault'], () => 'Sweep all its ETH to the DAO'],
    ['burnToDAO(uint256)', ['vault'], a => 'Redeem pass #' + a[0] + ' and send the refund to the DAO'],
    ['claim(uint256[])', ['fees'], a => 'Claim fees for ' + (a[0].length === 1 ? 'pass ' : 'passes ') + ids(a[0])],
    ['remint()', ['pass', 'keeper'], () => 'Remint a pass'],
    ['transferFrom(address,address,uint256)', ['pass', 'mini'], moved],
    ['safeTransferFrom(address,address,uint256)', ['pass', 'mini'], moved],
  ];
  /** What a call does, in lines. `n` labels an address and `A` is the address table. A line marked
      `unknown` is one the page cannot vouch for: a function it does not know, a known name on a
      contract that is not FWC's, any delegatecall, and a call wrapped deeper than it follows. */
  function explain(c, n, A, depth = 0) {
    const pay = c.value > 0n ? fmtEth(c.value) + ' Ξ' : '', sent = pay ? ', sending ' + pay : '';
    if (c.op !== 0) return [{ depth, text: 'Delegatecall: run the code of ' + n(c.to) + ' as the caller' + (c.data && c.data !== '0x' ? ', function ' + c.data.slice(0, 10) : '') + sent, unknown: true }];
    if (!c.data || c.data === '0x') return [{ depth, text: pay ? 'Send ' + pay + ' to ' + n(c.to) : 'Call ' + n(c.to) + ' with no data' }];
    /* An ERC-20 transfer is read as one only on a token the page lists (`A.tokens`) or on the
       DAO's shares: a selector says nothing about what another contract does with it. */
    let tr = null;
    try { tr = Eth.decCall('transfer(address,uint256)', c.data); } catch (e) { tr = null; }
    if (tr) {
      const t = same(c.to, A.shares) ? { sym: 'shares', dec: 18 } : (A.tokens || []).find(x => same(x.address, c.to));
      return [t ? { depth, text: 'Send ' + fmtUnits(tr[1], t.dec, t.dec) + ' ' + t.sym + ' to ' + n(tr[0]) + sent }
        : { depth, text: n(c.to) + ': transfer ' + tr[1].toLocaleString('en-US') + ' base units to ' + n(tr[0]) + ', on a contract this page does not know' + sent, unknown: true }];
    }
    for (const [sig, on, say, inner] of CALLS) {
      let a = null;
      try { a = Eth.decCall(sig, c.data); } catch (e) { a = null; }
      if (!a) continue;
      if (!on.some(k => same(A[k], c.to))) return [{ depth, text: n(c.to) + ': ' + sig.slice(0, sig.indexOf('(')) + ', on a contract this page does not know' + sent, unknown: true }];
      const line = { depth, text: n(c.to) + ': ' + say(a, n, A) + sent };
      if (!inner) return [line];
      return depth < 3 ? [line, ...explain(inner(a), n, A, depth + 1)] : [line, { depth: depth + 1, text: 'A call wrapped deeper than this page follows. Read the calldata.', unknown: true }];
    }
    return [{ depth, text: n(c.to) + ': unknown function ' + c.data.slice(0, 10) + sent, unknown: true }];
  }
  /* The common proposals as forms. Each builds the one call the DAO would make; `A` is the address
     table, and `held` the tokens the page found with what the DAO and the vault hold of each. A field that cannot be read throws a sentence the form shows as it stands. */
  const need = (ok, msg) => { if (!ok) throw new Error(msg); };
  const isAddr = v => /^0x[0-9a-fA-F]{40}$/.test(String(v || '').trim());
  const whole = (v, what) => { need(/^\d+$/.test(String(v || '').trim()), 'Enter ' + what + '.'); return BigInt(String(v).trim()); };
  const viaVault = (A, to, value, data) => ({ to: A.vault, value: 0n, data: Eth.enc('execute(address,uint256,bytes)', [to, value, data]) });
  /** What a ragequit of `v` shares claims and pays: `{ list, pays }`. `list` is ETH and every token
      in `tokens` the DAO holds, each once and in the ascending order the DAO insists on; it refuses
      its share token and itself, so they are left out. `pays` is `[token, amount]`, ETH's token null. */
  function quit(v, supply, daoEth, tokens, a) {
    const seen = {}, cut = x => supply > 0n ? x * v / supply : 0n;
    const held = tokens.filter(t => t.dao > 0n && isAddr(t.address) && BigInt(t.address) && !same(t.address, a.shares) && !same(t.address, a.dao) && !seen[t.address.toLowerCase()] && (seen[t.address.toLowerCase()] = 1))
      .sort((x, y) => BigInt(x.address) < BigInt(y.address) ? -1 : 1);
    return { list: [ZERO].concat(held.map(t => t.address)), pays: [[null, cut(daoEth)]].concat(held.map(t => [t, cut(t.dao)])) };
  }
  /** What a member confirms before a ragequit of `v` shares, in order. Each is what the DAO contract
      does: it burns first, pays only from its own balance, and never reads the vault or the pool. */
  function quitFacts(v, s) {
    const n = s.vault.lots.length + s.vault.minis.length, stake = poolStake(s), sale = v ? sellOut(v, s) : 0n;
    return [
      'My shares are burned for good, and their votes with them. Nobody can undo it. To be a member again I would have to get new shares.',
      'I receive only my part of what the DAO treasury holds: its ETH, now ' + fmtEth(s.daoEth) + ' Ξ, and the tokens ticked above. If the treasury is empty, I receive nothing.',
      'I do NOT receive any part of the vault: not its ' + fmtEth(s.vault.eth) + ' Ξ, and none of its ' + n + ' pieces.' + (stake.eth > 0n ? ' Nor any part of the DAO\'s liquidity in the pool.' : ''),
      'What I leave behind belongs to the members who stay. I have no claim on it later, even if the vault is swept or its pieces are sold.',
      'This is not a sale. Selling to the pool is a separate way out' + (sale > 0n ? ', and would pay about ' + fmtEth(sale, 6) + ' Ξ for these shares now.' : '.'),
    ];
  }
  const TEMPLATES = [
    { key: 'custom', label: 'Custom call', fields: [['Target address', '0x…'], ['ETH to send', '0'], ['Calldata', '0x']], build: f => { need(isAddr(f[0]), 'Enter the target address.'); const v = parseUnits(f[1] || '0'); need(v !== null, 'The ETH amount is not valid.'); const d = String(f[2] || '').trim() || '0x'; need(/^0x([0-9a-fA-F]{2})*$/.test(d), 'The calldata is not valid hex.'); return { to: f[0].trim(), value: v, data: d }; } },
    { key: 'send', label: 'Send vault ETH', fields: [['Recipient', '0x…'], ['Amount, Ξ', '0.25']], build: (f, A) => { need(isAddr(f[0]), 'Enter the recipient address.'); const v = parseUnits(f[1]); need(v, 'Enter an amount of ETH.'); return viaVault(A, f[0].trim(), v, '0x'); } },
    { key: 'token', label: 'Send a vault token', fields: [['Token contract', '0x…'], ['Recipient', '0x…'], ['Amount', '100']], build: (f, A, held) => { need(isAddr(f[0]), 'Enter the token contract.'); const t = (held || []).find(x => same(x.address, f[0].trim())); need(t && t.vault > 0n, 'The vault holds none of that token.'); need(isAddr(f[1]), 'Enter the recipient address.'); const v = parseUnits(f[2], t.dec); need(v, 'Enter an amount, to at most ' + t.dec + ' decimal places.'); need(v <= t.vault, 'The vault holds only ' + fmtUnits(t.vault, t.dec, t.dec) + '.'); return viaVault(A, t.address, 0n, Eth.enc('transfer(address,uint256)', [f[1].trim(), v])); } },
    { key: 'sweep', label: 'Sweep vault to DAO', fields: [], build: (f, A) => ({ to: A.vault, value: 0n, data: Eth.enc('sweep()') }) },
    { key: 'redeem', label: 'Redeem a pass', fields: [['Pass number', '156']], build: (f, A) => ({ to: A.vault, value: 0n, data: Eth.enc('burnToDAO(uint256)', [whole(f[0], 'a pass number')]) }) },
    { key: 'transfer', label: 'Transfer a piece', fields: [['Collection contract', '0x…'], ['Token number', '203'], ['Recipient', '0x…']], build: (f, A) => { need(isAddr(f[0]), 'Enter the collection contract.'); const id = whole(f[1], 'a token number'); need(isAddr(f[2]), 'Enter the recipient address.'); return viaVault(A, f[0].trim(), 0n, Eth.enc('transferFrom(address,address,uint256)', [A.vault, f[2].trim(), id])); } },
    { key: 'claim', label: 'Claim fees', fields: [['Pass numbers', '156, 343']], build: (f, A) => { const list = String(f[0] || '').split(/[\s,]+/).filter(Boolean); need(list.length && list.every(x => /^\d+$/.test(x)), 'Enter pass numbers, separated by commas.'); return viaVault(A, A.fees, 0n, Eth.enc('claim(uint256[])', [list.map(BigInt)])); } },
    { key: 'quorum', label: 'Change quorum', fields: [['Quorum, %', '5']], build: (f, A) => { const v = parseUnits(f[0], 2); need(v && v <= 10000n, 'Enter a percentage up to 100.'); return { to: A.dao, value: 0n, data: Eth.enc('setQuorumBps(uint16)', [v]) }; } },
    { key: 'threshold', label: 'Change threshold', fields: [['Shares needed to propose', '10000']], build: (f, A) => { const v = parseUnits(f[0]); need(v && v < 1n << 96n, 'Enter a number of shares.'); return { to: A.dao, value: 0n, data: Eth.enc('setProposalThreshold(uint96)', [v]) }; } },
  ];

  /* ---- buying and selling ---------------------------------------------------------------------
     Shares come from two places: the sale mints them at a fixed rate and sends the ETH to the vault,
     and the pool trades the ones already out. A buy takes whichever hands over more, unless the buyer
     asks for the ETH to reach the vault, which only the sale does. */
  function poolOut(amountIn, rIn, rOut, feeBps) {
    if (amountIn <= 0n || rIn <= 0n || rOut <= 0n) return 0n;
    const net = amountIn * (10000n - BigInt(feeBps));
    return net * rOut / (rIn * 10000n + net);
  }
  const mintOut = (ethWei, rate) => ethWei * rate;
  function bestBuy(ethWei, s, toVault) {
    const mint = s.sale.paused ? 0n : mintOut(ethWei, s.sale.rate);
    const pool = poolOut(ethWei, s.pool.eth, s.pool.shares, s.pool.fee);
    const route = toVault || mint >= pool ? 'mint' : 'pool';
    return { route, out: route === 'mint' ? mint : pool, mint, pool };
  }
  const sellOut = (shares, s) => poolOut(shares, s.pool.shares, s.pool.eth, s.pool.fee);
  const floorBy = (v, slipBps) => v * (10000n - BigInt(slipBps)) / 10000n;
  /** The least a pool buy may hand over: 3% under its quote, and never less than the sale would mint. */
  const poolFloor = q => { const f = floorBy(q.out, 300); return q.mint > f ? q.mint : f; };
  /** How far a trade moves away from the pool's spot price, in percent. */
  function impact(amountIn, out, rIn, rOut) {
    if (amountIn <= 0n || out <= 0n) return 0;
    const spot = amountIn * rOut / rIn;
    return spot === 0n ? 0 : Number((spot - out) * 10000n / spot) / 100;
  }
  /** What the DAO's liquidity would come back as if it were withdrawn now: `{ eth, shares, bps }`,
      `bps` its part of the pool. It takes a proposal, so it is not counted as held. */
  function poolStake(s) {
    const { lp = 0n, lpSupply = 0n } = s.pool, cut = x => lpSupply > 0n ? x * lp / lpSupply : 0n;
    return { eth: cut(s.pool.eth), shares: cut(s.pool.shares), bps: Number(cut(10000n)) };
  }
  /** The pool id ZAMM keys its reserves by, for the ETH / shares pair. */
  function poolId(shares, fee) {
    return BigInt('0x' + Eth.keccak(Eth.hexBytes(Eth.pad(0) + Eth.pad(0) + Eth.pad(0) + Eth.pad(BigInt(shares)) + Eth.pad(fee))));
  }

  /* ---- the vault ------------------------------------------------------------------------------ */
  function progress(s) {
    const price = s.sale.passPrice, have = s.vault.eth % price;
    const ready = s.vault.eth / price;
    return { have, toGo: price - have, pct: Number(have * 1000n / price) / 10, ready: Number(ready), next: s.vault.lots.length + 1 };
  }
  function totals(s) {
    const sum = k => s.vault.lots.reduce((a, l) => a + l[k], 0n);
    const locked = sum('locked'), pending = sum('pending'), claimed = sum('claimed');
    /* Backing is what is held: the vault's balance and the DAO's. Refundable ETH and unclaimed fees
       sit in another contract until a pass is burned or a claim is made, so they are not in it. */
    const backing = s.vault.eth + s.daoEth;
    return { locked, pending, claimed, earned: pending + claimed, backing, perMillion: s.supply > 0n ? backing * 10n ** 24n / s.supply : 0n };
  }
  const mintPrice = s => E18 / s.sale.rate;
  const poolPrice = s => s.pool.shares > 0n ? s.pool.eth * E18 / s.pool.shares : 0n;

  /* ---- errors --------------------------------------------------------------------------------- */
  const KNOWN = [
    [/user rejected|denied|4001/i, 'Cancelled in the wallet.'],
    [/NothingPending/, 'Failed: no fees have accrued since the last claim.'],
    [/VaultUnderfunded/, 'Failed: the vault is short of a full pass price.'],
    [/NoPermit/, 'Failed: the permit is spent. Governance must grant another.'],
    [/Stopped/, 'Failed: the keeper is paused by the guardian.'],
    [/insufficient funds/i, 'Failed: not enough ETH for the amount and gas.'],
  ];
  /* A revert from the contracts arrives as a four-byte selector, not a name. These are the errors
     the DAO and keeper were seen to raise when each write was simulated against mainnet. */
  const REVERTS = { NothingPending: 'NothingPending', VaultUnderfunded: 'VaultUnderfunded', NoPermit: 'NoPermit', Stopped: 'Stopped',
    NotOk: 'the call this proposal makes would fail right now.', Expired: 'voting on this proposal has closed.',
    AlreadyVoted: 'this account has already voted.', Unauthorized: 'this account is not allowed to do that.' };
  function errText(e) {
    let raw = String((e && (e.shortMessage || e.reason || e.message)) || e || '').split('\n')[0];
    const sel = e && typeof e.data === 'string' ? e.data.slice(2, 10) : '';
    for (const name in REVERTS) if (sel && Eth.sel(name + '()') === sel) raw = REVERTS[name];
    for (const [re, text] of KNOWN) if (re.test(raw) || (e && re.test(String(e.code)))) return text;
    raw = raw.replace(/^Failed:\s*/, '');
    /* A long reason is cut, never swapped for a guess: an endpoint's refusal is not a revert. */
    return 'Failed: ' + (!raw ? 'the transaction would revert.' : raw.length < 140 ? raw : raw.slice(0, 139) + '…');
  }

  /* ---- history -------------------------------------------------------------------------------- */
  /* topic0 of each log the history is built from: the DAO's five, the keeper's two, Transfer (a
     piece reaching the vault, and shares burned), the sale's purchase, the pool's swap and the
     share token's change of delegate. Copied from receipts, and test/dao.test.mjs holds them to
     recorded logs. */
  const TOPICS = {
    message: '0x4de1b91fd23ecb6111d0ffe4fad10173e98a13f37c9529dc84c77a686cc2cdb8',
    opened: '0x172c33747eee71b1ba8af6539917ac17e9fa6a14066df5b2552707e6cda4dae8',
    voted: '0x2635c84c3a8027a303ca6d6e90b1c4a9604754040372414d244aadfa64717518',
    queued: '0xa4f50f71d0bb6f254eff547fe5bb3bdd77437bed32876d5893b97511eda093cf',
    executed: '0x3a9779bb5b1f42d7e010f92128f76537a3c79b192cab9a01e7189e97c7603bd9',
    claimed: '0x9493e5bbe4e8e0ac67284469a2d677403d0378a85a59e341d3abc433d0d9a209',
    reminted: '0x5bdc67bc2ad5fce4e4fea91fd214fa6ba32817197dac605829f9bd3749cefeac',
    transfer: '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef',
    purchase: '0x1cbc5ab135991bd2b6a4b034a04aa2aa086dac1371cb9b16b8b5e2ed6b036bed',
    swap: '0xf51245804459075de3f63c42324c8ba2021175781c7477a5d8f4f08fb5584a56',
    delegated: '0x3134e8a2e6d97e929a7e54011ea5485d7d196dd5f0ba4d4ef95803e8e3fc257f',
  };
  const poolWord = (a, fee) => '0x' + poolId(a.shares, fee).toString(16).padStart(64, '0');
  /** The `eth_getLogs` filters the history is read with: what the DAO and the keeper said, every
      piece that arrived in the vault, and what happened to shares: bought from the sale, delegated,
      swapped in FWC's own pool, burned. `a` is the address table and `fee` the pool's. */
  function logFilters(a, fee) {
    const T = TOPICS, word = x => '0x' + x.slice(2).toLowerCase().padStart(64, '0');
    return [
      { address: [a.dao, a.keeper], topics: [[T.message, T.opened, T.voted, T.queued, T.executed, T.claimed, T.reminted]] },
      { address: [a.pass, a.mini], topics: [T.transfer, null, word(a.vault)] },
      { address: [a.sale, a.shares], topics: [[T.purchase, T.delegated]] },
      { address: [a.zamm], topics: [T.swap, poolWord(a, fee)] },
      { address: [a.shares], topics: [T.transfer, null, word(ZERO)] },
    ];
  }
  /** `events` with each one once, in the order they came: a stretch read twice lists nothing twice. */
  function once(events) {
    const seen = new Set();
    return events.filter(e => { const k = JSON.stringify(e); return !seen.has(k) && seen.add(k); });
  }
  /** The filter for every `Transfer` that paid the DAO or the vault, whatever the token: with no
      contract named, it is how a token nobody listed is found. */
  function paidFilter(a) {
    const word = x => '0x' + x.slice(2).toLowerCase().padStart(64, '0');
    return { topics: [TOPICS.transfer, null, [word(a.dao), word(a.vault)]] };
  }
  /** The ERC-20s among `logs`, each once. A token's transfer indexes two addresses; a piece's
      indexes its id as well, and is not one. */
  const paid = logs => [...new Set(logs.filter(l => l.topics.length === 3).map(l => Eth.checksum(l.address)))];
  /** Logs as the page's events, oldest first. A log is anything `eth_getLogs` returns; `t` is its
      `blockTimestamp`, or `times[blockNumber]` where the endpoint sends none, or 0. A piece's
      `via` is the proposal executed in the same transaction, `keeper` for a remint, or nothing.
      A swap is one in the pool `fee` names, ETH first and shares second; the delegate a share
      token sets by itself on an account's first shares is not an event. */
  function events(logs, a, times, fee) {
    const T = TOPICS, low = x => String(x).toLowerCase(), adr = w => Eth.checksum('0x' + w.slice(26)), dec = w => BigInt(w).toString();
    const at = (l, x) => low(l.address) === low(x), tx = Object.create(null);
    const sorted = logs.slice().sort((x, y) => Number(BigInt(x.blockNumber) - BigInt(y.blockNumber)) || Number(BigInt(x.logIndex) - BigInt(y.logIndex)));
    for (const l of sorted) {
      const x = tx[l.transactionHash] || (tx[l.transactionHash] = { via: '' });
      if (at(l, a.dao) && l.topics[0] === T.executed) x.via = x.via || dec(l.topics[1]);
      if (at(l, a.keeper) && l.topics[0] === T.reminted) x.via = 'keeper';
    }
    const out = [];
    for (const l of sorted) {
      const k = l.topics[0], t = l.blockTimestamp != null ? Number(BigInt(l.blockTimestamp)) : (times && times[Number(BigInt(l.blockNumber))]) || 0;
      const e = { t, tx: l.transactionHash };
      if (at(l, a.dao)) {
        if (k === T.message) out.push(Object.assign(e, { kind: 'message', who: adr(l.topics[1]), n: Number(BigInt(l.topics[2])) }));
        else if (k === T.opened || k === T.queued) out.push(Object.assign(e, { kind: k === T.opened ? 'opened' : 'queued', id: dec(l.topics[1]) }));
        else if (k === T.voted) { const [s, w] = Eth.dec(['uint8', 'uint256'], l.data); out.push(Object.assign(e, { kind: 'voted', id: dec(l.topics[1]), who: adr(l.topics[2]), s: Number(s), w: w.toString() })); }
        else if (k === T.executed) out.push(Object.assign(e, { kind: 'executed', id: dec(l.topics[1]), who: adr(l.topics[2]) }));
      } else if (at(l, a.keeper)) {
        if (k === T.claimed) out.push(Object.assign(e, { kind: 'claimed', who: Eth.checksum(a.keeper) }));
      } else if (at(l, a.sale)) {
        if (k === T.purchase && l.topics.length === 2) { const [eth, w] = Eth.dec(['uint256', 'uint256'], l.data); out.push(Object.assign(e, { kind: 'bought', who: adr(l.topics[1]), w: w.toString(), eth: eth.toString() })); }
      } else if (at(l, a.zamm)) {
        if (k === T.swap && l.topics.length === 4 && l.topics[1] === poolWord(a, fee)) {
          const [ethIn, sharesIn, ethOut, sharesOut] = Eth.dec(['uint256', 'uint256', 'uint256', 'uint256'], l.data);
          if (ethIn > 0n && sharesOut > 0n) out.push(Object.assign(e, { kind: 'bought', who: adr(l.topics[3]), w: sharesOut.toString(), eth: ethIn.toString() }));
          else if (sharesIn > 0n && ethOut > 0n) out.push(Object.assign(e, { kind: 'sold', who: adr(l.topics[2]), w: sharesIn.toString(), eth: ethOut.toString() }));
        }
      } else if (at(l, a.shares)) {
        if (k === T.delegated && l.topics.length === 4) { const who = adr(l.topics[1]), to = adr(l.topics[3]); if (!(BigInt(l.topics[2]) === 0n && who === to)) out.push(Object.assign(e, { kind: 'delegated', who, to })); }
        else if (k === T.transfer && l.topics.length === 3 && BigInt(l.topics[2]) === 0n) out.push(Object.assign(e, { kind: 'quit', who: adr(l.topics[1]), w: BigInt(l.data).toString() }));
      } else if (k === T.transfer && l.topics.length === 4 && low(adr(l.topics[2])) === low(a.vault) && (at(l, a.pass) || at(l, a.mini))) {
        out.push(Object.assign(e, { kind: 'acquired', coll: at(l, a.pass) ? 's02' : 'minichain', token: Number(BigInt(l.topics[3])), from: adr(l.topics[1]), via: tx[l.transactionHash].via }));
      }
    }
    return out;
  }
  /** The ids history says the vault received, per collection: where the page looks for what it holds. */
  function known(list) {
    const ids = k => [...new Set(list.filter(e => e.kind === 'acquired' && e.coll === k).map(e => e.token))].sort((x, y) => x - y);
    return { pass: ids('s02'), mini: ids('minichain') };
  }

  return {
    ZERO, E18, STATES, SUPPORT, parseUnits, fmtUnits, fmtEth, fmtShares, pct, fmtUsd, short, word, ago, span,
    decodeProposal, encodeProposal, proposalId, proposalIndex, plain, tally, nextStep, bucket, explain, TEMPLATES, quit, quitFacts, isAddr, paidFilter, paid, once,
    poolOut, mintOut, bestBuy, sellOut, floorBy, poolFloor, impact, poolStake, poolId, progress, totals, mintPrice, poolPrice, errText,
    TOPICS, logFilters, events, known,
  };
})();
export default Dao;
