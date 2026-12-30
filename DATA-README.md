# Website content data — edit JSON, not components

All user-facing content on this site lives in grouped JSON files under
`src/data/` (plus `blog/posts.json` for articles). Astro components, layouts
and client scripts contain only structure/logic and render from that JSON at
build time. Client JavaScript receives its data through embedded JSON /
data attributes rendered from the same files, so there is one source of truth
for every price, project, contact number, FAQ and map pin.

To change content: edit the JSON, then build/deploy (see bottom). Never edit
a price or phone number in a component — there isn't one there to edit.

## Files

| File | Controls |
| --- | --- |
| `src/data/site.json` | Brand (name, wordmark, logo, favicon, base URL), contact (phone `9019174520`, WhatsApp labels/messages), social links, main navigation, footer columns/legal, blog header/footer chrome |
| `src/data/seo.json` | Homepage title/meta/OG/Twitter/JSON-LD schema, blog index heading/meta/schema/labels, blog card + article labels/templates |
| `src/data/hero.json` | Hero (image, heading, intro, CTAs, meta stats, footnote) and the trust strip (incl. "20 Layouts Completed by SLV") |
| `src/data/about.json` | About section (roles, photo) and the "Why Chiranthan Realty" items |
| `src/data/projects.json` | All 6 SLV projects: facts, prices, sizes, approvals, images, card links, brochures, share text, enquiry/footer labels, map fields, CRM-ready `sites[]`. Also projects-section copy, filters, locality cards, share-dialog labels/messages |
| `src/data/map.json` | Map section copy, search/filters/controls, pin badges, popup/action labels, status messages, tile layers, landmarks |
| `src/data/showcase.json` | Reels section (cards reference `projects.json` by `projectId` for name + reel link) and Plots & Homes cards |
| `src/data/documents.json` | Document-guide accordion items (EC, Mother Deed, Khata, MUDA myth) |
| `src/data/faq.json` | Homepage FAQ items |
| `src/data/enquiry.json` | Enquiry section, steps, contact list, form labels/options/messages, plus CRM lead + site-visit schemas |
| `blog/posts.json` | Blog articles (40). See `BLOG-README.md` |
| `src/data/chatbot.json` | Website chatbot copy, theme, quick replies, intent keywords, reply templates, lead-flow prompts, consent/privacy text, email endpoint, CRM conversation schema. Project/FAQ/document/blog facts are reused from their JSON files. See `CHATBOT-README.md` |

Images inside the JSON are `data:` URIs (the exact previous artwork, logos
transparent with original colours). To swap an image, replace the whole
`image`/`logo` value with a new data URI or a site-relative path such as
`/story/myscape-story.svg`.

Rich text fields end in `Html` (e.g. `descriptionHtml`, `answerHtml`) and may
contain simple markup (`<b>`, `<strong>`, `<a>`). Everything else is plain
text and is escaped on render. Templates use `{placeholder}` tokens, e.g.
`"Call {phoneDisplay}"`.

## Price / fact rules (do not break)

- MySthala: ₹2,100/sq ft pre-launch, Varakodu, Bannur Main Road 1.1 km.
- MyScape: ₹4,100/sq ft slightly negotiable; 30×40 is 9×12 m = 1,163 sq ft
  ≈ ₹47.68 lakh; HDFC/ICICI loan tie-up is MyScape only.
- MyDhāma: west-facing sites only, price on enquiry — never put a price.
- MyVista, SLV Enclave: price/details on enquiry (`pricePerSqft: null`).
- Dejamma Layout (Hanchya, Sy. No. 137/1 & 137/6, 51 sites): **all sites
  booked, no sites available**, no price/brochure. Provisional MDA layout,
  Resolution 62 dated 05-06-2026 — never claim final approval/RERA/ready
  to register. Directions via the supplied Google Maps link only; no pin
  coordinates or distances are published.
- There is no Prithvi Enclave. Projects belong to SLV Developers;
  Chiranthan Realty markets them.
- WhatsApp/call: 9019174520 (`site.json` → `contact`).

## CRM-ready schema

Field naming is camelCase and shared with the SLV website so a future React
CRM + API/database can import/migrate this JSON directly.

Every content record has a stable `id` (and `slug` for projects), a
`published` flag (set `false` to hide without deleting), and
`createdAt`/`updatedAt` dates. Bump `updatedAt` when you edit a record.

### Projects (`projects.json` → `projects[]`)

Stable IDs: `mysthala`, `myscape`, `mydhama`, `myvista`, `slv-enclave`, `dejamma`.
Key fields: `id`, `slug`, `name`, `shortName`, `category`
(`signature|enclave`), `approval` (`MUDA|DTCP|enquiry`), `projectStatus`
(`upcoming|available|enquiry|booked`), `status` (`published|draft`), `published`,
`totalSites` (known aggregate or `null`), `sizesLabel`, `facing` (where
known), `priceVisibility` (`public|enquiry`), `pricePerSqft` (number or
`null`), `priceLabel`, `priceNote`, `loanTieUp` (only where confirmed),
`brochure`, `map` (`area`, `budget`, `distances[]`, `lat`, `lng`,
`pin: exact|approx|none`, `pinNote`, `search`), `sites[]`,
`createdAt`, `updatedAt`.

