/* app/src/chain.js, the port the page reads and writes the chain through. What is tested here needs
   no chain: the address table, what a token's metadata may put on the page, and which endpoint is
   asked when one fails. The read itself is checked against the fork, not against a fake. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Eth from '../app/src/eth.js';

/* chain.js is a plain script on the page, where `Eth` and `Dao` are globals. */
globalThis.Eth = Eth;
globalThis.Model = (await import('../app/src/model.js')).default;
globalThis.Dao = (await import('../app/src/dao.js')).default;
const { default: Chain } = await import('../app/src/chain.js');

const uri = o => 'data:application/json;base64,' + Buffer.from(JSON.stringify(o)).toString('base64');
const SVG = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64');

test('every address in the table is a checksummed address, and no two are the same', () => {
  const list = Object.entries(Chain.A);
  assert.equal(list.length, 13);
  for (const [k, a] of list) assert.equal(a, Eth.checksum(a), `${k} is not its EIP-55 spelling`);
  assert.equal(new Set(list.map(([, a]) => a.toLowerCase())).size, list.length);
});

test('the public endpoints are the four that were measured', () => {
  /* Named, so the table is something somebody chose. docs/ROADMAP.md, M02, measures them and this
     list changes in the same change as the measurement. */
  assert.deepEqual(Chain.RPCS, ['https://ethereum-rpc.publicnode.com', 'https://eth.drpc.org', 'https://gateway.tenderly.co/public/mainnet', 'https://rpc.mevblocker.io']);
});

test('only an inline SVG ever becomes an image, whatever the token says', () => {
  const meta = Chain.tokenMeta(uri({ image: SVG, attributes: [{ trait_type: 'Stone', value: 'Jade' }, { trait_type: 'Cut', value: 7 }] }));
  assert.deepEqual(meta, { image: SVG, stone: 'Jade', cut: '7', status: '' });
  assert.equal(Chain.passImage(uri({ image: SVG })), SVG);
  for (const image of ['https://example.org/a.png', 'javascript:alert(1)', 'data:text/html;base64,PGI+', SVG + '" onerror="x', 'data:image/svg+xml;utf8,<svg/>', null, 5]) {
    assert.equal(Chain.tokenMeta(uri({ image })).image, '', String(image));
  }
  const empty = { image: '', stone: '', cut: '', status: '' };
  for (const bad of ['', 'not a uri', 'data:application/json;base64,!!!', uri(null), uri({ attributes: 'x' })]) assert.deepEqual(Chain.tokenMeta(bad), empty, bad);
});

/** A chain over a fake `fetch`: `answer(url, body)` returns the JSON-RPC body or throws. */
function chainOver(answer, rpcs = ['a', 'b', 'c']) {
  const asked = [];
  const fetcher = async (url, init) => { asked.push(url); const j = await answer(url, JSON.parse(init.body)); return { ok: true, json: async () => j }; };
  const wallet = { acc: () => null };
  return { asked, chain: Chain.createRpcChain({ rpcs, fetcher, wallet }) };
}
const RECEIPT = { status: '0x1' };

test('an endpoint that fails is passed over, and the one that answered is asked first next time', async () => {
  const { asked, chain } = chainOver(async url => {
    if (url === 'a') throw new Error('down');
    if (url === 'b') return { error: { code: -32005, message: 'rate limited' } };
    return { result: RECEIPT };
  });
  assert.deepEqual(await chain.wait('0x01'), RECEIPT);
  assert.deepEqual(asked, ['a', 'b', 'c']);
  await chain.wait('0x01');
  assert.deepEqual(asked, ['a', 'b', 'c', 'c']);
});

test('a revert is the chain\'s answer, so no other endpoint is asked', async () => {
  /* `send` simulates before it asks the wallet; a wallet with an account and the right chain gets
     as far as the simulation and no further. */
  const asked = [];
  const fetcher = async url => { asked.push(url); return { ok: true, json: async () => ({ error: { code: 3, message: 'execution reverted', data: '0x' + Eth.sel('Stopped()') } }) }; };
  let sent = 0;
  const wallet = { acc: () => '0x' + '11'.repeat(20), readChain: async () => 1, send: async () => { sent++; return '0x'; } };
  const chain = Chain.createRpcChain({ rpcs: ['a', 'b'], fetcher, wallet });
  await assert.rejects(chain.remint(), e => e.code === 3 && Dao.errText(e) === 'Failed: the keeper is paused by the guardian.');
  assert.deepEqual(asked, ['a']);
  assert.equal(sent, 0);
});

test('nothing is sent without an account, or from a wallet on another chain', async () => {
  const fetcher = async () => { throw new Error('the chain was asked'); };
  const none = Chain.createRpcChain({ rpcs: ['a'], fetcher, wallet: { acc: () => null } });
  await assert.rejects(none.claimFees(), /Connect a wallet first/);
  const wallet = { acc: () => '0x' + '11'.repeat(20), readChain: async () => 10, send: async () => { throw new Error('sent'); } };
  await assert.rejects(Chain.createRpcChain({ rpcs: ['a'], fetcher, wallet }).claimFees(), /Switch your wallet to Ethereum mainnet/);
  await assert.rejects(Chain.createRpcChain({ rpcs: ['a'], fetcher, wallet, chainId: 31337 }).claimFees(), /Switch your wallet to chain 31337/);
});

