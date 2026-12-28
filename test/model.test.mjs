/* app/src/model.js, the logic the page has that needs no DOM. Every exported function is named in
   COVERED below and in a test, and the first test fails on one that is not. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Model from '../app/src/model.js';

const SRC = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'app/src/model.js'), 'utf8');
const COVERED = ['chainHref', 'clock', 'dayFloor', 'endpoint', 'errText', 'esc', 'ext', 'isPruned', 'isThrottle', 'isWrappedRefusal',
  'ledgerRow', 'logs', 'nodeSentence', 'pack', 'plainName', 'rangeCap', 'readOrder', 'readSays', 'readThrough', 'revertData', 'rpcProvider',
  'safeLink', 'secs', 'shaped', 'storeKey', 'unpack', 'windows'];

test('every function in model.js is exported, and every export is covered here', () => {
  const exported = Object.keys(Model).filter(k => typeof Model[k] === 'function').sort();
  /* From the other side, so a helper added and left unexported fails here too. */
  const declared = [...SRC.matchAll(/^  (?:async )?function (\w+)\(/gm)].map(m => m[1]).sort();
  assert.deepEqual(exported, declared);
  assert.deepEqual(exported, COVERED);
  const self = readFileSync(fileURLToPath(import.meta.url), 'utf8');
  for (const name of COVERED) assert.ok(self.includes(`Model.${name}(`), `${name} is called by no test`);
});

test('esc escapes markup and quotes, and drops bidi controls', () => {
  assert.equal(Model.esc(`<img src=x onerror="a('b')">&`), '&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;');
  assert.equal(Model.esc('a\u202Eb\u2066c\u2069d'), 'abcd');
  assert.equal(Model.esc(null), '');
});
test('shaped accepts 20 bytes for an address and 32 for a hash, and fails closed', () => {
  const a = '0x' + 'aB'.repeat(20), h = '0x' + '11'.repeat(32);
  assert.ok(Model.shaped('address', a) && Model.shaped('tx', h) && Model.shaped('hash', h));
  for (const bad of [a + '"', a.slice(0, -2), h, '"><img src=x>', null]) assert.equal(Model.shaped('address', bad), false);
  assert.equal(Model.shaped('tx', a), false);
  assert.equal(Model.shaped('block', h), false);
});
test('safeLink admits http and https and nothing else', () => {
  assert.equal(Model.safeLink('https://example.org/a?b=1'), 'https://example.org/a?b=1');
  assert.equal(Model.safeLink('http://example.org'), 'http://example.org/');
  for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'web3://0x00/', '/relative', '', null]) assert.equal(Model.safeLink(bad), null);
});
test('plainName admits lowercase ASCII labels up to 64 characters', () => {
  assert.ok(Model.plainName('vitalik.eth') && Model.plainName('a-1.b.eth'));
  for (const bad of ['Vitalik.eth', 'vіtalik.eth', 'a\u200Bb.eth', 'eth', 'a b.eth', 'a'.repeat(61) + '.eth']) assert.equal(Model.plainName(bad), false);
  assert.ok(Model.plainName('a'.repeat(60) + '.eth'));
});
const EXPLORER = 'https://sepolia.etherscan.io';
test('ext links a shaped value and prints an unshaped one as text alone', () => {
  const a = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8', h = '0x' + '11'.repeat(32);
  assert.equal(Model.ext('address', a, 'short', EXPLORER),
    `<a href="https://sepolia.etherscan.io/address/${a}" target="_blank" rel="noopener noreferrer" title="${a}">short</a>`);
  assert.equal(Model.ext('tx', h, null, EXPLORER),
    `<a href="https://sepolia.etherscan.io/tx/${h}" target="_blank" rel="noopener noreferrer" title="${h}">${h}</a>`);
  /* No explorer, an explorer that is not an http(s) URL, and a kind no explorer has a path for:
     a span carrying the whole value, never an href. */
  for (const e of [undefined, '', 'javascript:alert(1)', 'data:text/html,x']) {
    assert.equal(Model.ext('address', a, 'short', e), `<span title="${a}">short</span>`);
  }
  assert.equal(Model.ext('hash', h, 'short', EXPLORER), `<span title="${h}">short</span>`);
  /* Unshaped: escaped text and nothing else. The value reaches no attribute and no URL, and a
     kind ext does not name fails closed even when the value is well formed. */
  for (const bad of ['0x" onmouseover=alert(1) x="', a.slice(0, -2), null, '<img src=x>']) {
    assert.equal(Model.ext('address', bad, 'short', EXPLORER), Model.esc(bad));
  }
  assert.equal(Model.ext('block', h, 'short', EXPLORER), Model.esc(h));
  assert.ok(!/href|title/.test(Model.ext('address', '0x"><script>', 'x', EXPLORER)));
});
/* The two tests below read ledgerRow's *output*. They are here, and not in page.test.mjs, because
   the thing that went wrong with this row twice was invisible to a test that reads source: a call
   site that forgot `esc` looked exactly like one that did not, and escaping the parameter instead
   printed the explorer link as angle brackets while every source test stayed green. */
