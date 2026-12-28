/* app/src/wallet.js, the page's side of wc44: what it hands the library, the account and chain it
   reads back, connect, pair, disconnect, one send and the menu's rows. Every exported function is
   named in COVERED below and in a test, and the first test fails on one that is not.

   The browser-wallet paths run against the vendored library itself, through an EIP-6963 handshake
   on a fake window, so what is asserted is what a wallet is actually asked. The relay paths run
   against a stand-in for the library: a pairing needs the relay, and what is under test there is
   this file's rows and redraws, not the library's protocol.

   wallet.js holds its state in one closure, as the page does, so each test imports a fresh copy and
   hands it a fresh browser: a window to announce on, a location, a navigator, a store and the
   page's two redraws, which record that they were called. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Model from '../app/src/model.js';
import * as WC44 from '../app/src/wc44/wc44.js';

const SRC = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'app/src/wallet.js'), 'utf8');
const COVERED = ['acc', 'adopt', 'chain', 'disconnect', 'discover', 'idle', 'init', 'isPhone', 'menuRows', 'pair', 'provider',
  'readChain', 'resume', 'send', 'usePick', 'wallets'];
const ID = 'ab'.repeat(16), A = '0x' + 'a1'.repeat(20), B = '0x' + 'b2'.repeat(20);

/* model.js is inlined before wallet.js, so the page has `Model` by the time wallet.js runs. */
globalThis.Model = Model;

/** A wallet: answers by method, a function of params or a value; `{ fail }` throws it. Records every
    ask, and the handlers the library attached. */
function provider(answers = {}) {
  const asks = [], handlers = {};
  return {
    asks, handlers,
    request: async ({ method, params }) => {
      asks.push(method);
      const a = answers[method];
      if (a && a.fail) throw a.fail;
      return typeof a === 'function' ? a(params) : a;
    },
    on(ev, f) { (handlers[ev] ||= []).push(f); },
  };
}
/** A wallet with an account, on mainnet unless told otherwise. */
const wallet = (more = {}) => provider({ eth_requestAccounts: [A], eth_accounts: [A], eth_chainId: '0x1', ...more });
const memStore = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { m, get: k => (m.has(k) ? m.get(k) : null), set: (k, v) => { m.set(k, v); } };
};
const PHONE = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', maxTouchPoints: 5 };
const DESK = { userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', maxTouchPoints: 0 };
const ann = (rdns, name, p) => ({ info: { rdns, name }, provider: p || wallet() });
const tick = () => new Promise(r => setTimeout(r, 0));

let n = 0;
/** A fresh wallet.js in a fresh browser. `announce` is the wallets that answer the request. */
async function fresh(o = {}) {
  const win = new EventTarget();
  win.ethereum = o.ethereum;
  for (const d of o.announce || []) {
    win.addEventListener('eip6963:requestProvider', () => win.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: d })));
  }
  globalThis.window = win;
  globalThis.location = { origin: 'https://app.example' };
  Object.defineProperty(globalThis, 'navigator', { value: o.navigator || DESK, configurable: true, writable: true });
  const { default: Wallet } = await import(`../app/src/wallet.js?fresh=${++n}`);
  const calls = [], store = o.store || memStore();
  Wallet.init({
    wc: o.wc || WC44, store, chain: o.chain || '1', projectId: 'projectId' in o ? o.projectId : ID, name: '8244',
    onAccount: () => calls.push('account'), onChain: () => calls.push('chain'),
  });
  return { Wallet, calls, store, win };
}
/** In place of the library, for the relay: one wallet whose pairing the test settles by hand. */
function standIn({ relay = true, pairing = null } = {}) {
  const lib = { made: [], on: {}, disconnects: 0, uri: 'wc:pairing@2?symKey=k', pairing };
  lib.createWallet = opts => {
    lib.made.push(opts);
    let s = null;
    return {
      on: (name, f) => { lib.on[name] = f; },
      wallets: () => [], session: () => s,
      capabilities: async () => ({ relay }),
      resume: async () => s, pairing: () => lib.pairing,
      connect: async () => { lib.pairing = lib.uri; return { uri: lib.uri, approval: new Promise((ok, no) => { lib.settle = v => { s = v; lib.pairing = null; lib.on.session(v); ok(v); }; lib.refuse = no; }) }; },
      links: uri => [{ name: 'MetaMask', href: 'https://metamask.app.link/wc?uri=' + encodeURIComponent(uri) }, { name: 'Any wallet', href: uri }],
      disconnect: async () => { lib.disconnects++; s = null; lib.pairing = null; },
    };
  };
  return lib;
}

