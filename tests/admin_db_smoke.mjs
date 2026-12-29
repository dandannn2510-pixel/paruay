/**
 * Optional integration test. Run from project root with Node 22+.
 * npm install --no-save --package-lock=false @electric-sql/pglite@0.3.16
 * node tests/admin_db_smoke.mjs
 *
 * Only an in-memory database is used. Simulate the Supabase auth schema and
 * API roles, skipping pgcrypto installation (gen_random_uuid is built in).
 * Does not verify the deployed project's PostgREST, JWTs or API gateway.
 */
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite');
const db = new PGlite();
const owner = 'abc00000-0000-4000-a000-000000000000';
const other = 'abc11111-0000-4000-a000-000000000000';
const ticket = 'abc22222-0000-4000-a000-000000000000';
const exec = sql => db.exec(sql);
const query = async sql => (await db.query(sql)).rows;
const deny = (sql, code = '42501') => assert.rejects(exec(sql), e => e.code === code);
const asUser = id => exec(`
  RESET ROLE;
  SET ROLE ${id ? 'authenticated' : 'anon'};
  SELECT set_config('request.jwt.claim.sub', '${id || ''}', false);
`);

async function bootstrap() {
  await exec(`
    CREATE ROLE service_role;
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS UUID LANGUAGE SQL STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    CREATE TABLE auth.users (id UUID PRIMARY KEY, email TEXT, email_confirmed_at TIMESTAMPTZ);
    GRANT USAGE ON SCHEMA auth TO anon, authenticated;
    INSERT INTO auth.users VALUES ('${owner}', 'owner@example.org', now()), ('${other}', 'visitor@example.org', now());
  `);
  const names = readdirSync('migrations').filter(name => /^00[1-7]_.*\.sql$/.test(name) && !name.includes('rollback')).sort();
  assert.equal(names.length, 7);
  const transaction = process.argv.includes('--upgrade');
  for (const name of transaction ? names.slice(0,4) : names) {
    const source = readFileSync('migrations/' + name, 'utf8');
    await exec(source.replace('CREATE EXTENSION IF NOT EXISTS "pgcrypto";', ''));
  }
  if (transaction) {
    const sql = readFileSync('node_modules/paruay-beta-upgrade.txt','utf8');
    await exec(sql);
    console.log('Checked backup and combined upgrade');
  }
  await exec(readFileSync('migrations/005_beta_admin.sql', 'utf8'));
  const live=readFileSync('migrations/008_admin_live.sql','utf8');
  await exec(live);
  await exec(live);
  console.log('Migrations 001–008 and reapplying 005 passed');
}

const upsert = `
  INSERT INTO public.profiles (id, email, full_name, updated_at)
  VALUES ('${owner}', 'owner@example.org', 'ผู้ดูแล', now())
  ON CONFLICT (id) DO UPDATE SET id = excluded.id, email = excluded.email,
    full_name = excluded.full_name, updated_at = excluded.updated_at
`;
const overview = 'SELECT public.admin_beta_overview() AS result';
const inbox = 'SELECT public.admin_beta_inbox() AS result';
const save = dt => `SELECT public.admin_save_ticket('${ticket}', 'in_progress', 'note', '${dt}') AS result`;

async function createStore() {
  await asUser(owner);
  await exec(upsert);
  await deny('UPDATE public.profiles SET is_platform_admin = true');
  await deny(overview);
  await deny(inbox);
  const [row] = await query("SELECT id FROM public.create_store_with_owner('ทดสอบ','demo','grocery','owner@example.org')");
  await exec(`
    UPDATE public.stores SET online_store_enabled = true;
    INSERT INTO public.store_products(store_id, custom_name, publish_online)
      VALUES ('${row.id}', 'ขนม', true), ('${row.id}', 'private', false);
  `);
  return row.id;
}

