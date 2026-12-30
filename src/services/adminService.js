import { getSupabaseClient, getSupabaseConfig } from '../utils/supabase.js';

function denied(message) {
  return Object.assign(new Error(message), { accessDenied: true });
}

// The server checks auth.uid() and the verified profile on every call. Only
// the platform project may receive operator notes or supply inbox data.
async function adminRpc(userId, name, args, signal) {
  const config = getSupabaseConfig();
  if (!config.configured || config.url !== import.meta.env.VITE_SUPABASE_URL?.trim()) {
    throw denied('โปรดใช้ฐานข้อมูลกลางของพารวยเพื่อดูข้อมูลผู้ทดลองใช้');
  }
  const client = getSupabaseClient();
  const session = await client?.auth.getSession();
  if (!userId || session?.data?.session?.user?.id !== userId) {
    throw denied('กรุณาเข้าสู่ระบบใหม่ด้วยบัญชีผู้ดูแลที่ยืนยันอีเมลแล้ว');
  }
  const query = client.rpc(name, args);
  if (signal) query.abortSignal(signal);
  else if (globalThis.AbortSignal?.timeout) query.abortSignal(AbortSignal.timeout(15000));
  const { data, error, status } = await query;
  if (status === 401 || status === 403) throw denied('ตรวจสิทธิ์ไม่ได้ กรุณาเข้าสู่ระบบผู้ดูแลอีกครั้ง');
  if (!error && data) return data;
  if (error?.code === 'P0002') throw new Error('เรื่องนี้ถูกแก้ไขแล้ว กรุณาโหลดข้อมูลใหม่ก่อนบันทึกอีกครั้ง');
  if (['42501', 'PGRST301'].includes(error?.code)) throw denied('กรุณาตรวจสิทธิ์ผู้ดูแลและยืนยันอีเมลก่อนเข้าใช้งาน');
  if (error?.code === 'PGRST202') throw new Error('ยังไม่พบฟังก์ชันผู้ดูแล กรุณาติดตั้งฐานข้อมูลรุ่น 005');
  throw new Error('ติดต่อระบบกลางไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง');
}

export const fetchAdminOverview = (userId, signal) =>
  adminRpc(userId, 'admin_beta_overview', {}, signal);

export const fetchAdminTickets = (userId, filters, signal) =>
  adminRpc(userId, 'admin_beta_inbox', {
    p_search: filters.search,
    p_status: filters.status,
    p_type: filters.type,
    p_priority: filters.priority,
    p_page: filters.page,
  }, signal);

export const updateAdminTicket = (userId, ticket, status, note) =>
  adminRpc(userId, 'admin_save_ticket', {
    p_ticket_id: ticket.id,
    p_status: status,
    p_admin_note: note,
    p_expected_updated_at: ticket.updated_at,
  });

export async function checkSystemServicesHealth(userId, signal) {
  const [proxy, usage] = await Promise.allSettled([
    fetch('/api/ai-analyze', { cache: 'no-store', signal }).then(res => res.ok ? res.json() : null),
    adminRpc(userId, 'beta_ai_usage_today', {}, signal),
  ]);
  return { proxy: proxy.value, usage: usage.value };
}

// Spreadsheet applications may execute cells starting with a formula prefix.
export function ticketsCsv(tickets) {
  const escape = value => {
    const raw = String(value ?? '');
    const safe = /^[\s\p{Cc}\p{Cf}]*[=+@-]/u.test(raw) ? "'" + raw : raw;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const fields = ['id', 'created_at', 'status', 'ticket_type', 'severity', 'subject', 'message', 'page_path', 'app_version'];
  const rows = tickets.map(ticket => fields.map(key => escape(ticket[key])).join(','));
  return '\uFEFF' + [fields.join(','), ...rows].join('\r\n');
}

export const fetchDirectory=(id,filters,signal)=>adminRpc(id,'admin_directory',{
  p_search:filters.search,p_page:filters.page
},signal);
export const saveStoreNote=(id,store,body,rev)=>adminRpc(id,'admin_note_store',{
  p_store:store,p_body:body,p_rev:rev
});

export const fetchAccessLog=(id,signal)=>adminRpc(id,'admin_access_recent',{},signal);
