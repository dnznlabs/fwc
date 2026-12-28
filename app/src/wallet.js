/* The wallet: the page's side of wc44 (app/src/wc44/, vendored as published). The library finds the
   wallets in this browser, reaches a wallet on a phone over the WalletConnect relay, keeps the
   session across a reload and holds it to the page's chain; this file is the little the page
   needs on top: the account, the chain, one send, and the wallet menu's rows as data.

   It writes no DOM and reads none of the page's globals. The library, the store, the page's chain
   and its two redraws arrive through `init`. `Model` is the one sibling it uses, for the store key,
   so it is inlined after model.js. Imported by test/wallet.test.mjs, which fails on a function here
   that it does not name. */
const Wallet = (() => {
  /* `W` is the library's wallet and the only thing asked. `PAIR` is the link of a pairing a phone
     wallet has yet to take, or null. `RELAY` is whether a phone wallet can be offered at all.
     `WHY` is what ended the last pairing short of a session, for the menu, until the next one. */
  let W = null, PAIR = null, RELAY = false, WHY = '';
  let wc = null, store = null, ID = '', CHAIN = 0, NAME = '', K_WALLET = '';
  let onAccount = () => {}, onChain = () => {};
  /* The browser's wallets as transports, by the name each announces: the library lists them without
     one, and `idle` is the only thing that uses it. */
  const FOUND = new Map();

  /** Hands over the library, the page's store, its chain, its Reown project ID and its two redraws:
      the header first, then whatever the page gates on the chain. Called once, before `discover`.
      An ID that is not one leaves phone wallets unoffered, and a wallet in the browser needs none. */
  function init(o) {
    wc = o.wc; store = o.store; CHAIN = Number(o.chain); NAME = o.name || '';
    ID = /^[0-9a-f]{32}$/.test(o.projectId || '') ? o.projectId : '';
    /* Keyed by chain: the library's record holds a session on one set of chains, and a page on the
       same origin built for another chain would end it. */
    K_WALLET = Model.storeKey('wallet', o.chain);
    if (o.onAccount) onAccount = o.onAccount;
    if (o.onChain) onChain = o.onChain;
    window.addEventListener('eip6963:announceProvider', e => { const d = e.detail || {}; if (d.info && d.provider && FOUND.size < 20 && !FOUND.has(d.info.rdns)) FOUND.set(d.info.rdns, d.provider); });
  }
  /* The library's wallet, made once. `source` replaces the browser's own wallets, for `adopt`. */
  const make = source => {
    const o = {
      projectId: ID, chains: [CHAIN], metadata: { name: NAME, url: location.origin },
      store: { get: () => store.get(K_WALLET), set: v => store.set(K_WALLET, v) },
    };
    if (source) o.wallets = source;
    W = wc.createWallet(o);
    W.on('session', () => { PAIR = null; WHY = ''; onAccount(); onChain(); });
    W.on('accounts', () => { onAccount(); onChain(); });
    W.on('disconnect', () => { onAccount(); onChain(); });
    /* No reload: nothing the page has painted depends on the wallet's chain, and a form half
       filled in outlives the change. The library refuses a send the wallet would sign for another chain. */
    W.on('chain', () => onChain());
    /* An extension that announces late joins the menu. */
    W.on('wallets', () => onAccount());
  };

  /* ---- state ------------------------------------------------------------------------------- */
  const session = () => (W ? W.session() : null);
  /** The account the wallet handed over, or null. */
  function acc() { const s = session(); return s ? s.accounts[0] || null : null; }
  /** The wallet's chain as a number, or null with no wallet connected. */
  function chain() { const s = session(); return s ? s.chain : null; }
  /** The wallets in this browser, `{ id, name, icon }`, in the order they announced. */
  function wallets() { return W ? W.wallets() : []; }
  /** The connected wallet as a transport for reads of `chainId`, for `pageRead` alone, or null: a
      wallet on another chain is never asked, and neither is a phone wallet, where every ask is
      a request on the phone and the session holds no read method. */
  function provider(chainId) { const s = session(); return s && s.chain === Number(chainId) && W.via() !== 'relay' ? W : null; }

  /** The browser's wallets as transports for reads with none connected, the page's last resort. A
      wallet answers a read without being connected, and hands over no account. Each is asked its
      chain before every read, since an unconnected one follows whatever network it was left on, and
      each ask has a limit: a wallet that never answers must not hold the page. */
  function idle() {
    if (provider(CHAIN)) return [];
    const soon = (p, ms) => Promise.race([p, new Promise((r, no) => setTimeout(no, ms, new Error('the wallet did not answer')))]);
    return (FOUND.size ? [...FOUND.values()] : window.ethereum ? [window.ethereum] : []).map(idle => ({
      request: async a => {
        const id = Number(await soon(idle.request({ method: 'eth_chainId' }), 3000));
        if (id !== CHAIN) throw new Error(`the wallet is on chain ${id}`);
        return soon(idle.request(a), 12000);
      },
    }));
  }

  /* ---- discovery --------------------------------------------------------------------------- */
  /* Starts the library and picks up what a reload interrupted: a session, or a pairing still on
     offer. Neither opens the relay unless one of the two was stored, so a first visit contacts
     nobody. */
  async function discover() {
    make();
    try { RELAY = !!ID && (await W.capabilities()).relay; } catch (e) {}
    await resume();
  }
  /** Picks the session up again, at load and whenever the page comes back into view: a phone leaves
      the page for the wallet app, and the answer arrives while it is away. */
  async function resume() {
    if (!W) return;
    try { await W.resume(); } catch (e) {}
    PAIR = session() ? null : W.pairing();
    onAccount(); onChain();
  }
  /*DEV*/
  /* In place of `discover`, for a dev build given an endpoint: anvil's accounts are unlocked, so the
     endpoint is handed to the library as the one wallet in the browser and connected, and the write
     path can be driven with no extension. `from` names the account; without it anvil's own list. */
  async function adopt(p, from) {
    const dev = { request: q => (/^eth_(requestA|a)ccounts$/.test(q.method) ? (from ? Promise.resolve([from]) : p.request({ method: 'eth_accounts', params: [] })) : p.request(q)) };
    make({ list: () => [{ id: 'dev', name: 'dev endpoint', icon: null, provider: dev }], watch() {} });
    try { await (await W.connect('dev')).approval; } catch (e) {}
  }
  /*DEV*/

  /* ---- connect · disconnect ---------------------------------------------------------------- */
  /** Asks the browser wallet `id` to connect. Throws what the wallet answered, a refusal included;
      a refusal leaves whatever was connected before as it was. */
  async function usePick(id) {
    await (await W.connect(id)).approval;
  }
  /** Starts a pairing with a phone wallet, and returns once its link is ready for `menuRows`. The
      session arrives later, as a redraw; a pairing nobody took goes back to the menu the same way. */
  async function pair() {
    WHY = '';
    const c = await W.connect();
    PAIR = c.uri;
    /* A wallet app that approves for other chains only looks, on the phone, like it connected. */
    c.approval.then(() => {}, e => {
      if (PAIR !== c.uri) return;
      PAIR = null;
      WHY = /no account on this page/.test(e && e.message) ? `The wallet approved, but not for this page's chain (${CHAIN}). Add that network in the wallet, then pair again.` : 'The pairing did not finish. Pair again.';
      onAccount();
    });
    onAccount();
  }
  /** Ends the session, or withdraws a pairing still on offer. The library forgets the wallet, so
      the next load connects nothing. */
  async function disconnect() {
    PAIR = null; WHY = '';
    try { await W.disconnect(); } finally { onAccount(); onChain(); }
  }

  /* ---- sending ------------------------------------------------------------------------------ */
  /** The wallet's chain as the library has it now, or null: what the page draws from. `send` does
      not rely on it. */
  async function readChain() { return chain(); }
  /** One transaction, for the wallet to sign and send: the hash, or the wallet's own error. Named
      for the page's chain, so a wallet that is somewhere else is refused rather than signed for. */
  async function send(params) {
    /* A browser wallet is asked its chain now, the last thing before it signs: one that moved
       without saying so would otherwise sign for a chain where these addresses are other things.
       A phone wallet's request names the chain itself, so it has nothing to ask. */
    if (W.via() !== 'relay') {
      const id = Number(await W.request({ method: 'eth_chainId' }));
      if (id !== CHAIN) throw new Error(`The wallet is on chain ${id}, not ${CHAIN}. Switch it, then try again.`);
    }
    return W.request({ method: 'eth_sendTransaction', params: [params], chain: CHAIN });
  }

  /* ---- the menu ----------------------------------------------------------------------------- */
  /* "Phone or tablet", in the order the hints become reliable: the browser's own `mobile` boolean
     where it exists, then the user-agent's own words, then an iPad — which reports a Mac user-agent
     and is told apart only by having more than one touch point. */
  function isPhone() {
    const n = navigator, u = n.userAgent || '';
    if (n.userAgentData && typeof n.userAgentData.mobile === 'boolean') return n.userAgentData.mobile;
    if (/Android|iPhone|iPad|iPod/.test(u)) return true;
    return /Macintosh/.test(u) && n.maxTouchPoints > 1;
  }
  /** The wallet menu's rows, in order, as data: `{ kind, text }`, with `id` on a `pick` and `href`
      on a `link`. Disconnect while there is an account. While a pairing is on offer: on a phone the
      links that open it in a wallet app, then the `code` to scan, whose `text` is the pairing, then
      `cancel`. Otherwise one `pick` per wallet in this browser and `phone` where the relay can be
      used, and `said` after a pairing that ended with no session, or why there is nothing to connect to. A pick's `text` is the wallet's own string, so it
      is text and only ever text; a link's `href` is the library's, built from the pairing alone. */
  function menuRows() {
    if (acc()) return [{ kind: 'disconnect', text: 'disconnect' }];
    if (PAIR) {
      const links = isPhone() ? W.links(PAIR).map(l => ({ kind: 'link', text: l.name, href: l.href })) : [];
      return links.concat([{ kind: 'code', text: PAIR }, { kind: 'cancel', text: 'cancel' }]);
    }
    const rows = wallets().map(w => ({ kind: 'pick', text: w.name || w.id, id: w.id }));
    if (RELAY) rows.push({ kind: 'phone', text: 'phone wallet' });
    if (WHY) rows.push({ kind: 'said', text: WHY });
    return rows.length ? rows : [{ kind: 'note', text: 'no wallet found — open this page in a browser with a wallet to send transactions.' }];
  }

  return {
    init, acc, chain, wallets, provider, idle, discover, resume,
    /*DEV*/ adopt, /*DEV*/
    usePick, pair, disconnect, readChain, send, isPhone, menuRows,
  };
})();
export default Wallet;
