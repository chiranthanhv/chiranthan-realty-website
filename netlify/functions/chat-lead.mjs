// Website chatbot -> Gmail email endpoint (Netlify Function).
// Owner chose Gmail sending (27 Dec 2026); no Resend/Netlify mail.
// Secrets/recipient come ONLY from environment variables (Netlify site
// settings, scope: Functions): GMAIL_USER, GMAIL_APP_PASSWORD (Google
// App Password, requires 2-Step Verification), CHAT_EMAIL_TO.
// Never hardcode an email address or password.
// When MONGODB_URI is set, the lead + transcript summary are also saved to
// MongoDB (db chiranthan_crm, collection leads) for the CRM PWA. Email still
// sends if MongoDB fails, and the lead still saves if email is not configured.
import nodemailer from 'nodemailer';
import { saveChatLeadToMongo } from './crm-api.mjs';
const rate = new Map();
const json = (statusCode, body) => ({ statusCode, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }, body: JSON.stringify(body) });
const clean = (s, max = 2000) => String(s ?? '').replace(/<[^>]*>/g, '').slice(0, max);
const validEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || ''));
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
    `Email: ${validEmail(lead.email) ? clean(lead.email, 120) : '-'}`,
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
  const replyTo = lead.consent && validEmail(lead.email) ? clean(lead.email, 120) : undefined;
  return { subject, text: lines.join('\n'), replyTo };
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
export const gmailConfigured = (env) => Boolean(env.GMAIL_USER && env.GMAIL_APP_PASSWORD && env.CHAT_EMAIL_TO);
async function sendEmail(email, env, deps) {
  if (!gmailConfigured(env)) return null;
  const transport = deps.transport || (deps.createTransport || nodemailer.createTransport)({
    host: 'smtp.gmail.com', port: 465, secure: true,
    auth: { user: env.GMAIL_USER, pass: String(env.GMAIL_APP_PASSWORD).replace(/\s+/g, '') },
  });
  await transport.sendMail({
    from: env.GMAIL_USER, to: env.CHAT_EMAIL_TO,
    subject: email.subject, text: email.text,
    ...(email.replyTo ? { replyTo: email.replyTo } : {}),
  });
  return 'gmail';
}
export async function handler(event, context, deps = {}) {
  const env = deps.env || process.env;
  if (event.httpMethod === 'GET')
    return json(200, { ok: true, provider: 'gmail', emailConfigured: gmailConfigured(env),
      crmConfigured: Boolean(env.MONGODB_URI) });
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
  // Save to CRM first (never throws); email outcome is reported separately.
  const crm = await (deps.saveToCrm || saveChatLeadToMongo)(body.conversation, env, deps);
  try {
    const provider = await sendEmail(email, env, deps);
    if (!provider) {
      if (crm.saved) return json(200, { ok: true, emailed: false, savedToCrm: true, reason: 'email_not_configured' });
      return json(202, { ok: true, emailed: false, savedToCrm: false, queued: true, reason: 'email_not_configured' });
    }
    return json(200, { ok: true, emailed: true, provider, savedToCrm: crm.saved });
  } catch (e) {
    if (crm.saved) return json(200, { ok: true, emailed: false, savedToCrm: true, error: 'email_provider_failed' });
    return json(502, { ok: false, emailed: false, savedToCrm: false, queued: true, error: 'email_provider_failed' });
  }
}
