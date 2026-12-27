import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createChatbot, parseBudget, parsePhone } from '../src/lib/chatbot-engine.js';
import { buildEmail, handler, validatePayload } from '../netlify/functions/chat-lead.mjs';
const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const chatbot = read('../src/data/chatbot.json');
const projects = read('../src/data/projects.json').projects.filter((p) => p.published).map((p) => ({
  id: p.id, name: p.name, shortName: p.shortName, location: p.location,
  approvalLabel: typeof p.approvalLabel === 'string' ? p.approvalLabel : p.approval?.label,
  priceVisibility: p.priceVisibility, pricePerSqft: p.pricePerSqft,
  priceLabel: p.priceLabel || (p.pricePerSqft ? '₹' + p.pricePerSqft.toLocaleString('en-IN') + ' / sq ft' : 'Price on enquiry'),
  priceNote: p.priceNote || '', sizesLabel: p.sizesLabel || p.compare?.sizes || '',
  facing: p.facing || null, facingText: p.facing ? 'West-facing sites only.' : null,
  loanTieUp: Array.isArray(p.loanTieUp) ? p.loanTieUp : p.loanTieUp?.banks || null,
  brochure: typeof p.brochure === 'string' ? p.brochure : p.brochure?.mapHref || null,
  mapHref: null, distances: [], pinNote: '',
}));
const faqRaw = read('../src/data/faq.json').items;
const docRaw = read('../src/data/documents.json').items;
const strip = (s) => String(s || '').replace(/<[^>]+>/g, '');
const bot = createChatbot({ chatbot, projects,
  faq: faqRaw.map((i) => ({ question: i.question, answer: strip(i.answer || i.answerHtml) })),
  documents: docRaw.map((i) => ({ title: i.title, body: strip(i.body || i.bodyHtml) })),
  blog: [{ slug: 'ec-check', title: 'How to check EC before buying a plot', category: 'Documents', excerpt: 'EC guide' }] });
const ask = (t, s) => bot.respond(t, s || { lang: 'en', leadStep: null, lead: {} });

test('MySthala price', () => { const r = ask('MySthala price'); assert.match(r.text, /2,100/); });
test('MyScape price + 1163 + loan tie-up', () => {
  const r = ask('myscape cost'); assert.match(r.text, /4,100/); assert.match(r.text, /1,163/); assert.match(r.text, /HDFC/);
});
test('MyDhama price enquiry, no price figure, west only', () => {
  const r = ask('MyDhama price'); assert.match(r.text, /enquiry/i); assert.match(r.text, /West-facing/);
  assert.doesNotMatch(r.text, /₹\s?[\d,]+\s*\/\s*sq/);
});
test('brochure link', () => { const r = ask('MyScape brochure'); assert.ok(r.links?.some((l) => l.href.includes('myscape-brochure.pdf'))); });
test('documents checklist', () => { const r = ask('what documents should I check'); assert.match(r.text, /EC|Encumbrance/); assert.match(r.text, /not legal advice/i); });
test('Kannada greeting', () => { const r = ask('namaskara, MyScape price eshtu'); assert.equal(r.state.lang, 'kn'); assert.match(r.text, /4,100/); });
test('human handoff action', () => { assert.equal(ask('talk to Chiranthan').action, 'handoff'); });
test('EMI illustrative', () => { const r = ask('MyScape EMI'); assert.match(r.text, /EMI/); assert.match(r.text, /T&C/); });
test('site visit lead flow with consent', () => {
  let r = ask('Book a site visit for MySthala');
  r = bot.respond('Test User', r.state);
  r = bot.respond('9876543210', r.state);
  r = bot.respond('25 lakh', r.state);
  r = bot.respond('30x40', r.state);
  r = bot.respond('2026-12-29', r.state);
  assert.equal(r.awaitingConsent, true);
  r = bot.respond('__consent__', r.state);
  assert.equal(r.action, 'lead-complete');
  assert.equal(r.lead.projectId, 'mysthala');
  assert.equal(r.lead.phone, '9876543210');
  assert.equal(r.lead.budget, 2500000);
  assert.equal(r.lead.visitDate, '2026-12-29');
  assert.equal(r.lead.consent, true);
});
test('parsers', () => { assert.equal(parseBudget('1.2 crore'), 12000000); assert.equal(parsePhone('+91 98765 43210'), '9876543210'); assert.equal(parsePhone('123'), null); });
const convo = { id: 'chat-test', sourceSite: chatbot.sourceSite, pageUrl: 'https://example.test/', status: 'lead',
  createdAt: '2026-12-27T00:00:00Z', messages: [{ role: 'user', text: 'MyScape price' }, { role: 'assistant', text: '₹4,100' }],
  lead: { name: 'Test User', phone: '9876543210', projectId: 'myscape', consent: true } };