test('ledgerRow builds the link from its parts, so the row carries one anchor and no escaped one', () => {
  const a = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8';
  const row = Model.ledgerRow('number', { text: 'Counter at ', kind: 'address', value: a, label: 'short', explorer: EXPLORER }, '7');
  /* Exactly one anchor, and not one escaped anchor. Escaping an already-built link is the failure
     this shape exists to make impossible, and it is only ever visible in the output. */
  assert.equal((row.match(/<a /g) || []).length, 1, row);
  assert.ok(!row.includes('&lt;a'), row);
  assert.ok(row.includes(`Counter at <a href="https://sepolia.etherscan.io/address/${a}"`), row);
  assert.ok(row.includes('<div class="n">7</div>'), row);
  /* A caller that passes parts with an unshaped value still gets no attribute: ledgerRow adds
     nothing to ext's own refusal. */
  const unshaped = Model.ledgerRow('number', { text: 'at ', kind: 'address', value: '0x" onmouseover=alert(1) x="', label: 'x', explorer: EXPLORER }, '7');
  assert.ok(!unshaped.includes('<a '), unshaped);
  assert.ok(!/href=|title=/.test(unshaped), unshaped);
  assert.ok(unshaped.includes('at 0x&quot; onmouseover=alert(1) x=&quot;'), unshaped);
});
test('ledgerRow escapes every value handed to it, so no call site can forget', () => {
  const bad = '<img src=x onerror=1>';
  /* The error row the page paints when a read is refused: the sub is a provider's sentence and the
     value is the page's own word. Both go through the builder, and both come back escaped. */
  const row = Model.ledgerRow('number', bad, bad, 'err');
  assert.ok(!row.includes('<img'), row);
  assert.equal((row.match(/&lt;img src=x onerror=1&gt;/g) || []).length, 2, row);
  assert.ok(row.includes('<div class="row err">'), row);
  /* The key and the class are values too, and a quote in the class would end the attribute. */
  const attr = Model.ledgerRow('" onload=1', 'x', 'y', '" onload=1');
  assert.ok(!attr.includes('" onload=1"'), attr);
  assert.ok(attr.includes('&quot; onload=1'), attr);
  /* Nothing to say is an empty row, not the word undefined. */
  assert.ok(!Model.ledgerRow(null, null, null, null).includes('undefined'));
});
test('chainHref rewrites the chain a URL names, and refuses a host it does not know', () => {
  assert.equal(Model.chainHref('https://app.example/11155111/x?q=1#/docs', 11155111, 1),
    'https://app.example/1/x?q=1#/docs');
  assert.equal(Model.chainHref('https://0xabc.11155111.w3link.io/#/docs', '11155111', '1'),
    'https://0xabc.1.w3link.io/#/docs');
  for (const no of ['https://example.org/#/docs', 'https://1.2.3.4/#/', 'https://app.11155111.io/', 'not a url']) {
    assert.equal(Model.chainHref(no, 11155111, 1), null);
  }
});
test('storeKey scopes a chain-bound value and leaves a preference alone', () => {
  assert.equal(Model.storeKey('seen', 11155111), 'fwc:seen.11155111');
  for (const name of ['theme', 'wallet', 'off']) assert.equal(Model.storeKey(name), 'fwc:' + name);
  assert.equal(Model.storeKey('theme', ''), 'fwc:theme');
  assert.equal(Model.storeKey('theme', null), 'fwc:theme');
});

