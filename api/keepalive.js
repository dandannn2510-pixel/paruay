// Vercel Serverless Function: /api/keepalive
// Purpose: Prevents Supabase Free Tier from auto-pausing after 7 days of inactivity
// by executing a minimal read query on a schedule (vercel.json cron).
// Uses ONLY anon key + read-only health check; never exposes secrets.

export default async function handler(req, res) {
  const secret = process.env.KEEPALIVE_SECRET;
  const isVercelCron = req.headers['x-vercel-cron'] === '1';
  const providedToken = req.headers['authorization']?.replace(/^Bearer\s+/i, '') || req.query?.token;

  if (secret && !isVercelCron && providedToken !== secret) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return res.status(200).json({
      ok: true,
      mode: 'local-only',
      message: 'No Supabase credentials configured; keepalive skipped.',
      timestamp: new Date().toISOString(),
    });
  }

  try {
    const pingUrl = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/system_health?select=id&limit=1`;
    const response = await fetch(pingUrl, {
      method: 'GET',
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
      },
    });

    // Even a 404 (table not yet migrated) wakes the PostgREST + Postgres instance
    return res.status(200).json({
      ok: response.status < 500,
      status: response.status,
      provider: 'supabase',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return res.status(503).json({
      ok: false,
      error: 'Database unreachable',
      detail: err?.message || 'Unknown error',
      timestamp: new Date().toISOString(),
    });
  }
}
