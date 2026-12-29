import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import {
  listLocalFeedbackTickets,
  removeLocalFeedbackTicket,
  retryFeedbackTicket,
  submitFeedbackTicket,
} from '../src/services/feedbackService.js';

const scope = 'shop:one';
const report = {
  scope, ticketType: 'bug', subject: ' กล้องไม่เปิด ', message: ' กดปุ่มสแกนแล้วจอดำ ',
};
const submissions = [];

function mockInbox(error = null) {
  return {
    from(table) {
      assert.equal(table, 'support_tickets');
      return {
        insert(body) {
          submissions.push(body);
          const response = Promise.resolve({ error });
          response.abortSignal = () => response;
          return response;
        },
      };
    },
  };
}

const storageDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
beforeEach(() => {
  submissions.length = 0;
  const data = new Map();
  Object.defineProperty(globalThis, 'sessionStorage', {
    value: {
      getItem: key => data.get(key),
      setItem: (key, value) => data.set(key, value),
    },
    configurable: true,
  });
});

afterEach(() => {
  if (storageDescriptor) Object.defineProperty(globalThis, 'sessionStorage', storageDescriptor);
  else delete globalThis.sessionStorage;
  delete globalThis.window;
});

test('Feedback uses only public ticket columns, optional identity and no URL or implicit email', async () => {
  globalThis.window = {
    location: { pathname: '/shop/private', search: '?pair=123' },
    navigator: { userAgent: 'Chrome/123 private-test' },
    innerWidth: 400, innerHeight: 820,
  };
  const result = await submitFeedbackTicket({
    ...report, currentView: 'pos', reporterEmail: 'private', storeId: 'private', userId: 'private',
  }, mockInbox());
  assert.equal(result.syncedToCloud, true);
  assert.deepEqual(submissions[0], {
    id: result.ticket.id, app_version: 'beta-2.0', ticket_type: 'bug', severity: 'normal',
    subject: report.subject.trim(), message: report.message.trim(), reporter_name: '',
    contact_info: '', device_info: {}, page_path: '',
  });
  await submitFeedbackTicket({
    ...report, currentView: 'pos', includeDeviceInfo: true, ticketType: 'feature', severity: 'high',
  }, mockInbox());
  assert.equal(submissions[1].severity, 'normal');
  assert.deepEqual(submissions[1].device_info, { browser: 'Chrome', screen: '400x820', view: 'pos' });
  assert.equal(submissions[1].page_path, 'pos');
  assert.equal(JSON.stringify(submissions).includes('private'), false);
});

test('Feedback retry sends one stable ID, isolates accounts and clears sensitive fields on success', async () => {
  const failed = await submitFeedbackTicket({ ...report, contactInfo: 'LINE example' }, mockInbox({ message: 'private-project-error' }));
  assert.equal(failed.syncedToCloud, false);
  assert.equal(failed.savedLocally, true);
  assert(!failed.error.includes('private-project-error'));
  const { id } = failed.ticket;
  assert.equal(listLocalFeedbackTickets('shop:two').length, 0);
  assert.equal((await retryFeedbackTicket('shop:two', id, mockInbox())).ok, false);
  assert.equal(listLocalFeedbackTickets(scope)[0].contact_info, 'LINE example');
  const sent = await retryFeedbackTicket(scope, id, mockInbox());
  assert.equal(sent.syncedToCloud, true);
  assert.deepEqual(submissions[1], submissions[0]);
  assert.equal(listLocalFeedbackTickets(scope).length, 1);
  assert.equal(listLocalFeedbackTickets(scope)[0].message, undefined);
  assert.equal(listLocalFeedbackTickets(scope)[0].contact_info, undefined);
  assert.equal((await retryFeedbackTicket(scope, id, mockInbox())).ok, false);
  assert.equal(submissions.length, 2);
});

test('Feedback recognizes an already committed retry only for duplicate primary key', async () => {
  const duplicate = { code: '23505', message: 'duplicate constraint "support_tickets_pkey"' };
  const first = await submitFeedbackTicket(report, mockInbox(duplicate));
  assert.equal(first.syncedToCloud, false);
  const other = await retryFeedbackTicket(scope, first.ticket.id, mockInbox({ ...duplicate, message: 'duplicate other' }));
  assert.equal(other.syncedToCloud, false);
  const retried = await retryFeedbackTicket(scope, first.ticket.id, mockInbox(duplicate));
  assert.equal(retried.syncedToCloud, true);
  assert.equal(new Set(submissions.map(t => t.id)).size, 1);
});

test('Feedback never claims local success if both delivery and storage fail', async () => {
  sessionStorage.setItem = () => { throw Error('quota'); };
  const failed = await submitFeedbackTicket(report, mockInbox({ message: 'offline' }));
  assert.equal(failed.ok, false);
  assert.equal(listLocalFeedbackTickets(scope).length, 0);
  const success = await submitFeedbackTicket(report, mockInbox());
  assert.equal(success.syncedToCloud, true);
  assert.equal(success.savedLocally, false);
});

test('An offline report stays in the tab until the sender explicitly retries online', async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  try {
    const connection = { onLine: false };
    Object.defineProperty(globalThis, 'navigator', { value: connection, configurable: true });
    const waiting = await submitFeedbackTicket(report, mockInbox());
    assert.equal(waiting.syncedToCloud, false);
    assert.equal(waiting.savedLocally, true);
    assert.equal(submissions.length, 0);
    connection.onLine = true;
    const retried = await retryFeedbackTicket(scope, waiting.ticket.id, mockInbox());
    assert.equal(retried.syncedToCloud, true);
    assert.equal(submissions.length, 1);
    assert.equal(submissions[0].id, waiting.ticket.id);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'navigator', previous);
    else delete globalThis.navigator;
  }
});

test('Feedback validates inputs before delivery and allows discarding unsent reports', async () => {
  for (const invalid of [{ subject: ' ' }, { message: '' }, { message: 'x'.repeat(2001) }, { ticketType: 'admin' }]) {
    assert.equal((await submitFeedbackTicket({ ...report, ...invalid }, mockInbox())).ok, false);
  }
  assert.equal(submissions.length, 0);
  const waiting = await submitFeedbackTicket(report, mockInbox({ message: 'offline' }));
  assert.equal(listLocalFeedbackTickets(scope).length, 1);
  assert.equal(removeLocalFeedbackTicket(scope, waiting.ticket.id), true);
  assert.deepEqual(listLocalFeedbackTickets(scope), []);
});

test('Supabase feedback submits a single insert compatible with the restricted inbox', async () => {
  const requests = [];
  const inbox = createClient('https://example.invalid', 'dummy-key', {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: {
      fetch: (url, init) => {
        requests.push({ url, init });
        return Promise.resolve(new Response(null, { status: 201 }));
      },
    },
  });
  const result = await submitFeedbackTicket(report, inbox);
  assert.equal(result.syncedToCloud, true);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].init.method, 'POST');
  assert.equal(new URL(requests[0].url).pathname, '/rest/v1/support_tickets');
  assert.equal(new URL(requests[0].url).searchParams.has('select'), false);
  const body = JSON.parse(requests[0].init.body);
  assert.deepEqual(Object.keys(body).sort(), [
    'app_version', 'contact_info', 'device_info', 'id', 'message', 'page_path',
    'reporter_name', 'severity', 'subject', 'ticket_type',
  ]);
});
