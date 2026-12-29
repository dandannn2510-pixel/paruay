// Read-only readiness check. Never upload photos, submit reports or print secrets.
import { loadEnv } from 'vite';
const env = loadEnv('production', process.cwd());
const origin = process.argv[2] || 'https://paruay-rosy.vercel.app';
async function check(label, url, test, options = {}) {
  try {
    const response = await fetch(url, {signal: AbortSignal.timeout(9000), redirect:'error', ...options});
    const result = response.ok && await test(response);
    if (!result) process.exitCode = 1;
    console.log(label, response.status, result ? 'OK' : 'CHECK');
  } catch (error) { process.exitCode = 1; console.log(label, error.cause?.code || error.name); }
}
const tests = [
  check('Public beta', new URL('/',origin), async r => (await r.text()).includes('พารวย')),
  check('PDF', new URL('/manual/paruay.pdf',origin), r => r.headers.get('content-type')?.includes('application/pdf'), {method:'HEAD'}),
  check('Shared label reader (configuration only)', new URL('/api/ai-analyze',origin), async r => {
    const data = await r.json();
    return data.configured && data.mode === 'shared_proxy' && data.dailyLimitGlobal > 0;
  })
];
if (env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY) {
  const db = (label, path, test) => check(label, new URL(path,env.VITE_SUPABASE_URL), test,
    {headers:{apikey:env.VITE_SUPABASE_ANON_KEY}});
  tests.push(
    db('Configured Supabase auth', '/auth/v1/health', r => r.headers.get('content-type')?.includes('application/json')),
    db('Configured Supabase system health', '/rest/v1/system_health?select=id&limit=1', async r => (await r.json())?.[0]?.id === 1),
    db('Beta storefront function (005)', '/rest/v1/rpc/public_store_by_slug?p_slug=paruay-readiness-check&select=id&limit=0',
      async r => Array.isArray(await r.json()))
  );
  // A public client should be denied access to private tables. A denial alone
  // cannot confirm migrations. Report only explicit schema errors or public grants.
  async function checkPrivateSchema(label, path) {
    try {
      const response = await fetch(new URL(path,env.VITE_SUPABASE_URL), {
        headers:{apikey:env.VITE_SUPABASE_ANON_KEY}, redirect:'error', signal:AbortSignal.timeout(9000)
      });
      const code = (await response.json())?.code;
      if ([401,403].includes(response.status) && code === '42501') {
        console.log(label, 'private, confirm migration separately');
        return;
      }
      console.log(label, response.status, code || (response.ok ? 'unexpected public read access' : 'unknown'), 'CHECK');
      process.exitCode = 1;
    } catch (error) {
      process.exitCode = 1;
      console.log(label, error.cause?.code || error.name);
    }
  }
  tests.push(
    checkPrivateSchema('Feedback (004)', '/rest/v1/support_tickets?select=ticket_type,severity,device_info&limit=0'),
    checkPrivateSchema('Label quota (006)', '/rest/v1/beta_ai_counters?select=scope&limit=0'),
    checkPrivateSchema('Admin signal (008)', '/rest/v1/admin_live_signal?select=topic&limit=0'),
    checkPrivateSchema('Checkout (007)', '/rest/v1/sales?select=track_stock,payment_parts,reversed_at&limit=0')
  );
} else { console.log('Supabase missing'); process.exitCode=1; }
await Promise.all(tests);
