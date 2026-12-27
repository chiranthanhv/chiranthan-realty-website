// Website chatbot -> email endpoint (Netlify Function).
// Secrets/recipient come ONLY from environment variables (Netlify site
// settings, scope: Functions). Never hardcode an email address or API key.
// Providers: Resend (RESEND_API_KEY) or a generic webhook
// (CHAT_EMAIL_WEBHOOK_URL, e.g. Make/Zapier/Muse Mail forwarding).
// SMTP is documented in CHATBOT-README.md (add nodemailer if chosen).
const rate = new Map();
const json = (statusCode, body) => ({ statusCode, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }, body: JSON.stringify(body) });
const clean = (s, max = 2000) => String(s ?? '').replace(/<[^>]*>/g, '').slice(0, max);
export function buildEmail(conversation) {
  const lead = conversation.lead || {};
  const project = lead.projectId || 'general enquiry';
  const subject = `Website chat lead — ${conversation.sourceSite} — ${project} — ${clean(lead.name, 80) || 'website visitor'}`;
  const lines = [
    `New website chatbot conversation (${conversation.sourceSite})`,
    `Conversation ID: ${conversation.id}`,
    `Page: ${conversation.pageUrl || ''}`,
    `Status: ${conversation.status || 'open'}`,
    `Started: ${conversation.createdAt || ''}`,
    '',
    'Lead details:',
    `Name: ${clean(lead.name, 120) || '-'}`,
    `Phone: ${clean(lead.phone, 30) || '-'}`,
    `Project: ${project}`,
    `Budget (INR): ${lead.budget ?? '-'}`,
    `Size: ${clean(lead.size, 80) || '-'}`,
    `Visit date: ${clean(lead.visitDate, 30) || '-'}`,
    `Consent: ${lead.consent ? 'yes' : 'not recorded'}`,
    '',
    'Transcript:',
    ...(conversation.messages || []).map((m) => `${m.role === 'user' ? 'Visitor' : 'Assistant'}: ${clean(m.text, 2000)}`),
    '',
    'CRM lead JSON:',
    JSON.stringify(lead, null, 2),
  ];
  return { subject, text: lines.join('\n') };
}
export function validatePayload(body) {
  if (!body || typeof body !== 'object') return 'invalid_json';
  if (body.website) return 'spam_honeypot';
  const c = body.conversation;
  if (!c || typeof c !== 'object') return 'missing_conversation';
  if (!['chiranthan-realty', 'slv-developers'].includes(c.sourceSite)) return 'bad_source';
  if (!Array.isArray(c.messages) || c.messages.length === 0 || c.messages.length > 100) return 'bad_messages';
  if (c.messages.some((m) => !['user', 'assistant'].includes(m.role) || typeof m.text !== 'string' || m.text.length > 2000)) return 'bad_message';
  if (c.lead?.phone && !/^[6-9]\d{9}$/.test(String(c.lead.phone))) return 'bad_phone';
  const started = Number(body.startedAt || 0);
  if (started && Date.now() - started < 3000) return 'too_fast';
  return null;
}
async function sendEmail(email, env, fetchFn) {
  const to = env.CHAT_EMAIL_TO, from = env.CHAT_EMAIL_FROM;
  if (env.RESEND_API_KEY && to && from) {
    const res = await fetchFn('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject: email.subject, text: email.text }),
    });
    if (!res.ok) throw new Error('resend_' + res.status);
    return 'resend';
  }
  if (env.CHAT_EMAIL_WEBHOOK_URL && to) {
    const headers = { 'content-type': 'application/json' };
    if (env.CHAT_EMAIL_WEBHOOK_SECRET) headers.authorization = `Bearer ${env.CHAT_EMAIL_WEBHOOK_SECRET}`;
    const res = await fetchFn(env.CHAT_EMAIL_WEBHOOK_URL, {
      method: 'POST', headers,
      body: JSON.stringify({ to, from: from || null, subject: email.subject, text: email.text }),
    });
    if (!res.ok) throw new Error('webhook_' + res.status);
    return 'webhook';
  }
  return null;
}
export async function handler(event, context, deps = {}) {
  const env = deps.env || process.env;
  const fetchFn = deps.fetchFn || fetch;
  if (event.httpMethod === 'GET')
    return json(200, { ok: true, emailConfigured: Boolean((env.RESEND_API_KEY || env.CHAT_EMAIL_WEBHOOK_URL) && env.CHAT_EMAIL_TO) });
  if (event.httpMethod !== 'POST') return json(405, { ok: false, error: 'method_not_allowed' });
  if ((event.body || '').length > 65536) return json(413, { ok: false, error: 'too_large' });
  const ip = event.headers?.['x-nf-client-connection-ip'] || event.headers?.['x-forwarded-for'] || 'unknown';
  const now = Date.now();
  const hits = (rate.get(ip) || []).filter((t) => now - t < 600000);
  if (hits.length >= 10) return json(429, { ok: false, error: 'rate_limited' });
  hits.push(now); rate.set(ip, hits);
  let body;
  try { body = JSON.parse(event.body || '{}'); } catch { return json(400, { ok: false, error: 'invalid_json' }); }
  const error = validatePayload(body);
  if (error) return json(error === 'spam_honeypot' ? 200 : 400, { ok: false, emailed: false, error });
  const email = buildEmail(body.conversation);
  try {
    const provider = await sendEmail(email, env, fetchFn);
    if (!provider) return json(202, { ok: true, emailed: false, queued: true, reason: 'email_not_configured' });
    return json(200, { ok: true, emailed: true, provider });
  } catch (e) {
    return json(502, { ok: false, emailed: false, queued: true, error: 'email_provider_failed' });
  }
}
