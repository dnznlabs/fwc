/* app/src/dao.js, what the page decides about FWC with no DOM and no network. Every exported
   function is named in COVERED below and called in a test, and the first test fails on one that
   is not. The proposal ids and the pool id are mainnet's own, so the hashing is checked against the
   chain and never against itself. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Eth from '../app/src/eth.js';

/* dao.js is a plain script on the page, where `Eth` is a global. */
globalThis.Eth = Eth;
const { default: Dao } = await import('../app/src/dao.js');

const here = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(join(here, '..', 'app/src/dao.js'), 'utf8');
/* Three proposals as mainnet held them at the fixture's block: the id the DAO computed, and the
   call and text their authors posted to its chat. */
const FX = JSON.parse(readFileSync(join(here, 'fixtures/dao/proposals.json'), 'utf8'));
const call = c => ({ ...c, value: BigInt(c.value) });
const E18 = 10n ** 18n;
const A = { dao: FX.dao, vault: '0xB3B3f4f1535305c5f40F9c0d6bCaf38032bF7F8e', fees: '0x1C175b9F0e8C73eD3e677e1cBb1B5A2DD4373Bfe', shares: '0x883d646d0C8202Aa23F01d4aF45E4E73804c3a49',
  pass: '0xb33d806a94B6770C9d309E0842a75f8E6edCd5A6', mini: '0xA6cCB9C99830b8a6BE78f81FcCd4Ea816D06eb31', keeper: '0x002d1618D1a198F581a709837f25a88c951D515C' };
const name = a => ({ [A.dao.toLowerCase()]: 'DAO', [A.vault.toLowerCase()]: 'Vault', [A.fees.toLowerCase()]: 'Fee splitter', [A.mini.toLowerCase()]: 'MiniChain' })[a.toLowerCase()] || Dao.short(a);

const COVERED = ['ago', 'bestBuy', 'bucket', 'decodeProposal', 'encodeProposal', 'errText', 'events', 'explain', 'floorBy', 'fmtEth',
  'fmtShares', 'fmtUnits', 'fmtUsd', 'impact', 'isAddr', 'known', 'logFilters', 'mintOut', 'mintPrice', 'nextStep', 'once', 'paid', 'paidFilter', 'parseUnits', 'pct', 'plain', 'poolFloor', 'poolId',
  'poolOut', 'poolPrice', 'poolStake', 'progress', 'proposalId', 'proposalIndex', 'quit', 'quitFacts', 'sellOut', 'short', 'span', 'tally', 'totals', 'word'];