test('every function in wallet.js is exported, and every export is covered here', async () => {
  const { Wallet } = await fresh();
  const exported = Object.keys(Wallet).filter(k => typeof Wallet[k] === 'function').sort();
  /* From the other side, so a helper added and left unexported fails here too. */
  const declared = [...SRC.matchAll(/^  (?:async )?function (\w+)\(/gm)].map(m => m[1]).sort();
  assert.deepEqual(exported, declared);
  assert.deepEqual(exported, COVERED);
  const self = readFileSync(fileURLToPath(import.meta.url), 'utf8');
  for (const name of COVERED) assert.ok(self.includes(`Wallet.${name}(`), `${name} is called by no test`);
});

test('before discovery there is no wallet, no account, no chain and nothing to pick', async () => {
  const { Wallet } = await fresh({ announce: [ann('io.a', 'A')] });
  assert.deepEqual([Wallet.acc(), Wallet.chain(), Wallet.provider(), Wallet.wallets()], [null, null, null, []]);
  assert.deepEqual(Wallet.menuRows().map(r => r.kind), ['note']);
});

test('init hands the library the page\'s chain, its project, and a store under one chain-keyed key', async () => {
  const lib = standIn(), store = memStore();
  const { Wallet } = await fresh({ wc: lib, store, chain: '31337' });
  await Wallet.discover();
  const [o] = lib.made;
  assert.deepEqual([o.projectId, o.chains, o.metadata], [ID, [31337], { name: '8244', url: 'https://app.example' }]);
  assert.equal(o.store.get(), null);
  o.store.set('{"via":"relay"}');
  assert.deepEqual([...store.m], [['fwc:wallet.31337', '{"via":"relay"}']]);
  assert.equal(o.store.get(), '{"via":"relay"}');
});

test('discover lists every wallet that announced, and asks none of them anything', async () => {
  const a = wallet(), b = wallet();
  const { Wallet } = await fresh({ announce: [ann('io.a', 'A', a), ann('io.b', 'B', b), { info: { name: 'no rdns' }, provider: wallet() }] });
  await Wallet.discover();
  assert.deepEqual(Wallet.wallets().map(w => [w.id, w.name]), [['io.a', 'A'], ['io.b', 'B']]);
  assert.deepEqual([a.asks, b.asks, Wallet.acc()], [[], [], null]);
  assert.deepEqual(Wallet.menuRows(), [
    { kind: 'pick', text: 'A', id: 'io.a' }, { kind: 'pick', text: 'B', id: 'io.b' }, { kind: 'phone', text: 'phone wallet' },
  ]);
});

test('discover offers window.ethereum only when nothing announced, and a late wallet joins the menu', async () => {
  const { Wallet, calls, win } = await fresh({ ethereum: wallet(), projectId: 'none' });
  await Wallet.discover();
  assert.deepEqual(Wallet.menuRows(), [{ kind: 'pick', text: 'Browser wallet', id: 'injected' }]);
  calls.length = 0;
  win.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: ann('io.late', 'Late') }));
  assert.deepEqual(calls, ['account']);
  assert.deepEqual(Wallet.wallets().map(w => w.id), ['io.late']);
});

