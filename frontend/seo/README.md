# SEO / AEO / GEO system

Everything search engines and AI answer engines see is generated from one
registry. Add a page to `pages.mjs` and it is automatically in the sitemap, in
`llms.txt`, internally linked from sibling pages, and given a full `<head>`
with structured data.

```bash
npm run seo         # regenerate everything
npm run seo:check   # fail if committed output is stale (runs in CI)
node seo/validate-seo.mjs   # structural checks (runs in CI)
```

## Why it is generated

`sitemap.xml` and `llms.txt` used to be maintained by hand and had drifted:
9 of the 14 guides existed on disk but appeared in neither file, so nothing
crawled them. Generating both from the same source as the pages themselves
means that class of bug cannot recur — and `seo:check` fails the build if
someone edits a page without regenerating.

## Files

| File | Purpose |
|---|---|
| `pages.mjs` | The registry. Every indexable URL, its title, description, keywords, dates and on-page copy. Also `APP_ROUTES` and `PRIVATE_PREFIXES`, which drive `robots.txt`. |
| `faqs.mjs` | Question/answer sets per URL. Rendered as both visible HTML and `FAQPage` JSON-LD. |
| `content/*.html` | Body copy for pages authored as fragments. The surrounding chrome is generated. |
| `build-seo.mjs` | The generator. |
| `validate-seo.mjs` | Structural checks — orphan pages, broken links, schema/visible mismatches. |

## What gets generated

- `public/sitemap.xml` — every URL that has a file behind it. A page with no
  file is never advertised.
- `public/robots.txt` — disallow list built from `APP_ROUTES` so it cannot
  drift, plus an explicit allow for each named AI crawler.
- `public/llms.txt` and `public/llms-full.txt` — index and full Q&A corpus.
- The `<head>` block of every static page, between the
  `<!-- seo:auto:start -->` / `<!-- seo:auto:end -->` markers.
- A visible FAQ section and a "Related reading" block on each page.

**Do not hand-edit anything between the `seo:auto` markers, or `sitemap.xml`,
`robots.txt`, `llms.txt`, `llms-full.txt`.** It is overwritten on the next run.
Edit `pages.mjs` instead.

## Design decisions worth knowing

**Structured data must match visible content.** Google requires it, so the
generator never emits FAQ schema for questions a reader cannot see. It either
extracts the questions already in the page's `<details>` markup or renders the
ones in `faqs.mjs` into the page — schema and DOM come from the same array.
`validate-seo.mjs` fails the build if they ever diverge.

**Schema types are chosen for what still works in 2026.** `Article`,
`BreadcrumbList` and `Organization` still produce rich results.
`FAQPage` does not — Google retired FAQ rich results on 7 May 2026 — but it is
still emitted because answer engines parse it. `HowTo` is not emitted at all;
it has produced nothing since 2023.

**AI crawlers do not run JavaScript.** GPTBot, ClaudeBot and PerplexityBot read
raw HTML and move on. That is why the guides and comparisons are static HTML
files in `public/` rather than React routes, and why the homepage ships a
pre-rendered shell inside `#root`. Any new marketing page must be static HTML
for the same reason — a React route is invisible to them.

**The homepage shell is hidden by script, not CSS.** It previously carried
`style="display:none"`, which AI crawlers ignore but Google's pre-render pass
reads as hidden text. It is now hidden by an inline script that runs before
first paint, so visitors without JavaScript get real content and the markup
contains no hidden text.

**`llms.txt` is cheap insurance, not a strategy.** Google confirmed in June
2026 that it has no effect on Search or AI Overviews, and independent analysis
has not found it to correlate with citation frequency. It costs one generated
file, so it stays — but the work that actually drives AI citation is the static
HTML, the structured data, the internal links and the fact density of the prose.

## Adding a page

1. Add an entry to `PAGES` in `pages.mjs` (`title`, `description`, `summary`,
   `keywords`, `priority`).
2. Add its questions to `FAQS` in `faqs.mjs`.
3. Either write the body to `content/<section>-<slug>.html` and add an entry to
   `COPY` with `h1`/`tldr`/`breadcrumb`, or hand-write the full page in
   `public/<section>/<slug>/index.html`.
4. `npm run seo && node seo/validate-seo.mjs`
5. Commit the generated output alongside your source change.

## Refreshing content

AI answer engines weight freshness, and citation rates decay for content left
untouched. When you materially update pages, bump `SITE.defaultModified` in
`pages.mjs` and re-run — that updates `lastmod` in the sitemap, the
`dateModified` in every `Article`, and the visible "Updated" byline together.
Do not bump it for cosmetic changes; a `lastmod` that moves without the content
moving is a signal crawlers learn to discount.