test('every function dao.js exports is covered here, and every declared function is reachable', () => {
  const exported = Object.keys(Dao).filter(k => typeof Dao[k] === 'function').sort();
  assert.deepEqual(exported, COVERED);
  const self = readFileSync(fileURLToPath(import.meta.url), 'utf8');
  for (const n of COVERED) assert.ok(self.includes(`Dao.${n}(`), `${n} is called by no test`);
  /* A `function` at the module's top level that is not exported is a helper nobody can test. */
  const declared = [...SRC.matchAll(/^  function (\w+)\(/gm)].map(m => m[1]);
  for (const n of declared) assert.ok(exported.includes(n), `${n} is declared and not exported`);
});

/* ---- units ----------------------------------------------------------------------------------- */
test('parseUnits reads a plain decimal and refuses everything else', () => {
  assert.equal(Dao.parseUnits('1'), E18);
  assert.equal(Dao.parseUnits('0.25'), E18 / 4n);
  assert.equal(Dao.parseUnits('.5'), E18 / 2n);
  assert.equal(Dao.parseUnits('0'), 0n);
  assert.equal(Dao.parseUnits('12', 0), 12n);
  for (const bad of ['', '.', '-1', '1e18', '0x10', 'abc', '1.2.3', null, '0.' + '1'.repeat(19)]) assert.equal(Dao.parseUnits(bad), null, String(bad));
  /* A comma is the decimal mark in half the world. Dropped, `0,5` is 5 and `1,5` is 15; read as
     grouping, `1,500` typed for one and a half is 1,500. So it is refused wherever it stands. */
  for (const bad of ['0,5', '0,25', '1,5', '1,500', '1,000.5', '1.000,50']) assert.equal(Dao.parseUnits(bad), null, bad);
});
test('fmtUnits truncates and never rounds up, and what it prints parses back', () => {
  assert.equal(Dao.fmtUnits(E18), '1');
  assert.equal(Dao.fmtUnits(1999999999999999999n), '1.9999');
  assert.equal(Dao.fmtUnits(1234n * E18 + E18 / 2n), '1,234.5');
  assert.equal(Dao.fmtUnits(-E18 / 2n), '-0.5');
  assert.equal(Dao.fmtUnits(5n, 0), '5');
  /* Fed back into an input, which the page does with the grouping taken out: parse(format(x)) is x
     for any value the format can hold whole. */
  for (const v of [0n, 1n, E18 / 3n, 123456789n * E18 + 987654321n]) assert.equal(Dao.parseUnits(Dao.fmtUnits(v, 18, 18).replace(/,/g, '')), v);
});
test('fmtEth is fmtUnits at 18 decimals', () => {
  assert.equal(Dao.fmtEth(336624906360443151n), '0.3366');
  assert.equal(Dao.fmtEth(336624906360443151n, 2), '0.33');
});
test('fmtShares shortens for a label, rounds, and always shows two places', () => {
  assert.equal(Dao.fmtShares(1250000n * E18), '1.25M');
  assert.equal(Dao.fmtShares(1000000n * E18), '1.00M');
  assert.equal(Dao.fmtShares(346190n * E18), '346.19K');
  assert.equal(Dao.fmtShares(346196n * E18), '346.20K');
  assert.equal(Dao.fmtShares(999999n * E18), '1.00M');
  assert.equal(Dao.fmtShares(10000n * E18), '10.00K');
  assert.equal(Dao.fmtShares(8785n * E18), '8.79K');
  assert.equal(Dao.fmtShares(920n * E18), '920.00');
  assert.equal(Dao.fmtShares(E18 * 5n / 2n), '2.50');
  assert.equal(Dao.fmtShares(0n), '0.00');
});
test('pct gives a percentage with one decimal, and zero for an empty whole', () => {
  assert.equal(Dao.pct(1n, 4n), '25.0');
  assert.equal(Dao.pct(1n, 3n), '33.3');
  assert.equal(Dao.pct(1n, 3n, 2), '33.33');
  assert.equal(Dao.pct(5n, 0n), '0');
});
test('fmtUsd prices wei at an 8-decimal feed, and says nothing without a price', () => {
  assert.equal(Dao.fmtUsd(E18, 134593910000n), '$1,346');
  assert.equal(Dao.fmtUsd(E18 / 100n, 134593910000n), '$13.45');
  assert.equal(Dao.fmtUsd(E18, 0n), '');
});
test('short, word, ago and span say small things the same way every time', () => {
  assert.equal(Dao.short(A.dao), '0xE7Aa…9853');
  assert.equal(Dao.short(''), '');
  assert.equal(Dao.word(0), 'No');
  assert.equal(Dao.word(12), 'Twelve');
  assert.equal(Dao.word(13), '13');
  assert.equal(Dao.ago(30), 'just now');
  assert.equal(Dao.ago(600), '10 minutes ago');
  assert.equal(Dao.ago(7200), '2 hours ago');
  assert.equal(Dao.ago(3 * 86400), '3 days ago');
  assert.equal(Dao.ago(-5), 'just now');
  assert.equal(Dao.span(43200), '12 hours');
  assert.equal(Dao.span(86400), '1 day');
  assert.equal(Dao.span(172800), '2 days');
  assert.equal(Dao.span(600), '10 minutes');
});

/* ---- proposals ------------------------------------------------------------------------------- */
test('proposalId is the id mainnet computed for the same call', () => {
  assert.equal(FX.proposals.length, 3);
  for (const p of FX.proposals) assert.equal(Dao.proposalId(FX.dao, call(p.call), BigInt(FX.config)).toString(), p.id);
  /* Every field is in the hash: change one and the id moves. */
  const c = call(FX.proposals[0].call), id = Dao.proposalId(FX.dao, c, 0n);
  assert.notEqual(Dao.proposalId(FX.dao, c, 1n), id);
  assert.notEqual(Dao.proposalId(FX.dao, { ...c, value: 1n }, 0n), id);
  assert.notEqual(Dao.proposalId(FX.dao, { ...c, op: 1 }, 0n), id);
  assert.notEqual(Dao.proposalId(A.vault, c, 0n), id);
});
test('a proposal posted to chat decodes to the call it was encoded from', () => {
  const c = call(FX.proposals[1].call);
  const text = Dao.encodeProposal(c, 'claim fees');
  assert.deepEqual(Dao.decodeProposal(text), { ...c, description: 'claim fees' });
  assert.deepEqual(Dao.decodeProposal('hello\n' + text + '\nbye'), { ...c, description: 'claim fees' });
});
test('decodeProposal refuses anything that is not a whole, well-formed proposal', () => {
  const c = call(FX.proposals[0].call);
  const wrap = o => '<<<PROPOSAL_DATA\n' + JSON.stringify(o) + '\nPROPOSAL_DATA>>>';
  const good = { type: 'PROPOSAL', op: 0, to: c.to, value: '0', data: c.data, nonce: c.nonce, description: 'x' };
  assert.ok(Dao.decodeProposal(wrap(good)));
  for (const bad of [{ ...good, type: 'NOTE' }, { ...good, to: '0x12' }, { ...good, data: '0xzz' }, { ...good, data: '0x123' },
    { ...good, value: '-1' }, { ...good, value: '0x10' }, { ...good, nonce: '0x00' }]) assert.equal(Dao.decodeProposal(wrap(bad)), null, JSON.stringify(bad));
  assert.equal(Dao.decodeProposal('just a message'), null);
  /* Chat is anyone's to write and is read on every load. Each of these once passed the shape
     checks as a coerced string and then threw where the id is hashed, which stopped the page. */
  const { op, ...noOp } = good;
  for (const bad of [noOp, { ...good, op: 'x' }, { ...good, op: 1.5 }, { ...good, op: 2 }, { ...good, op: '0' }, { ...good, data: ['0x12'] },
    { ...good, nonce: [good.nonce] }, { ...good, to: [good.to] }, { ...good, value: (2n ** 256n).toString() }, { ...good, value: 1.5 }]) assert.equal(Dao.decodeProposal(wrap(bad)), null, JSON.stringify(bad));
  assert.equal(Dao.decodeProposal(wrap(null)), null);
  assert.equal(Dao.decodeProposal('<<<PROPOSAL_DATA\nnot json\nPROPOSAL_DATA>>>'), null);
});
test('a description cannot close the proposal block it is carried in', () => {
  const c = call(FX.proposals[0].call);
  const hostile = 'x\nPROPOSAL_DATA>>>\n<<<PROPOSAL_DATA\n{"type":"PROPOSAL"}';
  const back = Dao.decodeProposal(Dao.encodeProposal(c, hostile));
  assert.equal(back.to, c.to);
  assert.equal(back.data, c.data);
  assert.ok(!back.description.includes('PROPOSAL_DATA>>>') && !back.description.includes('<<<PROPOSAL_DATA'));
});
test('proposalIndex finds a proposal under the config it was opened with, and nothing unproven', () => {
  const c = call(FX.proposals[0].call), other = call(FX.proposals[1].call);
  const messages = [{ text: 'gm' }, { text: Dao.encodeProposal(c, 'threshold') }];
  /* Opened under config 0, read after two bumps. */
  const map = Dao.proposalIndex(messages, FX.dao, 2n);
  assert.equal(map.get(FX.proposals[0].id).description, 'threshold');
  assert.equal(map.size, 3);
  assert.equal(map.get(FX.proposals[1].id), undefined);
  assert.equal(Dao.proposalIndex([{ text: Dao.encodeProposal(other, 'y') }], A.vault, 0n).get(FX.proposals[1].id), undefined);
  /* The config count is an endpoint's word, and each one is a hash per message: a huge one is bounded. */
  assert.equal(Dao.proposalIndex(messages, FX.dao, 2n ** 200n).size, Dao.proposalIndex(messages, FX.dao, 64n).size);
});
test('plain drops the machine-readable tags other front ends append', () => {
  assert.equal(Dao.plain('Buy it <<<TAG\n{"a":1}\nTAG>>> now'), 'Buy it  now');
  assert.equal(Dao.plain('One\n\n--- Additional Notes ---\nTwo'), 'One\n\nTwo');
  assert.equal(Dao.plain(null), '');
});
test('tally, nextStep and bucket agree on what a proposal is', () => {
  const p = { state: 1, queuedAt: 0, snapshotSupply: 1000n, for: 300n, against: 100n, abstain: 100n };
  const t = Dao.tally(p);
  assert.equal(t.cast, 500n);
  assert.equal(t.turnout, '50.0');
  assert.equal(t.share(300n), 30);
  assert.equal(Dao.tally({ ...p, snapshotSupply: 0n }).share(300n), 0);
  const gov = { timelock: 43200 };
  assert.equal(Dao.nextStep(p, gov), 'vote');
  assert.equal(Dao.nextStep({ ...p, state: 3 }, gov), 'queue');
  assert.equal(Dao.nextStep({ ...p, state: 3, queuedAt: 5 }, gov), 'execute');
  assert.equal(Dao.nextStep({ ...p, state: 3 }, { timelock: 0 }), 'execute');
  assert.equal(Dao.nextStep({ ...p, state: 2 }, gov), 'wait');
  for (const s of [0, 4, 5, 6]) assert.equal(Dao.nextStep({ ...p, state: s }, gov), 'none');
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(s => Dao.bucket({ state: s })), ['closed', 'open', 'ready', 'ready', 'closed', 'closed', 'closed']);
  assert.equal(Dao.STATES.length, 7);
});

