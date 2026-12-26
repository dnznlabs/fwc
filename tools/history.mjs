#!/usr/bin/env node
/* Writes app/src/history.js: the last 90 days of the page's Activity, and the few older facts the
 * page needs whole, from the chain's own logs.
 *
 * The page cannot read this far back itself -- public endpoints drop old logs -- so the history up
 * to a finalized block ships inside the page, and the page reads only what is newer. This tool is
 * the one thing that writes that file. It decodes with `Dao.events`, the same function the page
 * runs on the newer logs, so the two halves of the feed cannot disagree.
 *
 *   node tools/history.mjs             add what is newer than the file's own block
 *   node tools/history.mjs --full      read again from the DAO's first block
 *   node tools/history.mjs --check     write nothing; read to the file's block, exit 1 if it disagrees
 *   ... --no-cache                     ask the endpoint again for windows kept in tmp/history-cache
 *
 * The endpoint is `--rpc <url>`, else ETH_RPC_URL, and must keep old logs. It is never printed: it
 * may carry a key. `--to <block>` stops short of the finalized head, which is the default.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'app/src/history.js');
/* The block before the vault's first mint. Nothing the page shows is older. */
const FIRST = 24545000;
/* How many days of events the feed carries. */
const DAYS = 90;
const HEAD = `/* What happened in the 90 days before this page was built: one entry per event, oldest first,
   taken from the DAO's and the vault's logs by tools/history.mjs, up to the block named at the
   end; the page reads only what is newer. After the list, what is kept from the DAO's whole life:
   each piece the vault received, who wrote each message, and each token that paid the DAO or the
   vault. Data, not code: nothing here is written by hand. */
`;

const arg = (name, dflt) => { const i = process.argv.indexOf('--' + name); return i < 0 ? dflt : process.argv[i + 1]; };
const url = arg('rpc') || process.env.ETH_RPC_URL;
if (!url) { console.error('history: ETH_RPC_URL is empty. Set a mainnet endpoint that keeps old logs: see docs/development.md'); process.exit(1); }
const mask = s => String(s).split(url).join('<ETH_RPC_URL>');

/* A throttled or silent endpoint is asked again, a little later each time and for about two minutes:
   the read is a few hundred requests. */
async function rpc(method, params) {
  for (let i = 0; ; i++) {
    const wait = () => new Promise(res => setTimeout(res, Math.min(500 << i, 20000)));
    let r;
    try { r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(10000) }); }
    catch (e) { if (i < 10) { await wait(); continue; } throw new Error('the endpoint did not answer'); }
    const j = await r.json().catch(() => null);
    if (j && j.result !== undefined && !j.error) return j.result;
    const text = j && j.error ? j.error.message : 'HTTP ' + r.status;
    if (i < 10 && (r.status === 429 || /rate|too many|limit exceeded/i.test(text))) { await wait(); continue; }
    const throttled = r.status === 429 || /rate|too many|limit exceeded/i.test(text);
    throw Object.assign(new Error(throttled ? 'the endpoint throttled the read and did not let up in two minutes (' + text + ')' : text), { throttled });
  }
}
const hex = n => '0x' + n.toString(16);

/** Every log matching `filter` in `from..to`, oldest first, six windows at a time: an endpoint that
    leaves a request unanswered would otherwise hold the whole read for its timeout. An endpoint
    that throttles is asked one window at a time from then on. A refused range is halved and asked
    again. */
/* A window at or under the finalized block never changes, so its answer is kept in tmp/ (ignored)
   and a read that was throttled or stopped picks up where it left off. `--no-cache` asks again. */