test('a write that simulates clean reaches the wallet with the call the contract expects', async () => {
  const fetcher = async () => ({ ok: true, json: async () => ({ result: '0x' }) });
  const txs = [];
  const me = '0x' + '11'.repeat(20);
  const wallet = { acc: () => me, readChain: async () => 1, send: async tx => { txs.push(tx); return '0xhash'; } };
  const chain = Chain.createRpcChain({ rpcs: ['a'], fetcher, wallet });
  assert.equal(await chain.vote(5n, 1), '0xhash');
  assert.equal(await chain.buy({ eth: 10n ** 18n, route: 'mint' }), '0xhash');
  assert.equal(await chain.delegate(me), '0xhash');
  assert.deepEqual(txs, [
    { from: me, to: Chain.A.dao, data: Eth.enc('castVote(uint256,uint8)', [5n, 1]), value: '0x0' },
    { from: me, to: Chain.A.sale, data: Eth.enc('buy()'), value: '0xde0b6b3a7640000' },
    { from: me, to: Chain.A.shares, data: Eth.enc('delegate(address)', [me]), value: '0x0' },
  ]);
});

test('links leave for the block explorer by kind', () => {
  const { chain } = chainOver(async () => ({ result: null }));
  assert.equal(chain.link('tx', '0xabc'), 'https://etherscan.io/tx/0xabc');
  assert.equal(chain.link('address', Chain.A.dao), 'https://etherscan.io/address/' + Chain.A.dao);
  assert.equal(chain.link('pass', 156), 'https://etherscan.io/nft/' + Chain.A.pass + '/156');
  assert.equal(chain.link('mini', 3), 'https://etherscan.io/nft/' + Chain.A.mini + '/3');
});

/* ---- the read ---------------------------------------------------------------------------------- */
/* A Multicall3 that answers each inner call from `call(to, data)`: `[ok, bytes]`, or nothing for a
   failed call. The helper's answer is an empty DAO, encoded with the type chain.js decodes it as. */
import { readFileSync } from 'node:fs';
const CHAIN_SRC = readFileSync(new URL('../app/src/chain.js', import.meta.url), 'utf8');
const FULL = new Function(['META', 'GOV', 'MEMBER', 'PROP', 'FULL'].map(n => new RegExp(`^  const ${n} = .*$`, 'm').exec(CHAIN_SRC)[0]).join('\n') + '\nreturn FULL;')();
const raw = (types, values) => '0x' + Eth.enc(`f(${types.join(',')})`, values).slice(10);
const Z = '0x' + '00'.repeat(20);
const EMPTY_DAO = raw([FULL], [[[Z, ['FWC', 'FWC', '', Z, Z, Z, Z], [0, 0, 0, 0, 0, 0, false, 0, 0, Z], [0, 0, 0, 0], [[]], [], [], []], [], [Z, Z, 0, 0, 0, 0, 0, 0]]]);
const is = (data, sig) => data.slice(2, 10) === Eth.sel(sig);
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
function vaultOver(owners, logs = () => []) {
  const A = Chain.A, asked = { calls: 0, owner: [], logs: [] };
  const call = (to, data) => {
    if (is(data, 'getDAOWithDAICO(address,uint256,uint256,uint256,uint256,address[],address[])')) return [true, EMPTY_DAO];
    if (is(data, 'balanceOf(address)')) return [true, raw(['uint256'], [Object.values(owners[same(to, A.pass) ? 'pass' : 'mini']).length])];
    if (is(data, 'ownerOf(uint256)')) {
      const [id] = Eth.decCall('ownerOf(uint256)', data), key = same(to, A.pass) ? 'pass' : 'mini';
      asked.owner.push(key + ':' + id);
      return owners[key][id] ? [true, raw(['address'], [A.vault])] : Number(id) % 2 ? [false, '0x'] : [true, raw(['address'], ['0x' + '22'.repeat(20)])];
    }
    return [false, '0x'];
  };
  const reader = { request: async ({ method, params }) => {
    if (method === 'eth_getLogs') { asked.logs.push(params[0]); return logs(params[0]); }
    if (method === 'eth_getBlockByNumber') return { timestamp: '0x64' };
    asked.calls++;
    const [calls] = Eth.decCall('aggregate3((address,bool,bytes)[])', params[0].data);
    return raw(['(bool,bytes)[]'], [calls.map(c => call(c[0], c[2]))]);
  } };
  return { asked, reader };
}

