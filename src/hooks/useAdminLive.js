import { useEffect, useRef, useState } from 'react';
import { getSupabaseClient, getSupabaseConfig } from '../utils/supabase';

// Signals contain only a counter. Re-read through the verified admin RPCs.
// Keep the subscription independent of the currently selected tab and filters.
export function useAdminLive(userId) {
  const [version, setVersion] = useState({ overview: 0, feedback: 0, quota: 0 });
  const [state, setState] = useState(navigator.onLine ? 'connecting' : 'offline');
  useEffect(() => {
    const client = getSupabaseClient();
    let disposed = false, connected = false, channel;
    let debounce, timer;
    const pending = new Set();
    function invalidate(topic = 'all') {
      if (disposed || document.hidden || !navigator.onLine) return;
      pending.add(topic);
      if (debounce) return;
      debounce = setTimeout(() => {
        debounce = null;
        if (disposed || document.hidden || !navigator.onLine) return;
        const all = pending.has('all');
        const feedback = all || pending.has('feedback');
        const overview = feedback || pending.has('overview');
        const quota = all || pending.has('quota');
        pending.clear();
        setVersion(v => ({
          overview: v.overview + Number(overview),
          feedback: v.feedback + Number(feedback),
          quota: v.quota + Number(quota),
        }));
      }, 300);
    }
    function schedule() {
      clearInterval(timer);
      if (document.hidden || !navigator.onLine) return;
      // Reconcile even with a working socket after missed events or a day boundary.
      timer = setInterval(() => invalidate(), connected ? 45000 : 8000);
    }
    function resume() {
      if (disposed) return;
      setState(!navigator.onLine ? 'offline' : connected ? 'live' : 'poll');
      schedule();
      invalidate();
    }
    async function connect() {
      if (!client || getSupabaseConfig().url !== import.meta.env.VITE_SUPABASE_URL?.trim()) return;
      const {data} = await client.auth.getSession();
      if (disposed || data?.session?.user?.id !== userId) return;
      channel = client.channel('paruay-admin-refresh', {config:{postgres_changes_options:{wait:true}}})
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'admin_live_signal' },
          ({new: row}) => invalidate(row?.topic))
        .subscribe(status => {
          if (disposed) return;
          connected = status === 'SUBSCRIBED';
          resume();
        });
    }
    const deadline = setTimeout(() => setState(s => s === 'connecting' ? 'poll' : s), 4500);
    schedule();
    connect().catch(resume);
    window.addEventListener('online', resume);
    window.addEventListener('offline', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      disposed = true;
      clearTimeout(deadline);
      clearTimeout(debounce);
      clearInterval(timer);
      if (channel) void client.removeChannel(channel);
      window.removeEventListener('online', resume);
      window.removeEventListener('offline', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [userId]);
  return { version, state };
}

// Queue one follow-up during a slow request. Continuous activity should never
// starve a response or unmount a ticket while someone is typing a note.
export function useAdminQuery(request, userId, refresh, filters) {
  const [result, setResult] = useState(null);
  const runner = useRef(null);
  useEffect(() => {
    let current, queued = false, disposed = false;
    async function run() {
      if (disposed) return;
      if (current) { queued = true; return; }
      current = new AbortController();
      const {signal} = current;
      const timer = setTimeout(() => current?.abort(), 15000);
      try {
        const data = await (filters ? request(userId, filters, signal) : request(userId, signal));
        if (!disposed && !signal.aborted) setResult({ userId, filters, data, at: Date.now() });
      } catch (error) {
        if (!disposed && !signal.aborted) setResult(prev => ({
          ...(prev?.userId === userId && prev.filters === filters && !error.accessDenied ? prev : {}),
          userId, filters, error: error.message,
        }));
      } finally {
        clearTimeout(timer);
        if (!disposed && signal.aborted) setResult(prev => ({
          ...(prev?.userId === userId && prev.filters === filters ? prev : {}),
          userId, filters, error: 'ระบบตอบช้า กำลังลองใหม่',
        }));
        current = null;
        if (queued && !disposed) { queued = false; void run(); }
      }
    }
    runner.current = run;
    return () => {
      disposed = true;
      current?.abort();
      runner.current = null;
    };
  }, [request, userId, filters, runner]);
  useEffect(() => { void runner.current?.(); }, [request, userId, filters, refresh, runner]);
  return result?.userId === userId && result.filters === filters ? result : {};
}