test('usePick connects the wallet picked, and a reload resumes it without a prompt', async () => {
  const a = wallet(), store = memStore();
  const { Wallet, calls } = await fresh({ announce: [ann('io.a', 'A', a)], store });
  await Wallet.discover();
  calls.length = 0;
  await Wallet.usePick('io.a');
  assert.deepEqual(a.asks, ['eth_requestAccounts', 'eth_chainId']);
  assert.deepEqual([Wallet.acc(), Wallet.chain()], [A, 1]);
  assert.deepEqual(calls, ['account', 'chain']);
  assert.deepEqual(Wallet.menuRows(), [{ kind: 'disconnect', text: 'disconnect' }]);
  assert.equal(JSON.parse(store.get('fwc:wallet.1')).via, 'io.a');

  const again = wallet();
  const next = await fresh({ announce: [ann('io.a', 'A', again)], store });
  await next.Wallet.discover();
  assert.deepEqual(again.asks, ['eth_accounts', 'eth_chainId']);
  assert.equal(next.Wallet.acc(), A);
});

test('usePick throws the wallet\'s refusal and leaves nothing connected', async () => {
  const a = wallet({ eth_requestAccounts: { fail: { code: 4001, message: 'no' } } }), store = memStore();
  const { Wallet } = await fresh({ announce: [ann('io.a', 'A', a)], store });
  await Wallet.discover();
  await assert.rejects(Wallet.usePick('io.a'), e => e.code === 4001);
  assert.deepEqual([Wallet.acc(), Wallet.provider()], [null, null]);
  assert.ok(!JSON.parse(store.get('fwc:wallet.1') || '{}').via);
  assert.deepEqual(Wallet.menuRows().map(r => r.kind), ['pick', 'phone']);
});

test('the wallet\'s own events move the account and the chain, with a redraw and no reload', async () => {
  const a = wallet();
  const { Wallet, calls } = await fresh({ announce: [ann('io.a', 'A', a)] });
  await Wallet.discover();
  await Wallet.usePick('io.a');
  calls.length = 0;
  a.handlers.accountsChanged[0]([B]);
  assert.deepEqual([Wallet.acc(), calls.splice(0)], [B, ['account', 'chain']]);
  a.handlers.chainChanged[0]('0x5');
  assert.deepEqual([Wallet.chain(), await Wallet.readChain(), calls.splice(0)], [5, 5, ['chain']]);
  /* The wallet withdrawing every account is the wallet disconnecting. */
  a.handlers.accountsChanged[0]([]);
  assert.deepEqual([Wallet.acc(), Wallet.chain(), calls], [null, null, ['account', 'chain']]);
});

test('send asks the wallet to sign exactly the transaction it is given', async () => {
  const seen = [], a = wallet({ eth_sendTransaction: p => { seen.push(p); return '0xhash'; } });
  const { Wallet } = await fresh({ announce: [ann('io.a', 'A', a)] });
  await Wallet.discover();
  await Wallet.usePick('io.a');
  const tx = { from: A, to: B, data: '0x' };
  assert.equal(await Wallet.send(tx), '0xhash');
  assert.deepEqual(seen, [[tx]]);
  /* The transport `pageRead` reads through is the same wallet, for its own chain and no other. */
  assert.equal(await Wallet.provider(1).request({ method: 'eth_chainId' }), '0x1');
  assert.equal(Wallet.provider(11155111), null);
});

test('send is refused while the wallet is on a chain the page was not built for', async () => {
  const a = wallet({ eth_chainId: '0x5', wallet_switchEthereumChain: { fail: { code: 4001 } } });
  const { Wallet } = await fresh({ announce: [ann('io.a', 'A', a)] });
  await Wallet.discover();
  await Wallet.usePick('io.a');
  assert.equal(Wallet.chain(), 5);
  await assert.rejects(Wallet.send({ from: A, to: B }), /chain 5/);
  assert.ok(!a.asks.includes('eth_sendTransaction'));
});