async function checkStorefront(storeId) {
  await asUser(other);
  await deny('SELECT * FROM public.purchase_items');
  assert.equal((await query('SELECT * FROM public.stores')).length, 0);
  assert.equal((await query('SELECT * FROM public.store_products')).length, 0);
  await deny(inbox);
  await asUser();
  await deny(overview);
  await deny(inbox);
  await deny('SELECT * FROM public.stores');
  const [shop] = await query("SELECT * FROM public.public_store_by_slug('demo')");
  assert.equal(shop.name, 'ทดสอบ');
  assert.ok(!('pin_hash' in shop));
  const items = await query(`SELECT * FROM public.public_store_catalog('${storeId}')`);
  assert.equal(items.length, 1);
  assert.equal(items[0].custom_name, 'ขนม');
  assert.ok(!('purchase_cost_satang' in items[0]));
  assert.ok(!('stock_quantity' in items[0]));
  console.log('Tenant isolation and public storefront passed');
}

async function checkFeedback() {
  await asUser();
  const post = `
    INSERT INTO public.support_tickets
      (id, subject, message, ticket_type, severity, reporter_name, contact_info, page_path, device_info, app_version)
    VALUES ('${ticket}', 'หัวเรื่อง', 'ทดสอบ', 'bug', 'high', 'guest', '123', 'pos', '{"view":"pos"}', 'beta-2.0')
  `;
  await exec(post);
  await deny(post, '23505');
  await deny('SELECT * FROM public.support_tickets');
  await deny("INSERT INTO public.support_tickets(subject, message, admin_note) VALUES ('123', 'abc', 'fake')");
  await deny("INSERT INTO public.support_tickets(subject, message) VALUES ('', 'abc')");
  await deny("INSERT INTO public.support_tickets(subject, message) VALUES ('xx', repeat('z', 5001))");
  await asUser(other);
  await deny('SELECT * FROM public.support_tickets');
  await deny('SELECT public.admin_list_tickets()');
  await deny("UPDATE public.support_tickets SET status = 'closed'");
  await deny(save('2025-01-01'));
  console.log('Feedback submission, field validation and privacy passed');
}

async function checkAdmin() {
  await exec(`RESET ROLE; UPDATE public.profiles SET is_platform_admin = true WHERE id = '${owner}'`);
  await asUser(owner);
  await exec(upsert);
  const stats = (await query(overview))[0].result;
  assert.equal(stats.urgent, 1);
  assert.equal(stats.received7d, 1);
  assert.deepEqual(stats.issuesByPage, [{page:'pos', count:1}]);
  const [{ result }] = await query(inbox);
  assert.equal(result.total, 1);
  const date = result.tickets[0].updated_at;
  const filtered = "SELECT public.admin_beta_inbox('ทดสอบ','pending','bug','high',1) AS result";
  assert.equal((await query(filtered))[0].result.total, 1);
  assert.equal((await query(save(date)))[0].result.admin_note, 'note');
  await deny(save(date), 'P0002');
  assert.equal((await query(overview))[0].result.activity[0].status, 'in_progress');
  await exec(`
    RESET ROLE;
    INSERT INTO public.support_tickets(subject, message)
      SELECT 'row ' || i, 'message' FROM generate_series(1, 250) i
  `);
  await asUser(owner);
  const page = "SELECT public.admin_beta_inbox('','','','',13) AS result";
  assert.equal((await query(page))[0].result.tickets.length, 11);
  console.log('Admin stats, search, updates, stale writes, audit and pagination passed');
}