test('email payload + validation', () => {
  const email = buildEmail(convo);
  assert.match(email.subject, /myscape/); assert.match(email.text, /Transcript:/); assert.match(email.text, /9876543210/);
  assert.equal(validatePayload({ conversation: convo, website: '', startedAt: Date.now() - 10000 }), null);
  assert.equal(validatePayload({ conversation: convo, website: 'spam' }), 'spam_honeypot');
});
test('email handler Gmail mock transport + not configured', async () => {
  const event = { httpMethod: 'POST', headers: {}, body: JSON.stringify({ conversation: convo, website: '', startedAt: Date.now() - 10000 }) };
  let sent = null, transportOpts = null;
  const env = { GMAIL_USER: 'owner@gmail.example', GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop', CHAT_EMAIL_TO: 'owner@gmail.example' };
  const ok = await handler(event, {}, { env,
    createTransport: (opts) => { transportOpts = opts; return { sendMail: async (mail) => { sent = mail; } }; } });
  assert.equal(JSON.parse(ok.body).emailed, true);
  assert.equal(JSON.parse(ok.body).provider, 'gmail');
  assert.equal(transportOpts.host, 'smtp.gmail.com');
  assert.equal(transportOpts.auth.pass, 'abcdefghijklmnop');
  assert.equal(sent.from, 'owner@gmail.example');
  assert.equal(sent.to, 'owner@gmail.example');
  assert.match(sent.subject, /myscape/);
  assert.match(sent.text, /Transcript:/);
  const status = await handler({ httpMethod: 'GET', headers: {} }, {}, { env });
  assert.equal(JSON.parse(status.body).emailConfigured, true);
  const queued = await handler(event, {}, { env: {} });
  assert.equal(JSON.parse(queued.body).reason, 'email_not_configured');
  const statusOff = await handler({ httpMethod: 'GET', headers: {} }, {}, { env: {} });
  assert.equal(JSON.parse(statusOff.body).emailConfigured, false);
});
test('reply-to only with consented visitor email', () => {
  assert.equal(buildEmail({ ...convo, lead: { ...convo.lead, email: 'visitor@example.test' } }).replyTo, 'visitor@example.test');
  assert.equal(buildEmail({ ...convo, lead: { ...convo.lead, email: 'visitor@example.test', consent: false } }).replyTo, undefined);
  assert.equal(buildEmail(convo).replyTo, undefined);
});
test('chat lead also saves to CRM Mongo; email still works if Mongo fails', async () => {
  const event = { httpMethod: 'POST', headers: { 'x-forwarded-for': '10.2.2.2' },
    body: JSON.stringify({ conversation: convo, website: '', startedAt: Date.now() - 10000 }) };
  const env = { GMAIL_USER: 'owner@gmail.example', GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop',
    CHAT_EMAIL_TO: 'owner@gmail.example', MONGODB_URI: 'mongodb+srv://fake.invalid/x' };
  const transport = { sendMail: async () => {} };
  let savedConvo = null;
  const ok = await handler(event, {}, { env, transport,
    saveToCrm: async (c) => { savedConvo = c; return { saved: true, brand: 'chiranthan-realty' }; } });
  assert.equal(JSON.parse(ok.body).emailed, true);
  assert.equal(JSON.parse(ok.body).savedToCrm, true);
  assert.equal(savedConvo.id, convo.id);
  const mongoDown = await handler(event, {}, { env, transport,
    saveToCrm: async () => ({ saved: false, reason: 'mongo_failed' }) });
  assert.equal(JSON.parse(mongoDown.body).emailed, true);
  assert.equal(JSON.parse(mongoDown.body).savedToCrm, false);
  const emailOff = await handler(event, {}, { env: { MONGODB_URI: env.MONGODB_URI },
    saveToCrm: async () => ({ saved: true, brand: 'chiranthan-realty' }) });
  assert.equal(JSON.parse(emailOff.body).savedToCrm, true);
  assert.equal(JSON.parse(emailOff.body).emailed, false);
  const status = await handler({ httpMethod: 'GET', headers: {} }, {}, { env });
  assert.equal(JSON.parse(status.body).crmConfigured, true);
});
