# Website chatbot

Conversational chat widget on every page (home + blog), JSON-driven:
copy/keywords/templates/theme in `src/data/chatbot.json`; project, FAQ,
document and blog facts are assembled at build time from the existing
grouped JSON (`projects.json`, `faq.json`, `documents.json`, blog
`posts.json`) by `src/lib/chatbot-knowledge.js`. The engine
(`src/lib/chatbot-engine.js`) contains no facts or copy. The UI chunk
loads lazily on first launcher interaction.

It answers price/location/brochure/documents/EMI questions (price rules
enforced: MyDhāma/MyVista/SLV Enclave price on enquiry, MyDhāma
west-facing only, HDFC/ICICI tie-up MyScape only), captures a site-visit
lead (name, phone, project, budget, size, visit date) behind a consent
checkbox, and emails the full transcript + lead to the team when the
lead is submitted, a human handoff is requested, or the visitor taps
"End & email chat". Human handoff also opens WhatsApp (number from
`site.json`). If email is not configured, the transcript is queued in
the visitor's browser (localStorage, retried next visit) with
download-transcript and WhatsApp fallbacks — it is never silently lost.

Conversation record (CRM-ready): `id, sourceSite, pageUrl, language,
messages[{role,text,createdAt}], lead (enquiry.json leadSchema),
siteVisit (siteVisitSchema), status, createdAt, updatedAt` — see
`chatbot.json` → `conversationSchema`. Future CRM: POST the same record
to `/api/conversations` and store in `conversations`/`leads` tables.


**No MongoDB needed for v1.** Knowledge is grouped JSON, leads/transcripts go by email, and undelivered chats queue in the visitor's browser. The CRM-ready conversation/lead schema means Postgres or MongoDB can be added later with the CRM dashboard — no MongoDB credentials are required now, and the legacy SLV MongoDB/secrets are untouched.

## Email setup (needed from Chiranthan)

Endpoint: `POST /api/chat-lead` → Netlify Function
`netlify/functions/chat-lead.mjs`. Until configured it returns
`email_not_configured` and chats queue on the visitor's device.

1. **Recipient email** — the inbox that should receive transcripts
   (`CHAT_EMAIL_TO`). Not stored in code.
2. **Provider choice** (env vars in Netlify, scope: Functions; secrets
   via Secure Vault / Netlify UI only, never chat):
   - **Resend (recommended):** create account, verify a sending domain
     (or use their test sender first), set `RESEND_API_KEY`,
     `CHAT_EMAIL_FROM` (verified sender), `CHAT_EMAIL_TO`.
   - **Webhook:** `CHAT_EMAIL_WEBHOOK_URL` (+ optional
     `CHAT_EMAIL_WEBHOOK_SECRET`) pointing at Make/Zapier or a Muse
     Mail forwarding flow; payload is `{to, from, subject, text}`.
     Note: mailing Muse Mail reaches Muse, not Chiranthan — use it
     only as an extra copy, with `CHAT_EMAIL_TO` as his inbox.
   - **SMTP:** not wired by default (no mail dependency in the static
     build). If preferred, add `nodemailer` and an SMTP branch in
     `chat-lead.mjs` with `SMTP_HOST/PORT/USER/PASS` env vars.
3. **Privacy policy approval** — approve publishing a privacy page
   covering chat transcripts/lead data before announcing the chatbot;
   the widget already shows a privacy note and consent checkbox, and
   tells visitors not to share Aadhaar/bank/document copies.

Anti-spam: honeypot field, minimum-time check, payload/message limits,
phone validation, per-IP rate limit (best-effort in-memory), HTML
stripped from email. No sensitive documents are collected or stored.

## Test

```sh
npm test   # engine conversations + email payload/mock provider
```

## Recipient + Resend setup (27 Dec 2026)
Recipient supplied by owner: hvchiranthan@gmail.com — set as Netlify env
`CHAT_EMAIL_TO` (Functions scope) on both sites; not hardcoded in code.
Still needed: Resend account, verify sender domain venthancs.com (add
Resend DKIM/SPF DNS records in Netlify DNS), create API key, set
`RESEND_API_KEY` + `CHAT_EMAIL_FROM` (e.g. chatbot@venthancs.com) in
Netlify env via Secure Vault/Netlify UI. Until then endpoint returns
emailConfigured:false and transcripts queue in visitor browser.
Privacy policy published at /privacy/ (src/data/privacy.json).