test('revertData reads the bytes at both depths and nothing else', () => {
  assert.equal(Model.revertData({ code: 3, message: 'execution reverted', data: '0x30cd7471' }), '0x30cd7471');
  assert.equal(Model.revertData({ code: -32603, message: 'Internal JSON-RPC error.', data: { code: 3, data: '0x30cd7471' } }), '0x30cd7471');
  for (const none of [{ code: -32000, message: 'insufficient funds' }, { data: { message: 'nonce too low' } }, { data: '<html>' }, null]) assert.equal(Model.revertData(none), null);
});
test('errText joins a message from each depth', () => {
  assert.equal(Model.errText({ message: 'a', data: { message: 'b' }, cause: { message: 'c' } }), 'a · b · c');
  assert.equal(Model.errText(null), '');
});
test('nodeSentence keeps what a node said and drops what says nothing', () => {
  assert.equal(Model.nodeSentence('execution reverted: insufficient funds for gas * price + value.'), 'insufficient funds for gas * price + value');
  assert.equal(Model.nodeSentence('Internal JSON-RPC error.'), null);
  assert.equal(Model.nodeSentence('{"code":-32000,"message":"nonce too low"}'), 'nonce too low');
  assert.equal(Model.nodeSentence(''), null);
  assert.ok(Model.nodeSentence('x'.repeat(40) + ' ' + 'y'.repeat(80)).length <= 101);
});

const res = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => { if (typeof body === 'string') throw new SyntaxError('not JSON'); return body; } });
test('rpcProvider turns an HTML body and an HTTP error into a sentence with the status', async () => {
  const ask = (status, body) => Model.rpcProvider('http://x', async () => res(status, body)).request({ method: 'eth_blockNumber', params: [] });
  assert.equal(await ask(200, { result: '0x1' }), '0x1');
  assert.equal(await ask(200, { result: null }), null);
  await assert.rejects(ask(429, '<html>slow down</html>'), e => e.message === 'the RPC endpoint answered HTTP 429' && e.data.httpStatus === 429);
  await assert.rejects(ask(200, '<html>'), e => e.message === 'the RPC endpoint sent no result');
  await assert.rejects(ask(200, {}), e => e.message === 'the RPC endpoint sent no result');
  await assert.rejects(ask(200, { error: { code: -32005, message: 'rate limit exceeded' } }), e => e.code === -32005);
});

test('windows covers a range exactly once', () => {
  assert.deepEqual(Model.windows(1, 10, 4), [[1, 4], [5, 8], [9, 10]]);
  assert.deepEqual(Model.windows(5, 5, 100), [[5, 5]]);
  assert.deepEqual(Model.windows(6, 5, 100), []);
  assert.deepEqual(Model.windows(1, 10, 0), []);
});
test('the refusal classifiers read the measured shapes', () => {
  assert.equal(Model.rangeCap('exceed maximum block range: 50000'), 50000);
  assert.equal(Model.rangeCap('eth_getLogs is limited to a 200 range'), 200);
  /* eth.drpc.org's, 2026-12-23, and the same sentence as a fork of it hands it on. */
  assert.equal(Model.rangeCap('ranges over 100 blocks are not supported on free plan'), 100);
  assert.equal(Model.rangeCap('Fork Error: Transport(HttpError(HttpError { status: 400, body: "{\\"error\\":{\\"message\\":\\"ranges over 100 blocks are not supported on free plan\\",\\"code\\":35}}" }))'), 100);
  /* A grouped figure is the whole figure, and this wording is one a listed endpoint uses. */
  assert.equal(Model.rangeCap('exceed maximum block range: 10,000'), 10000);
  assert.equal(Model.rangeCap('block range must not exceed 25 blocks'), 25);
  assert.equal(Model.rangeCap('pruned history unavailable'), null);
  assert.ok(Model.isPruned('4444 pruned history unavailable') && !Model.isPruned('rate limit exceeded'));
  const wrapped = { code: -32080, message: 'RPC endpoint returned HTTP client error.', data: { httpStatus: 413, cause: null } };
  assert.ok(Model.isWrappedRefusal(wrapped) && Model.isWrappedRefusal({ data: { httpStatus: 413 } }));
  assert.ok(!Model.isWrappedRefusal('RPC endpoint returned HTTP client error.') && !Model.isWrappedRefusal({ code: -32000 }));
  assert.ok(Model.isThrottle('25/second request limit reached') && Model.isThrottle('', { data: { httpStatus: 429 } }));
  assert.ok(!Model.isThrottle('eth_getLogs is limited to a 429 range'));
});

