/*
 * Translation layer of the language pages (de/, nl/, tr/). The English page does not load it.
 *
 * The app keeps producing English. This script translates what reaches the page: text, labels,
 * tooltips, drawings and dialogs. js/i18n/<lang>.js holds the dictionary, with the English text
 * as the key. Every number in a key is written as #, and {0}, {1}, … in the translation put
 * the numbers back, so "Peak 4.2 g" and "Peak 7 g" share one entry. A text without an entry
 * stays in English. Two more kinds of entries:
 *   PATTERNS  "Loaded: {A}": {A} is looked up on its own ({A*}: each item of a list a, b, c)
 *   WORDS     for references such as "Method 514.8, Annex C": used when every word is known
 * Both come after the dictionary, and all three are in js/i18n/<lang>.js (see the README).
 */
(function () {
  'use strict';
  const DICT = window.I18N_DICT || {};
  const WORDS = window.I18N_WORDS || {};
  const NUM = /[-−+]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:[eE][-+−]?\d+)?/g;
  const WORD = /[A-Za-zÀ-ž]{2}/;
  const cache = new Map();

  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const own = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : null);
  const PATTERNS = (window.I18N_PATTERNS || []).map(([from, to]) => {
    const names = [];
    const src = from.split(/(\{[A-Z]\*?\}|#)/).map((p) => {
      if (p === '#') { names.push('#'); return '(' + NUM.source + ')'; }
      if (/^\{[A-Z]\*?\}$/.test(p)) { names.push(p.slice(1, -1)); return '(.+?)'; }
      return esc(p);
    }).join('');
    return { re: new RegExp('^' + src + '$'), names, to };
  });

  /** Splits a text into its key (numbers as #) and its numbers. */
  function template(s) {
    const nums = [];
    const key = s.replace(NUM, (m, at) => {
      const sign = /^[-−+]/.test(m) && at > 0 && /[\w)\]]/.test(s[at - 1]) ? m[0] : '';
      nums.push(sign ? m.slice(1) : m);
      return sign + '#';
    });
    return { key, nums };
  }

  function pattern(s) {
    for (const p of PATTERNS) {
      const m = p.re.exec(s);
      if (!m) continue;
      let i = 0;
      const val = {};
      p.names.forEach((n, k) => {
        const v = m[k + 1];
        if (n === '#') val[i++] = v;
        else val[n[0]] = n[1] ? v.split(/, (?![^(]*\))/).map(t).join(', ') : t(v);
      });
      return p.to.replace(/\{(\d+|[A-Z])\}/g, (x, n) => (val[n] === undefined ? x : val[n]));
    }
    return null;
  }

  function words(s) {
    if (/[<>]/.test(s)) return null;
    let n = 0;
    const known = (s.match(/[A-Za-zÀ-ž][A-Za-zÀ-ž.]*/g) || []).every((w) => { if (own(WORDS, w) !== null) { n++; return true; } return /^[A-Z]{1,5}[a-z]?$|^[a-z]$/.test(w); });
    return known && n ? s.replace(/[A-Za-zÀ-ž][A-Za-zÀ-ž.]*/g, (w) => { const x = own(WORDS, w); return x === null ? w : x; }) : null;
  }

  /** Translation of a text, or null. Surrounding white space is kept. */
  function lookup(raw) {
    if (cache.has(raw)) return cache.get(raw);
    let out = null;
    const s = raw.trim().replace(/\s+/g, ' ');
    if (WORD.test(s.replace(/<[^>]*>/g, ''))) {
      const { key, nums } = template(s);
      const hit = own(DICT, key);
      const wide = hit === null ? pattern(s) || words(s) : null;
      if (hit !== null) out = raw.match(/^\s*/)[0] + hit.replace(/\{(\d+)\}/g, (m, i) => (nums[i] === undefined ? m : nums[i])) + raw.match(/\s*$/)[0];
      else if (wide !== null) out = raw.match(/^\s*/)[0] + wide + raw.match(/\s*$/)[0];
      else if (window.I18N_MISSING) window.I18N_MISSING(key, s);
    }
    if (cache.size > 20000) cache.clear();
    cache.set(raw, out);
    return out;
  }
  const t = (s) => { const x = typeof s === 'string' ? lookup(s) : null; return x === null ? s : x; };

  // Inline tags stay part of the sentence around them; any other element separates texts.
  const INLINE = new Set(['b', 'i', 'em', 'strong', 'sub', 'sup', 'a', 'br', 'abbr', 'code', 'tspan', 'q', 'cite', 'var', 'u', 'kbd']);
  const SKIP = new Set(['script', 'style', 'textarea', 'noscript']);
  const ATTRS = ['title', 'aria-label', 'placeholder', 'alt', 'label', 'data-tip', 'aria-valuetext', 'data-label'];
  const inline = (n) => n.nodeType === 1 && INLINE.has(n.localName) && !n.id && [...n.childNodes].every((c) => c.nodeType === 3 || inline(c));

  // What was translated already, so that it is not looked up again: text node -> its text, element -> its attributes
  const done = new WeakMap();
  const texts = (n) => (n.nodeType === 3 ? [n] : [...n.childNodes].flatMap(texts));
  const mark = (n) => { for (const x of texts(n)) done.set(x, x.data); };
  const isDone = (n) => texts(n).every((x) => !/\S/.test(x.data) || done.get(x) === x.data);

  function attrs(el) {
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (!v || (done.get(el) || {})[a] === v) continue;
      const x = lookup(v);
      if (x !== null && x !== v) { done.set(el, { ...done.get(el), [a]: x }); el.setAttribute(a, x); }
    }
  }

  /** Translates a run of text and inline tags as one sentence; failing that, piece by piece. */
  function run(nodes) {
    if (!nodes.some((n) => n.nodeType === 3 && /\S/.test(n.data))) { nodes.forEach((n) => { if (n.nodeType === 1) element(n); }); return; }
    if (nodes.every(isDone)) return;
    if (nodes.length === 1) { const x = lookup(nodes[0].data); if (x !== null) { nodes[0].data = x; mark(nodes[0]); } return; }
    const html = nodes.map((n) => { if (n.nodeType === 1) return n.outerHTML; const d = document.createElement('i'); d.textContent = n.data; return d.innerHTML; }).join('');
    const x = lookup(html);
    if (x === null) { nodes.forEach((n) => { if (n.nodeType === 1) element(n); else if (!window.I18N_MISSING) run([n]); }); return; }
    const parent = nodes[0].parentNode, box = document.createElementNS(parent.namespaceURI, parent.localName);
    box.innerHTML = x;
    mark(box);
    while (box.firstChild) parent.insertBefore(box.firstChild, nodes[0]);
    nodes.forEach((n) => n.remove());
  }

  function element(el) {
    if (SKIP.has(el.localName) || el.getAttribute('translate') === 'no') return;
    attrs(el);
    if (!el.firstChild) return;
    let part = [];
    const flush = () => { if (part.length) run(part); part = []; };
    for (const n of [...el.childNodes]) {
      if (n.nodeType === 3 || inline(n)) part.push(n);
      else { flush(); if (n.nodeType === 1) element(n); }
    }
    flush();
  }

  const observer = new MutationObserver((records) => {
    const todo = new Set();
    for (const r of records) {
      if (r.type === 'attributes') { if (r.target.isConnected) attrs(r.target); }
      else if (r.type === 'characterData') { if (r.target.parentNode) todo.add(r.target.parentNode); }
      else for (const n of r.addedNodes) if (n.isConnected) todo.add(n.nodeType === 3 || inline(n) ? n.parentNode : n);
    }
    for (const n of todo) {
      if (!n || n.nodeType !== 1 || !n.isConnected || n.closest('script,style,textarea,noscript,[translate="no"]')) continue;
      let p = n.parentNode, seen = false;
      while (p) { if (todo.has(p)) { seen = true; break; } p = p.parentNode; }
      if (!seen) element(n);
    }
    observer.takeRecords(); // drop the changes made here
  });

  function start() {
    element(document.documentElement);
    document.documentElement.classList.remove('i18n-wait');
    observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  // Texts drawn on a canvas, and the browser's own dialogs
  const ctx = window.CanvasRenderingContext2D && CanvasRenderingContext2D.prototype;
  if (ctx) for (const f of ['fillText', 'strokeText', 'measureText']) { const was = ctx[f]; ctx[f] = function (s, ...rest) { return was.call(this, t(String(s)), ...rest); }; }
  for (const f of ['alert', 'confirm', 'prompt']) { const was = window[f]; window[f] = (s, ...rest) => was.call(window, t(String(s)), ...rest); }

  window.I18N = { t, lookup, template, start };
  start();
})();
