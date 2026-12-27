# Chiranthan Realty Website

Premium marketing website for Chiranthan Realty, Mysuru — marketing and digital-presence partner for SLV Developers Mysore projects (MyScape, MyDhāma, MyVista, MySthala, SLV Enclave). Projects belong to SLV Developers; Chiranthan Realty markets them.

Astro static site (Astro 7.5.3 pinned, Node >= 22 — see `.nvmrc`), hosted on Netlify.
Live: https://chiranthanrealty.venthancs.com

## Develop / build

```sh
npm ci
npm run dev     # local dev server
npm run build   # outputs dist/ (Netlify: npm ci && npm run build, publish dist)
```

Structure: `src/pages/` (homepage, `blog/index.astro`, `blog/[slug].astro`),
`src/components/` (Header, Footer, ProjectCard, blog header/footer/card, homepage
sections), `src/layouts/`, `src/styles/` (extracted CSS), `src/scripts/` (extracted JS).

Content: ALL user-facing content (brand/contact/nav/footer, hero/trust, projects,
map, reels/plots, documents, FAQ, enquiry form, SEO) lives in grouped JSON under
`src/data/` and is rendered from JSON at build — components/scripts hold no
hardcoded prices, project names or contact details. The JSON is CRM-ready
(stable project IDs, `sites[]`, lead/site-visit schemas). See `DATA-README.md`.

Blog content lives in `blog/posts.json` — see `BLOG-README.md`. Adding a post is
one JSON entry plus a build; article pages, blog index cards and `sitemap.xml`
are generated from it.

Assets: brochure PDFs stay in `brochures/`, story SVGs in `story/`, `robots.txt`
at the root. `scripts/copy-assets.mjs` (run automatically as `prebuild`, and by
`npm run dev`) copies them plus `blog/posts.json` into `public/` and regenerates
`public/sitemap.xml`, so `dist/` serves `/brochures/*.pdf`, `/story/*.svg`,
`/blog/posts.json`, `/robots.txt`, `/sitemap.xml` at the same URLs as before.
The `public/` copies are gitignored build artefacts.

Note: the old static `index.html` and `blog/*.html` files remain in the repo for
reference/history, but Netlify now publishes `dist/`, so they are no longer served.

Contact: Call/WhatsApp 9019174520 · Instagram @chiranthan.realty
