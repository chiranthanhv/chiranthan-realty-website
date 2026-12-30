// Pure conversational engine. All copy, keywords and templates come from
// src/data/chatbot.json; project/FAQ/document/blog facts come from the
// grouped JSON knowledge payload built at Astro build time. No facts here.
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\u0C80-\u0CFF ]/g, ' ').replace(/\s+/g, ' ').trim();
const fill = (t, v) => String(t || '').replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));
const inr = (n) => '₹' + Math.round(Number(n)).toLocaleString('en-IN');
function lev(a, b) {
  const m = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) m[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return m[a.length][b.length];
}
const hasPhrase = (text, phrases) => (phrases || []).some((p) => {
  const q = norm(p); return q && (text === q || text.includes(' ' + q + ' ') || text.startsWith(q + ' ') || text.endsWith(' ' + q) || text.includes(q));
});
export function parseBudget(text) {
  const t = String(text || '').toLowerCase().replace(/,/g, '');
  const m = t.match(/([\d.]+)\s*(crore|cr|lakh|lac|l)?/);
  if (!m) return null;
  let n = parseFloat(m[1]); if (!isFinite(n) || n <= 0) return null;
  if (m[2] === 'crore' || m[2] === 'cr') n *= 1e7;
  else if (m[2]) n *= 1e5;
  else if (n < 1000) n *= 1e5; // "50" in budget context = 50 lakh
  return Math.round(n);
}
export function parsePhone(text) {
  const d = String(text || '').replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '').replace(/^0(?=\d{10}$)/, '');
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}
export function parseDate(text) {
  const t = String(text || '').trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return t;
  m = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}