const CACHE = join(ROOT, 'tmp/history-cache');
let FINAL = 0;
async function window(filter, x, y) {
  const file = join(CACHE, createHash('sha256').update(JSON.stringify([filter, x, y])).digest('hex').slice(0, 32) + '.json');
  const keep = y <= FINAL && !process.argv.includes('--no-cache');
  if (keep && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  const r = await rpc('eth_getLogs', [{ ...filter, fromBlock: hex(x), toBlock: hex(y) }]);
  if (keep) { mkdirSync(CACHE, { recursive: true }); writeFileSync(file, JSON.stringify(r)); }
  return r;
}
let PAR = 6;
async function logs(filter, from, to) {
  const out = [];
  let size = 10000, a = from;
  while (a <= to) {
    const wins = [];
    for (let x = a; x <= to && wins.length < PAR; x += size) wins.push([x, Math.min(x + size - 1, to)]);
    try {
      for (const r of await Promise.all(wins.map(([x, y]) => window(filter, x, y)))) out.push(...r);
      a = wins[wins.length - 1][1] + 1;
      if (process.env.HISTORY_PROGRESS) console.error(`history: to block ${a - 1}, ${out.length} logs`);
    } catch (e) {
      if (e.throttled && PAR > 1) { PAR = 1; continue; }
      if (size === 1 || e.throttled) throw e;
      size = Math.max(1, size >> 1);
    }
  }
  return out;
}

/* Every ERC-20 that paid the DAO or the vault in `from..to`. The page shows a token and lets a
   ragequit claim it only once it knows the token exists, and it can search only the newest stretch. */
async function paid(Dao, Chain, from, to) { return Dao.paid(await logs(Dao.paidFilter(Chain.A), from, to)); }

async function main() {
  globalThis.Eth = (await import('../app/src/eth.js')).default;
  const Dao = (await import('../app/src/dao.js')).default;
  globalThis.Dao = Dao;
  const Chain = (await import('../app/src/chain.js')).default;
  if (Number(await rpc('eth_chainId', [])) !== 1) throw new Error('the endpoint is not Ethereum mainnet');
  FINAL = Number((await rpc('eth_getBlockByNumber', ['finalized', false])).number);
  const had = (await import('../app/src/history.js')).default, check = process.argv.includes('--check');
  /* A file written before the page kept the pieces apart from the feed is read again from the start. */
  const full = process.argv.includes('--full') || check || !had.block || !had.acquired;
  const from = full ? FIRST : had.block + 1;
  /* A check reads to the file's own block, so the two are the same stretch and compare whole. */
  const to = check ? had.block : arg('to') ? Number(arg('to')) : FINAL;
  const all = [];
  for (const f of Dao.logFilters(Chain.A, Chain.POOL_FEE)) all.push(...await logs(f, from, to));
  const times = {};
  for (const n of new Set(all.filter(l => l.blockTimestamp == null).map(l => Number(l.blockNumber)))) times[n] = Number((await rpc('eth_getBlockByNumber', [hex(n), false])).timestamp);
  const read = Dao.events(all, Chain.A, times, Chain.POOL_FEE);
  const t = Number((await rpc('eth_getBlockByNumber', [hex(to), false])).timestamp);
  /* The feed is the last 90 days. What the page needs from before that is kept whole and apart:
     each piece the vault received, who wrote each message, and each token that paid the DAO or the vault. */
  const list = (full ? read : [...had].concat(read)).filter(e => e.t >= t - DAYS * 86400);
  const acquired = (full ? [] : had.acquired).concat(read.filter(e => e.kind === 'acquired'));
  const authors = Object.assign({}, full ? {} : had.authors, Object.fromEntries(read.filter(e => e.kind === 'message' && e.who).map(e => [e.n, e.who])));
  const tokens = full ? await paid(Dao, Chain, FIRST, to) : had.tokens.concat((await paid(Dao, Chain, from, to)).filter(a => !had.tokens.includes(a)));
  const text = HEAD + 'const Activity = Object.assign([\n' + list.map(e => JSON.stringify(e)).join(',\n') + '\n], ' + JSON.stringify({ block: to, t, tokens, acquired, authors }) + ');\nexport default Activity;\n';
  const before = readFileSync(OUT, 'utf8'), says = `${list.length} events in the last ${DAYS} days, ${acquired.length} pieces received, ${Object.keys(authors).length} message authors, ${tokens.length} tokens, to block ${to}`;
  if (check) {
    console.log(`history: the chain has ${says}; ${before === text ? 'the file agrees with the chain' : 'THE FILE DISAGREES WITH THE CHAIN'}`);
    process.exit(before === text ? 0 : 1);
  }
  writeFileSync(OUT, text);
  console.log(`history: ${says}; ${read.length} events read from block ${from}${before === text ? ' (unchanged)' : ''}`);
}
main().catch(e => { console.error('history: ' + mask(e && e.message || e)); process.exit(1); });