async function checkQuota(storeId) {
  const claim = `SELECT public.beta_claim_ai_scan('${storeId}') AS result`;
  const usage = 'SELECT public.beta_ai_usage_today() AS result';
  const setCount = async (scope, count) => {
    await exec(`RESET ROLE; UPDATE public.beta_ai_counters SET day_count = ${count} WHERE scope = '${scope}'`);
    await asUser(owner);
  };
  await asUser();
  await deny(claim);
  await deny(usage);
  await asUser(other);
  assert.equal((await query(claim))[0].result, 'forbidden');
  await deny(usage);
  await asUser(owner);
  await deny('SELECT * FROM public.beta_ai_counters');
  assert.equal((await query(usage))[0].result.used_today, 0);
  const claims = await query(claim + ' FROM generate_series(1, 6)');
  assert.deepEqual(claims.map(c => c.result), ['allowed', 'allowed', 'allowed', 'allowed', 'allowed', 'minute']);
  assert.equal((await query(usage))[0].result.used_today, 5);
  await setCount(owner, 30);
  assert.equal((await query(claim))[0].result, 'day');
  await setCount('global', 300);
  assert.equal((await query(claim))[0].result, 'global');
  await exec(`RESET ROLE; UPDATE public.beta_ai_counters SET day_start = day_start - 1, minute_start = minute_start - interval '1 day'`);
  await asUser(owner);
  assert.equal((await query(usage))[0].result.used_today, 0);
  assert.equal((await query(claim))[0].result, 'allowed');
  assert.equal((await query(usage))[0].result.used_today, 1);
  await exec('RESET ROLE; UPDATE auth.users SET email_confirmed_at = NULL');
  await asUser(owner);
  await deny(overview);
  assert.equal((await query(claim))[0].result, 'forbidden');
  console.log('Shared AI quota, daily rollover and unverified account restrictions passed');
}

try {
  await bootstrap();
  const storeId = await createStore();
  await checkStorefront(storeId);
  await checkSale(storeId);
  await checkFeedback();
  await checkAdmin();
  await asUser(null);
  await deny('SELECT * FROM public.admin_live_signal');
  await asUser(other);
  assert.equal((await query('SELECT * FROM public.admin_live_signal')).length,0);
  await asUser(owner);
  const rows=await query('SELECT * FROM public.admin_live_signal');
  assert.equal(rows.length,3);
  for (const row of rows) {
    assert.deepEqual(Object.keys(row),['topic','revision']);
    if (row.topic!=='quota') assert.ok(row.revision>0);
  }
  await deny('UPDATE public.admin_live_signal SET revision=0');
  await checkQuota(storeId);
  assert.equal((await query('SELECT * FROM public.admin_live_signal')).length,0);
  await exec('RESET ROLE');
  assert.ok((await query("SELECT revision FROM public.admin_live_signal WHERE topic='quota'"))[0].revision>0);
  console.log('Live signals verified for all topics, private to verified admins');
} finally {
  await db.close();
}

async function checkSale(id) {
  await asUser(owner);
  const [{id:prod}] = await query("UPDATE public.store_products SET stock_quantity=10 WHERE custom_name='private' RETURNING id");
  const sell = "SELECT public.record_sale_beta('"+id+"','test','bill',0,'cash',10000,5000,'staff','"+
    JSON.stringify([{store_product_id:prod,qty_sold:0.3125,unit_cost_satang:13000,line_total_satang:5000}])+
    "',true,'[]',now()) AS sale";
  const reverse = "SELECT public.reverse_sale_beta('"+id+"','test','refunded','คืนสินค้า',true)";
  const stock = async () => Number((await query("SELECT stock_quantity FROM public.store_products WHERE id='"+prod+"'"))[0].stock_quantity);
  await asUser(other);
  await deny(sell); await deny(reverse);
  await asUser(owner);
  assert.equal((await query(sell))[0].sale.duplicate,false);
  assert.equal((await query(sell))[0].sale.duplicate,true);
  assert.equal(await stock(),9.6875);
  assert.equal(Number((await query('SELECT cogs_satang FROM public.sales'))[0].cogs_satang),4063);
  await exec(reverse); await exec(reverse);
  assert.equal(await stock(),10);
  assert.equal((await query('SELECT status FROM public.sales'))[0].status,'refunded');
  await exec(sell.replace("'test'","'noStock'").replace("true,'[]'","false,'[]'"));
  assert.equal(await stock(),10);
  console.log('Weighted checkout, idempotent reversal, no-stock mode and access controls passed');
}