test('send asks the wallet its chain last, and refuses one that moved without saying so', async () => {
  let id = '0x1';
  const a = wallet({ eth_chainId: () => id, eth_sendTransaction: () => '0xhash' });
  const { Wallet } = await fresh({ announce: [ann('io.a', 'A', a)] });
  await Wallet.discover();
  await Wallet.usePick('io.a');
  a.asks.length = 0;
  assert.equal(await Wallet.send({ from: A, to: B }), '0xhash');
  assert.deepEqual(a.asks, ['eth_chainId', 'eth_sendTransaction']);
  /* No chainChanged event: the library still has chain 1. */
  id = '0x89'; a.asks.length = 0;
  assert.equal(Wallet.chain(), 1);
  await assert.rejects(Wallet.send({ from: A, to: B }), /on chain 137, not 1/);
  assert.deepEqual(a.asks, ['eth_chainId']);
});

test('disconnect forgets the wallet, so a reload asks it nothing', async () => {
  const a = wallet(), store = memStore();
  const { Wallet, calls } = await fresh({ announce: [ann('io.a', 'A', a)], store });
  await Wallet.discover();
  await Wallet.usePick('io.a');
  calls.length = 0;
  await Wallet.disconnect();
  assert.deepEqual([Wallet.acc(), Wallet.provider()], [null, null]);
  assert.ok(a.asks.includes('wallet_revokePermissions'));
  assert.ok(calls.includes('account') && calls.includes('chain'));

  const again = wallet();
  const next = await fresh({ announce: [ann('io.a', 'A', again)], store });
  await next.Wallet.discover();
  assert.deepEqual([again.asks, next.Wallet.acc()], [[], null]);
});

test('adopt connects the dev endpoint as the one wallet, with the account it is given or its own', async () => {
  const p = provider({ eth_chainId: '0x7a69', eth_accounts: [B] });
  const given = await fresh({ chain: '31337' });
  await given.Wallet.adopt(p, A);
  assert.deepEqual([given.Wallet.acc(), given.Wallet.chain()], [A, 31337]);
  const own = await fresh({ chain: '31337' });
  await own.Wallet.adopt(p, null);
  assert.equal(own.Wallet.acc(), B);
});

test('isPhone reads the browser\'s own flag, then the user agent, then an iPad\'s touch points', async () => {
  const cases = [
    [{ userAgentData: { mobile: false }, userAgent: PHONE.userAgent }, false],
    [{ userAgentData: { mobile: true }, userAgent: DESK.userAgent }, true],
    [PHONE, true],
    [DESK, false],
    [{ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 5 }, true],
    [{ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 0 }, false],
  ];
  for (const [nav, want] of cases) {
    const { Wallet } = await fresh({ navigator: nav });
    assert.equal(Wallet.isPhone(), want, nav.userAgent);
  }
});

test('a phone wallet is offered only with a project ID and a browser the relay works in', async () => {
  for (const [o, want] of [[{}, ['phone']], [{ projectId: 'none' }, ['note']], [{ projectId: '' }, ['note']], [{ wc: standIn({ relay: false }) }, ['note']]]) {
    const { Wallet } = await fresh({ wc: standIn(), ...o });
    await Wallet.discover();
    assert.deepEqual(Wallet.menuRows().map(r => r.kind), want, JSON.stringify(o.projectId));
  }
});

test('pair offers the code on a desktop, and the wallet apps\' links before it on a phone', async () => {
  const lib = standIn();
  const desk = await fresh({ wc: lib });
  await desk.Wallet.discover();
  desk.calls.length = 0;
  await desk.Wallet.pair();
  assert.deepEqual(desk.calls, ['account']);
  assert.deepEqual(desk.Wallet.menuRows(), [{ kind: 'code', text: lib.uri }, { kind: 'cancel', text: 'cancel' }]);

  const phone = await fresh({ wc: standIn(), navigator: PHONE });
  await phone.Wallet.discover();
  await phone.Wallet.pair();
  assert.deepEqual(phone.Wallet.menuRows().map(r => [r.kind, r.text]), [['link', 'MetaMask'], ['link', 'Any wallet'], ['code', lib.uri], ['cancel', 'cancel']]);
  assert.equal(phone.Wallet.menuRows()[0].href, 'https://metamask.app.link/wc?uri=' + encodeURIComponent(lib.uri));
});

