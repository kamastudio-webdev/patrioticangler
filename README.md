# Patriotic Angler

Fishing how-tos and gear guides for patrioticangler.com, built with [Astro](https://astro.build) and hosted on Netlify. Every push to `main` goes live automatically.

## Where things live

| What | Where |
|---|---|
| Posts | `src/content/posts/*.mdx` |
| Products used in posts | `src/data/products.json` |
| Post header photos (Unsplash) | `src/data/hero-images.json` |
| Amazon Associates tag | `AMAZON_TAG` in `src/config.ts` |
| Writing rules for posts | `research/writing-brief.md` |
| Fishing-type pages (bass, ice, inshore...) | `HUBS` in `src/config.ts`; a post joins one with `hubs: ["bass"]` in its frontmatter |
| Weekly post plan | `research/post-queue.md` (topics in order) and `research/weekly-post-runbook.md` (steps the weekly task follows) |
| Post checker | `python3 scripts/lint-posts.py . [slug]` |
| Best Fishing Times (moon calendar) | `src/pages/best-fishing-times/`, logic in `src/lib/moon.ts` (ratings, shared with the browser) and `src/lib/moon-phases.ts` (phase times, build only). Month pages run from Nov 2026 to 24 months past the build date |
| Tide Times | `src/pages/tide-times/`, browser code in `src/scripts/tide-times.ts`; ZIP, NOAA and sun/moon helpers in `src/lib/local.ts` |
| ZIP and tide station data | Built into `/data/zip/*.json` (Census 2025 ZCTA, via `us-zip-centroids`) and `/data/tide-stations.json` (NOAA, fetched at build; empty if NOAA is down, then the browser asks NOAA) |

## Products and the Made in USA stamp

Each product has an `origin`:

- `usa`: the maker or the product listing says it's made in the USA. Gets the Made in USA stamp.
- `assembled-usa`: assembled in the USA from imported parts. Gets the Assembled in USA stamp.
- `unknown`: no stamp.

Put the evidence in `originNote`. Never set `usa` on a guess.

In a post, use `<Product id="..." note="..." />` and `<Tip>...</Tip>`. No imports needed.

## Amazon rules to keep

- Don't show Amazon prices, star ratings or review counts anywhere on the site.
- Keep the affiliate disclosure (it's added automatically to any post with a product card).

## Run it locally

```
npm install
npm run dev
```