/** A chain of `head` blocks with one log per block, behind an endpoint that refuses by `rule`. */
function endpoint(rule) {
  const asked = [];
  return {
    asked,
    request: async ({ params }) => {
      const a = parseInt(params[0].fromBlock, 16), b = parseInt(params[0].toBlock, 16);
      asked.push(b - a + 1);
      const refusal = rule(a, b, asked.length);
      if (refusal) throw refusal;
      return Array.from({ length: b - a + 1 }, (_, i) => ({ blockNumber: a + i }));
    },
  };
}
const blocks = r => r.logs.map(l => l.blockNumber).sort((x, y) => x - y);
const span = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

test('logs reads a whole range when nothing refuses', async () => {
  const p = endpoint(() => null);
  const r = await Model.logs(p, { address: '0x00' }, 1, 2500, { window: 1000 });
  assert.deepEqual(blocks(r), span(1, 2500));
  assert.deepEqual([r.partial, r.wall], [null, null]);
});
test('logs shrinks to the cap a refusal names, and never grows back', async () => {
  const p = endpoint((a, b) => b - a + 1 > 200 ? { code: -32614, message: 'eth_getLogs is limited to a 200 range' } : null);
  const r = await Model.logs(p, {}, 1, 3000, { window: 1000 });
  assert.deepEqual(blocks(r), span(1, 3000));
  const firstSmall = p.asked.findIndex(n => n <= 200);
  assert.ok(p.asked.slice(firstSmall).every(n => n <= 200), 'a window grew after it shrank');
});
test('logs never widens its window to a cap wider than the window', async () => {
  /* The refusal names 5000 while the window is 100: the named cap is not the deciding term, the halving is. */
  const p = endpoint((a, b) => b - a + 1 > 50 ? { code: -32614, message: 'eth_getLogs is limited to a 5000 range' } : null);
  const r = await Model.logs(p, {}, 1, 3000, { window: 100, budget: 200 });
  assert.deepEqual(blocks(r), span(1, 3000));
  assert.ok(p.asked.every(n => n <= 100), 'a window grew past the one the call started with: ' + Math.max(...p.asked));
  assert.ok(p.asked.includes(50), 'a wider cap must halve');
});
test('logs halves on a refusal a wallet rewrote, which names nothing', async () => {
  const wrapped = { code: -32080, message: 'RPC endpoint returned HTTP client error.', data: { httpStatus: 413, cause: null } };
  const p = endpoint((a, b) => b - a + 1 > 200 ? wrapped : null);
  const r = await Model.logs(p, {}, 1, 1600, { window: 1000, budget: 100 });
  assert.deepEqual(blocks(r), span(1, 1600));
  assert.ok(p.asked.includes(500) && p.asked.includes(250) && p.asked.includes(125));
});
test('logs bisects a pruned refusal down to the first block still served', async () => {
  const p = endpoint(a => a < 1000 ? { code: 4444, message: 'pruned history unavailable' } : null);
  const r = await Model.logs(p, {}, 1, 3000, { window: 1024, budget: 400 });
  assert.deepEqual(blocks(r), span(1000, 3000));
  assert.equal(r.partial, 1000);
  assert.deepEqual([r.wall.kind, r.wall.block], ['prune', 1000]);
});
test('logs stops at a throttle with what it read, and at the budget with a boundary', async () => {
  const p = endpoint((a, b, n) => n > 4 ? { code: -32005, message: 'rate limit exceeded' } : null);
  const r = await Model.logs(p, {}, 1, 3000, { window: 100 });
  assert.deepEqual(blocks(r), span(2601, 3000));
  assert.deepEqual([r.partial, r.wall.kind], [2601, 'throttle']);
  const q = await Model.logs(endpoint(() => null), {}, 1, 3000, { window: 100, budget: 8 });
  assert.deepEqual([q.partial, q.wall, q.logs.length], [2201, null, 800]);
});
test('logs stops at a refusal nobody recognises and keeps what is above it', async () => {
  const p = endpoint(a => a < 2001 ? { code: 35, message: 'method not available on this plan' } : null);
  const r = await Model.logs(p, {}, 1, 3000, { window: 500, inflight: 2 });
  assert.deepEqual(blocks(r), span(2001, 3000));
  assert.deepEqual([r.partial, r.wall.kind], [2001, 'refusal']);
});
test('logs tries a wide window again at a width every endpoint takes before it calls a refusal final', async () => {
  /* A read goes through several sources and only the last one's words come back: a timeout, or a
     sentence about a plan, on a window the others refused for its width. */
  for (const message of ['The operation timed out.', 'Archive requests require a personal token']) {
    const p = endpoint((a, b) => b - a + 1 > 1000 ? { message } : null);
    const r = await Model.logs(p, {}, 1, 7200);
    assert.deepEqual(blocks(r), span(1, 7200), message);
    assert.deepEqual([r.partial, r.wall], [null, null]);
    assert.ok(p.asked.slice(4).every(n => n <= 1000), 'a window grew back');
  }
});
test('logs takes an answer that is no list as a refusal, not as a crash', async () => {
  await assert.rejects(Model.logs({ request: async () => null }, {}, 1, 3000), /no list of logs/);
});
test('logs throws only when not one window was answered, including under a nonsense cap', async () => {
  await assert.rejects(Model.logs(endpoint(() => ({ message: 'rate limit exceeded' })), {}, 1, 3000), /rate limit exceeded/);
  await assert.rejects(Model.logs(endpoint(() => ({ message: 'eth_getLogs is limited to a 0 range' })), {}, 1, 3000), /limited to a 0 range/);
  await assert.rejects(Model.logs(endpoint(() => { const e = new Error('boom'); return e; }), {}, 1, 3000), /boom/);
});
test('each call has its own budget', async () => {
  const p = endpoint(() => null);
  const a = await Model.logs(p, { topics: ['0x01'] }, 1, 3000, { window: 100, budget: 5 });
  const b = await Model.logs(p, { topics: [['0x01', '0x02']] }, 1, 3000, { window: 100, budget: 5 });
  assert.deepEqual([a.logs.length, b.logs.length, p.asked.length], [500, 500, 10]);
});

