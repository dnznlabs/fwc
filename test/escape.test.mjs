/* Every value the page puts into markup is escaped, or is markup the page built from escaped parts.

   This is read off the source, like test/page.test.mjs and for the same reason: it is a rule about
   every template in the document. test/lib/templates.mjs lifts each `${…}` out of the page's script
   and reads it. An interpolation passes when it is

   - a call to a sink (`esc`, `ext`), whatever it is given;
   - a call to a markup helper named in MARKUP, whose unescaped arguments are read the same way;
   - a constant, a number, a comparison, or a choice between things that pass;
   - a name whose every definition in the page passes, or one a person read and listed in READ.

   Anything else fails, an unknown shape included. So a new template either escapes what it prints
   or adds a line here that says why it need not. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { templates, unsafe, definitions, arrow, after } from './lib/templates.mjs';
import { scriptBodies } from '../app/parse-scripts.mjs';

const RAW = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'app/src/index.html'), 'utf8');
const SRC = RAW.replace(/\/\*DEV\*\/[\s\S]*?\/\*DEV\*\//g, '');
const CODE = scriptBodies(SRC).join('\n').replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map(l => l.replace(/^\s+/, '')).filter(l => l && !l.startsWith('//')).join('\n');

const SINKS = ['esc', 'Model.esc', 'ext', 'M.ext'];

/* A helper that returns markup, and the positions of the arguments it prints without escaping.
   An arrow helper is proved below: its body must pass with only those parameters trusted. A
   `function` helper takes data and no markup, and its templates are read like any other. */
const MARKUP = {
  row: [1], stat: [3], more: [0], field: [5], fund: [5], sub: [0], svg: [0],
  whoLink: [], copyBtn: [], addr: [], idv: [], sh: [], amt: [], opt: [], qr: [], label: [],
  lot: [], message: [], does: [], fields: [], preview: [], proposal: [], s02Stats: [], s02Keeper: [],
  quoteQuit: [], quitGate: [], pick: [], tradeBody: [], holders: [], power: [], line: [], feed: [], membersBand: [],
};
/* `qr` is the vendored library's SVG of a code, drawn from modules and nothing else. */
const VENDORED = ['qr'];
/* An arrow with a body of statements: what it returns is read with the other returns. */
const BLOCKS = ['label'];
const FUNCTIONS = ['lot', 'message', 'does', 'fields', 'preview', 'proposal', 's02Stats', 's02Keeper', 'quoteQuit', 'quitGate', 'tradeBody', 'holders', 'power', 'line', 'feed', 'membersBand'];

/* Read by a person: what each is, and how many times the page interpolates it. A count that moves
   means a new use, which is read before the number is changed. */
const READ = {
  'q.html': [2, 'the quote quoteBuy and quoteSell return, whose `html:` values are read below'],
  DISCORD: [2, 'a constant of the page'],
  COMMIT: [2, 'the commit the build was made from, which app/build.mjs holds to hex'],
  'ONLY[c.key](c)': [1, 'the section a collection has of its own, a function in the ONLY table that returns a template'],
  trs: [1, 'the member rows of holders(), mapped by a function whose return is read below'],
  evs: [0, 'the rows of feed(), each a template read below as it is pushed'],
};

const base = { sinks: SINKS, markup: MARKUP, names: Object.fromEntries(Object.keys(READ).map(k => [k, true])), defs: name => definitions(CODE, name).filter(d => !arrow(d)) };
const ALL = templates(CODE);

/* An arrow helper's own templates, which are read with its unescaped parameters trusted and so are
   left out of the general pass. */
const HELPERS = Object.keys(MARKUP).filter(n => !FUNCTIONS.includes(n) && !VENDORED.includes(n) && !BLOCKS.includes(n)).map(name => {
  const defs = definitions(CODE, name).map(arrow).filter(Boolean);
  return { name, defs, own: new Set(defs.flatMap(d => templates(d.body).map(t => t.text))) };
});
const OWN = new Set(HELPERS.flatMap(h => [...h.own]));
const looksLikeMarkup = e => /<[a-z/]|`/i.test(e);

test('the reader finds the page\'s templates', () => {
  assert.ok(ALL.length > 100, `only ${ALL.length} templates were found: the scan is not matching`);
  assert.ok(ALL.reduce((n, t) => n + t.exprs.length, 0) > 400, 'far fewer interpolations than the page has');
  assert.ok(OWN.size >= HELPERS.length - 2, 'the arrow helpers\' templates were not found');
});

test('every interpolation is escaped, or is markup built from escaped parts', () => {
  const bad = [];
  for (const t of ALL) {
    if (OWN.has(t.text)) continue;
    for (const e of t.exprs) { const why = unsafe(e, base); if (why) bad.push(`\${${e.slice(0, 70)}}: ${why}`); }
  }
  assert.deepEqual(bad, []);
});

test('a markup helper escapes every argument but the ones it is declared to print as given', () => {
  const bad = [];
  for (const h of HELPERS) {
    if (h.defs.length !== 1) { bad.push(`${h.name} has ${h.defs.length} arrow definitions: the page must have exactly one`); continue; }
    const { params, body } = h.defs[0];
    const raw = Object.fromEntries(MARKUP[h.name].map(i => [params[i], true]));
    if (Object.keys(raw).includes('undefined')) bad.push(`${h.name} has no parameter at a position MARKUP names`);
    const why = unsafe(body, { ...base, names: { ...base.names, ...raw }, defs: null });
    if (why) bad.push(`${h.name}: ${why}`);
  }
  for (const name of FUNCTIONS) if (!new RegExp('\\bfunction ' + name + '\\(').test(CODE)) bad.push(`${name} is not a function in the page`);
  for (const name of VENDORED) assert.deepEqual(MARKUP[name], []);
  assert.deepEqual(bad, []);
});

test('markup that is returned, pushed or written to the document is built the same way', () => {
  const bad = [];
  const read = (what, list) => { for (const e of list) if (looksLikeMarkup(e)) { const why = unsafe(e, base); if (why) bad.push(`${what} ${e.slice(0, 70)}: ${why}`); } };
  const returns = after(CODE, /\breturn\s+(?!\{)/g), writes = after(CODE, /\.innerHTML\s*=\s*/g), pushed = after(CODE, /\.push\(/g), quotes = after(CODE, /\bhtml:\s*/g);
  assert.ok(returns.length > 50 && writes.length >= 8 && quotes.length >= 4, 'the scan for returns and writes is not matching');
  read('return', returns); read('innerHTML =', writes); read('push', pushed); read('html:', quotes);
  assert.deepEqual(bad, []);
  assert.equal([...CODE.matchAll(/insertAdjacentHTML|outerHTML|document\.write/g)].length, 0, 'markup is written some other way than innerHTML');
});

test('each name a person read is used as often as it was when it was read', () => {
  const uses = e => ALL.reduce((n, t) => n + t.exprs.filter(x => x.includes(e)).length, 0);
  for (const [e, [count]] of Object.entries(READ)) assert.equal(uses(e), count, `\${${e}} is interpolated ${uses(e)} times, and was read ${count} times`);
});
