/* tools/chain-doc.mjs against an endpoint that answers badly: what it tries again, and that a page
   it could not read never exits as a page that is different. scripts/release.sh uploads on 3 only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = join(import.meta.dirname, '..');
const PAGE = '<!DOCTYPE html><p>page</p>';
const word = n => n.toString(16).padStart(64, '0');
const abi = s => { const h = Buffer.from(s).toString('hex'); return '0x' + word(32) + word(h.length / 2) + h.padEnd(Math.ceil(h.length / 64) * 64, '0'); };

/** Runs the tool against `answer(method, nth)`, which returns a reply body for the nth ask of a method. */
async function run(t, answer, expected = PAGE) {
  const dir = mkdtempSync(join(root, 'app', 'chain-doc-test-')), asked = {};
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'want.html'), expected);
  const server = createServer((q, r) => {
    let b = ''; q.on('data', d => { b += d; }); q.on('end', () => {
      const { method } = JSON.parse(b); asked[method] = (asked[method] || 0) + 1;
      r.end(JSON.stringify(answer(method, asked[method])));
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const at = f => relative(root, join(dir, f));
  return new Promise(done => execFile(process.execPath, [join(root, 'tools/chain-doc.mjs'), '--app', '0x' + '11'.repeat(20),
    '--rpc', `http://127.0.0.1:${server.address().port}`, '--chain', '1', '--out', at('got.html'), '--expect', at('want.html')],
  (e, out, err) => done({ code: e ? e.code : 0, out, err, asked })));
}
const good = m => ({ result: m === 'eth_chainId' ? '0x1' : abi(PAGE) });

test('an answer with no result is asked again, for the chain id and for the page', async t => {
  const r = await run(t, (m, n) => (n === 1 ? {} : good(m)));
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.asked, { eth_chainId: 2, eth_call: 2 });
});

test('a page that differs exits 3', async t => {
  const r = await run(t, good, PAGE + 'x');
  assert.equal(r.code, 3);
  assert.match(r.err, /serves a different page/);
});

test('an endpoint that never answers exits 1 and says what it said', async t => {
  const r = await run(t, m => (m === 'eth_chainId' ? good(m) : { error: { code: -32005, message: 'rate limited' } }));
  assert.equal(r.code, 1);
  assert.match(r.err, /did not answer eth_call: rate limited/);
  assert.equal(r.asked.eth_call, 4);
});

test('another chain exits 1', async t => {
  const r = await run(t, () => ({ result: '0x7a69' }));
  assert.equal(r.code, 1);
  assert.match(r.err, /is chain 31337, and --chain says 1/);
});