/** A chain whose block `n` was mined at `at(n)` seconds, behind an endpoint that counts header
    reads. `missing(n)` makes a header answer null, as a pooled backend that is behind does. */
function headers({ at, missing = () => false, fail = false }) {
  const asked = [];
  return {
    asked,
    request: async ({ method, params }) => {
      assert.equal(method, 'eth_getBlockByNumber');
      if (fail) throw { code: -32005, message: 'rate limit exceeded' };
      const n = parseInt(params[0], 16);
      asked.push(n);
      return missing(n) ? null : { number: params[0], timestamp: '0x' + Math.floor(at(n)).toString(16) };
    },
  };
}
const DAY = 86400, T0 = 1_800_000_000;
const steady = sec => n => T0 + n * sec;

test('dayFloor finds a day from timestamps, on a 12-second chain and a 0.2-second one alike', async () => {
  for (const [sec, head, nominal] of [[12, 5_000_000, 12], [0.2, 30_000_000, 0.2]]) {
    const p = headers({ at: steady(sec) });
    const r = await Model.dayFloor(p, head, 1, { nominal });
    assert.equal(r.exact, true);
    /* Within the minute the search settles for. */
    assert.ok(Math.abs((head - r.block) * sec - DAY) <= 60, `${sec}s chain: ${head - r.block} blocks back`);
    assert.ok(p.asked.length <= 6, `${sec}s chain: ${p.asked.length} header reads`);
  }
});
test('dayFloor corrects a seed that is wrong tenfold either way', async () => {
  for (const nominal of [1.2, 120]) {
    const p = headers({ at: steady(12) });
    const r = await Model.dayFloor(p, 5_000_000, 1, { nominal });
    assert.equal(r.exact, true);
    assert.ok(Math.abs((5_000_000 - r.block) * 12 - DAY) <= 60, `nominal ${nominal}: ${5_000_000 - r.block} blocks back`);
    assert.ok(p.asked.length <= 8, `nominal ${nominal}: ${p.asked.length} header reads`);
  }
  /* No nominal at all is 12 seconds, and the same search. */
  const r = await Model.dayFloor(headers({ at: steady(2) }), 5_000_000, 1);
  assert.ok(Math.abs((5_000_000 - r.block) * 2 - DAY) <= 60);
});
test('dayFloor bisects a chain whose rate changed inside the bracket, and still lands', async () => {
  /* A chain that sat idle for most of its life and then mined a block a second: every secant step
     overshoots, so the four are spent and the bisection finishes. */
  const head = 1_000_000, at = n => (n < 900_000 ? T0 + n * 0.001 : T0 + 900 + (n - 900_000) * 2);
  const r = await Model.dayFloor(headers({ at }), head, 1, { nominal: 12 });
  assert.equal(r.exact, true);
  assert.ok(at(r.block) >= at(head) - DAY - 60 && at(r.block - 1) < at(head) - DAY + 60, `landed on ${r.block}`);
});
test('dayFloor reads a history younger than a day whole, for two header reads', async () => {
  const p = headers({ at: steady(12) });
  assert.deepEqual(await Model.dayFloor(p, 4_000, 100, { nominal: 12 }), { block: 100, exact: true });
  assert.deepEqual(p.asked, [4_000, 100]);
  /* A dev chain that mines on demand: ten blocks in one second. */
  assert.deepEqual(await Model.dayFloor(headers({ at: n => T0 + n / 10 }), 10, 0), { block: 0, exact: true });
});
test('dayFloor never goes below the floor it was given', async () => {
  const r = await Model.dayFloor(headers({ at: steady(12) }), 5_000_000, 4_999_000, { nominal: 12 });
  assert.deepEqual(r, { block: 4_999_000, exact: true });
});
test('dayFloor steps around a header one backend does not have', async () => {
  const head = 5_000_000, seed = head - 7200;
  const p = headers({ at: steady(12), missing: n => n === head || n === seed });
  const r = await Model.dayFloor(p, head, 1, { nominal: 12 });
  assert.equal(r.exact, true);
  assert.ok(Math.abs((head - r.block) * 12 - DAY) <= 60);
});
test('dayFloor falls back to the seed, marked inexact, when no header answers or a read throws', async () => {
  const none = headers({ at: steady(12), missing: () => true });
  assert.deepEqual(await Model.dayFloor(none, 5_000_000, 1, { nominal: 12 }), { block: 5_000_000 - 7200, exact: false });
  /* Five reads against each end of the bracket, and no more: the two anchors are clamped. */
  assert.equal(none.asked.length, 10);
  assert.deepEqual(await Model.dayFloor(headers({ at: steady(12), fail: true }), 5_000_000, 1, { nominal: 0.2 }), { block: 5_000_000 - 432000, exact: false });
  /* The seed is bounded by the floor too: an unconfirmed day is never deeper than the history. */
  assert.deepEqual(await Model.dayFloor(none, 5_000_000, 4_999_990, { nominal: 12 }), { block: 4_999_990, exact: false });
});
test('dayFloor says inexact when the bracket holds nothing a backend serves', async () => {
  /* The anchors answer and nothing between them does. */
  const p = headers({ at: steady(12), missing: n => n > 1 && n < 5_000_000 });
  assert.deepEqual(await Model.dayFloor(p, 5_000_000, 1, { nominal: 12 }), { block: 5_000_000, exact: false });
});

