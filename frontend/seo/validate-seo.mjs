#!/usr/bin/env node
// ---------------------------------------------------------------------------
// Structural checks on the generated output.  node seo/validate-seo.mjs
//
// These are the mistakes that are invisible in a browser but expensive in
// search — each check exists because the site had that exact defect:
//
//   1. Every page in the sitemap has a file behind it   (sitemap advertised
//      /guides/* URLs that returned the SPA, not the page)
//   2. Every page on disk is in the sitemap             (9 of 14 guides were
//      missing, so they were never crawled)
//   3. Exactly one <title> and one canonical per page
//   4. JSON-LD parses and declares the expected types
//   5. FAQ structured data matches the visible questions (Google requires
//      structured data to describe content a user can see)
//   6. No page is orphaned — every page has inbound internal links
//   7. Internal links resolve to a real file
// ---------------------------------------------------------------------------

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE, PAGES } from './pages.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(HERE, '..');
const PUBLIC = path.join(FRONTEND, 'public');

const errors = [];
const warnings = [];
const fail = (m) => errors.push(m);
const warn = (m) => warnings.push(m);

const fileFor = (page) =>
  page.section === 'home'
    ? path.join(FRONTEND, 'index.html')
    : path.join(PUBLIC, page.url.replace(/^\/|\/$/g, ''), 'index.html');

const read = (f) => fs.readFileSync(f, 'utf8');
const count = (h, re) => (h.match(re) || []).length;

// --- 1 & 2: sitemap ↔ disk agreement --------------------------------------
const sitemap = read(path.join(PUBLIC, 'sitemap.xml'));
const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

for (const loc of sitemapUrls) {
  const page = PAGES.find((p) => SITE.origin + p.url === loc);
  if (!page) { fail(`sitemap lists ${loc} which is not in pages.mjs`); continue; }
  if (!fs.existsSync(fileFor(page))) fail(`sitemap lists ${loc} but no file exists for it`);
}

for (const dir of ['guides', 'compare']) {
  const base = path.join(PUBLIC, dir);
  if (!fs.existsSync(base)) continue;
  for (const slug of fs.readdirSync(base)) {
    if (!fs.existsSync(path.join(base, slug, 'index.html'))) continue;
    const url = `${SITE.origin}/${dir}/${slug}/`;
    if (!sitemapUrls.includes(url)) fail(`/${dir}/${slug}/ exists on disk but is missing from sitemap.xml`);
  }
}

// --- 3-5: per-page head and structured data -------------------------------
const pagesOnDisk = PAGES.filter((p) => fs.existsSync(fileFor(p)));

for (const page of pagesOnDisk) {
  const html = read(fileFor(page));
  const label = page.url;

  const titles = count(html, /<title>/g);
  if (titles !== 1) fail(`${label} has ${titles} <title> tags (expected 1)`);

  const canonicals = count(html, /rel=["']canonical["']/g);
  if (canonicals !== 1) fail(`${label} has ${canonicals} canonical tags (expected 1)`);

  const h1s = count(html, /<h1[\s>]/g);
  if (h1s !== 1) warn(`${label} has ${h1s} <h1> tags (expected 1)`);

  const canonicalHref = html.match(/rel=["']canonical["'][^>]*href=["']([^"']+)/)
    || html.match(/href=["']([^"']+)["'][^>]*rel=["']canonical["']/);
  if (canonicalHref && canonicalHref[1] !== SITE.origin + page.url) {
    fail(`${label} canonical points at ${canonicalHref[1]}`);
  }

  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  if (page.section !== 'home' && blocks.length !== 1) {
    fail(`${label} has ${blocks.length} JSON-LD blocks (expected 1)`);
  }

  for (const [, raw] of blocks) {
    let data;
    try { data = JSON.parse(raw); } catch (e) { fail(`${label} JSON-LD does not parse: ${e.message}`); continue; }
    const nodes = data['@graph'] || [data];
    const types = nodes.map((n) => n['@type']);

    if (page.section !== 'home') {
      for (const required of ['Organization', 'BreadcrumbList', 'Article']) {
        if (!types.includes(required)) fail(`${label} JSON-LD is missing @type ${required}`);
      }
    }

    // Structured data must describe what a reader can actually see.
    const faqNode = nodes.find((n) => n['@type'] === 'FAQPage');
    const inSchema = faqNode ? faqNode.mainEntity.length : 0;
    const visible = count(html, /<details/g);
    if (inSchema !== visible) {
      fail(`${label} declares ${inSchema} FAQ questions in schema but shows ${visible} on the page`);
    }
    if (faqNode) {
      for (const q of faqNode.mainEntity) {
        const text = q.name.replace(/&#(\d+);/g, (_, d) => String.fromCharCode(d));
        if (!html.includes(q.name) && !html.includes(text)) {
          fail(`${label} FAQ question is in schema but not in the page text: "${q.name.slice(0, 50)}…"`);
        }
      }
    }
  }

  if (page.title && page.title.length > 62) warn(`${label} title is ${page.title.length} chars — may truncate`);
  if (page.description && page.description.length > 160) warn(`${label} description is ${page.description.length} chars — may truncate`);
}

// --- 6 & 7: internal linking ----------------------------------------------
const inbound = new Map(pagesOnDisk.map((p) => [p.url, 0]));

for (const page of pagesOnDisk) {
  const html = read(fileFor(page));
  const hrefs = [...html.matchAll(/href="(\/[^"#]*)"/g)].map((m) => m[1]);
  for (const href of new Set(hrefs)) {
    if (href === page.url) continue;
    if (inbound.has(href)) { inbound.set(href, inbound.get(href) + 1); continue; }
    if (href === '/') continue;
    if (href.endsWith('/')) {
      if (!fs.existsSync(path.join(PUBLIC, href.replace(/^\/|\/$/g, ''), 'index.html'))) {
        fail(`${page.url} links to ${href} which does not exist`);
      }
    }
    // Non-trailing-slash paths are SPA routes or assets; not checked here.
  }
}

for (const [url, n] of inbound) {
  if (url === '/') continue;
  if (n === 0) fail(`${url} has no inbound internal links — orphaned from crawlers`);
  else if (n < 2) warn(`${url} has only ${n} inbound internal link`);
}

// --- report ----------------------------------------------------------------
console.log(`\nseo-validate: ${pagesOnDisk.length} pages, ${sitemapUrls.length} sitemap URLs`);
if (warnings.length) {
  console.log(`\n${warnings.length} warning(s):`);
  console.log(warnings.map((w) => `  · ${w}`).join('\n'));
}
if (errors.length) {
  console.error(`\n${errors.length} error(s):`);
  console.error(errors.map((e) => `  ✗ ${e}`).join('\n'));
  process.exit(1);
}
console.log('all structural checks passed ✓\n');
