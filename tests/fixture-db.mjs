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

async function bootstrap(run = exec) {
  await run(`
    CREATE ROLE service_role;
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS UUID LANGUAGE SQL STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE SQL STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claims',true),'')::jsonb
    $$;
    CREATE TABLE auth.mfa_factors(user_id uuid,status text);
    CREATE TABLE auth.users (id UUID PRIMARY KEY, email TEXT, email_confirmed_at TIMESTAMPTZ);
    GRANT USAGE ON SCHEMA auth TO anon, authenticated;
    INSERT INTO auth.users VALUES ('${owner}', 'owner@example.org', now()), ('${other}', 'visitor@example.org', now());
  `);
  const names = readdirSync('migrations').filter(name => /^00[1-7]_.*\.sql$/.test(name) && !name.includes('rollback')).sort();
  assert.equal(names.length, 7);
  const transaction = process.argv.includes('--upgrade');
  for (const name of transaction ? names.slice(0,4) : names) {
    const source = readFileSync('migrations/' + name, 'utf8');
    await run(source.replace('CREATE EXTENSION IF NOT EXISTS "pgcrypto";', ''));
  }
  if (transaction) {
    const sql = readFileSync('node_modules/paruay-beta-upgrade.txt','utf8');
    await run(sql);
    console.log('Checked backup and combined upgrade');
  }
  await run(readFileSync('migrations/005_beta_admin.sql', 'utf8'));
  const live=readFileSync('migrations/008_admin_live.sql','utf8');
  await run(live);
  await run(live);
  for(const name of readdirSync('migrations').filter(n=>/^0(09|10|11)_.*\.sql$/.test(n)).sort()){
    await run(readFileSync('migrations/'+name,'utf8'));
  }
  console.log('Migrations 001–011 and reapplying 005 passed');
}

export { db, bootstrap, owner, other, ticket, exec, query, deny, asUser };
