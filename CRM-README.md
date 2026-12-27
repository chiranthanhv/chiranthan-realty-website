# CRM backend — MongoDB sync

CRM PWA (source: `~/workspace/crm-pwa/`) is deployed at `/crm/` from
`public/crm/` in this repo. Backend: `netlify/functions/crm-api.mjs`
(identical copy of `crm-pwa/server/crm-api.mjs` — update both together).
`netlify/functions/chat-lead.mjs` also saves chatbot leads to MongoDB when
`MONGODB_URI` is set; Gmail email behaviour is unchanged if MongoDB fails.

- Database `chiranthan_crm`; collections `leads`, `site_visits`, `tasks`,
  `projects` (sites), `activity`, `settings`. Brands isolated by `brand` field
  (`chiranthan-realty`, `slv`). Last-write-wins by `updatedAt`, tombstone deletes.
- Endpoints: `GET /api/crm-health` (boolean only), `/api/crm-api?action=auth|sync|import|export|items|item`
  (Bearer session token from PIN login, 8 h expiry, HMAC with `CRM_API_SECRET`).
- Env names (Netlify, scope Functions): `MONGODB_URI`, `CRM_API_SECRET`,
  `CRM_PIN_HASH` (preferred) or `CRM_ADMIN_PIN`. See `.env.example`.
- Tests: `npm test` (mock Mongo, no Atlas needed).

## Atlas free M0 setup checklist (parent / owner browser steps)
1. MongoDB Atlas → create project (e.g. `chiranthan-crm`) → **Create cluster → M0 Free**.
   Provider AWS, region **Mumbai (ap-south-1)** if offered on free tier; otherwise the
   nearest free region (e.g. Singapore ap-southeast-1). Cluster name e.g. `crm-free`.
   Do not enable paid add-ons/backup/advanced security.
2. **Database Access** → add database user, e.g. `crm_app`, strong generated password,
   role **Read and write to any database** (or scoped to `chiranthan_crm` if offered).
   Save the password only in the secure vault / Netlify env — never in chat or code.
3. **Network Access** → Netlify Functions have no fixed IPs, so add `0.0.0.0/0`
   ("allow access from anywhere"). Standard serverless + Atlas free-tier tradeoff;
   protection comes from the strong DB password, TLS, and the CRM PIN/token layer.
   Tighten later if a fixed-IP proxy is added.
4. Cluster → **Connect → Drivers (Node.js)** → copy the `mongodb+srv://…` string,
   replace `<password>` (URL-encode special characters). DB name in the URI does not
   matter — code always uses `chiranthan_crm`; collections/indexes auto-create.
5. Netlify → Chiranthan Realty site → Environment variables (scope: **Functions**,
   production) — set exactly:
   - `MONGODB_URI` — Atlas connection string from step 4.
   - `CRM_API_SECRET` — long random secret, 32+ characters.
   - `CRM_PIN_HASH` — preferred: generate with `node server/hash-pin.mjs` in `crm-pwa/`,
     enter the chosen 6–8 digit PIN, paste only the printed `scrypt:…` hash.
   - `CRM_ADMIN_PIN` — alternative to `CRM_PIN_HASH` (PIN itself, env-only).
     Set **one** of `CRM_PIN_HASH` / `CRM_ADMIN_PIN`, not both.
   Existing Gmail vars (`GMAIL_USER`, `GMAIL_APP_PASSWORD`, `CHAT_EMAIL_TO`) stay.
6. Redeploy (env changes need a new deploy), verify
   `GET https://chiranthanrealty.venthancs.com/api/crm-health` → `configured: true`.
7. Open `/crm/`, enter the same PIN — first login imports local data, shows **Synced**.
   Test a website chat lead: appears in CRM Leads after Sync; Gmail email still arrives.
8. PIN change later: regenerate `CRM_PIN_HASH`, redeploy, unlock once with new PIN
   (local hash updates automatically on server login).

### Free tier limits (M0)
512 MB storage, shared RAM/vCPU, 100 max connections (function pool capped at 5),
no automated backups (keep Settings → Export backup JSON), possible pause after long
inactivity (first Sync may need a retry). Plenty for a single-owner CRM.