test('the read asks only about the ids it is given, and says how many pieces they did not account for', async () => {
  const { asked, reader } = vaultOver({ pass: { 156: 1, 343: 1 }, mini: { 203: 1 } });
  const chain = Chain.createRpcChain({ reader, wallet: { acc: () => null }, known: () => ({ pass: [156, 200, 343], mini: [203, 205] }) });
  const s = await chain.read();
  assert.deepEqual(asked.owner, ['pass:156', 'pass:200', 'pass:343', 'mini:203', 'mini:205']);
  assert.deepEqual([s.vault.lots.map(l => l.id), s.vault.minis.map(m => m.id), s.vault.missing], [[156, 343], [203], 0]);
  assert.equal(asked.calls, 2, 'the whole state is two batched calls');
  /* With one id unknown, the balance says so. With none given, everything is missing. */
  const less = Chain.createRpcChain({ reader, wallet: { acc: () => null }, known: () => ({ pass: [156], mini: [203] }) });
  assert.equal((await less.read()).vault.missing, 1);
  assert.equal((await Chain.createRpcChain({ reader, wallet: { acc: () => null } }).read()).vault.missing, 3);
});

test('the scan finds every id the vault holds, in a handful of calls', async () => {
  const { asked, reader } = vaultOver({ pass: { 0: 1, 159: 1, 160: 1, 639: 1 }, mini: { 1: 1, 512: 1 } });
  const got = await Chain.createRpcChain({ reader, wallet: { acc: () => null } }).scan();
  assert.deepEqual(got, { pass: [0, 159, 160, 639], mini: [1, 512] });
  assert.equal(asked.owner.length, 640 + 513);
  assert.equal(asked.calls, 4 + 4);
});

test('an account is told what it may cast on each proposal it is asked about', async () => {
  const who = '0x' + '33'.repeat(20), asked = [];
  const answer = (to, data) => {
    if (is(data, 'snapshotBlock(uint256)')) { const [id] = Eth.decCall('snapshotBlock(uint256)', data); return id === 3n ? [false, '0x'] : [true, raw(['uint256'], [1000n + id])]; }
    if (is(data, 'getPastVotes(address,uint48)')) { const [a, b] = Eth.decCall('getPastVotes(address,uint48)', data); asked.push([a.toLowerCase(), b]); return [true, raw(['uint256'], [b === 1001n ? 0n : 7n])]; }
    if (is(data, 'delegates(address)')) return [true, raw(['address'], [who])];
    return [true, raw(['uint256'], [5n])];
  };
  const reader = { request: async ({ params }) => { const [calls] = Eth.decCall('aggregate3((address,bool,bytes)[])', params[0].data); return raw(['(bool,bytes)[]'], [calls.map(c => answer(c[0], c[2]))]); } };
  const chain = Chain.createRpcChain({ reader, wallet: { acc: () => null } });
  const a = await chain.account(who, [1n, 2n, 3n]);
  /* Asked at each proposal's own block. No votes there is a zero; a block that could not be read is no answer. */
  assert.deepEqual(a.weights, { 1: 0n, 2: 7n });
  assert.deepEqual(asked.slice(0, 2), [[who, 1001n], [who, 1002n]]);
  assert.equal(a.shares, 5n);
  assert.deepEqual((await chain.account(who)).weights, {});
});

test('what happened since comes from the log filters, and a read that stops short says where', async () => {
  const LOGS = JSON.parse(readFileSync(new URL('./fixtures/dao/logs.json', import.meta.url), 'utf8'));
  const inRange = f => LOGS.logs.filter(l => Number(l.blockNumber) >= Number(f.fromBlock) && Number(l.blockNumber) <= Number(f.toBlock)
    && f.address.some(a => same(a, l.address)) && [].concat(f.topics[0]).includes(l.topics[0]));
  const whole = vaultOver({ pass: {}, mini: {} }, inRange);
  const r = await Chain.createRpcChain({ reader: whole.reader, wallet: { acc: () => null } }).since(24545000, 24551000);
  assert.equal(r.partial, null);
  assert.deepEqual(r.events.map(e => e.kind), ['acquired', 'message', 'message', 'opened', 'voted', 'queued', 'executed']);
  assert.ok(r.events.every(e => e.t === 100), 'a log with no time takes its block\'s');
  assert.deepEqual(whole.asked.logs.map(f => f.address), Dao.logFilters(Chain.A, Chain.POOL_FEE).map(f => f.address));
  /* An endpoint that keeps nothing below a block: the events above it, and the block it stopped at. */
  const short = vaultOver({ pass: {}, mini: {} }, f => { if (Number(f.fromBlock) < 24546600) throw { code: 4444, message: 'pruned history unavailable' }; return inRange(f); });
  const p = await Chain.createRpcChain({ reader: short.reader, wallet: { acc: () => null } }).since(24545000, 24551000);
  assert.ok(p.partial >= 24546600 && p.partial <= 24550414, 'stopped at ' + p.partial);
  assert.equal(p.wall.kind, 'prune');
  assert.deepEqual(p.events, r.events.filter(e => LOGS.logs.some(l => l.transactionHash === e.tx && Number(l.blockNumber) >= p.partial)));
  assert.ok(p.events.length >= 1 && p.events.length < r.events.length);
});
