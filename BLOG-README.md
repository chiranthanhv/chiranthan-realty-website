# Chiranthan Realty blog — how to add a post

Content source of truth: `blog/posts.json` (one JSON entry per article:
slug, title, category, keywords, meta, date, readingTime, excerpt, sections[heading, html], faq, cta).

To add a future blog post:
1. Add one new entry to `blog/posts.json` (copy an existing entry, change slug/title/body;
   keep `date` as YYYY-MM-DD — it is shown on the card/article and used in schema).
2. Build: `npm run build` (or just push — Netlify runs `npm ci && npm run build`).
   Astro generates the article page at `/blog/<slug>/`, the blog-index card
   (search/filter/load-more work automatically), and `sitemap.xml` is regenerated
   from posts.json by `scripts/copy-assets.mjs`. No other files to edit.
3. Push the changed `blog/posts.json` to GitHub main; Netlify auto-deploys.
4. Verify https://chiranthanrealty.venthancs.com/blog/ and the new article URL return 200.

Static article HTML is generated from the JSON at build time so Google can index
full content; `/blog/posts.json` is also published (copied into `dist/` by the
prebuild asset script). The old Python generator
(`~/workspace/website/blog-build/build_blog.py`) and the generated `blog/*.html`
files are superseded by the Astro build and kept only for reference — do not
regenerate or edit them.