test('readSays claims a day only for a read that finished one, and all of it only at the floor', () => {
  const day = Model.readSays({ from: 900, floor: 100, partial: null, wall: null, exact: true }, 'every increment');
  assert.deepEqual(day, { whole: false, head: 'last 24 hours', note: null, more: true });
  assert.equal(Model.readSays({ from: 900, floor: 100, partial: null, wall: null, exact: false }, 'x').head, 'about the last 24 hours');
  const all = Model.readSays({ from: 100, floor: 100, partial: null, wall: null, exact: true }, 'every increment');
  assert.deepEqual(all, { whole: true, head: 'every increment', note: null, more: false });
  /* A whole read is whole however its floor was found. */
  assert.equal(Model.readSays({ from: 100, floor: 100, partial: null, wall: null, exact: false }, 'all').head, 'all');
});
test('readSays names where and why a read stopped short, and never calls it a day', () => {
  const says = wall => Model.readSays({ from: 900, floor: 100, partial: 950, wall, exact: true }, 'all');
  assert.deepEqual(says(null), { whole: false, head: 'back to block 950', note: 'read back to block 950', more: true });
  assert.equal(says({ block: 950, why: 'rate limit exceeded', kind: 'throttle' }).note, 'the endpoint is limiting requests; read back to block 950');
  const pruned = says({ block: 950, why: 'pruned history unavailable', kind: 'prune' });
  /* Nothing below a prune can be read through this endpoint, so nothing more is offered. */
  assert.deepEqual([pruned.note, pruned.more], ['this endpoint keeps no history below block 950', false]);
  assert.equal(says({ block: 950, why: 'execution aborted (timeout = 5s)', kind: 'refusal' }).note, 'the endpoint refused the read below block 950: execution aborted (timeout = 5s)');
  assert.equal(says({ block: 950, why: 'Internal error', kind: 'refusal' }).note, 'the endpoint refused the read below block 950');
  /* `partial` is a number the page computed, but it is printed, so it cannot carry markup. */
  assert.equal(Model.readSays({ from: 1, floor: 1, partial: 7.9, wall: null, exact: true }, 'all').head, 'back to block 7');
  /* A read that stopped short at the floor's own span is still short. */
  assert.equal(Model.readSays({ from: 100, floor: 100, partial: 500, wall: null, exact: true }, 'all').whole, false);
});

