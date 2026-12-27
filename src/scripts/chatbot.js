// Chat widget UI. Loaded lazily on first launcher interaction.
// Copy/facts come from the embedded JSON payload (chatbot.json + grouped
// project/FAQ/document/blog JSON). Transcript is kept in sessionStorage and
// queued in localStorage until the email endpoint confirms delivery.
import { createChatbot } from '../lib/chatbot-engine.js';

const root = document.getElementById('chatbot');
if (root && !root.dataset.ready) {
  root.dataset.ready = '1';
  const data = JSON.parse(document.getElementById('chatbotData').textContent);
  const cfg = data.chatbot, L = cfg.labels;
  const bot = createChatbot(data);
  const $ = (s) => root.querySelector(s);
  const launcher = $('#chatLauncher'), panel = $('#chatPanel'), msgs = $('#chatMessages'),
    quick = $('#chatQuick'), form = $('#chatForm'), input = $('#chatInput'),
    consentBar = $('#chatConsent'), consentBox = $('#chatConsentBox'), consentBtn = $('#chatConsentBtn'),
    statusEl = $('#chatStatus');
  const storeKey = 'chatbot:' + cfg.sourceSite;
  const queueKey = storeKey + ':queue';
  let convo;
  try { convo = JSON.parse(sessionStorage.getItem(storeKey)); } catch { convo = null; }
  if (!convo || !convo.id) {
    convo = { id: 'chat-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
      sourceSite: cfg.sourceSite, pageUrl: location.href, language: 'en', messages: [],
      lead: null, siteVisit: null, status: 'open', createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(), startedAt: Date.now() };
  }
  let state = convo.state || { lang: 'en', projectId: null, leadStep: null, lead: {} };
  const save = () => { convo.state = state; convo.updatedAt = new Date().toISOString();
    try { sessionStorage.setItem(storeKey, JSON.stringify(convo)); } catch {} };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function addMsg(role, text, links) {
    const div = document.createElement('div');
    div.className = 'chat-msg ' + role;
    div.innerHTML = esc(text).replace(/\n/g, '<br>');
    if (links?.length) {
      const wrap = document.createElement('div'); wrap.className = 'chat-links';
      for (const l of links) {
        const a = document.createElement('a'); a.href = l.href; a.textContent = l.label;
        if (/^https?:/.test(l.href) || l.href.endsWith('.pdf')) { a.target = '_blank'; a.rel = 'noopener'; }
        wrap.appendChild(a);
      }
      div.appendChild(wrap);
    }
    msgs.appendChild(div); msgs.scrollTop = msgs.scrollHeight;
    return div;
  }
  function renderQuick(list) {
    quick.innerHTML = '';
    for (const q of list || []) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = q.label;
      b.addEventListener('click', () => send(q.text));
      quick.appendChild(b);
    }
  }
  function transcriptText() {
    const lines = convo.messages.map((m) => (m.role === 'user' ? 'Visitor' : 'Assistant') + ': ' + m.text);
    if (convo.lead) lines.push('', 'Lead: ' + JSON.stringify(convo.lead));
    return lines.join('\n');
  }
  function whatsappHref() {
    const summary = transcriptText().slice(0, 1200);
    return 'https://wa.me/' + data.site.whatsappNumber + '?text=' + encodeURIComponent('Hello, I was chatting on your website.\n' + summary);
  }
  async function emailChat(reason) {
    statusEl.textContent = L.emailSending;
    const payload = { conversation: { ...convo, status: reason }, website: $('#chatHoneypot').value, startedAt: convo.startedAt };
    try {
      const res = await fetch(cfg.email.endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
      const out = await res.json().catch(() => ({}));
      if (res.ok && out.emailed) {
        convo.status = 'emailed'; statusEl.textContent = L.emailSent;
        try { localStorage.removeItem(queueKey); } catch {}
      } else {
        convo.status = 'queued';
        try { localStorage.setItem(queueKey, JSON.stringify(payload)); } catch {}
        statusEl.textContent = out.reason === 'email_not_configured' ? L.emailQueued : L.emailFailed;
      }
    } catch {
      convo.status = 'queued';
      try { localStorage.setItem(queueKey, JSON.stringify(payload)); } catch {}
      statusEl.textContent = L.emailFailed;
    }
    save();
  }
  async function send(raw) {
    const text = String(raw || '').trim();
    if (!text) return;
    if (text !== '__consent__') {
      addMsg('user', text);
      convo.messages.push({ role: 'user', text, createdAt: new Date().toISOString() });
    }
    const typing = addMsg('assistant typing', L.typing);
    await new Promise((r) => setTimeout(r, 320));
    const res = bot.respond(text, state);
    state = res.state || state;
    convo.language = state.lang || 'en';
    typing.remove();
    addMsg('assistant', res.text, res.links);
    convo.messages.push({ role: 'assistant', text: res.text, createdAt: new Date().toISOString() });
    renderQuick(res.quickReplies);
    consentBar.hidden = !res.awaitingConsent;
    if (res.awaitingConsent) { consentBox.checked = false; consentBtn.disabled = true; }
    if (res.lead) {
      convo.lead = { id: convo.id + '-lead', ...res.lead, createdAt: convo.createdAt, updatedAt: new Date().toISOString() };
      if (res.lead.visitDate) convo.siteVisit = { id: convo.id + '-visit', leadId: convo.lead.id,
        projectId: res.lead.projectId, visitDate: res.lead.visitDate, slot: null, status: 'requested',
        notes: '', createdAt: convo.createdAt, updatedAt: new Date().toISOString() };
    }
    save();
    if (res.action === 'lead-complete') emailChat('lead');
    else if (res.action === 'handoff') { emailChat('handoff'); window.open(whatsappHref(), '_blank', 'noopener'); }
    else if (res.action === 'end-chat') emailChat('end-chat');
    input.focus();
  }
  // Restore prior conversation in this tab session.
  if (convo.messages.length) {
    for (const m of convo.messages) addMsg(m.role, m.text);
    renderQuick(bot.quickReplies());
  } else {
    addMsg('assistant', bot.greeting(state.lang));
    convo.messages.push({ role: 'assistant', text: bot.greeting(state.lang), createdAt: new Date().toISOString() });
    renderQuick(bot.quickReplies()); save();
  }
  // Retry a queued transcript from an earlier visit.
  try {
    const queued = localStorage.getItem(queueKey);
    if (queued && convo.status !== 'emailed') {
      fetch(cfg.email.endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: queued })
        .then((r) => r.json().catch(() => ({})))
        .then((out) => { if (out.emailed) localStorage.removeItem(queueKey); })
        .catch(() => {});
    }
  } catch {}
  form.addEventListener('submit', (e) => { e.preventDefault(); const v = input.value; input.value = ''; send(v); });
  consentBox.addEventListener('change', () => { consentBtn.disabled = !consentBox.checked; });
  consentBtn.addEventListener('click', () => { if (consentBox.checked) { consentBar.hidden = true; send('__consent__'); } });
  $('#chatWhatsapp').addEventListener('click', () => window.open(whatsappHref(), '_blank', 'noopener'));
  $('#chatEnd').addEventListener('click', () => emailChat('end-chat'));
  $('#chatDownload').addEventListener('click', () => {
    const blob = new Blob([transcriptText()], { type: 'text/plain' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = convo.id + '-transcript.txt'; a.click(); URL.revokeObjectURL(a.href);
  });
  $('#chatClear').addEventListener('click', () => {
    try { sessionStorage.removeItem(storeKey); } catch {}
    location.reload();
  });
  const open = () => { panel.hidden = false; launcher.setAttribute('aria-expanded', 'true');
    document.body.classList.add('chat-open'); input.focus(); msgs.scrollTop = msgs.scrollHeight; };
  const close = () => { panel.hidden = true; launcher.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('chat-open'); launcher.focus(); };
  launcher.addEventListener('click', () => (panel.hidden ? open() : close()));
  $('#chatClose').addEventListener('click', close);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) close(); });
  if (root.dataset.autopen === '1') open();
}