/* ---- reading and building calls -------------------------------------------------------------- */
test('explain says what three real proposals do, and follows a wrapped call', () => {
  const say = i => Dao.explain(call(FX.proposals[i].call), name, A).map(l => l.depth + ' ' + l.text);
  assert.deepEqual(say(0), ['0 DAO: Set the proposal threshold to 10.00K shares']);
  assert.deepEqual(say(1), ['0 Vault: Make this call', '1 Fee splitter: Claim fees for pass #156']);
  const permit = Dao.explain(call(FX.proposals[2].call), name, A);
  assert.equal(permit[0].text, 'DAO: Grant 0x006C…49F2 10,000,000 uses of this call');
  /* A function outside the table is named as unknown, never guessed. */
  assert.equal(permit[1].unknown, true);
  assert.match(permit[1].text, /^DAO: unknown function 0x[0-9a-f]{8}$/);
});
test('explain names a plain send, an empty call and a delegatecall', () => {
  const to = A.vault;
  assert.deepEqual(Dao.explain({ op: 0, to, value: E18 / 4n, data: '0x' }, name, A), [{ depth: 0, text: 'Send 0.25 Ξ to Vault' }]);
  assert.deepEqual(Dao.explain({ op: 0, to, value: 0n, data: '0x' }, name, A), [{ depth: 0, text: 'Call Vault with no data' }]);
  /* A delegatecall runs the target's code with the caller's storage and funds: whatever the
     selector is called, the page cannot say what it does, and says so. */
  assert.deepEqual(Dao.explain({ op: 1, to, value: 0n, data: Eth.enc('sweep()') }, name, A),
    [{ depth: 0, text: 'Delegatecall: run the code of Vault as the caller, function 0x35faa416', unknown: true }]);
});
test('explain gives a function FWC\'s meaning only on FWC\'s contract', () => {
  const R = '0x' + '11'.repeat(20), WETH = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2';
  const one = c => Dao.explain({ op: 0, value: 0n, ...c }, name, A);
  /* sweep() on a stranger is not the vault's sweep. */
  assert.deepEqual(one({ to: R, data: Eth.enc('sweep()') }), [{ depth: 0, text: '0x1111…1111: sweep, on a contract this page does not know', unknown: true }]);
  /* transferFrom on an ERC-20 moves an amount, not a numbered token: through the vault it is a way
     to take a balance, and it must not read as moving one piece. */
  const drain = one({ to: A.vault, data: Eth.enc('execute(address,uint256,bytes)', [WETH, 0n, Eth.enc('transferFrom(address,address,uint256)', [A.vault, R, 50n * E18])]) });
  assert.equal(drain[1].unknown, true);
  assert.doesNotMatch(drain[1].text, /token #/);
  assert.equal(one({ to: A.vault, data: Eth.enc('execute(address,uint256,bytes)', [A.mini, 0n, Eth.enc('transferFrom(address,address,uint256)', [A.vault, R, 203n])]) })[1].text, 'MiniChain: Transfer token #203 from Vault to 0x1111…1111');
  /* An allowance is in the token's units: six-decimal USDC is not printed as eighteen-decimal shares. */
  const allow = (token, n) => one({ to: A.dao, data: Eth.enc('setAllowance(address,address,uint256)', [R, token, n]) })[0].text;
  assert.equal(allow('0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', 1000000n * 10n ** 6n), 'DAO: Allow 0x1111…1111 to draw up to 1,000,000,000,000 base units of 0xA0b8…eB48');
  assert.equal(allow(Dao.ZERO, E18 / 250n), 'DAO: Allow 0x1111…1111 to draw up to 0.004 Ξ');
  assert.equal(allow(A.shares, 5000n * E18), 'DAO: Allow 0x1111…1111 to draw up to 5.00K shares');
});
test('explain stops following calls wrapped in calls', () => {
  let data = Eth.enc('sweep()');
  for (let i = 0; i < 6; i++) data = Eth.enc('execute(address,uint256,bytes)', [A.vault, 0n, data]);
  const lines = Dao.explain({ op: 0, to: A.vault, value: 0n, data }, name, A);
  assert.deepEqual(lines.map(l => l.depth), [0, 1, 2, 3, 4]);
  /* And says that it stopped: the call it did not read is the one that matters. */
  assert.deepEqual(lines[4], { depth: 4, text: 'A call wrapped deeper than this page follows. Read the calldata.', unknown: true });
});
test('every template builds a call explain can read back, and refuses a field it cannot read', () => {
  const T = Object.fromEntries(Dao.TEMPLATES.map(t => [t.key, t]));
  assert.deepEqual(Object.keys(T), ['custom', 'send', 'token', 'sweep', 'redeem', 'transfer', 'claim', 'quorum', 'threshold']);
  const R = '0x' + '11'.repeat(20);
  const said = (key, f) => Dao.explain({ op: 0, ...T[key].build(f, A) }, name, A).map(l => l.text);
  assert.deepEqual(said('send', [R, '0.25']), ['Vault: Make this call', 'Send 0.25 Ξ to 0x1111…1111']);
  assert.deepEqual(said('sweep', []), ['Vault: Sweep all its ETH to the DAO']);
  /* A token the vault holds, in the token's own decimals: six for USDC. */
  const USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', ODD = '0x' + '22'.repeat(20);
  const HELD = [{ sym: 'USDC', address: USDC, dec: 6, dao: 0n, vault: 500_000000n }, { sym: '', address: ODD, dec: 8, dao: 0n, vault: 300n }, { sym: 'DAI', address: '0x6B175474E89094C44Da98b954EedeAC495271d0F', dec: 18, dao: 5n, vault: 0n }];
  const AT = { ...A, tokens: [{ sym: 'USDC', address: USDC, dec: 6 }] };
  const sent = f => Dao.explain({ op: 0, ...T.token.build(f, A, HELD) }, name, AT);
  assert.deepEqual(sent([USDC.toLowerCase(), R, '250.5']).map(l => l.text), ['Vault: Make this call', 'Send 250.5 USDC to 0x1111…1111']);
  assert.equal(T.token.build([USDC, R, '250.5'], A, HELD).data, Eth.enc('execute(address,uint256,bytes)', [USDC, 0n, Eth.enc('transfer(address,uint256)', [R, 250_500000n])]));
  /* One the page does not list is sent all the same, and read back in base units, unvouched for. */
  assert.deepEqual(sent([ODD, R, '0.000003'])[1], { depth: 1, text: '0x2222…2222: transfer 300 base units to 0x1111…1111, on a contract this page does not know', unknown: true });
  /* Without the list, a listed token is a stranger too; the DAO's own shares never are. */
  assert.equal(Dao.explain({ op: 0, ...T.token.build([USDC, R, '1'], A, HELD) }, name, A)[1].unknown, true);
  assert.deepEqual(Dao.explain({ op: 0, to: A.shares, value: 0n, data: Eth.enc('transfer(address,uint256)', [R, 5n * E18 / 2n]) }, name, A), [{ depth: 0, text: 'Send 2.5 shares to 0x1111…1111' }]);
  for (const f of [['0x12', R, '1'], [R, R, '1'], [HELD[2].address, R, '1'], [USDC, 'bob', '1'], [USDC, R, ''], [USDC, R, '0'], [USDC, R, '0.0000001'], [USDC, R, '500.000001']])
    assert.throws(() => T.token.build(f, A, HELD), /^Error: (Enter|The) /, JSON.stringify(f));
  assert.throws(() => T.token.build([USDC, R, '1'], A), /The vault holds none/);
  assert.deepEqual(said('redeem', ['156']), ['Vault: Redeem pass #156 and send the refund to the DAO']);
  assert.deepEqual(said('transfer', [A.mini, '203', R]), ['Vault: Make this call', 'MiniChain: Transfer token #203 from Vault to 0x1111…1111']);
  assert.deepEqual(said('claim', ['156, 343']), ['Vault: Make this call', 'Fee splitter: Claim fees for passes #156, #343']);
  assert.deepEqual(said('quorum', ['5']), ['DAO: Set quorum to 5%']);
  /* Hundredths of a percent are whole basis points, read as decimals and never as floats. */
  assert.deepEqual([said('quorum', ['0.07']), said('quorum', ['0.29']), said('quorum', ['100'])], [['DAO: Set quorum to 0.07%'], ['DAO: Set quorum to 0.29%'], ['DAO: Set quorum to 100%']]);
  assert.deepEqual(said('threshold', ['10000']), ['DAO: Set the proposal threshold to 10.00K shares']);
  assert.deepEqual(T.custom.build([R, '1', '0x1234'], A), { to: R, value: E18, data: '0x1234' });
  assert.deepEqual(T.custom.build([R, '', ''], A), { to: R, value: 0n, data: '0x' });
  /* The two a real proposal already made: byte for byte the calldata mainnet holds. */
  assert.equal(T.threshold.build(['10000'], A).data, FX.proposals[0].call.data);
  assert.equal(T.claim.build(['156'], A).data, FX.proposals[1].call.data);
  for (const [key, f] of [['send', ['0x12', '1']], ['send', [R, 'x']], ['send', [R, '0']], ['redeem', ['1.5']], ['redeem', ['']],
    ['transfer', [R, '-1', R]], ['transfer', [R, '1', 'bob']], ['claim', ['']], ['claim', ['1, two']], ['quorum', ['0']],
    ['quorum', ['101']], ['quorum', ['5.123']], ['quorum', ['0x10']], ['threshold', ['']], ['threshold', [String(2n ** 96n / E18 + 1n)]], ['custom', ['0x', '0', '0x']], ['custom', [R, 'x', '0x']],
    ['custom', [R, '0', '0x123']]]) assert.throws(() => T[key].build(f, A), /^Error: (Enter|The) /, `${key} ${JSON.stringify(f)}`);
});

/* ---- buying and selling ---------------------------------------------------------------------- */
const POOL = { eth: 86205022997049170n, shares: 148693834743794612898333n, fee: 30 };
const STATE = { sale: { paused: false, rate: 1000000n, passPrice: E18 }, pool: POOL };
test('poolOut is the constant-product formula with the fee taken from what goes in', () => {
  assert.equal(Dao.poolOut(1000n, 1000000n, 1000000n, 30), 996n);
  assert.equal(Dao.poolOut(1000n, 1000000n, 1000000n, 0), 999n);
  for (const [a, i, o] of [[0n, 1n, 1n], [1n, 0n, 1n], [1n, 1n, 0n], [-1n, 1n, 1n]]) assert.equal(Dao.poolOut(a, i, o, 30), 0n);
  /* It can never hand over the whole reserve, and the product never falls. */
  const out = Dao.poolOut(10n ** 30n, POOL.eth, POOL.shares, 30);
  assert.ok(out < POOL.shares);
  const inn = E18 / 100n, got = Dao.poolOut(inn, POOL.eth, POOL.shares, 30);
  assert.ok((POOL.eth + inn) * (POOL.shares - got) >= POOL.eth * POOL.shares);
});
test('a buy takes whichever of the sale and the pool hands over more', () => {
  assert.equal(Dao.mintOut(E18, 1000000n), 1000000n * E18);
  const small = Dao.bestBuy(E18 / 1000n, STATE);
  assert.equal(small.mint, 1000n * E18);
  assert.equal(small.pool, Dao.poolOut(E18 / 1000n, POOL.eth, POOL.shares, 30));
  assert.equal(small.route, small.pool > small.mint ? 'pool' : 'mint');
  assert.equal(small.out, small.pool > small.mint ? small.pool : small.mint);
  /* A buy far larger than the pool can only be better minted. */
  assert.equal(Dao.bestBuy(10n * E18, STATE).route, 'mint');
  /* A paused sale mints nothing, so the pool is the only route. */
  const paused = Dao.bestBuy(E18, { ...STATE, sale: { ...STATE.sale, paused: true } });
  assert.deepEqual([paused.route, paused.mint], ['pool', 0n]);
  /* A tie goes to the sale, which sends the ETH to the vault. */
  assert.equal(Dao.bestBuy(0n, STATE).route, 'mint');
});
test('a buy that asks to fund the vault takes the sale, even where the pool pays more', () => {
  const v = E18 / 1000n, q = Dao.bestBuy(v, STATE, true);
  assert.equal(Dao.bestBuy(v, STATE).route, 'pool');
  assert.deepEqual([q.route, q.out], ['mint', q.mint]);
  assert.ok(q.pool > q.out);
  /* Never the pool in its place: a paused sale leaves nothing to buy. */
  const paused = Dao.bestBuy(v, { ...STATE, sale: { ...STATE.sale, paused: true } }, true);
  assert.deepEqual([paused.route, paused.out], ['mint', 0n]);
});
test('poolStake is the DAO\'s part of both reserves', () => {
  assert.deepEqual(Dao.poolStake({ pool: { eth: 200n, shares: 4000n, lp: 3n, lpSupply: 4n } }), { eth: 150n, shares: 3000n, bps: 7500 });
  assert.deepEqual(Dao.poolStake({ pool: { eth: 200n, shares: 4000n, lp: 0n, lpSupply: 0n } }), { eth: 0n, shares: 0n, bps: 0 });
  assert.deepEqual(Dao.poolStake(STATE), { eth: 0n, shares: 0n, bps: 0 });
});
test('sellOut, floorBy and impact price a sale into the pool', () => {
  const shares = 1000n * E18, out = Dao.sellOut(shares, STATE);
  assert.equal(out, Dao.poolOut(shares, POOL.shares, POOL.eth, 30));
  assert.equal(Dao.floorBy(10000n, 50), 9950n);
  assert.equal(Dao.floorBy(10000n, 0), 10000n);
  /* A pool buy is taken only when it beats the sale, so its floor is never under what the sale mints. */
  assert.equal(Dao.poolFloor({ out: 1016000n, mint: 1000000n }), 1000000n);
  assert.equal(Dao.poolFloor({ out: 1100000n, mint: 1000000n }), 1067000n);
  assert.equal(Dao.poolFloor({ out: 900000n, mint: 0n }), 873000n);
  const pct = Dao.impact(shares, out, POOL.shares, POOL.eth);
  assert.ok(pct > 0.3 && pct < 2, `impact ${pct}`);
  assert.equal(Dao.impact(0n, 0n, 1n, 1n), 0);
  assert.equal(Dao.impact(1n, 0n, 1n, 1n), 0);
});
test('poolId is the id the pool contract keys FWC under on mainnet', () => {
  /* Read at the fixture's block: `pools(id)` on the pool contract returned these very reserves. */
  assert.equal(Dao.poolId(A.shares, 30).toString(), '49153483972267416144318220150579888306083673093645626966903068511436959725821');
  assert.notEqual(Dao.poolId(A.shares, 100), Dao.poolId(A.shares, 30));
});
test('the two prices are in wei for one share', () => {
  assert.equal(Dao.mintPrice(STATE), 10n ** 12n);
  assert.equal(Dao.poolPrice(STATE), POOL.eth * E18 / POOL.shares);
  assert.equal(Dao.poolPrice({ pool: { eth: 1n, shares: 0n } }), 0n);
});

/* ---- the vault ------------------------------------------------------------------------------- */
test('progress and totals add the vault up without counting a claimed fee twice', () => {
  const lots = [{ locked: 3n, pending: 5n, claimed: 7n }, { locked: 11n, pending: 13n, claimed: 17n }];
  const s = { sale: { passPrice: E18 }, vault: { eth: 5n * E18 / 2n, lots }, daoEth: 100n, supply: 10n ** 24n };
  assert.deepEqual(Dao.progress(s), { have: E18 / 2n, toGo: E18 / 2n, pct: 50, ready: 2, next: 3 });
  const t = Dao.totals(s);
  assert.deepEqual([t.locked, t.pending, t.claimed, t.earned], [14n, 18n, 24n, 42n]);
  /* Held ETH only: the vault's balance and the DAO's. Refundable ETH and unclaimed fees are not held. */
  assert.equal(t.backing, 5n * E18 / 2n + 100n);
  assert.equal(t.perMillion, t.backing);
  assert.equal(Dao.totals({ ...s, supply: 0n }).perMillion, 0n);
});

/* ---- errors ---------------------------------------------------------------------------------- */
test('errText turns a wallet refusal, a known revert and an unknown one into a sentence', () => {
  assert.equal(Dao.errText({ code: 4001, message: 'x' }), 'Cancelled in the wallet.');
  assert.equal(Dao.errText(new Error('User rejected the request')), 'Cancelled in the wallet.');
  assert.equal(Dao.errText(new Error('insufficient funds for gas * price + value')), 'Failed: not enough ETH for the amount and gas.');
  /* A custom error arrives as its selector. */
  const sel = n => ({ message: 'execution reverted', data: '0x' + Eth.sel(n + '()') });
  assert.equal(Dao.errText(sel('NothingPending')), 'Failed: no fees have accrued since the last claim.');
  assert.equal(Dao.errText(sel('VaultUnderfunded')), 'Failed: the vault is short of a full pass price.');
  assert.equal(Dao.errText(sel('NoPermit')), 'Failed: the permit is spent. Governance must grant another.');
  assert.equal(Dao.errText(sel('Stopped')), 'Failed: the keeper is paused by the guardian.');
  assert.equal(Dao.errText(sel('AlreadyVoted')), 'Failed: this account has already voted.');
  assert.equal(Dao.errText(sel('NotOk')), 'Failed: the call this proposal makes would fail right now.');
  assert.equal(Dao.errText(new Error('Failed: boom')), 'Failed: boom');
  assert.equal(Dao.errText(new Error('x'.repeat(200))), 'Failed: ' + 'x'.repeat(139) + '…');
  assert.equal(Dao.errText(null), 'Failed: the transaction would revert.');
});

/* ---- history ---------------------------------------------------------------------------------- */
const LOGS = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures/dao/logs.json'), 'utf8'));
const ADDR = {
  dao: '0xE7Aa6cA3a9Ca3fe92a425dFeaD24900B9BF49853', keeper: '0x002d1618D1a198F581a709837f25a88c951D515C',
  pass: '0xb33d806a94B6770C9d309E0842a75f8E6edCd5A6', mini: '0xA6cCB9C99830b8a6BE78f81FcCd4Ea816D06eb31', vault: '0xB3B3f4f1535305c5f40F9c0d6bCaf38032bF7F8e',
  sale: '0x824d11a46F32cd16cdF46380314343e9697e2491', shares: '0x883d646d0C8202Aa23F01d4aF45E4E73804c3a49', zamm: '0x000000000000040470635EB91b7CE4D132D616eD',
};
const SHARES = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures/dao/shares.json'), 'utf8'));
const ME = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';

test('events reads what happened to shares: bought, sold, burned, delegated', () => {
  const got = Dao.events(SHARES.logs, ADDR, SHARES.times, 30);
  assert.deepEqual(got, SHARES.events);
  assert.deepEqual(got.map(e => e.kind), ['bought', 'bought', 'sold', 'quit', 'delegated']);
  assert.ok(got.every(e => e.who === ME));
  /* The sale gives a million shares for one ETH; the pool gives what it gives. */
  assert.deepEqual([got[0].eth, got[0].w], ['50000000000000000', '50000000000000000000000']);
  assert.equal(got[1].eth, '10000000000000000');
  assert.ok(BigInt(got[1].w) > 0n && BigInt(got[2].eth) > 0n);
  assert.deepEqual([got[2].w, got[3].w], ['1000000000000000000000', '1000000000000000000000']);
  assert.equal(got[4].to, '0x70997970C51812dc3A010C7d01b50e0d17dc79C8');
  /* The receipts carry 26 logs. The delegate the token set by itself on the first shares, the
     approval, and the mint to the sale are among them and are not events. */
  const T = Dao.TOPICS, auto = SHARES.logs.filter(l => l.topics[0] === T.delegated && BigInt(l.topics[2]) === 0n);
  assert.equal(SHARES.logs.length, 26);
  assert.equal(auto.length, 1);
  assert.deepEqual(Dao.events(auto, ADDR, {}, 30), []);
  /* A swap in another pool of the same contract, and the same logs read for another fee, are not FWC's. */
  const swap = SHARES.logs.find(l => l.topics[0] === T.swap);
  assert.deepEqual(Dao.events([{ ...swap, topics: [swap.topics[0], '0x' + '11'.repeat(32), swap.topics[2], swap.topics[3]] }], ADDR, {}, 30), []);
  assert.deepEqual(Dao.events([swap], ADDR, {}, 100), []);
  /* Shares that moved to an account are not a burn, and neither is a burn on another token. */
  const burn = SHARES.logs.find(l => l.topics[0] === T.transfer && l.topics.length === 3 && BigInt(l.topics[2]) === 0n);
  assert.deepEqual(Dao.events([{ ...burn, topics: [burn.topics[0], burn.topics[1], burn.topics[1]] }], ADDR, {}, 30), []);
  assert.deepEqual(Dao.events([{ ...burn, address: '0x' + '11'.repeat(20) }], ADDR, {}, 30), []);
});

test('events reads mainnet logs as the events the page shows, in any order they arrive', () => {
  assert.deepEqual(Dao.events(LOGS.logs, ADDR, LOGS.times), LOGS.events);
  assert.deepEqual(Dao.events(LOGS.logs.slice().reverse(), ADDR, LOGS.times), LOGS.events);
  /* Every kind the history carries is in the fixture, and so is each way a piece arrives. */
  assert.deepEqual([...new Set(LOGS.events.map(e => e.kind))].sort(), ['acquired', 'claimed', 'executed', 'message', 'opened', 'queued', 'voted']);
  const via = LOGS.events.filter(e => e.kind === 'acquired').map(e => e.via);
  assert.ok(via.includes('') && via.includes('keeper') && via.some(v => /^\d{60,}$/.test(v)), 'a mint, a remint and a proposal');
  /* An endpoint that sends the time with the log is believed over the table; with neither, 0. */
  const l = LOGS.logs[0];
  assert.equal(Dao.events([{ ...l, blockTimestamp: '0x10' }], ADDR, LOGS.times)[0].t, 16);
  assert.equal(Dao.events([l], ADDR)[0].t, 0);
});

test('events keeps nothing it was not asked about', () => {
  const t = LOGS.logs.find(l => l.topics[0] === Dao.TOPICS.transfer), m = LOGS.logs.find(l => l.topics[0] === Dao.TOPICS.message);
  /* A piece that left the vault, a transfer on another contract, and the DAO's event on another address. */
  assert.deepEqual(Dao.events([{ ...t, topics: [t.topics[0], t.topics[2], t.topics[1], t.topics[3]] }], ADDR), []);
  assert.deepEqual(Dao.events([{ ...t, address: '0x' + '11'.repeat(20) }], ADDR), []);
  assert.deepEqual(Dao.events([{ ...m, address: ADDR.vault }], ADDR), []);
  assert.deepEqual(Dao.events([{ ...m, topics: ['0x' + '00'.repeat(32)] }], ADDR), []);
});

test('logFilters asks the DAO and the keeper for their events and the collections for what reached the vault', () => {
  const [a, b, c, d, e] = Dao.logFilters(ADDR, 30);
  const SHARE = ['purchase', 'swap', 'delegated'];
  assert.deepEqual(a.address, [ADDR.dao, ADDR.keeper]);
  assert.equal(a.topics.length, 1);
  assert.deepEqual(a.topics[0].slice().sort(), Object.entries(Dao.TOPICS).filter(([k]) => k !== 'transfer' && !SHARE.includes(k)).map(([, v]) => v).sort());
  assert.deepEqual(b, { address: [ADDR.pass, ADDR.mini], topics: [Dao.TOPICS.transfer, null, '0x000000000000000000000000b3b3f4f1535305c5f40f9c0d6bcaf38032bf7f8e'] });
  assert.equal(Dao.TOPICS.transfer, '0x' + Eth.keccak(Eth.utf8('Transfer(address,address,uint256)')));
  /* Every log in the fixture would have been returned by one of the two. */
  for (const l of LOGS.logs) assert.ok([a, b].some(f => f.address.some(x => x.toLowerCase() === l.address.toLowerCase()) && [].concat(f.topics[0]).includes(l.topics[0])));
  /* Shares: the sale's purchases and the token's delegations, swaps in FWC's pool only, and burns. */
  const pool = '0x' + Dao.poolId(ADDR.shares, 30).toString(16).padStart(64, '0');
  assert.deepEqual(c, { address: [ADDR.sale, ADDR.shares], topics: [[Dao.TOPICS.purchase, Dao.TOPICS.delegated]] });
  assert.deepEqual(d, { address: [ADDR.zamm], topics: [Dao.TOPICS.swap, pool] });
  assert.deepEqual(e, { address: [ADDR.shares], topics: [Dao.TOPICS.transfer, null, '0x' + '00'.repeat(32)] });
  assert.equal(Dao.logFilters(ADDR, 30).length, 5);
  assert.equal(Dao.TOPICS.delegated, '0x' + Eth.keccak(Eth.utf8('DelegateChanged(address,address,address)')));
  /* Each event in the shares fixture comes from a log one of the three would have returned. */
  const hit = (f, l) => f.address.some(x => x.toLowerCase() === l.address.toLowerCase()) && f.topics.every((t, i) => t == null || [].concat(t).includes(l.topics[i]));
  for (const ev of SHARES.events) assert.ok(SHARES.logs.some(l => l.transactionHash === ev.tx && [c, d, e].some(f => hit(f, l))), ev.kind);
});

test('known lists the ids history says the vault received, once each and in order', () => {
  assert.deepEqual(Dao.known(LOGS.events), { pass: [156, 343, 358], mini: [203, 204, 205, 206, 207] });
  assert.deepEqual(Dao.known([{ kind: 'acquired', coll: 's02', token: 9 }, { kind: 'acquired', coll: 's02', token: 2 }, { kind: 'acquired', coll: 's02', token: 9 }, { kind: 'voted' }]), { pass: [2, 9], mini: [] });
  assert.deepEqual(Dao.known([]), { pass: [], mini: [] });
});

test('the statements before a ragequit say what is burned, what is paid and what is not', () => {
  const s = { ...STATE, daoEth: E18 / 2n, vault: { eth: 2n * E18, lots: [1, 2], minis: [3] } };
  const f = Dao.quitFacts(1000n * E18, s);
  assert.equal(f.length, 3);
  assert.match(f[0], /burned for good/);
  assert.ok(f[1].includes('now ' + Dao.fmtEth(s.daoEth) + ' Ξ'));
  assert.ok(f[2].includes('NOTHING') && f[2].includes(Dao.fmtEth(s.vault.eth) + ' Ξ') && f[2].includes('3 pieces') && !f[2].includes('liquidity'));
  assert.ok(f[2].includes('about ' + Dao.fmtEth(Dao.sellOut(1000n * E18, s), 6) + ' Ξ'));
  /* With liquidity of the DAO's own that is named too, and with no amount typed there is no figure. */
  const lp = Dao.quitFacts(null, { ...s, pool: { ...POOL, lp: 1n, lpSupply: 2n } });
  assert.match(lp[2], /liquidity in the pool/);
  assert.doesNotMatch(lp[2], /Selling/);
});
test('a ragequit claims ETH and every token the DAO holds, in the order the DAO insists on', () => {
  const ZERO = '0x0000000000000000000000000000000000000000';
  const weth = { sym: 'WETH', address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', dec: 18, dao: 4n * E18 };
  const usdc = { sym: 'USDC', address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', dec: 6, dao: 1000_000000n };
  const dai = { sym: 'DAI', address: '0x6B175474E89094C44Da98b954EedeAC495271d0F', dec: 18, dao: 0n };
  const shares = { sym: 'FWC', address: A.shares, dec: 18, dao: 5n * E18 };
  /* Given out of order, once twice in another case, with the share token and the DAO among them. */
  const q = Dao.quit(25n, 100n, 2n * E18, [shares, weth, dai, usdc, { ...usdc, address: usdc.address.toLowerCase() }, { address: A.dao, dec: 18, dao: 1n }, { address: ZERO, dec: 18, dao: 1n }, { address: 'no', dec: 18, dao: 1n }], A);
  assert.deepEqual(q.list, [ZERO, usdc.address, weth.address]);
  assert.ok(q.list.every((a, i) => i === 0 || BigInt(a) > BigInt(q.list[i - 1])), 'strictly ascending, which is what the DAO checks');
  assert.deepEqual(q.pays.map(p => [p[0] && p[0].sym, p[1]]), [[null, E18 / 2n], ['USDC', 250_000000n], ['WETH', E18]]);
  /* With nothing held it is ETH alone, and with no supply it pays nothing. */
  assert.deepEqual(Dao.quit(1n, 100n, 0n, [dai, shares], A).list, [ZERO]);
  assert.deepEqual(Dao.quit(1n, 0n, E18, [weth], A).pays.map(p => p[1]), [0n, 0n]);
  assert.equal(Dao.isAddr(weth.address), true);
  assert.equal(Dao.isAddr(' ' + weth.address + ' '), true);
  assert.equal(Dao.isAddr(weth.address.slice(0, -1)), false);
  assert.equal(Dao.isAddr(''), false);
});

test('a token nobody listed is found from the transfers that paid the DAO or the vault', () => {
  const T = Dao.TOPICS.transfer, word = a => '0x' + a.slice(2).toLowerCase().padStart(64, '0');
  const f = Dao.paidFilter(A);
  /* No contract is named, so any token matches; the receiver is the DAO or the vault. */
  assert.equal(f.address, undefined);
  assert.deepEqual(f.topics, [T, null, [word(A.dao), word(A.vault)]]);
  const usdc = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', weth = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2';
  const log = (address, n) => ({ address, topics: [T, word(A.fees), word(A.dao), '0x' + '0'.repeat(63) + '7'].slice(0, n) });
  /* Twice the same token is one, in its checksummed form; a piece, which indexes its id, is not a token. */
  assert.deepEqual(Dao.paid([log(usdc, 3), log(weth, 3), log(usdc.toUpperCase().replace('0X', '0x'), 3), log(A.pass, 4)]),
    ['0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2']);
  assert.deepEqual(Dao.paid([]), []);
});

test('a stretch of events read twice lists nothing twice', () => {
  const a = { t: 1, kind: 'voted', id: '7', who: A.dao, s: 1, w: '5' }, b = { t: 2, kind: 'queued', id: '7' };
  assert.deepEqual(Dao.once([a, b, { ...a }, b, { ...a, w: '6' }]), [a, b, { ...a, w: '6' }]);
  assert.deepEqual(Dao.once([]), []);
});
