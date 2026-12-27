# Website Control / CMS (CRM Website tab)

One tab per dashboard controls that brand's website content:
Chiranthan Realty → https://chiranthanrealty.venthancs.com
(repo `chiranthan-realty-website`), SLV → https://slv.venthancs.com
(repo `slv-website`, Astro app under `astro/`).

## What can be controlled

Hero/banner, announcement bar, contact phone/WhatsApp/email/address,
social links, SEO title/description/keywords/OG/theme colour, projects
(name, location, approval, price + visibility, status, highlights,
brochure, map link, visibility, display order), blog (create/edit/delete,
slug, excerpt, meta, tags, publish date, body, featured), FAQ,
testimonials (real entries only, hidden when empty), gallery/Drive media
registry, chatbot (name, greetings, quick replies, fallback and
price-on-enquiry answers, lead-flow intro), navigation links, footer,
theme colours and logo variant (default/transparent, exact original logo).

Announcement bar, testimonials and theme colours render from the new
grouped `src/data/cms.json` on both sites (`CmsBlocks.astro`). Everything
else edits the existing grouped JSON — no hardcoded content.

## How publishing works

1. Editing autosaves a draft on the device (per brand). Optional MongoDB
   draft save/load (`website_drafts`) when `MONGODB_URI` is set.
2. The Publish tab shows the change summary (diff), validation errors and
   warnings, and a mobile/desktop preview.
3. Publish sends only field-level ops to `/api/website-publish`
   (Netlify Function `website-publish.mjs`, CRM PIN session required).
   The function fetches the current JSON from GitHub, applies the ops,
   re-validates the final JSON, and makes ONE commit to `main`.
   Netlify then auto-deploys that website (usually 1–3 minutes).
4. Every publish returns an audit entry with inverse ops. Rollback makes a
   new inverse commit — history is never rewritten. Audit entries also go
   to MongoDB `website_audit` when configured.
5. Deploy status shows the latest GitHub commit and whether the live site
   answers. Refresh from GitHub reloads the draft baseline from the repo.

Safety rules enforced in the CRM and again server-side: MyDhāma price can
never be published (visibility locked to enquiry, no price figure in
label/note), Prithvi Enclave mentions blocked, phone must be a valid
10-digit Indian mobile, WhatsApp `91` + mobile, blog slugs unique and
URL-safe, only allowlisted JSON files can be written.

## One-time setup (required before first publish)

Without this, editing/preview/validation/Export patch work, and Publish
returns an honest "not connected" error — it never fakes a publish.

1. GitHub → Settings → Developer settings → Fine-grained personal access
   tokens → Generate: repository access = only
   `chiranthan-realty-website` and `slv-website`; permissions =
   Contents: Read and write. Set an expiry and calendar a renewal.
2. Netlify → Chiranthan Realty site → Environment variables (scope:
   Functions): `GITHUB_TOKEN` = that token. `CRM_API_SECRET` must already
   be set (same secret as CRM sync) and the CRM server PIN configured.
   Optional: `MONGODB_URI` for draft sync + audit, `GITHUB_OWNER`.
3. Redeploy the Chiranthan Realty site. CRM → Website tab should show
   "Publish connected"; `GET /api/website-publish?action=health` returns
   `configured: true`.
4. Login in CRM Settings with the server PIN, make a small edit, Publish,
   confirm the commit on GitHub and the change on the live site.

Never put the token in chat, code or the repo. If it leaks, revoke it in
GitHub and issue a new one; published commits stay valid.

## Fallback: Export patch

Publish tab → Export patch downloads a JSON patch (ops + summary) that can
be applied to the listed repo JSON files manually or by Muse.

## Files

- `src/website/cms.js` — field mapping, extraction, validation, diff/ops.
- `src/website/WebsiteControl.jsx` + `website.css` — the tab UI.
- `src/website/snapshot.json` — slim bundled baseline; regenerate with
  `node scripts/build-website-snapshot.mjs` after major site changes.
- `server/website-publish.mjs` — publish API (deployed copy in
  `chiranthan-realty-site/netlify/functions/website-publish.mjs`).
- `tests/website-cms.test.mjs` — validation, diff, mock GitHub publish,
  rollback round-trip, no-token honesty.

## JSON-first fallback (backend down = still works)

All content is JSON: bundled snapshot (`src/website/snapshot.json`,
`src/data/crm-data.json` for brands/projects/templates/settings) plus a
last-known-good cache on the device. If the backend is offline, down or not
configured, CRM and Website Control render from saved JSON with a
"Working from saved JSON" banner, health re-checks every minute and on
reconnect, edits/publishes queue locally (persisted JSON queue) and
sync/publish automatically when the backend returns. Never a blank screen.
