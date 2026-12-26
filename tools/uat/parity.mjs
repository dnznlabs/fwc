#!/usr/bin/env node
/* Every action the page offers, sent from the page on the dev chain, with the sentence each ended on.

   node tools/uat/parity.mjs --base http://127.0.0.1:3000 --rpc http://127.0.0.1:8545 --from 0x…

   Opens the dev bundle with `?rpc=&from=`, so the sends go through the wallet library to anvil's
   unlocked account. The chain is snapshotted first and reverted at the end, whatever happened, so
   a run leaves the fork as it found it. It prints one row per action and exits non-zero when an
   action that was expected to finish did not. `--keep` skips the revert, to look at the result. */
import { chromium } from 'playwright-core';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const base = arg('base', 'http://127.0.0.1:3000').replace(/\/$/, '');
const rpc = arg('rpc', 'http://127.0.0.1:8545');
const from = arg('from');
const keep = process.argv.includes('--keep');
if (!from) { console.error('parity.mjs: --from <address> is required'); process.exit(2); }

async function call(method, params = []) {
  const r = await fetch(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const j = await r.json();
  if (j.error) throw new Error(`${method}: ${j.error.message}`);
  return j.result;
}
const warp = async secs => { await call('evm_increaseTime', [secs]); await call('evm_mine'); };

const rows = [];
const VAULT = '0xB3B3f4f1535305c5f40F9c0d6bCaf38032bF7F8e';
const USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';
const WAITING = /^(Confirm in your wallet|Sent\. Waiting|First, allow|Now confirm|Reading the chain)/;

const snap = await call('evm_snapshot');
/* On mainnet anvil's accounts carry a delegation (EIP-7702) to a contract that moves out any ETH
   they are paid, so the first sale would leave the sender unable to pay for gas. The fork's copy
   is made a plain account for the run. */
await call('anvil_setCode', [from, '0x']);
const browser = await chromium.launch(process.env.UAT_CHROME ? { executablePath: process.env.UAT_CHROME, args: ['--no-sandbox'] } : { channel: 'chromium' });
let failed = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  const go = async route => {
    await page.goto('about:blank');
    await page.goto(`${base}/?rpc=${encodeURIComponent(rpc)}&from=${from}#/${route}`);
    await page.waitForFunction(() => { const b = document.getElementById('who-btn'); return b && !/^connect$/i.test(b.textContent.trim()) && document.querySelector('#view h1') && !/from your last visit/.test(document.getElementById('strip').textContent); }, null, { timeout: 300000 });
  };
  /** Does `what`, then waits for the status line to settle and records where it settled. */
  const step = async (name, what, expect = /^Done/) => {
    let text;
    /* The fork fetches state it has not seen from its upstream, which now and then refuses or
       stalls. That is the fork's failure and not the page's, so such a step is tried again. */
    for (let n = 0; n < 3; n++) {
    await page.evaluate(() => { document.getElementById('status').textContent = ''; });
    try {
      await what();
      await page.waitForFunction(src => { const t = document.getElementById('status').textContent.trim(); return t && !new RegExp(src).test(t); }, WAITING.source, { timeout: 240000 });
      text = (await page.evaluate(() => document.getElementById('status').textContent)).trim();
    } catch (e) { text = 'DRIVER: ' + String(e.message).split('\n')[0]; }
    if (!/signal timed out|failed to get (storage|account|code|block)/i.test(text)) break;
    if (n === 2) break;
    console.log(`      again: ${name} (${text.slice(0, 60)})`);
    await new Promise(r => setTimeout(r, 20000 * (n + 1)));
    }
    const ok = expect.test(text);
    if (!ok) failed++;
    rows.push([ok ? 'ok  ' : 'MISS', name, text]);
    console.log(`${ok ? 'ok  ' : 'MISS'}  ${name.padEnd(28)} ${text}`);
    return ok;
  };
  const click = sel => page.locator(sel).first().click();
  const refresh = async () => { await page.evaluate(() => { document.getElementById('status').textContent = ''; }); await click('#strip [data-act="refresh"]'); await page.waitForFunction(() => /^(Read at|Failed)/.test(document.getElementById('status').textContent.trim()), null, { timeout: 90000 }); };

  /* ---- shares ---- */
  await go('shares');
  const tabs = await page.locator('[data-act="tab"]').evaluateAll(l => l.map(b => b.dataset.k));
  /* Enough shares that this account's vote alone carries a proposal past quorum: `--buy <eth>`. */
  const pay = arg('buy', '1');
  await step(`buy ${pay} Ξ`, async () => { await page.fill('#pay', pay); await click('[data-act="buy"]'); });
  await step('sell 1,000 shares', async () => { await click(`[data-act="tab"][data-k="${tabs[1]}"]`); await page.fill('#sell', '1000'); await click('[data-act="sell"]'); });
  await step('delegate to self', async () => { await page.fill('[data-in="del"]', from); await click('[data-act="delegate"]'); });

  /* ---- discussion ---- */
  await go('govern');
  await step('post to the discussion', async () => { await page.fill('[data-in="chat"]', 'parity run'); await click('[data-act="chat"]'); });

  /* ---- the keeper, before governance moves the vault's ETH ---- */
  await go('c/s02');
  for (const k of ['claim', 'remint']) {
    const b = page.locator(`[data-act="${k}"]`);
    /* A vault short of the pass price is given one on the fork, so the remint is sent and not only
       read about. Nothing here can put fees in the splitter, so the claim stays as the chain has it. */
    if (k === 'remint' && await b.isDisabled()) {
      await call('anvil_setBalance', [VAULT, '0x' + (BigInt(await call('eth_getBalance', [VAULT, 'latest'])) + 10n ** 18n).toString(16)]);
      console.log('      the vault is given 1 Ξ on the fork');
      await refresh();
    }
    if (await b.isDisabled()) console.log(`n/a   ${('keeper: ' + k).padEnd(28)} disabled: ${(await b.evaluate(x => x.previousElementSibling.textContent)).trim()}`);
    else await step('keeper: ' + k, () => b.click(), /^(Done|Failed)/);
  }

  /* ---- propose, every template ---- */
  await go('govern');
  const TEMPLATES = [
    ['send', [from, '0.01']],
    ['token', [USDC, from, '100']],
    ['redeem', ['156']],
    ['transfer', [arg('mini', ''), arg('mini-id', '203'), from]],
    ['claim', ['343']],
    ['quorum', ['6']],
    ['threshold', ['20000']],
    ['custom', [from, '0', '0x']],
    ['sweep', []],
  ].filter(([k, f]) => k !== 'transfer' || f[0]);
  /* The vault is given a token on the fork, so the token template has one to send. */
  await call('anvil_dealERC20', [VAULT, USDC, '0x' + (500n * 10n ** 6n).toString(16)]);
  await refresh();
  const before = await page.locator('[data-act="vote"][data-s="1"]:not([disabled])').count();
  for (const [k, fields] of TEMPLATES) {
    await step(`propose: ${k}`, async () => {
      if (!(await page.locator('[data-act="propose"]').count())) await click('[data-act="form"]');
      await click(`[data-act="tpl"][data-k="${k}"]`);
      for (let i = 0; i < fields.length; i++) await page.fill(`[data-in="f${i}"]`, fields[i]);
      await click('[data-act="propose"]');
    });
  }
  const open = await page.locator('[data-act="vote"][data-s="1"]:not([disabled])').count();
  console.log(`      vote buttons: ${before} before, ${open} after ${TEMPLATES.length} proposals`);
  for (let i = 0; i < open; i++) {
    if (!(await page.locator('[data-act="vote"][data-s="1"]:not([disabled])').count())) break;
    await step(`vote for (${i + 1})`, () => click('[data-act="vote"][data-s="1"]:not([disabled])'));
  }

  /* ---- queue, then execute ---- */
  if (!(await page.locator('[data-act="queue"]').count())) { await warp(12 * 3600 + 60); await refresh(); }
  const queues = await page.locator('[data-act="queue"]').count();
  for (let i = 0; i < queues; i++) {
    if (!(await page.locator('[data-act="queue"]').count())) break;
    await step(`queue (${i + 1})`, () => click('[data-act="queue"]'));
  }
  await warp(12 * 3600 + 60); await refresh();
  /* Oldest first, so the send runs before the sweep empties the vault. */
  const ready = (await page.locator('[data-act="confirm"]:not([data-id=""])').evaluateAll(l => l.map(b => b.dataset.id))).reverse();
  console.log(`      ready to execute: ${ready.length}`);
  for (const id of ready) {
    const title = await page.locator(`[data-act="confirm"][data-id="${id}"]`).evaluate(b => { const c = b.closest('.card, article, li, section'); const h = c && c.querySelector('h3, .title, p'); return h ? h.textContent.trim().slice(0, 40) : ''; }).catch(() => '');
    /* A proposal's call may fail on its own terms (a claim with nothing pending): the row says which. */
    await step(`execute: ${title || id.slice(0, 10)}`, async () => { await click(`[data-act="confirm"][data-id="${id}"]`); await click('[data-act="execute"]'); }, /^(Done|Failed)/);
  }

  /* ---- ragequit, now that the sweep has given the DAO ETH of its own ---- */
  await go('shares');
  await click(`[data-act="tab"][data-k="${tabs[2]}"]`);
  if (await page.locator('#quit').count()) await step('ragequit 1,000 shares', async () => { await page.fill('#quit', '1000');
    for (const box of await page.locator('[data-act="ack"]').all()) await box.check();
    await page.locator('[data-hold="ragequit"]').click({ delay: 3300 }); });
  else console.log(`n/a   ${'ragequit'.padEnd(28)} closed: the DAO holds no ETH`);

  if (errors.length) { failed++; console.log('page errors:\n  ' + errors.join('\n  ')); }
} finally {
  await browser.close();
  if (!keep) await call('evm_revert', [snap]);
  console.log(keep ? 'chain kept as the run left it' : 'chain reverted to where the run started');
}
process.exit(failed ? 1 : 0);
