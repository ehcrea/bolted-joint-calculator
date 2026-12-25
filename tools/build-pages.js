#!/usr/bin/env node
/*
 * Builds the German, Dutch and Turkish pages (de/, nl/, tr/) from index.html, plus sitemap.xml.
 *
 *   node tools/build-pages.js          write the pages
 *   node tools/build-pages.js --check  exit 1 if a page is out of date (used by the tests)
 *
 * Run it after every change to index.html or tools/pages.config.js, then run tools/build-sw.js.
 * The pages hold the English text of index.html; js/i18n.js translates it in the browser with
 * the texts in js/i18n/<lang>.js. Title and description, which search engines read, come from
 * tools/pages.config.js.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const CONFIG = require('./pages.config.js');

const ROOT = path.resolve(__dirname, '..');
const LOCALE = { de: 'de_DE', nl: 'nl_NL', tr: 'tr_TR' };
const LANGS = Object.keys(LOCALE);
const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const source = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

function page(lang) {
  const c = CONFIG[lang];
  const url = CONFIG.url + lang + '/';
  let h = source;
  const swap = (re, to) => {
    if (!re.test(h)) throw new Error('index.html has no match for ' + re);
    h = h.replace(re, to);
  };
  const meta = (attr, name, text) => swap(new RegExp(`(<meta ${attr}="${name}" content=")[^"]*`), (m, a) => a + esc(text));
  swap(/<html lang="en">/, `<html lang="${lang}" class="i18n-wait">`);
  swap(/<title>[^<]*<\/title>/, () => `<title>${esc(c.title)}</title>`);
  meta('name', 'description', c.description);
  meta('property', 'og:title', c.title);
  meta('property', 'og:description', c.description);
  meta('property', 'og:url', url);
  for (const n of ['title', 'description']) if (h.includes(`<meta name="twitter:${n}"`)) meta('name', 'twitter:' + n, c[n]);
  if (h.includes('property="og:locale"')) meta('property', 'og:locale', LOCALE[lang]);
  swap(/(<link rel="canonical" href=")[^"]*/, (m, a) => a + url);
  if (h.includes('application/ld+json')) {
    swap(/(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/, (m, a, json, b) => {
      const d = JSON.parse(json);
      if (d.name) Object.assign(d, { name: c.name, description: c.description, url, inLanguage: lang });
      delete d.alternateName;
      return a + JSON.stringify(d).replace(/</g, '\\u003c') + b;
    });
  }
  // Same files, one folder up
  h = h.replace(/((?:src|href)=")((?:js|css|icons)\/|manifest\.webmanifest)/g, '$1../$2');
  swap(/(<option value="en"[^>]*?) selected/, '$1');
  swap(new RegExp(`(<option value="${lang}"[^>]*)`), '$1 selected');
  // Hidden until translated, so that the English text does not flash up
  swap(/<\/head>/, '  <style>.i18n-wait body { visibility: hidden; }</style>\n  <noscript><style>.i18n-wait body { visibility: visible; }</style></noscript>\n</head>');
  swap(/(\n\s*<script src="\.\.\/js\/)([\w-]+\.js)(\?v=\d+)/, (m, a, f, v) => `${a}i18n/${lang}.js${v}"></script>${a}i18n.js${v}"></script>${a}${f}${v}`);
  return h.replace('<!doctype html>', '<!doctype html>\n<!-- Built by tools/build-pages.js from index.html. Edit that file, not this one. -->');
}

function sitemap() {
  const all = ['en', ...LANGS];
  const loc = (l) => CONFIG.url + (l === 'en' ? '' : l + '/');
  const alt = [...all.map((l) => [l, loc(l)]), ['x-default', loc('en')]].map(([l, u]) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${u}"/>`).join('\n');
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
    + all.map((l) => `  <url>\n    <loc>${loc(l)}</loc>\n    <lastmod>${CONFIG.lastmod}</lastmod>\n${alt}\n  </url>\n`).join('') + '</urlset>\n';
}

const files = { 'sitemap.xml': sitemap() };
for (const l of LANGS) files[l + '/index.html'] = page(l);
let stale = 0;
for (const [f, text] of Object.entries(files)) {
  const full = path.join(ROOT, f);
  if (fs.existsSync(full) && fs.readFileSync(full, 'utf8') === text) continue;
  stale++;
  if (process.argv.includes('--check')) { console.error(f + ' is out of date. Run: node tools/build-pages.js'); continue; }
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, text);
  console.log('wrote ' + f);
}
if (process.argv.includes('--check') && stale) process.exit(1);
