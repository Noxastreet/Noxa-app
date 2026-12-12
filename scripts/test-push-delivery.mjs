import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

function loadHandler(file, admin, fetcher = async () => { throw new Error('Unexpected network request'); }) {
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  let handler;
  const deno = {
    env: { get: key => ({ SUPABASE_URL: 'https://example.invalid', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-key' })[key] },
    serve: callback => { handler = callback; },
  };
  new Function('require', 'exports', 'Deno', 'fetch', code)(
    id => { assert.equal(id, '@supabase/supabase-js'); return { createClient: () => admin }; },
    {}, deno, fetcher,
  );
  return handler;
}

const request = (body, headers) => new Request('https://example.invalid', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
});

let preference = { user_id: 'driver', push_enabled: false, social_enabled: false };
let registrations = 0;
const register = loadHandler('supabase/functions/push-device/index.ts', {
  auth: { getUser: async token => token === 'synthetic-token' ? { data: { user: { id: 'driver' } } } : { data: {}, error: {} } },
  from(table) {
    return { async upsert(row, options) {
      if (table === 'push_devices') { registrations += 1; return { error: null }; }
      assert.equal(table, 'notification_preferences');
      assert.deepEqual(row, { user_id: 'driver' });
      assert.deepEqual(options, { onConflict: 'user_id', ignoreDuplicates: true });
      preference ??= { ...row, push_enabled: true, social_enabled: true };
      return { error: null };
    } };
  },
});
const registration = { action: 'register', expo_push_token: 'ExpoPushToken[synthetic-device-token]', platform: 'ios', project_id: 'synthetic-project', app_id: 'com.karaketidis.noxa' };
assert.equal((await register(request(registration, { Authorization: 'Bearer invalid' }))).status, 401);
assert.equal(registrations, 0);
assert.equal((await register(request(registration, { Authorization: 'Bearer synthetic-token' }))).status, 200);
assert.equal(preference.push_enabled, false);
assert.equal(preference.social_enabled, false);
preference = null;
assert.equal((await register(request(registration, { Authorization: 'Bearer synthetic-token' }))).status, 200);
assert.equal(preference.push_enabled, true);
assert.equal(registrations, 2);

let ticketIds = ['ticket-a', 'ticket-b', 'ticket-c', 'ticket-a'];
let networkCalls = 0;
let payload = { data: { 'ticket-a': { status: 'ok' }, 'ticket-b': { status: 'error' } } };
let httpOk = true;
const receipts = loadHandler('supabase/functions/push-notification/index.ts', {
  async rpc(name) { assert.equal(name, 'noxa_get_push_webhook_secret'); return { data: 'synthetic-webhook-secret' }; },
  from(table) {
    assert.equal(table, 'notifications');
    return { select(columns) {
      assert.equal(columns, 'push_ticket_ids');
      return { eq(key, value) {
        assert.equal(key, 'id'); assert.equal(value, 'synthetic-notification');
        return { maybeSingle: async () => ({ data: { push_ticket_ids: ticketIds } }) };
      } };
    } };
  },
}, async (url, options) => {
  networkCalls += 1;
  assert.equal(url, 'https://exp.host/--/api/v2/push/getReceipts');
  assert.deepEqual(JSON.parse(options.body), { ids: ['ticket-a', 'ticket-b', 'ticket-c'] });
  return { ok: httpOk, json: async () => payload };
});
const body = { action: 'check_receipts', notification_id: 'synthetic-notification' };
const headers = { 'x-noxa-push-secret': 'synthetic-webhook-secret' };
assert.equal((await receipts(request(body, {}))).status, 401);
assert.equal(networkCalls, 0);
const valid = await receipts(request(body, headers));
assert.equal(valid.status, 200);
assert.deepEqual(await valid.json(), { success: true, checked: 3, accepted_by_provider: 1, rejected: 1, unavailable: 1 });
httpOk = false;
assert.equal((await receipts(request(body, headers))).status, 502);
httpOk = true;
payload = { data: {}, errors: [{ code: 'synthetic' }] };
assert.equal((await receipts(request(body, headers))).status, 502);
ticketIds = [];
const noIds = await receipts(request(body, headers));
assert.deepEqual(await noIds.json(), { success: true, checked: 0, accepted_by_provider: 0, rejected: 0, unavailable: 0 });
assert.equal(networkCalls, 3);
console.log('Push delivery and preference behavior: PASS (mocked network and database)');