export function emiAmount(principal, annualRatePercent, years) {
  const r = annualRatePercent / 1200, n = years * 12;
  if (!principal || !n) return 0;
  return r === 0 ? principal / n : principal * r * Math.pow(1 + r, n) / (Math.pow(1 + r, n) - 1);
}
export function createChatbot(data) {
  const cfg = data.chatbot, projects = data.projects || [];
  const byId = Object.fromEntries(projects.map((p) => [p.id, p]));
  const T = (key, lang, vars = {}) => {
    const t = cfg.templates[key];
    return fill(typeof t === 'string' ? t : (t?.[lang] || t?.en || ''), vars);
  };
  function findProject(text, state) {
    for (const p of projects) {
      const aliases = [p.id, p.name, p.shortName, ...(cfg.projectAliases?.[p.id] || [])];
      if (hasPhrase(text, aliases)) return p;
    }
    const words = text.split(' ').filter((w) => w.length >= 5);
    for (const p of projects) for (const a of [p.id, ...(cfg.projectAliases?.[p.id] || [])])
      for (const w of words) if (lev(w, norm(a).replace(/ /g, '')) <= 2) return p;
    return state?.projectId ? byId[state.projectId] : null;
  }
  const projectButtons = () => projects.map((p) => ({ id: 'project:' + p.id, label: p.shortName, text: p.shortName }));
  const mainButtons = () => cfg.quickReplies.map((q) => ({ id: q.id, label: q.label, text: q.text }));
  function priceExtra(p) {
    const bits = [];
    if (p.id === 'myscape') bits.push('The usual 30×40 is 9×12 m = 1,163 sq ft ≈ ₹47.68 lakh.');
    if (p.loanTieUp?.length) bits.push(T('loanTieUp', 'en', { name: p.shortName, banks: p.loanTieUp.join(' & ') }) + ' T&C apply, subject to bank approval.');
    if (p.facing) bits.push(p.facingText || '');
    return bits.filter(Boolean).join(' ');
  }
  function answerProject(p, intent, lang) {
    const vars = { name: p.name, location: p.location || 'Location on enquiry', approvalLabel: p.approvalLabel || '', priceLabel: p.priceLabel || 'Price on enquiry', priceNote: p.priceNote || '', extra: priceExtra(p), distances: (p.distances || []).join(' · '), pinNote: p.pinNote || '', sizes: p.sizesLabel || 'On enquiry', facingText: p.facingText || 'Facing options are confirmed on enquiry for current availability.' };
    let text, links = [];
    if (p.projectStatus === 'booked' && ['availability', 'brochure'].includes(intent)) {
      text = T('booked', lang, vars);
    } else if (intent === 'location') {
      text = T('location', lang, vars);
      if (p.mapHref) links.push({ label: 'Open map / directions', href: p.mapHref });
      links.push({ label: 'View on project map', href: '/#map' });
    } else if (intent === 'brochure') {
      if (p.brochure) { text = T('brochure', lang, vars); links.push({ label: p.shortName + ' brochure (PDF)', href: p.brochure }); }
      else text = T('brochureNone', lang, vars);
    } else if (intent === 'availability') text = T('availability', lang, vars);
    else if (intent === 'facing') text = T('facing', lang, vars);
    else if (intent === 'size') text = T('size', lang, vars);
    else if (p.projectStatus === 'booked') text = T('booked', lang, vars);
    else text = T(p.priceVisibility === 'public' && p.pricePerSqft ? 'pricePublic' : 'priceEnquiry', lang, vars);
    return { text, links, quickReplies: [
      { id: 'visit', label: 'Book site visit', text: 'Book a site visit for ' + p.shortName },
      { id: 'brochure', label: 'Brochure', text: p.shortName + ' brochure' },
      { id: 'location', label: 'Location', text: p.shortName + ' location' },
      { id: 'human', label: 'Talk to Chiranthan', text: 'Talk to Chiranthan' }] };
  }
  function fuzzyItems(text, items, fields) {
    const words = new Set(text.split(' ').filter((w) => w.length > 2));
    let best = null, score = 0;
    for (const item of items || []) {
      const hay = norm(fields.map((f) => item[f] || '').join(' '));
      let s = 0; for (const w of words) if (hay.includes(w)) s++;
      if (s > score) { score = s; best = item; }
    }
    return score >= 2 ? best : null;
  }
  function leadStepResponse(state, lang) {
    const step = cfg.leadFlow.steps[state.leadStep];
    if (!step) return null;
    return { text: step.prompt[lang] || step.prompt.en, quickReplies: step.type === 'project' ? projectButtons() : [{ id: 'skip', label: 'Skip', text: 'skip' }], awaitingConsent: step.type === 'consent', state };
  }
  function handleLeadInput(raw, text, state, lang) {
    const step = cfg.leadFlow.steps[state.leadStep];
    const lead = { ...state.lead };
    const skip = text === 'skip';
    if (step.type === 'project') {
      const p = findProject(text, {});
      if (!p && !skip) return { text: T('chooseProject', lang), quickReplies: projectButtons(), state };
      lead.projectId = p?.id || null; state.projectId = lead.projectId;
    } else if (step.type === 'phone') {
      const phone = parsePhone(raw);
      if (!phone) return { text: cfg.leadFlow.invalidPhone[lang] || cfg.leadFlow.invalidPhone.en, quickReplies: [], state };
      lead.phone = phone;
    } else if (step.type === 'budget') lead.budget = skip ? null : parseBudget(raw);
    else if (step.type === 'date') {
      if (!skip && !parseDate(raw)) return { text: cfg.leadFlow.invalidDate[lang] || cfg.leadFlow.invalidDate.en, quickReplies: [{ id: 'skip', label: 'Skip', text: 'skip' }], state };
      lead.visitDate = skip ? null : parseDate(raw);
    } else if (step.type === 'consent') {
      if (raw !== '__consent__') return leadStepResponse(state, lang);
      lead.consent = true;
      const done = { ...state, lead, leadStep: null, status: 'lead' };
      const p = byId[lead.projectId];
      return { text: fill(cfg.leadFlow.complete[lang] || cfg.leadFlow.complete.en, { name: lead.name || '', projectName: p?.name || 'your selected project', phone: lead.phone || '' }),
        quickReplies: mainButtons(), action: 'lead-complete', lead: { ...lead, source: 'website', status: 'new' }, state: done };
    } else {
      if (!skip && step.required && !raw.trim()) return leadStepResponse(state, lang);
      lead[step.id] = skip ? null : raw.trim().slice(0, 200);
    }
    const next = { ...state, lead, leadStep: state.leadStep + 1 };
    return leadStepResponse(next, lang);
  }
  function respond(rawInput, prevState) {
    const raw = String(rawInput || '').slice(0, 1000);
    const text = norm(raw);
    let state = { lang: 'en', projectId: null, leadStep: null, lead: {}, status: 'open', ...(prevState || {}) };
    let lang = state.lang || 'en';
    if (hasPhrase(text, cfg.intents.kannada) || /[\u0C80-\u0CFF]/.test(raw)) lang = 'kn';
    if (hasPhrase(text, cfg.intents.english)) lang = 'en';
    state = { ...state, lang };
    if (state.leadStep !== null && state.leadStep !== undefined) return handleLeadInput(raw, text, state, lang);
    const project = findProject(text, state);
    if (project) state.projectId = project.id;
    const intent = (name) => hasPhrase(text, cfg.intents[name]);
    if (text === 'kannada' || raw.toLowerCase().includes('kannadadalli'))
      return { text: cfg.templates.languageKn, quickReplies: mainButtons(), state };
    if (intent('english') && text.length < 30)
      return { text: cfg.templates.languageEn, quickReplies: mainButtons(), state };
    if (intent('human'))
      return { text: T('human', lang), quickReplies: mainButtons(), action: 'handoff', state: { ...state, status: 'handoff' } };
    if (intent('visit')) {
      const start = { ...state, leadStep: project ? 1 : 0, lead: { projectId: project?.id || null } };
      const first = leadStepResponse(start, lang);
      return { ...first, text: (cfg.leadFlow.intro[lang] || cfg.leadFlow.intro.en) + '\n' + first.text };
    }
    if (intent('emi')) {
      const p = project || byId[cfg.emiDefaults.defaultProjectId];
      const amountMatch = text.match(/([\d.]+)\s*(lakh|lac|crore|cr)/);
      const yearsMatch = text.match(/(\d{1,2})\s*(year|years|yr)/);
      let principal;
      if (amountMatch) principal = parseBudget(amountMatch[0]);
      else if (p?.pricePerSqft) principal = p.pricePerSqft * cfg.emiDefaults.defaultSizeSqft * (1 - cfg.emiDefaults.downPaymentPercent / 100);
      else principal = 3000000;
      const years = yearsMatch ? Math.min(30, Math.max(1, +yearsMatch[1])) : cfg.emiDefaults.years;
      const rate = cfg.emiDefaults.annualRatePercent;
      const loanNote = p?.loanTieUp?.length ? T('loanTieUp', lang, { name: p.shortName, banks: p.loanTieUp.join(' & ') }) : T('loanGeneral', lang);
      return { text: T('emi', lang, { loan: Math.round(principal).toLocaleString('en-IN'), rate, years, emi: Math.round(emiAmount(principal, rate, years)).toLocaleString('en-IN'), loanNote }),
        quickReplies: mainButtons(), state };
    }
    if (intent('documents')) {
      const specific = fuzzyItems(text, data.documents, ['title', 'body']);
      const list = specific ? `• ${specific.title}: ${specific.body}` : (data.documents || []).map((d) => `• ${d.title}: ${d.body}`).join('\n');
      return { text: T('documents', lang, { documents: list }), links: [{ label: 'Read document guides', href: '/blog/' }], quickReplies: mainButtons(), state };
    }
    for (const name of ['brochure', 'location', 'availability', 'facing', 'size', 'price']) {
      if (intent(name)) {
        if (!project) return { text: T('chooseProject', lang), quickReplies: projectButtons(), state: { ...state, pendingIntent: name } };
        return { ...answerProject(project, name, lang), state };
      }
    }
    if (state.pendingIntent && project) {
      const pending = state.pendingIntent;
      return { ...answerProject(project, pending, lang), state: { ...state, pendingIntent: null } };
    }
    if (intent('projects') || text === 'projects') {
      const lines = projects.map((p) => fill(cfg.templates.projectLine, { name: p.name, location: p.location || 'Location on enquiry', approvalLabel: p.approvalLabel || '', priceLabel: p.priceLabel || 'Price on enquiry' })).join('\n');
      return { text: T('projectsList', lang, { projects: lines }), quickReplies: projectButtons(), state };
    }
    if (project && text.split(' ').length <= 4) return { ...answerProject(project, 'price', lang), state };
    const faq = fuzzyItems(text, data.faq, ['question', 'answer']);
    if (faq) return { text: faq.answer, quickReplies: mainButtons(), state };
    const post = fuzzyItems(text, data.blog, ['title', 'category', 'excerpt']);
    if (post && (intent('blog') || text.split(' ').length >= 3))
      return { text: T('blog', lang, { title: post.title, category: post.category }), links: [{ label: post.title, href: '/blog/' + post.slug + '/' }], quickReplies: mainButtons(), state };
    if (intent('bye')) return { text: T('bye', lang), quickReplies: mainButtons(), action: 'end-chat', state };
    if (intent('thanks')) return { text: T('thanks', lang), quickReplies: mainButtons(), state };
    if (intent('greeting') || !text)
      return { text: cfg.greeting[lang] || cfg.greeting.en, quickReplies: mainButtons(), state };
    return { text: T('fallback', lang), quickReplies: mainButtons(), state };
  }
  return { respond, greeting: (lang = 'en') => cfg.greeting[lang] || cfg.greeting.en, quickReplies: mainButtons };
}
