/* What ships, not what is in the source: the bundle a build without --dev would write, assembled
   in memory by the build's own steps. A test on app/src passes while a visitor gets something else. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inline, stripDev, substitute, minify, size } from '../app/bundle.mjs';
import { assertInlineScripts } from '../app/inline-scripts.mjs';
import { assertScriptsParse } from '../app/parse-scripts.mjs';

const src = join(dirname(fileURLToPath(import.meta.url)), '..', 'app/src');
const VALUES = { CHAIN_ID: '11155111', VERSION: '0.1alpha', COMMIT: '0123abc', WC_PROJECT_ID: 'ab'.repeat(16) };
/* What a visitor's page cannot work without. A name here that sits inside a DEV fence is the
   defect this test exists for, which is why each is a literal and not a behaviour:
   `Chain.createRpcChain` is the one port every read and write goes through, `Wallet.init` wires the
   wallet to the page, and `eth_sendTransaction` is the only method the page asks a wallet to sign.
   A literal that stops being the page's spelling belongs in the change that renames it. */
const REQUIRED = ['Chain.createRpcChain', 'Wallet.init', 'eth_sendTransaction'];
/* Names that exist only for the dev build: the `?rpc=&from=` overrides. */
const DEV_ONLY = ['URLSearchParams', "q.get('rpc')", "q.get('from')", 'Wallet.adopt'];
const shipped = () => minify(substitute(stripDev(inline(src)), VALUES).out);

test('every required symbol is in the shipped bundle', () => {
  const html = shipped();
  for (const s of REQUIRED) assert.ok(html.includes(s), `${s} is not in the bundle that ships`);
});
test('no dev-only name survives, and the dev build has every one of them', () => {
  const html = shipped(), dev = minify(substitute(inline(src), VALUES).out);
  for (const s of DEV_ONLY) {
    assert.ok(dev.includes(s), `${s} is in no build: this list is stale`);
    assert.ok(!html.includes(s), `${s} survives into the bundle that ships`);
  }
  assert.ok(!html.includes('/*DEV*/'));
});
test('the version string and every substituted value are in the bundle, and no token is left', () => {
  const { out, missing, used } = substitute(stripDev(inline(src)), VALUES);
  assert.deepEqual(missing, []);
  assert.deepEqual(used, Object.keys(VALUES).sort());
  assert.ok(minify(out).includes("const BUILD = '0.1alpha'"));
  assert.doesNotMatch(minify(out), /__[A-Z][A-Z0-9_]*__/);
});
test('no comment of any kind is shipped', () => {
  const html = shipped();
  assert.doesNotMatch(html, /<!--/);
  assert.doesNotMatch(html, /\/\*/);
});
test('the minifier removes an HTML comment', () => {
  assert.equal(minify('<p>a</p>\n<!-- a note\n over two lines -->\n<p>b</p>'), '<p>a</p>\n<p>b</p>');
});
test('every script in the shipped bundle is inline and attribute-free', () => {
  assert.doesNotThrow(() => assertInlineScripts(shipped()));
});
test('every script parses, alone and together, in the shipped bundle and in the dev one', () => {
  assert.doesNotThrow(() => assertScriptsParse(shipped(), 'shipped'));
  assert.doesNotThrow(() => assertScriptsParse(minify(substitute(inline(src), VALUES).out), 'dev'));
});
test('a document spanning two chunks is cut and counted at the boundary', () => {
  const one = size('x', 24000);
  assert.deepEqual([one.chunks, one.headroom], [1, 24000 - one.gz.length]);
  /* Incompressible, so the gzip is longer than the chunk. */
  let seed = 1; const noise = Array.from({ length: 4000 }, () => (seed = seed * 1103515245 + 12345 >>> 0).toString(36)).join('');
  const two = size(noise, 12000);
  assert.ok(two.gz.length > 12000 && two.gz.length <= 24000, `gzip is ${two.gz.length}`);
  assert.deepEqual([two.chunks, two.headroom], [2, 24000 - two.gz.length]);
  /* The boundary itself: a gzip of exactly one chunk is one chunk with nothing left, and one byte
     less room is two. */
  const n = two.gz.length;
  assert.deepEqual([size(noise, n).chunks, size(noise, n).headroom], [1, 0]);
  assert.deepEqual([size(noise, n - 1).chunks, size(noise, n - 1).headroom], [2, n - 2]);
});