test('the chain clock follows the block, not the device', () => {
  const c = Model.clock({ timestamp: '0x' + (1_800_000_000).toString(16) }, 5_000);
  assert.equal(Model.secs(c, 5_000), 1_800_000_000);
  assert.equal(Model.secs(c, 65_999), 1_800_000_060);
  /* A dev chain moved a week ahead: the device has not moved and the clock has. */
  const later = Model.clock({ timestamp: '0x' + (1_800_000_000 + 604800).toString(16) }, 6_000);
  assert.equal(Model.secs(later, 6_000) - Model.secs(c, 6_000), 604800 - 1);
});

test('endpoint takes https anywhere and http on this machine, and nothing with a login', () => {
  assert.equal(Model.endpoint(' https://rpc.example/v1 '), 'https://rpc.example/v1');
  assert.equal(Model.endpoint('http://localhost:8545'), 'http://localhost:8545/');
  assert.equal(Model.endpoint('http://127.0.0.1:8545'), 'http://127.0.0.1:8545/');
  for (const bad of ['http://rpc.example', 'https://me:key@rpc.example', 'wss://rpc.example', 'javascript:alert(1)', 'rpc.example', '', null]) assert.equal(Model.endpoint(bad), null, String(bad));
});

test('readOrder: the wallet only, the wallet first, an endpoint first, and a visitor\'s own endpoint in place of the list', () => {
  const W = { via: 'wallet' }, E = at => ({ via: 'endpoint', at });
  const list = ['https://a', 'https://b'];
  /* Wallet only: with no wallet there is nothing, whatever endpoints exist. */
  assert.deepEqual(Model.readOrder('wallet', { wallet: true, own: 'https://me', list }), [W]);
  assert.deepEqual(Model.readOrder('wallet', { wallet: false, own: 'https://me', list }), []);
  /* Prefer wallet, which is also what an unset or unknown preference means. */
  for (const pref of [null, 'prefer', 'nonsense']) {
    assert.deepEqual(Model.readOrder(pref, { wallet: true, own: null, list }), [W, E('https://a'), E('https://b')]);
    assert.deepEqual(Model.readOrder(pref, { wallet: false, own: null, list }), [E('https://a'), E('https://b')]);
  }
  /* Prefer endpoint. */
  assert.deepEqual(Model.readOrder('endpoint', { wallet: true, own: null, list }), [E('https://a'), E('https://b'), W]);
  /* Their own endpoint: never the list, in either order. */
  assert.deepEqual(Model.readOrder('endpoint', { wallet: true, own: 'https://me', list }), [E('https://me'), W]);
  assert.deepEqual(Model.readOrder(null, { wallet: true, own: 'https://me', list }), [W, E('https://me')]);
  assert.deepEqual(Model.readOrder(null, { wallet: false, own: null }), []);
});

