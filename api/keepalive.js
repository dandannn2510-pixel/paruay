import { browserProject } from '../production-site.js';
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

  const project = browserProject(process.env);
  const supabaseUrl = project.url || process.env.SUPABASE_URL;
  const supabaseKey = project.key || process.env.SUPABASE_ANON_KEY;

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
      },
    });

    const ok = response.ok && (await response.json())?.[0]?.id === 1;
    return res.status(ok ? 200 : 503).json({
      ok,
      status: response.status,
      provider: 'supabase',
      timestamp: new Date().toISOString(),
    });
  } catch {
    return res.status(503).json({
      ok: false,
      error: 'Database unreachable',
      timestamp: new Date().toISOString(),
    });
  }
}
