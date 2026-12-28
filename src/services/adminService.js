/**
 * adminService.js
 * Platform Admin API client (Least Privilege).
 * Calls PostgreSQL `SECURITY DEFINER` RPCs from Migration 004:
 *   - admin_get_overview()
 *   - admin_list_tickets()
 *   - admin_update_ticket()
 * Also probes live Vercel shared AI proxy health (/api/ai-analyze).
 */

import { getSupabaseClient } from '../utils/supabase.js';
import { listLocalFeedbackTickets, updateLocalFeedbackTicket } from './feedbackService.js';

export async function fetchAdminOverview() {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { ok: false, reason: 'no_supabase', data: null };
  }
  try {
    const { data, error } = await supabase.rpc('admin_get_overview');
    if (error) {
      return { ok: false, reason: error.message, data: null };
    }
    return { ok: true, data };
  } catch (err) {
    return { ok: false, reason: err?.message || 'rpc_error', data: null };
  }
}

export async function fetchAdminTickets() {
  const localTickets = listLocalFeedbackTickets();
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { ok: true, source: 'local', tickets: localTickets, reason: '' };
  }
  try {
    const { data, error } = await supabase.rpc('admin_list_tickets');
    if (error) {
      // Fallback: direct RLS query if RPC not yet deployed
      const direct = await supabase
        .from('support_tickets')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      if (direct.error) {
        return {
          ok: false,
          source: 'local',
          tickets: localTickets,
          reason: error.message || direct.error.message,
        };
      }
      return {
        ok: true,
        source: 'cloud',
        tickets: [...(direct.data || []), ...localTickets.filter((t) => !t.syncedToCloud)],
        reason: '',
      };
    }

    return {
      ok: true,
      source: 'cloud',
      tickets: [...(data || []), ...localTickets.filter((t) => !t.syncedToCloud)],
      reason: '',
    };
  } catch (err) {
    return { ok: false, source: 'local', tickets: localTickets, reason: err?.message || 'fetch_error' };
  }
}

export async function updateAdminTicket(ticketId, status, adminNote = '') {
  if (String(ticketId || '').startsWith('local_')) {
    updateLocalFeedbackTicket(ticketId, {
      status,
      admin_note: adminNote,
      updated_at: new Date().toISOString(),
    });
    return { ok: true, source: 'local' };
  }

  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, reason: 'no_supabase' };

  try {
    const { error } = await supabase.rpc('admin_update_ticket', {
      p_ticket_id: ticketId,
      p_status: status,
      p_admin_note: adminNote,
    });
    if (error) {
      return { ok: false, reason: error.message };
    }
    return { ok: true, source: 'cloud' };
  } catch (err) {
    return { ok: false, reason: err?.message || 'update_error' };
  }
}

export async function checkSystemServicesHealth() {
  const result = {
    supabase: { ok: false, label: 'ยังไม่เชื่อมต่อ' },
    aiProxy: { ok: false, configured: false, label: 'ยังไม่ได้ตั้งค่า' },
  };

  const supabase = getSupabaseClient();
  if (supabase) {
    const started = performance.now();
    try {
      const { error } = await supabase.from('system_health').select('id').limit(1);
      const ms = Math.round(performance.now() - started);
      if (!error) {
        result.supabase = { ok: true, latencyMs: ms, label: `ปกติ (${ms} ms)` };
      } else {
        result.supabase = { ok: false, label: error.message };
      }
    } catch {
      result.supabase = { ok: false, label: 'เชื่อมต่อไม่ได้' };
    }
  }

  try {
    const res = await fetch('/api/ai-analyze', { method: 'GET' });
    if (res.ok) {
      const json = await res.json();
      result.aiProxy = json.configured
        ? { ok: true, configured: true, label: `เปิดใช้งานคีย์กลางแล้ว (${json.rateLimitPerMin}/นาที)` }
        : { ok: false, configured: false, label: 'ยังไม่ได้ใส่ GEMINI_API_KEY บน Vercel' };
    } else {
      result.aiProxy = { ok: false, configured: false, label: `HTTP ${res.status}` };
    }
  } catch {
    result.aiProxy = { ok: false, configured: false, label: 'รันนอก Vercel (โหมดพัฒนา)' };
  }

  return result;
}
