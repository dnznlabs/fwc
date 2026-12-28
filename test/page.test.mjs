/* The rules the shipped page keeps. These are source tests and not behaviour tests on purpose: each
   one is a rule about every call site in the document, present and future, and a rule of that shape
   cannot be held by exercising one path.

   Two readings of the page. The rules about the wallet and the store read the inlined document, the
   one `inline()` in app/bundle.mjs composes from every source file: what they guard lives in
   wallet.js as much as in index.html, and a rule read off one file passes in silence once the code
   it guards moves to another. The rules about this page's own markup and its own endpoint table
   read app/src/index.html, where both live.

   Everything here reads with the DEV fences removed, because that is what ships: app/build.mjs
   strips a DEV-fenced block unless the build is --dev, and the dev overrides deliberately break some
   of these rules — the dev endpoint is also the dev wallet. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Model from '../app/src/model.js';
import { inline, stripDev, ours, VENDOR } from '../app/bundle.mjs';

const APP = join(dirname(fileURLToPath(import.meta.url)), '..', 'app/src');
const RAW = readFileSync(join(APP, 'index.html'), 'utf8');
const FENCE = '/*' + 'DEV' + '*/';
const FENCES = RAW.split(FENCE).length - 1;
const SRC = RAW.replace(/\/\*DEV\*\/[\s\S]*?\/\*DEV\*\//g, '');
/* The same two passes app/build.mjs makes, for the tests that scan code rather than text: block
   comments and whole-line // comments hold backticks and method names of their own, and a comment
   is not a call site. A trailing // comment carrying a backtick would still confuse the template
   scan below; it would read as an unexplained interpolation and fail, which is the safe direction. */
const code = text => text.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map(l => l.replace(/^\s+/, '')).filter(l => l && !l.startsWith('//')).join('\n');
const CODE = code(SRC);
/* The inlined document, the same three ways, without the vendored wallet library (app/src/wc44/):
   these are rules about the code this project writes, and the library is published code taken
   whole. It asks a wallet for its accounts and its chain, opens the relay's socket, and has a
   `localStorage` adapter the page never calls. What the page hands it and asks of it is wallet.js,
   which is read here like the rest. */
const DOC_ALL = inline(APP);
const VENDOR_FENCES = DOC_ALL.split(VENDOR).length - 1;
const DOC_RAW = ours(DOC_ALL);
const DOC_FENCES = DOC_RAW.split(FENCE).length - 1;
const DOC = stripDev(DOC_RAW);
const DOC_CODE = code(DOC);

test('the DEV fences are paired, and this file reads the document without them', () => {
  /* Both anchors, counted: a fence renamed on one side would otherwise leave every test below
     scanning either the whole document or none of it, in silence. */
  assert.ok(FENCES >= 2 && FENCES % 2 === 0, `index.html has ${FENCES} DEV fence markers: they come in pairs`);
  assert.ok(SRC.length < RAW.length, 'nothing was stripped');
  assert.ok(!SRC.includes(FENCE), 'a DEV fence survived the strip');
  assert.ok(DOC_FENCES >= FENCES && DOC_FENCES % 2 === 0, `the inlined document has ${DOC_FENCES} DEV fence markers: they come in pairs`);
  assert.ok(!DOC.includes(FENCE), 'a DEV fence survived the strip of the inlined document');
});

test('the vendored library is fenced on both sides, and this file reads the document without it', () => {
  /* Two modules, wc44.js and qr.js, each between a pair: a fence lost on one side would have every
     test below scanning the library as this project's code, or skipping the page's own. */
  assert.equal(VENDOR_FENCES, 4, `the inlined document has ${VENDOR_FENCES} vendor fence markers: two modules, a pair each`);
  assert.ok(DOC_ALL.includes('const WC44=(()=>{') && DOC_ALL.includes('const QR=(()=>{'), 'a vendored module is not in the document');
  assert.ok(!DOC_RAW.includes('const WC44=') && !DOC_RAW.includes('const QR=') && !DOC_RAW.includes(VENDOR), 'vendored code survived the cut');
  assert.ok(DOC_RAW.includes('const Wallet = (() => {') && DOC_RAW.includes('const App = (() => {'), 'the cut took the page\'s own code');
});

test('the wallet is asked to send a transaction and, just before it, its chain, and nothing else', () => {
  /* Its accounts are the library's to ask; this page's own code asks for the send, and for the
     chain as the last thing before it. */
  const ALLOWED = ['eth_sendTransaction', 'eth_chainId'];
  /* Every `.request(` in the document, classified by the expression it is called on. A gate that
     matched the spelling `W.request(` alone would pass an alias: two lines, `const w = W;` and
     `w.request({ method: 'eth_call' })`, ask the wallet for a read and name the wallet nowhere. So
     the receivers are an allowlist of their own, and a fourth one fails here rather than reading
     the chain through the wallet in silence.

     One receiver is allowed by where it is rather than by its name: `provider`, inside model.js,
     which holds no wallet and is handed whatever transport its caller chooses. Outside model.js the
     same spelling fails like any other. */
  /* `reader`, in chain.js, is the page's `pageRead`: the one transport every read is asked of. By
     the project's decision (docs/ROADMAP.md) it asks a connected wallet on this chain first, so a
     read does reach the wallet -- through that one name, in the order `Model.readOrder` gives, and
     with an endpoint behind it. Nothing else may. */
  const ON_WALLET = /\bW$/, ON_PAGE = /\b(pageRead\(\)|reader)$/, ON_ONEOFF = /\bModel\.rpcProvider\([^;]*\)$/, ON_HANDED = /\bprovider$/, ON_IDLE = /\bidle$/;
  /* `idle`, inside wallet.js, is a wallet nobody connected, read through when no endpoint answered. It
     is handed `pageRead`'s own ask and its chain is asked first; test/wallet.test.mjs holds both. */
  const WALLET_AT = DOC_CODE.indexOf('const Wallet = (() => {'), WALLET_END = DOC_CODE.indexOf('</script>', WALLET_AT);
  const MODEL_AT = DOC_CODE.indexOf('const Model = (() => {'), MODEL_END = DOC_CODE.indexOf('</script>', MODEL_AT);
  assert.ok(MODEL_AT >= 0 && MODEL_END > MODEL_AT, 'model.js is not where the inlined document should have it');
  const inModel = i => i > MODEL_AT && i < MODEL_END;
  const sites = [...DOC_CODE.matchAll(/\.request\(/g)]
    .map(m => ({ i: m.index, at: m.index + '.request'.length, before: DOC_CODE.slice(Math.max(0, m.index - 60), m.index) }));
  assert.ok(sites.length >= 3, `${sites.length} .request( calls found: the scan is probably not matching`);
  const calls = [];
  for (const s of sites) {
    const kind = ON_WALLET.test(s.before) ? 'wallet'
      : ON_PAGE.test(s.before) || ON_ONEOFF.test(s.before) || (inModel(s.i) && ON_HANDED.test(s.before)) || (s.i > WALLET_AT && s.i < WALLET_END && ON_IDLE.test(s.before)) ? 'endpoint' : null;
    assert.ok(kind, `.request( is called on something this test does not name: …${s.before.slice(-44)}.request(`);
    if (kind === 'wallet') calls.push(s);
  }
  assert.equal(calls.length, 2, `${calls.length} wallet asks found, where wallet.js has the send and the chain before it: the scan is probably not matching`);
  /* Every ask, not only the ones spelled with a literal: a method built from a variable would read
     as no ask at all. */
  for (const s of calls) {
    const m = /^\(\{\s*method:\s*'([^']*)'/.exec(DOC_CODE.slice(s.at));
    assert.ok(m, `a wallet ask names no literal method: …${s.before.slice(-44)}.request${DOC_CODE.slice(s.at, s.at + 40)}`);
    assert.ok(ALLOWED.includes(m[1]) || m[1].startsWith('wallet_'), `the wallet is asked for ${m[1]}: reads go through pageRead()`);
  }
  /* The transport taken off the wallet is the case no receiver scan can see, so it is refused
     twice: `W.request` is only ever called, never bound or assigned, and `request` is never
     destructured out of anything. */
  for (const m of DOC_CODE.matchAll(/\bW\.request\b(.?)/g)) {
    assert.equal(m[1], '(', `W.request is captured rather than called: W.request${m[1]}`);
  }
  assert.deepEqual([...DOC_CODE.matchAll(/\{[^{}]*\brequest\b[^{}]*\}\s*=[^=]/g)].map(m => m[0].trim()), [],
    'request is destructured off a provider: an ask through it names no receiver');
});

test('the page itself never asks a wallet to change network', () => {
  /* The library asks a browser wallet back to the page's chain, once, when the visitor connects on
     another one. That is the only ask: this page's own code names no switch, by the method or by
     the library's call for it. */
  assert.ok(!DOC_RAW.includes('wallet_switchEthereumChain'), 'wallet_switchEthereumChain is back in the page');
  assert.ok(!/\bW\.switch\(/.test(DOC_RAW), 'the page asks the library to switch chain');
});

test('localStorage is reached through the one store helper, with keys from Model.storeKey', () => {
  const marks = [...DOC.matchAll(/\/\*store\*\//g)];
  assert.equal(marks.length, 2, 'the store helper needs both of its anchors');
  const from = marks[0].index, to = marks[1].index;
  const sites = [...DOC.matchAll(/localStorage\./g)].map(m => m.index);
  assert.equal(sites.length, 2, `${sites.length} localStorage calls: the helper has a get and a set`);
  for (const at of sites) assert.ok(at > from && at < to, 'a localStorage call sits outside the store helper');

  const decls = [...DOC.matchAll(/\b(K_[A-Z_]+) = Model\.storeKey\('([a-z-]+)'(, [^)]*)?\)/g)];
  assert.ok(decls.length >= 3, `${decls.length} keys built by Model.storeKey`);
  /* The ruling of handbook#108: a value read from or about a chain is keyed by chain id, and a
     preference is not — a visitor's theme does not change when they change chain. */
  const unkeyed = decls.filter(m => !m[3]).map(m => m[2]).sort();
  assert.deepEqual(unkeyed, ['read-order', 'theme']);
  /* The wallet's session is on the page's chain, so its key carries the chain. */
  assert.deepEqual(decls.filter(m => m[3]).map(m => m[2]).sort(), ['activity', 'endpoint', 'last-read', 'pieces', 'tokens', 'wallet']);

  assert.equal(Model.storeKey('theme'), 'fwc:theme');
  const names = decls.map(m => m[1]);
  for (const m of DOC.matchAll(/store\.(?:get|set)\(([^,)]+)/g)) {
    const arg = m[1].trim();
    assert.ok(names.includes(arg), `store key ${arg} is not built by Model.storeKey`);
  }
});

test('the page escapes with the one shared sink', () => {
  /* There is one escape, the shared one that drops bidi controls, and no view defines another.
     That every interpolation goes through it is test/escape.test.mjs. */
  assert.ok(CODE.includes('const esc = Model.esc;'), 'the page no longer takes its escape from Model');
  assert.equal([...DOC_CODE.matchAll(/\bfunction esc\(|\besc = (?!Model\.esc)/g)].length, 1, 'a second escape is defined somewhere');
  assert.ok([...CODE.matchAll(/\besc\(/g)].length >= 100, 'the views call esc far less than they did: the scan is probably not matching');
});

test('the page itself makes no request but JSON-RPC to its endpoints and the wallet', () => {
  /* The library's relay socket is the one other connection, opened only for a phone wallet: by a
     pairing the visitor starts, or a session or pairing stored from before. */
  /* One `fetch` ships, in chain.js, and it posts to an endpoint from the table. A second one is a
     new place the page talks to. */
  const fetches = [...DOC_CODE.matchAll(/\bfetch\(/g)];
  assert.equal(fetches.length, 1, `${fetches.length} fetch calls ship`);
  for (const bad of ['XMLHttpRequest', 'sendBeacon', 'WebSocket', 'EventSource', 'importScripts']) assert.ok(!DOC_CODE.includes(bad), `${bad} is in the page`);
  /* Nothing is loaded from elsewhere: every image, font and style is in the document. */
  const loads = [...DOC.matchAll(/(?:src|href)=["'](https?:)?\/\/[^"']*["']/g)].map(m => m[0]).filter(m => !/^href=/.test(m));
  assert.deepEqual(loads, []);
  assert.doesNotMatch(DOC, /url\(\s*["']?https?:/);
});

test('nothing from the prototype\'s demo or its hosting ships', () => {
  for (const gone of ['Snapshot', 'createLocalChain', 'SHOW_MOCK', 'claude.ai', 'data:image/png', 'CryptoPunks']) assert.ok(!DOC.includes(gone), `${gone} is back in the page`);
});

test('the type is the brand\'s one font file, byte for byte', () => {
  const m = /url\("data:font\/woff2;base64,([A-Za-z0-9+/=]+)"\)/.exec(DOC);
  assert.ok(m, 'the page carries no inline font');
  const font = readFileSync(join(APP, '..', '..', 'branding/v1/assets/jetbrains-mono-500-subset.woff2'));
  assert.ok(Buffer.from(m[1], 'base64').equals(font), 'the inlined font is not branding/v1/assets/jetbrains-mono-500-subset.woff2');
  assert.equal([...DOC.matchAll(/@font-face/g)].length, 1);
});

test('no rule in theme.css sits after its closing tag, where a browser reads it as text', () => {
  const css = readFileSync(new URL('../app/src/theme.css', import.meta.url), 'utf8');
  assert.equal(css.split('</style>').length, 2);
  assert.equal(css.split('</style>')[1].trim(), '');
});
