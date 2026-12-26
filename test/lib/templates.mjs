/* A reader of the page's templates, for test/escape.test.mjs. Not a JavaScript parser: it knows
   strings, template literals, regex literals and brackets, which is enough to lift every `${…}` out
   of a script and to split an expression at its top-level operators. Whatever it cannot read comes
   back as not safe, so a shape it does not know fails the test instead of passing it. */

/** Index just past the string, template or regex that starts at `i`, or `i` if none starts there. */
function skip(s, i) {
  const c = s[i];
  if (c === "'" || c === '"') {
    i++;
    while (i < s.length && s[i] !== c) i += s[i] === '\\' ? 2 : 1;
    return i + 1;
  }
  if (c === '`') {
    i++;
    while (i < s.length && s[i] !== '`') {
      if (s[i] === '\\') i += 2;
      else if (s[i] === '$' && s[i + 1] === '{') i = close(s, i + 2) + 1;
      else i++;
    }
    return i + 1;
  }
  if (c === '/' && regexAt(s, i)) {
    let cls = false;
    i++;
    while (i < s.length && (cls || s[i] !== '/')) {
      if (s[i] === '\\') i++;
      else if (s[i] === '[') cls = true;
      else if (s[i] === ']') cls = false;
      i++;
    }
    return i + 1;
  }
  return i;
}

