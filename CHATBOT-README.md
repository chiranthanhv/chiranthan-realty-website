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

## Email setup — Gmail (owner choice, 27 Dec 2026)

Endpoint: `POST /api/chat-lead` → Netlify Function
`netlify/functions/chat-lead.mjs`, sending via Gmail SMTP
(`smtp.gmail.com:465`, nodemailer). Owner does not want Resend/Netlify
mail. Until configured it returns `email_not_configured` and chats
queue on the visitor's device with WhatsApp/download fallback.

Env vars (Netlify, scope: Functions, BOTH sites; secrets via Secure
Vault / Netlify UI only, never chat, never committed):

- `GMAIL_USER` — Gmail address that sends (also the From address)
- `GMAIL_APP_PASSWORD` — Google App Password for Mail (not the
  account password)
- `CHAT_EMAIL_TO` — inbox receiving transcripts; owner supplied
  hvchiranthan@gmail.com (set in env, not hardcoded in code)

Steps needed from Chiranthan:

1. On the Google account: enable **2-Step Verification**
   (myaccount.google.com → Security).
2. Create an **App Password** for Mail
   (myaccount.google.com/apppasswords), name it e.g. "Website chatbot".
3. Enter `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `CHAT_EMAIL_TO` in
   Netlify env for both sites via Secure Vault / Netlify UI — or
   approve browser help to set Netlify env (he enters the App Password
   himself in the secure card/UI).
4. Redeploy both sites, then `GET /api/chat-lead` should return
   `emailConfigured:true`; send a test chat and confirm the transcript
   email arrives.

Notes: Gmail free sending limit is about 500 recipients/day (Google
Workspace higher); normal chatbot lead volume is far below that.
First emails may land in Spam/Promotions — mark "Not spam" once.
Reply-To is set only when the visitor gave an email with consent.

Privacy policy published at /privacy/ (src/data/privacy.json) covering
chat transcripts/lead data; widget shows privacy note + consent and
tells visitors not to share Aadhaar/bank/document copies.

Anti-spam: honeypot field, minimum-time check, payload/message limits,
phone validation, per-IP rate limit (best-effort in-memory), HTML
stripped from email. No sensitive documents are collected or stored.

## Test

```sh
npm test   # engine conversations + email payload/mock provider
```

