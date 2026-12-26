/* The declared shape of every value build.mjs substitutes.

   Its own module because build.mjs does its work at import, so a rule that lives there cannot be
   read by a test without running a build. Every shape is an allow-list: none admits a quote, a
   backslash, `<`, `&` or a newline, so a value that passes cannot break out of the CFG literal or
   reach the page as markup. The merged values are checked once, whatever their source. */
import Eth from './src/eth.js';

/** An address of 20 hex bytes in EIP-55 casing. The regex is the filter and the equality is the
    typo check: `Eth.checksum` re-cases its input and passes every other character through. */
export const ADDRESS = {
  re: /^0x[0-9a-fA-F]{40}$/,
  why: 'an address of 20 hex bytes, checksummed as EIP-55',
  ok: v => v === Eth.checksum(v),
};
/** A creation block as build.mjs writes it: lowercase hex, no leading zero. */
export const BLOCK = { re: /^0x(0|[1-9a-f][0-9a-f]*)$/, why: 'a block as a minimal lowercase hex quantity' };

/** One entry per token. Nothing outside this table is substitutable, except `<NAME>_BLOCK`, which
    is always a BLOCK. A project adds a line per contract its page names: `FOO: ADDRESS`. */
export const SHAPES = {
  CHAIN_ID: { re: /^[1-9][0-9]{0,9}$/, why: 'a decimal chain id with no leading zero' },
  VERSION: { re: /^[0-9]+\.[0-9]+[a-z]{0,8}$/, why: "'<major>.<minor>' plus an optional marker word" },
  COMMIT: { re: /^[0-9a-f]{7,40}$/, why: 'a git commit, short or whole, in lowercase hex' },
  APP: ADDRESS,
  WC_PROJECT_ID: { re: /^([0-9a-f]{32}|none)$/, why: "a Reown project ID of 32 hex digits, or 'none' for a page that offers no phone wallet" },
};

/** Values a dev chain may carry and no other chain may: a build for another chain that still
    carries one is refused. `none` is a page with no Reown project, which offers no phone wallet. */
export const DEV_ONLY = { WC_PROJECT_ID: 'none' };
export const DEV_CHAINS = ['31337'];

export const shapeOf = key => SHAPES[key] || (key.endsWith('_BLOCK') ? BLOCK : undefined);

/** `values` unchanged, or one error naming every token that failed, its source and its shape. */
export function check(values, sources = {}, devOnly = DEV_ONLY) {
  const bad = [];
  for (const k of Object.keys(values)) {
    const shape = shapeOf(k), v = values[k];
    if (!shape) { bad.push(`no shape declared for __${k}__: add one to app/values.mjs`); continue; }
    if (typeof v !== 'string' || !shape.re.test(v) || (shape.ok && !shape.ok(v))) {
      bad.push(`__${k}__ is ${JSON.stringify(v)} from ${sources[k] || 'the default'}, which is not ${shape.why} (${shape.re})`);
    } else if (k in devOnly && devOnly[k] === v && !DEV_CHAINS.includes(values.CHAIN_ID)) {
      bad.push(`__${k}__ is still its dev-chain value ${v} on chain ${values.CHAIN_ID}`);
    }
  }
  if (bad.length) {
    throw new Error(`build: ${bad.length} value${bad.length === 1 ? '' : 's'} this build would substitute `
      + `${bad.length === 1 ? 'is' : 'are'} refused:\n` + bad.map(b => '       ' + b).join('\n'));
  }
  return values;
}
