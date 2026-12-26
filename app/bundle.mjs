/* The pure steps of the build, importable: build.mjs runs at import, so nothing in it can be read
   by a test. Each step takes text and returns text. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

/** A vendored ES module as one classic script: `const <name> = (() => { …; return { exports } })();`.
    The file stays as published, so its hash can be checked against the package it came from, and
    the page still ships no `type="module"`. Only a module that is one file is taken: an `import`
    would name something the document has no way to fetch, and anything but a single trailing
    `export{…}` is a shape this does not know how to keep. */
export function asScript(name, src, file = name) {
  const m = /export\{([^{}]*)\};?\s*$/.exec(src);
  if (!m) throw new Error(`build: ${file} does not end in one export{…} list, so it cannot be inlined as a classic script`);
  const body = src.slice(0, m.index);
  if (/\bimport\s*[("'{*.]|\bimport\s+[\w$]|\bexport\b|<\/script/i.test(body)) throw new Error(`build: ${file} imports, exports twice or closes a script tag, so it cannot be inlined as a classic script`);
  const out = m[1].split(',').map(e => e.trim()).filter(Boolean).map(e => { const [local, as] = e.split(/\s+as\s+/); return `${as || local}:${local}`; });
  return `const ${name}=(()=>{${body}\nreturn{${out.join(',')}}})();`;
}
/** The fence `inline` puts on each side of a vendored module, so a test that reads the document for
    this project's own rules can leave out code this project did not write. A comment, so it does
    not ship. */
export const VENDOR = '/*' + 'vendor' + '*/';
/** The document with every vendored module taken out. */
export const ours = html => html.split(VENDOR).filter((_, i) => i % 2 === 0).join('');
/** index.html with every `inline` marker replaced by its file, and every `module` marker by its
    file as a classic script under the name given. An inlined file is a module for node and a plain
    script for the page, so a trailing `export default` goes. */
export function inline(srcDir) {
  return readFileSync(join(srcDir, 'index.html'), 'utf8')
    .replace(/\/\*@module (\w+) ([\w./-]+)@\*\//g, (_, name, f) => VENDOR + asScript(name, readFileSync(join(srcDir, f), 'utf8'), f) + VENDOR)
    .replace(/\/\*@inline ([\w./-]+)@\*\//g, (_, f) =>
      readFileSync(join(srcDir, f), 'utf8').replace(/export default \w+;\s*$/, ''));
}
/** The DEV-fenced blocks removed: what a build without --dev ships. */
export const stripDev = html => html.replace(/\/\*DEV\*\/[\s\S]*?\/\*DEV\*\//g, '');
/** Every `__NAME__` resolved from `values`. `missing` lists the tokens that had no value. */
export function substitute(text, values) {
  const missing = new Set(), used = new Set();
  const out = text.replace(/__([A-Z][A-Z0-9_]*)__/g, (m, k) => {
    if (k in values) { used.add(k); return values[k]; }
    missing.add(k); return m;
  });
  return { out, missing: [...missing], used: [...used].sort() };
}
/** Conservative: block comments, HTML comments, whole-line comments, leading whitespace, blank
    lines. The HTML comment goes because the shipped sources hold none, and the first one anybody
    adds to layout.html would otherwise ship to every visitor. */
export const minify = text => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '')
  .split('\n').map(l => l.replace(/^\s+/, '')).filter(l => l && !l.startsWith('//')).join('\n');
/** `{ gz, chunks, headroom }`: the gzip, the SSTORE2 chunks it needs at `maxChunk` bytes each, and
    the bytes left before one more chunk is needed. */
export function size(html, maxChunk) {
  const gz = gzipSync(Buffer.from(html), { level: 9 });
  const chunks = Math.max(1, Math.ceil(gz.length / maxChunk));
  return { gz, chunks, headroom: chunks * maxChunk - gz.length };
}