### Sites / plots (`projects[].sites[]`)

Intentionally empty: no individual site numbers, availability or per-site
prices are published, and none should be invented. When real inventory
exists, each site is:

```json
{
  "id": "myscape-001", "siteNumber": "1", "dimensions": "9x12 m",
  "sizeSqft": 1163, "facing": "east", "status": "available",
  "priceVisibility": "enquiry", "pricePerSqft": null,
  "createdAt": "2026-12-27", "updatedAt": "2026-12-27"
}
```

`status` is `available|booked|sold`; `priceVisibility` is `public|enquiry`.

### Leads & site visits (`enquiry.json`)

`leadSchema.fields` defines the future lead record: `id`, `name`, `phone`,
`projectId` (references `projects[].id`), `budget`, `size`, `visitDate`,
`visitTime`, `message`, `source`
(`website|whatsapp|instagram|walk-in|referral|other`), `status`
(`new|contacted|visit|booked|lost`), `createdAt`, `updatedAt`.
`siteVisitSchema.fields` defines visits: `id`, `leadId`, `projectId`,
`visitDate`, `slot` (`Morning|Afternoon|Evening`), `status`
(`requested|confirmed|completed|cancelled|no-show`), `notes`, timestamps.
Today the form only opens WhatsApp with the message filled in; nothing is
stored. A CRM backend should accept these exact field names.

### JSON → future database / API mapping

| JSON | Future table / API resource |
| --- | --- |
| `projects.json` `projects[]` | `projects` table · `GET/POST /api/projects` |
| `projects[].sites[]` | `sites` table (`projectId` FK) · `/api/projects/:id/sites` |
| `enquiry.json` `leadSchema` | `leads` table · `POST /api/leads` (form), `GET/PATCH /api/leads/:id` |
| `enquiry.json` `siteVisitSchema` | `site_visits` table (`leadId`, `projectId` FKs) · `/api/site-visits` |
| `faq.json` `items[]` | `faqs` table · `/api/faqs` |
| `documents.json` `items[]` | `document_guides` table · `/api/document-guides` |
| `blog/posts.json` `posts[]` | `blog_posts` table · `/api/blog-posts` |
| `map.json` `landmarks[]` | `landmarks` table · `/api/landmarks` |
| `site.json`, `seo.json`, `hero.json`, `about.json`, `showcase.json` | `site_settings` / `content_blocks` (key = file + section id) · `/api/content/:key` |
| `chatbot.json` `conversationSchema` | `conversations` table (`leadId` FK) · `POST /api/conversations` |

Migration is a straight import: IDs are already stable primary keys,
`projectId`/`leadId` are the foreign keys, enums above become column
constraints, and `published`/`status` drive visibility.

## How to edit common things

- **Change a price:** `projects.json` → that project → `pricePerSqft`,
  `priceLabel`, `priceNote`, and any copy mentioning it (`descriptionHtml`,
  `shareText`, `mapPriceNote`, hero meta in `hero.json`, FAQ/SEO copy).
  Search the JSON files for the old figure to catch every mention.
- **Add a project:** copy an existing object in `projects.json`, give it a
  new stable `id`/`slug`, fill facts (price on enquiry = `pricePerSqft: null`,
  `priceVisibility: "enquiry"`), add its id to `site.json`
  `footer.projectOrder` and `enquiry.json` `form.projectOptionOrder`, add a
  brochure PDF under `brochures/` and a story SVG under `story/` if it has
  them. Card, map card/pin, footer link, enquiry option and share button
  appear automatically. `map.pin: "none"` + `lat/lng: null` = enquiry-only,
  no marker.
- **Add an FAQ:** append to `faq.json` `items[]` with a unique `id`.
- **Add a blog post:** one entry in `blog/posts.json` — see `BLOG-README.md`.
- **Change phone/WhatsApp:** `site.json` → `contact` only. Every call/
  WhatsApp link, label and form message derives from it.
- **Hide something:** set its `published` to `false` (projects, FAQ,
  documents, landmarks, reel/plot cards).

## Build / deploy

```sh
npm ci
npm run build   # Astro static build -> dist/ (42 pages)
```

Push to GitHub `main` (`chiranthanhv/chiranthan-realty-website`); Netlify
runs `npm ci && npm run build` and publishes `dist/`. Verify
https://chiranthanrealty.venthancs.com/ , `/blog/`, `/#map`, brochure PDFs
and `/sitemap.xml` after deploy.
