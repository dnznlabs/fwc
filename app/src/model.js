/* Everything the page decides that needs no DOM and no global: text sinks, error reading, the
   windowed log walk, the day floor, the chain clock, the wallet choice and the keys the store uses.
   Inlined into index.html by build.mjs and imported by test/model.test.mjs, which fails on a
   function here that it does not name. */
const Model = (() => {
  /* ---- text sinks ---------------------------------------------------------------------------- */
  /** Escaped for HTML text and attributes. The bidi controls are dropped first: they reorder
      every character after them, in a title attribute as much as in text. */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[\u202A-\u202E\u2066-\u2069]/g, '')
      .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }
  /** Whether `v` is the shape `kind` promises: 20 hex bytes for an address, 32 for a tx or a hash.
      A kind this does not name fails closed. `Eth.checksum` is not this check: it re-cases its
      input and passes every other character through. */
  function shaped(kind, v) {
    if (kind === 'address') return /^0x[0-9a-fA-F]{40}$/.test(v);
    return (kind === 'tx' || kind === 'hash') && /^0x[0-9a-fA-F]{64}$/.test(v);
  }
  /** `href` when it is an http or https URL, else null. For any link taken from data. */
  function safeLink(href) {
    try { const u = new URL(String(href)); return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null; }
    catch (e) { return null; }
  }
  /** Whether a resolved name is plain enough to print in place of an address: lowercase ASCII
      letters, digits and hyphens in two or more labels, 64 characters at most. */
  function plainName(name) {
    const s = String(name);
    return s.length <= 64 && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s);
  }
  /** The one sink for an address or a hash: the value as a link where `explorer` is an http(s) base
      and this kind has a path there, else the value with the whole of it in a title. `text` is what
      is printed, defaulting to the value itself.

      A value that is not the shape its kind promises comes back as escaped text and nothing else —
      no element, no attribute, no URL — because every `v` that reaches here came from a provider and
      nothing between that answer and this call checks it. `Eth.checksum` is not that check: it
      re-cases its input and passes every other character through. Past `shaped` the value is hex
      and 0x alone, so it needs no escaping in an attribute; `text` and `kind` are escaped anyway. */
  function ext(kind, v, text, explorer) {
    if (!shaped(kind, v)) return esc(v);
    const body = esc(text == null || text === '' ? v : text);
    const base = kind === 'hash' ? null : safeLink(explorer);
    return base
      ? '<a href="' + esc(base.replace(/\/+$/, '') + '/' + kind + '/' + v) + '" target="_blank" rel="noopener noreferrer" title="' + v + '">' + body + '</a>'
      : '<span title="' + v + '">' + body + '</span>';
  }

  /** One ledger row's markup, built from data: this is the only place that row exists as HTML.
      `sub` is either a string, which is escaped here, or the *parts* of a link — a `text` prefix and
      the four arguments `ext` takes — which this calls `ext` with itself. `k`, `val` and `cls` are
      text and are escaped here too. No caller ever holds markup, so no call site can forget a sink.

      It is shaped this way because the gate that named this sink could not hold it. While `sub`
      arrived already built, the escaping lived at each call site; `page.test.mjs` allowed `sub` and
      `val` by name, so a call site that forgot was invisible to it; and escaping the parameter
      instead double-escaped the one caller that passed an `ext` link, printing the explorer anchor
      as visible angle brackets — which no test that reads the page's source can see either. A
      builder that takes data can be asserted on its output, and `model.test.mjs` does: one anchor
      and no `&lt;a` on the link row, `&lt;img` and no `<img` on a row given a provider's text. */
  function ledgerRow(k, sub, val, cls) {
    const body = sub != null && typeof sub === 'object' ? esc(sub.text) + ext(sub.kind, sub.value, sub.label, sub.explorer) : esc(sub);
    return '<div class="row ' + esc(cls) + '"><div><b>' + esc(k) + '</b><div class="sub">' + body + '</div></div><div class="n">' + esc(val) + '</div></div>';
  }

  /* ---- errors -------------------------------------------------------------------------------- */
  /** A refusal's text, wherever the wallet put it. */
  function errText(e) {
    return [e && e.message, e && e.data && e.data.message, e && e.cause && e.cause.message].filter(Boolean).join(' · ');
  }
  /** The revert bytes of a failed call, or null. A raw provider puts them at `error.data`; a
      MetaMask-class wallet wraps the same object one deeper. No bytes means the node refused, not
      the contract. */
  function revertData(e) {
    const d = typeof (e && e.data) === 'string' ? e.data : e && e.data && e.data.data;
    return typeof d === 'string' && /^0x[0-9a-fA-F]+$/.test(d) ? d : null;
  }
  /** One printable line from a node's refusal, or null when it says nothing worth printing. */
  function nodeSentence(message) {
    let s = String(message == null ? '' : message).replace(/\s+/g, ' ').trim();
    if (!s) return null;
    const inner = /"message"\s*:\s*"([^"]{3,})"/.exec(s);
    if (inner) s = inner[1].trim();
    if (/^internal (json-?rpc )?error\.?$/i.test(s)) return null;
    s = s.replace(/^(execution )?reverted:?\s*/i, '').replace(/https?:\/\/\S+/g, '').trim();
    if (s.length > 100) s = s.slice(0, 100).replace(/\s+\S*$/, '') + '…';
    s = s.replace(/[\s.,;:]+$/, '');
    return s.length > 2 ? s : null;
  }

  /* ---- the page's own endpoint ---------------------------------------------------------------- */
  /** An EIP-1193-shaped provider over one JSON-RPC URL. A rate limit or an outage often answers
      with an HTML body, so the body may not parse: that becomes a sentence carrying the status,
      with the status at `data.httpStatus`. `null` is a real result (an unmined receipt). */
  function rpcProvider(url, fetcher) {
    const f = fetcher || fetch;
    return {
      request: async ({ method, params }) => {
        const r = await f(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
        const j = await r.json().catch(() => null);
        if (j && j.error) throw j.error;
        if (!r.ok || !j || j.result === undefined) throw { message: r.ok ? 'the RPC endpoint sent no result' : `the RPC endpoint answered HTTP ${r.status}`, data: { httpStatus: r.status } };
        return j.result;
      },
    };
  }

  /* ---- where a read goes ---------------------------------------------------------------------- */
  /** A visitor's own endpoint as the address the page will ask, or null: https anywhere, http only
      on the machine itself, and nothing that carries a login. */
  function endpoint(text) {
    let u;
    try { u = new URL(String(text == null ? '' : text).trim()); } catch (e) { return null; }
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    if (u.username || u.password || !(u.protocol === 'https:' || (u.protocol === 'http:' && local))) return null;
    return u.href;
  }
  /** The sources a read is asked of, in order: `{ via: 'wallet' }` or `{ via: 'endpoint', at }`.
      `pref` is `wallet` (the wallet only), `endpoint` (an endpoint first) or anything else, which
      is the wallet first. `has.wallet` says a wallet that can be read through is on the chain,
      `has.own` is the visitor's endpoint and `has.list` the page's: one who set their own is
      never sent to the list. This is the one place the order is decided. */
  function readOrder(pref, has) {
    const w = has.wallet ? [{ via: 'wallet' }] : [];
    const e = (has.own ? [has.own] : has.list || []).map(at => ({ via: 'endpoint', at }));
    const n = has.own ? [] : Array.from({ length: has.idle || 0 }, (x, i) => ({ via: 'idle', i }));
    if (n.length) return has.stuck ? n.concat(e) : e.concat(n);
    return pref === 'wallet' ? w : pref === 'endpoint' ? e.concat(w) : w.concat(e);
  }
  /** One transport over `sources()`, which is asked again for every read: each provider in turn
      until one answers, and `seen(i, list)` hears which of that read's own list. `failed(i, e, method, list)` hears each one that did not,
      whether or not a later one answered. A contract's revert is an answer and is thrown
      as it came; any other failure passes the read on, and the last one is thrown. */
  function readThrough(sources, seen, failed) {
    return {
      request: async a => {
        let last = { message: 'there is nothing to read this chain through' }, i = 0;
        const list = sources();
        for (const provider of list) {
          try { const r = await provider.request(a); if (seen) seen(i, list); return r; }
          catch (e) { if (revertData(e) || (e && e.code === 3) || /execution reverted/i.test(errText(e))) throw e; last = e; if (failed) failed(i, e, a && a.method, list); }
          i++;
        }
        throw last;
      },
    };
  }

  /* ---- log reads ------------------------------------------------------------------------------ */
  /** `from..to` as inclusive `[a, b]` windows of at most `size` blocks, ascending. */
  function windows(from, to, size) {
    if (!(size > 0) || to < from) return [];
    const out = [];
    for (let a = from; a <= to; a += size) out.push([a, Math.min(a + size - 1, to)]);
    return out;
  }
  const CAPS = [/block range:\s*(\d[\d,]*)/i, /limited to a\s+(\d[\d,]*)\s+range/i, /ranges over\s+(\d[\d,]*)\s+blocks/i, /exceed\s+(\d[\d,]*)\s+blocks/i];
  /** The window size a refusal names, or null. */
  function rangeCap(message) {
    const s = String(message == null ? '' : message);
    for (const re of CAPS) { const m = re.exec(s); if (m) return Number(m[1].replace(/,/g, '')); }
    return null;
  }
  /** Whether a refusal says the endpoint no longer holds those blocks. */
  function isPruned(message) { return /pruned history/i.test(String(message == null ? '' : message)); }
  /** Whether an error is a range refusal a wallet rewrote, leaving no range in its text: code
      -32080, or any object carrying an HTTP 413. The shape is the only evidence left. */
  function isWrappedRefusal(e) {
    if (e == null || typeof e !== 'object') return false;
    if (e.code === -32080) return true;
    return e.data != null && typeof e.data === 'object' && e.data.httpStatus === 413;
  }
  /** Whether a refusal is about how often, not how much: it can be passed by asking later. */
  function isThrottle(text, e) {
    if (e && e.data && e.data.httpStatus === 429) return true;
    return /\brate limit\b|request limit reached|HTTP 429\b/i.test(String(text == null ? '' : text));
  }
  const SAFE_WINDOW = 1000;
  const RANGEY = /\branges?\b|too many|more than \d+ results|response size|\blimit/i;
  /** `{ logs, partial, wall }` for one filter over `from..to`, walked newest first through
      `provider`. `partial` is the block it was read back to, null when the whole range was read.
      `wall` says why a walk stopped short: `{ block, why, kind }` with kind `throttle`, `prune` or
      `refusal`. The window only ever shrinks. `opts.budget` is the windows this one call may spend,
      so each filter shape has its own. Throws only when not one window was answered. */
  async function logs(provider, filter, from, to, opts) {
    const o = opts || {}, inflight = o.inflight || 4, budget = o.budget || 40;
    let size = o.window || 10000, hi = to, spent = 0, answered = 0, wall = null, last = null;
    const out = [];
    const one = (a, b) => provider.request({ method: 'eth_getLogs', params: [{ ...filter, fromBlock: '0x' + a.toString(16), toBlock: '0x' + b.toString(16) }] });
    while (hi >= from && spent < budget) {
      const batch = windows(Math.max(from, hi - size * inflight + 1), hi, size).reverse().slice(0, Math.min(inflight, budget - spent));
      spent += batch.length;
      const res = await Promise.all(batch.map(([a, b]) => one(a, b).then(r => Array.isArray(r) ? { ok: r } : { err: 'the endpoint answered with no list of logs' }, e => ({ err: errText(e) || 'refused', e }))));
      /* Kept only as far as the first refusal, so the boundary is one number and not a set of holes. */
      const i = res.findIndex(r => r.err);
      for (const r of res) if (!r.err) answered++;
      for (const r of (i < 0 ? res : res.slice(0, i))) out.push(...r.ok);
      if (i < 0) { hi = batch[batch.length - 1][0] - 1; continue; }
      const top = batch[i][1], text = res[i].err, cap = rangeCap(text);
      last = text;
      /* Asked before anything about width: RANGEY matches the bare word `limit`. */
      if (isThrottle(text, res[i].e)) {
        if (!answered) throw new Error(text);
        return { logs: out, partial: top + 1, wall: { block: top + 1, why: text, kind: 'throttle' } };
      }
      if (!isPruned(text) && cap == null && !RANGEY.test(text) && !isWrappedRefusal(res[i].e)) {
        /* A refusal that says nothing about width, a timeout included, may still be one: the text
           is the last source's alone. So a wide window is tried once more at a width every listed
           endpoint takes, and only a refusal at that width ends the walk. */
        if (size > SAFE_WINDOW) { size = SAFE_WINDOW; hi = top; continue; }
        if (!answered) throw new Error(text);
        return { logs: out, partial: top + 1, wall: { block: top + 1, why: text, kind: 'refusal' } };
      }
      /* A pruned refusal names no window, but a smaller one can still fit above the block the
         endpoint stopped keeping, so it shrinks like any other and the shrinking bisects there. */
      if (isPruned(text)) wall = { block: top + 1, why: text, kind: 'prune' };
      if (size === 1) {
        if (!answered) throw new Error(text);
        return { logs: out, partial: top + 1, wall: wall || { block: top + 1, why: text, kind: 'refusal' } };
      }
      /* Strictly smaller every time. A cap of zero, or one no narrower than what failed, halves. */
      size = cap != null && cap > 0 && cap < size ? cap : Math.max(1, Math.floor(size / 2));
      hi = top;
    }
    if (!answered && spent) throw new Error(last || 'no window was answered');
    return { logs: out, partial: hi >= from ? hi + 1 : null, wall };
  }

  /* ---- the last day ---------------------------------------------------------------------------- */
  /** Where a first history read starts: `{ block, exact }`, the first block at or after `hi`'s
      timestamp minus `opts.span` seconds (a day), never below `floor`. `exact` is false when the
      block is an estimate nobody confirmed against a header.

      A day is a span of time, and chains do not agree on what a block costs — one spends 12 seconds
      and another 0.2 — so the floor is found from timestamps. `opts.nominal`, the chain's seconds a
      block, is a first guess and never the answer: the search reads the header there and corrects
      by secant steps at the rate measured between two real headers, four at most, then bisects.
      Within a minute is close enough; four to six header reads when headers answer.

      A pooled endpoint is many backends, and one may answer `null` for a block another has, so a
      missing header is stepped around, up to four blocks either way. Where no header answers at
      all, or a read throws, the floor is the seed — an unconfirmed day, which still bounds the
      walk — and never `floor` itself, which is the deep read this exists to replace. */
  async function dayFloor(provider, hi, floor, opts) {
    const o = opts || {}, span = o.span || 86400, nominal = o.nominal > 0 ? o.nominal : 12;
    const seed = Math.max(floor, 1, hi - Math.round(span / nominal));
    const tsOf = async n => {
      const b = await provider.request({ method: 'eth_getBlockByNumber', params: ['0x' + n.toString(16), false] });
      return b && b.timestamp != null ? Number(BigInt(b.timestamp)) : null;
    };
    /* `n`, then one to four blocks either side, inside `lo..up`: nine reads at most, five against
       an end of the bracket. */
    const near = async (n, lo, up) => {
      for (let k = 0; k <= 4; k++) for (const m of (k === 0 ? [n] : [n - k, n + k])) {
        if (m < lo || m > up) continue;
        const t = await tsOf(m);
        if (t != null) return [m, t];
      }
      return [null, null];
    };
    try {
      const [hiN, tHi] = await near(hi, floor, hi);
      const [flN, tFl] = await near(floor, floor, hi);
      if (tHi == null || tFl == null) return { block: seed, exact: false };
      const target = tHi - span;
      let a = flN, ta = tFl, b = hiN, tb = tHi;
      /* The whole history is younger than the span: nothing to cut. */
      if (ta >= target) return { block: floor, exact: true };
      let guess = Math.min(b - 1, Math.max(a + 1, seed));
      for (let i = 0; i < 4 && b - a > 1; i++) {
        const [gN, tg] = await near(guess, a + 1, b - 1);
        if (tg == null) break;
        if (Math.abs(tg - target) <= 60) return { block: gN, exact: true };
        if (tg >= target) { b = gN; tb = tg; } else { a = gN; ta = tg; }
        if (b - a <= 1) return { block: b, exact: true };
        const rate = (tb - ta) / (b - a);
        guess = Math.min(b - 1, Math.max(a + 1, rate > 0 ? Math.round(b - (tb - target) / rate) : Math.floor((a + b) / 2)));
      }
      /* Not settled in four steps: a chain whose rate changed inside the bracket. Bisection is
         slower a step and cannot fail. */
      while (b - a > 1) {
        const [mN, tm] = await near(Math.floor((a + b) / 2), a + 1, b - 1);
        /* Nothing in the bracket is served. `b` was read and is at or after the target, so it is
           a sound floor, but it was not narrowed to the minute. */
        if (tm == null) return { block: b, exact: false };
        if (tm >= target) b = mN; else a = mN;
      }
      return { block: b, exact: true };
    } catch (e) { return { block: seed, exact: false }; }
  }
  /** What a history read may claim, from what it actually read: `{ whole, head, note, more }`.
      `r` is `{ from, floor, partial, wall, exact }` — the block the read was asked to start at,
      the oldest block there can be anything in, `partial` and `wall` as `logs` returned them, and
      `exact` as `dayFloor` did. `head` is the section's heading, with `all` in its place once the
      read is whole; `note` says where and why a read stopped short, null when it did not; `more`
      is whether anything is left below to read.

      One place decides this because the heading is a claim: "last 24 hours" over a read that
      stopped at a throttle an hour in is false, and a view that words it for itself will be. */
  function readSays(r, all) {
    const short = r.partial != null;
    const whole = !short && r.from <= r.floor;
    const at = short ? 'block ' + String(Math.floor(Number(r.partial))) : '';
    const head = whole ? String(all) : short ? 'back to ' + at : r.exact ? 'last 24 hours' : 'about the last 24 hours';
    const kind = r.wall && r.wall.kind;
    const note = !short ? null
      : kind === 'throttle' ? 'the endpoint is limiting requests; read back to ' + at
      : kind === 'prune' ? 'this endpoint keeps no history below ' + at
      : kind === 'refusal' ? 'the endpoint refused the read below ' + at + (nodeSentence(r.wall.why) ? ': ' + nodeSentence(r.wall.why) : '')
      : 'read back to ' + at;
    return { whole, head, note, more: !whole && kind !== 'prune' };
  }

  /* ---- wallets, chains and the store ---------------------------------------------------------- */
  /* How a page's URL names its chain, so a network menu can open the same route on another one. Each
     entry rewrites a `URL` from chain `from` to chain `to`, or returns null where its scheme is not
     the one in use; the first that applies wins. A new gateway is a new entry here. */
  const GATEWAYS = [
    // One origin, the chain as the first path segment.
    (u, from, to) => u.pathname.split('/')[1] === from ? (u.pathname = u.pathname.replace('/' + from, '/' + to), u.href) : null,
    // `<app>.<chain id>.<gateway host>`. Only the second label is the chain: matching any label
    // would rewrite an octet of an IP host.
    (u, from, to) => { const h = u.hostname.split('.'); return h.length > 2 && h[1] === from && /^0x/i.test(h[0]) ? (h[1] = to, u.hostname = h.join('.'), u.href) : null; },
  ];
  /** `href` on chain `to`, keeping route, query and hash, or null for a host whose shape names no
      chain. Null is the honest answer: a rewritten URL that guesses at a gateway is a link to
      somebody else's copy of the page. */
  function chainHref(href, from, to) {
    let u;
    try { u = new URL(String(href)); } catch (e) { return null; }
    for (const g of GATEWAYS) { const r = g(new URL(u.href), String(from), String(to)); if (r) return r; }
    return null;
  }
  /** The `localStorage` key for `name`, under the page's own prefix so it cannot meet another page's
      on the same origin, and scoped to a chain when the value is about one. A value that
      is not — the theme, the wallet choice, the disconnect mark — takes no chain id and stays one
      per origin, as a visitor would expect of a preference. */
  function storeKey(name, chainId) {
    const n = 'fwc:' + String(name);
    return chainId == null || chainId === '' ? n : n + '.' + String(chainId);
  }

  /** `v` as text and back, a bigint kept as one: what the page keeps of a read between visits.
      `unpack` gives null for text that is not a packed value. */
  function pack(v) { return JSON.stringify(v, (k, x) => typeof x === 'bigint' ? { $n: x.toString() } : x); }
  function unpack(s) {
    try { return JSON.parse(s, (k, x) => x && typeof x === 'object' && typeof x.$n === 'string' && /^-?\d+$/.test(x.$n) && Object.keys(x).length === 1 ? BigInt(x.$n) : x); }
    catch (e) { return null; }
  }

  /* ---- time ----------------------------------------------------------------------------------- */
  /** A clock anchored to a block's timestamp: `{ t, at }`, where `at` is the device's milliseconds
      when the block was read. The only time source for a countdown or a gate. */
  function clock(block, nowMs) { return { t: Number(BigInt(block.timestamp)), at: nowMs }; }
  /** The chain's seconds now, by `clock`. */
  function secs(c, nowMs) { return c.t + Math.floor((nowMs - c.at) / 1000); }

  return { esc, shaped, safeLink, plainName, ext, ledgerRow, errText, revertData, nodeSentence, rpcProvider, endpoint, readOrder, readThrough, windows, rangeCap, isPruned, isWrappedRefusal, isThrottle, logs, dayFloor, readSays, chainHref, storeKey, pack, unpack, clock, secs };
})();
export default Model;