test('readOrder: a wallet nobody connected comes after the endpoints, first only while it is what answers', () => {
  const list = ['https://a', 'https://b'], vias = (pref, has) => Model.readOrder(pref, has).map(x => x.at || x.via + x.i);
  for (const pref of ['', 'endpoint']) assert.deepEqual(vias(pref, { wallet: false, own: null, list, idle: 2 }), ['https://a', 'https://b', 'idle0', 'idle1']);
  assert.deepEqual(vias('', { wallet: false, own: null, list, idle: 1, stuck: true }), ['idle0', 'https://a', 'https://b']);
  /* A visitor who named an endpoint chose who sees their reads. */
  assert.deepEqual(vias('', { wallet: false, own: 'https://me', list, idle: 1 }), ['https://me']);
});

test('readThrough passes a failed read to the next source, and a revert to nobody', async () => {
  const asked = [], seen = [];
  const src = (name, f) => ({ request: async a => { asked.push(name); return f(a); } });
  const down = src('down', () => { throw { message: 'HTTP 429', data: { httpStatus: 429 } }; }), up = src('up', () => '0x1');
  const missed = [];
  const p = Model.readThrough(() => [down, up], i => seen.push(i), (i, e, m) => missed.push([i, e.message, m]));
  assert.equal(await p.request({ method: 'eth_blockNumber' }), '0x1');
  assert.deepEqual([asked, seen], [['down', 'up'], [1]]);
  /* The source that failed is heard of, though the read was answered. */
  assert.deepEqual(missed, [[0, 'HTTP 429', 'eth_blockNumber']]);
  /* A revert is the chain's answer: the second source is not asked for another. */
  asked.length = 0;
  const reverts = src('reverts', () => { throw { code: 3, message: 'execution reverted', data: '0x12345678' }; });
  await assert.rejects(Model.readThrough(() => [reverts, up]).request({}), e => e.data === '0x12345678');
  assert.deepEqual(asked, ['reverts']);
  /* Every source down throws the last failure; none at all says so. */
  await assert.rejects(Model.readThrough(() => [down, down]).request({}), e => e.message === 'HTTP 429');
  await assert.rejects(Model.readThrough(() => []).request({}), e => /nothing to read this chain through/.test(e.message));
});

test('pack and unpack carry a read between visits, bigints included', () => {
  const v = { block: 5, supply: 10n ** 30n, list: [{ a: -3n, s: 'x' }], none: null, flag: false };
  assert.deepEqual(Model.unpack(Model.pack(v)), v);
  /* Only an object that is exactly a packed bigint becomes one. */
  assert.deepEqual(Model.unpack('{"a":{"$n":"12","b":1},"c":{"$n":"1e3"}}'), { a: { $n: '12', b: 1 }, c: { $n: '1e3' } });
  for (const bad of [null, '', 'not json', '{']) assert.equal(Model.unpack(bad), null);
});