test('a pairing the wallet takes becomes the session, and one nobody took goes back to the menu', async () => {
  const lib = standIn();
  const { Wallet, calls } = await fresh({ wc: lib });
  await Wallet.discover();
  await Wallet.pair();
  calls.length = 0;
  lib.settle({ accounts: [A], chains: [1], chain: 1, wallet: {} });
  assert.deepEqual([Wallet.acc(), Wallet.chain(), calls], [A, 1, ['account', 'chain']]);
  assert.deepEqual(Wallet.menuRows().map(r => r.kind), ['disconnect']);

  const lost = standIn(), other = await fresh({ wc: lost });
  await other.Wallet.discover();
  await other.Wallet.pair();
  other.calls.length = 0;
  lost.refuse(new Error('the pairing expired'));
  await tick();
  assert.deepEqual([other.calls, other.Wallet.menuRows()], [['account'], [{ kind: 'phone', text: 'phone wallet' }, { kind: 'said', text: 'The pairing did not finish. Pair again.' }]]);

  await other.Wallet.pair();
  assert.deepEqual(other.Wallet.menuRows().map(r => r.kind), ['code', 'cancel']);
  lost.refuse(new Error("the wallet approved no account on this page's chains"));
  await tick();
  assert.match(other.Wallet.menuRows()[1].text, /not for this page's chain \(1\)/);
});

test('disconnect withdraws a pairing still on offer', async () => {
  const lib = standIn();
  const { Wallet } = await fresh({ wc: lib });
  await Wallet.discover();
  await Wallet.pair();
  await Wallet.disconnect();
  assert.equal(lib.disconnects, 1);
  assert.deepEqual(Wallet.menuRows().map(r => r.kind), ['phone']);
});

test('resume shows a pairing a reload interrupted, and redraws', async () => {
  const lib = standIn({ pairing: 'wc:stored@2?symKey=k' });
  const { Wallet, calls } = await fresh({ wc: lib });
  await Wallet.discover();
  assert.deepEqual(Wallet.menuRows()[0], { kind: 'code', text: 'wc:stored@2?symKey=k' });
  lib.pairing = null;
  calls.length = 0;
  await Wallet.resume();
  assert.deepEqual([calls, Wallet.menuRows().map(r => r.kind)], [['account', 'chain'], ['phone']]);
});

test('idle: a wallet nobody connected answers a read on the page\'s chain, and hands over no account', async () => {
  const a = wallet({ eth_call: '0xaa' }), { Wallet } = await fresh({ announce: [ann('io.a', 'A', a)] });
  await Wallet.discover();
  const list = Wallet.idle();
  assert.equal(list.length, 1);
  assert.equal(await list[0].request({ method: 'eth_call', params: [] }), '0xaa');
  assert.deepEqual([a.asks, Wallet.acc()], [['eth_chainId', 'eth_call'], null]);
});

test('idle: a wallet on another chain is never asked the read', async () => {
  const a = wallet({ eth_chainId: '0x2105', eth_call: '0xaa' }), { Wallet } = await fresh({ announce: [ann('io.a', 'A', a)] });
  await Wallet.discover();
  await assert.rejects(Wallet.idle()[0].request({ method: 'eth_call' }), /on chain 8453/);
  assert.deepEqual(a.asks, ['eth_chainId']);
});

test('idle: nothing once a wallet is connected, and window.ethereum only when nothing announced', async () => {
  const { Wallet } = await fresh({ announce: [ann('io.a', 'A'), ann('io.b', 'B')], ethereum: wallet() });
  await Wallet.discover();
  assert.equal(Wallet.idle().length, 2);
  await Wallet.usePick('io.a');
  assert.deepEqual(Wallet.idle(), []);
  const only = await fresh({ ethereum: wallet({ eth_call: '0xbb' }) });
  await only.Wallet.discover();
  assert.equal(await only.Wallet.idle()[0].request({ method: 'eth_call' }), '0xbb');
});