/** Whether a `/` at `i` opens a regex: it does after an operator or a keyword, not after a value. */
function regexAt(s, i) {
  let j = i - 1;
  while (j >= 0 && /\s/.test(s[j])) j--;
  if (j < 0) return true;
  return /[(,=:[!&|?{};+\-*%<>~^]/.test(s[j]) || /\b(return|typeof|case|in|of)$/.test(s.slice(Math.max(0, j - 8), j + 1));
}

/** Index of the bracket that closes the one opened just before `i`. */
function close(s, i) {
  let d = 0;
  while (i < s.length) {
    const j = skip(s, i);
    if (j !== i) { i = j; continue; }
    if ('{(['.includes(s[i])) d++;
    else if ('})]'.includes(s[i])) { if (d === 0) return i; d--; }
    i++;
  }
  return i;
}

/** Every template literal in `s`, nested ones included: its text and its interpolated expressions. */
export function templates(s) {
  const out = [];
  const walk = (from, to) => {
    let i = from;
    while (i < to) {
      if (s[i] === '`') {
        const end = skip(s, i), exprs = [];
        let k = i + 1;
        while (k < end - 1) {
          if (s[k] === '\\') k += 2;
          else if (s[k] === '$' && s[k + 1] === '{') { const e = close(s, k + 2); exprs.push(s.slice(k + 2, e).trim()); walk(k + 2, e); k = e + 1; }
          else k++;
        }
        out.push({ text: s.slice(i, end), exprs });
        i = end;
        continue;
      }
      const j = skip(s, i);
      i = j !== i ? j : i + 1;
    }
  };
  walk(0, s.length);
  return out;
}

/** The positions in `e` where one of `ops` stands outside every string, template and bracket. */
function tops(e, ops) {
  const at = [];
  let i = 0, d = 0;
  while (i < e.length) {
    const j = skip(e, i);
    if (j !== i) { i = j; continue; }
    if ('{(['.includes(e[i])) d++;
    else if ('})]'.includes(e[i])) d--;
    else if (d === 0) {
      const op = ops.find(o => e.startsWith(o, i));
      if (op) { at.push([i, op]); i += op.length; continue; }
    }
    i++;
  }
  return at;
}

/** `e` cut at every top-level occurrence of `ops`, or null when there is none. */
function cut(e, ops) {
  const at = tops(e, ops);
  if (!at.length) return null;
  const parts = [];
  let from = 0;
  for (const [i, op] of at) { parts.push(e.slice(from, i).trim()); from = i + op.length; }
  parts.push(e.slice(from).trim());
  return parts;
}

/** `cond ? a : b` as [cond, a, b], or null. `?.` and `??` are not the conditional. */
function ternary(e) {
  const marks = tops(e, ['?.', '??', '?', ':']).filter(([, op]) => op === '?' || op === ':');
  const q = marks.find(([, op]) => op === '?');
  if (!q) return null;
  let open = 0;
  for (const [i, op] of marks) {
    if (i <= q[0]) continue;
    if (op === '?') open++;
    else if (open === 0) return [e.slice(0, q[0]).trim(), e.slice(q[0] + 1, i).trim(), e.slice(i + 1).trim()];
    else open--;
  }
  return null;
}

/** `name(args)` when the call is the whole of `e`: the name and its arguments. */
function call(e) {
  const m = /^([A-Za-z_$][\w$.]*)\(/.exec(e);
  if (!m) return null;
  const end = close(e, m[0].length);
  if (end !== e.length - 1) return null;
  const inner = e.slice(m[0].length, end);
  return { name: m[1], args: inner.trim() ? cut(inner, [',']) || [inner.trim()] : [] };
}

/**
 * Why `e` may not be put into markup as it stands, or null when it may.
 *
 * `rules.sinks` are the calls whose result is escaped whatever they are given. `rules.markup` maps a
 * call that returns markup to the positions of the arguments it does not escape itself, which are
 * therefore read here. `rules.names` are the expressions a person has read and classed.
 */
export function unsafe(e, rules) {
  e = e.trim();
  if (e === '') return 'empty';
  if (e[0] === '(' && close(e, 1) === e.length - 1) return unsafe(e.slice(1, -1), rules);
  const t = ternary(e);
  if (t) return unsafe(t[1], rules) || unsafe(t[2], rules);
  for (const ops of [['||', '??'], ['&&']]) {
    const parts = cut(e, ops);
    if (parts) return (ops[0] === '&&' ? parts.slice(-1) : parts).map(p => unsafe(p, rules)).find(Boolean) || null;
  }
  if (cut(e, ['===', '!==', '>=', '<=', ' > ', ' < ', ' in '])) return null; // a boolean
  const sum = cut(e, [' + ', '\n+ ']);
  if (sum) return sum.map(p => unsafe(p, rules)).find(Boolean) || null;
  if (cut(e, [' * ', ' / ', ' % ', ' - '])) return null; // a number, or NaN
  if (e[0] === '!') return null;
  if (/^-?\d[\d_]*(\.\d+)?n?$/.test(e) || /^(true|false|null|undefined)$/.test(e)) return null;
  if ((e[0] === "'" || e[0] === '"' || e[0] === '`') && skip(e, 0) === e.length) return null; // a template's own parts are read on their own
  if (Object.hasOwn(rules.names, e)) return null;
  if (/^[A-Za-z_$][\w$]*$/.test(e) && rules.defs) {
    const seen = rules.seen || new Set(), found = seen.has(e) ? [] : rules.defs(e);
    if (found.length) {
      const inner = { ...rules, seen: new Set(seen).add(e) };
      const why = found.map(d => unsafe(d, inner)).find(Boolean);
      return why ? `${e} is built from something unread: ${why}` : null;
    }
  }
  if (/\.length$/.test(e) || /\.toFixed\(\d*\)$/.test(e)) return null;
  const list = /^\[(.*)\]\[[^\]]+\]$/s.exec(e);
  if (list) return (cut(list[1], [',']) || [list[1]]).map(p => unsafe(p, rules)).find(Boolean) || null;
  const map = tops(e, ['.map('])[0];
  if (map && e.endsWith(".join('')") && close(e, map[0] + 5) === e.length - 10) {
    const fn = e.slice(map[0] + 5, -10).trim(), f = arrow(fn);
    if (f) return unsafe(f.body, rules);
    if (Object.hasOwn(rules.markup, fn)) return rules.markup[fn].length ? `${fn} is mapped over values nobody read` : null;
    return `cannot read what ${fn.slice(0, 40)} returns`;
  }
  const list0 = /^([A-Za-z_$][\w$]*)\.join\(''\)$/.exec(e);
  if (list0 && Object.hasOwn(rules.names, list0[1])) return null;
  const c = call(e);
  if (c) {
    if (rules.sinks.includes(c.name)) return null;
    if (Object.hasOwn(rules.markup, c.name)) return rules.markup[c.name].map(i => c.args[i] == null ? null : unsafe(c.args[i], rules)).find(Boolean) || null;
    return `${c.name}() is neither a sink nor a known markup helper`;
  }
  return `${e.slice(0, 60)} is not escaped and not classed`;
}

/** The expression that follows each match of `re` in `s`, read to the end of its statement. */
export function after(s, re) {
  const out = [];
  for (const m of s.matchAll(re)) {
    let i = m.index + m[0].length, d = 0;
    const from = i;
    while (i < s.length) {
      const j = skip(s, i);
      if (j !== i) { i = j; continue; }
      if ('{(['.includes(s[i])) d++;
      else if ('})]'.includes(s[i])) { if (d === 0) break; d--; }
      else if (d === 0 && (s[i] === ';' || s[i] === ',' || (s[i] === '\n' && !/^\s*[?:+.&|]/.test(s.slice(i + 1, i + 12))))) break;
      i++;
    }
    out.push(s.slice(from, i).trim());
  }
  return out;
}

/** Every expression a `const`, `let` or comma declaration gives `name` in `s`. */
export const definitions = (s, name) => after(s, new RegExp('(?:\\b(?:const|let)\\s+|,\\s*)' + name.replace(/\$/g, '\\$') + '\\s*=(?!=|>)\\s*', 'g'));

/** An arrow function's parameter names and its body, when the body is an expression. */
export function arrow(e) {
  const parts = cut(e, ['=>']);
  if (!parts || parts.length !== 2 || parts[1][0] === '{') return null;
  return { params: parts[0].replace(/^\(|\)$/g, '').split(',').map(p => p.trim()).filter(Boolean), body: parts[1] };
}
