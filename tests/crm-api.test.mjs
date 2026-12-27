import test from 'node:test';
import assert from 'node:assert/strict';
import { handler, saveChatLeadToMongo } from '../netlify/functions/crm-api.mjs';

// In-memory fake of the MongoDB surface crm-api uses (same as crm-pwa tests).
function fakeDb() {
  const cols = new Map();
  const match = (d, f) => Object.entries(f).every(([k, v]) => d[k] === v);
  return {
    _cols: cols,
    collection(name) {
      if (!cols.has(name)) cols.set(name, new Map());
      const m = cols.get(name);
      return {
        find: (f = {}) => ({ toArray: async () => [...m.values()].filter((d) => match(d, f)).map((d) => structuredClone(d)) }),
        findOne: async (f) => { const d = [...m.values()].find((x) => match(x, f)); return d ? structuredClone(d) : null; },
        updateOne: async (f, u, { upsert } = {}) => {
          if (m.has(f._id) || upsert) m.set(f._id, { ...(m.get(f._id) || {}), ...structuredClone(u.$set) });
          return { acknowledged: true };
        },
        createIndex: async () => 'idx',
      };
    },
  };
}
const env = {
  MONGODB_URI: 'mongodb+srv://fake.invalid/chiranthan_crm',
  CRM_API_SECRET: 'test-secret-at-least-32-characters-long',
  CRM_ADMIN_PIN: '123456',
};
const ev = (method, action, { body, token, params = {} } = {}) => ({
  httpMethod: method, path: '/.netlify/functions/crm-api',
  queryStringParameters: { action, ...params },
  headers: { host: 'example.test', 'x-forwarded-for': '10.1.1.1', ...(token ? { authorization: `Bearer ${token}` } : {}) },
  body: body ? JSON.stringify(body) : '',
});
const parse = (r) => JSON.parse(r.body);

test('crm health configured boolean, auth, sync brand isolation', async () => {
  assert.deepEqual(parse(await handler(ev('GET', 'health'), {}, { env: {} })), { ok: true, configured: false });
  const db = fakeDb(); const deps = { env, getDb: async () => db };
  assert.equal(parse(await handler(ev('GET', 'health'), {}, deps)).configured, true);
  assert.equal((await handler(ev('POST', 'auth', { body: { pin: '000000' } }), {}, deps)).statusCode, 401);
  const token = parse(await handler(ev('POST', 'auth', { body: { pin: '123456' } }), {}, deps)).token;
  const lead = { id: 'l1', name: 'Buyer', phone: '9876543210', status: 'new', updatedAt: '2026-12-27T01:00:00.000Z' };
  await handler(ev('POST', 'sync', { token, body: { brand: 'chiranthan-realty', changes: { leads: [lead] } } }), {}, deps);
  const cr = parse(await handler(ev('GET', 'sync', { token, params: { brand: 'chiranthan-realty' } }), {}, deps));
  const slv = parse(await handler(ev('GET', 'sync', { token, params: { brand: 'slv' } }), {}, deps));
  assert.equal(cr.state.leads.length, 1);
  assert.equal(slv.state.leads.length, 0);
});

test('chat lead saves to Mongo leads collection (mock)', async () => {
  const db = fakeDb();
  const convo = {
    id: 'chat-9', sourceSite: 'chiranthan-realty', createdAt: '2026-12-27T00:00:00.000Z',
    messages: [{ role: 'user', text: 'MySthala price?' }],
    lead: { name: 'Chat Buyer', phone: '9876543210', projectId: 'mysthala', consent: true },
  };
  assert.deepEqual(await saveChatLeadToMongo(convo, env, { getDb: async () => db }),
    { saved: true, brand: 'chiranthan-realty' });
  const docs = [...db._cols.get('leads').values()];
  assert.equal(docs[0].data.transcriptSummary, 'MySthala price?');
  assert.equal(docs[0].data.source, 'website-chatbot');
});
