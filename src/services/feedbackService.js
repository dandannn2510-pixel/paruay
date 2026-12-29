import { createClient } from '@supabase/supabase-js';

export const APP_BETA_VERSION = 'beta-2.0';
export const TICKET_TYPES = [
  { id: 'bug', label: 'ใช้งานไม่ได้' },
  { id: 'usability', label: 'ใช้งานยาก' },
  { id: 'feature', label: 'อยากให้เพิ่ม' },
  { id: 'comment', label: 'ความคิดเห็น' },
];
export const TICKET_SEVERITIES = [
  { id: 'low', label: 'เล็กน้อย' },
  { id: 'normal', label: 'พอใช้ต่อได้' },
  { id: 'high', label: 'ทำงานต่อไม่ได้' },
];
export const TICKET_STATUS_LABELS = {
  open: 'ใหม่',
  in_progress: 'กำลังดู',
  resolved: 'แก้แล้ว',
  closed: 'ปิดแล้ว',
};

// Reports belong to the platform. Never use a merchant's custom project or session.
let inbox;
function platformInbox() {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  inbox ??= createClient(url, key, {
    auth: {
      storageKey: 'paruay_public_feedback',
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
  return inbox;
}

// Keep only the current tab's unsent reports and a few receipts. Never share
// history across store accounts or use the old, unscoped localStorage archive.
const historyKey = (scope) => 'paruay_feedback_v2:' + scope;

export function listLocalFeedbackTickets(scope) {
  try {
    const records = JSON.parse(sessionStorage.getItem(historyKey(scope)) || '[]');
    return Array.isArray(records) ? records.filter(item => typeof item?.id === 'string') : [];
  } catch {
    return [];
  }
}

function saveHistory(scope, records) {
  try {
    sessionStorage.setItem(historyKey(scope), JSON.stringify(records));
    return true;
  } catch {
    return false;
  }
}

export function removeLocalFeedbackTicket(scope, id) {
  return saveHistory(scope, listLocalFeedbackTickets(scope).filter(t => t.id !== id));
}

export function collectSafeDeviceInfo(currentView) {
  if (typeof window === 'undefined') return {};
  const ua = window.navigator.userAgent || '';
  const browser =
    /Edg/i.test(ua) ? 'Edge' :
    /Firefox|FxiOS/i.test(ua) ? 'Firefox' :
    /Chrome|CriOS/i.test(ua) ? 'Chrome' :
    /Safari/i.test(ua) ? 'Safari' : 'อื่น ๆ';
  return {
    browser,
    screen: window.innerWidth + 'x' + window.innerHeight,
    view: /^[a-zA-Z_]{1,40}$/.test(currentView || '') ? currentView : '',
  };
}

function ticketId() {
  if (globalThis.crypto.randomUUID) return crypto.randomUUID();
  // Plain HTTP on a LAN may lack randomUUID even when getRandomValues is available.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

// Whitelist fields on retries too. A visitor can edit their browser storage.
function payloadFor(record) {
  const info = record.device_info || {};
  return {
    id: record.id,
    subject: record.subject,
    message: record.message,
    ticket_type: record.ticket_type,
    severity: record.severity,
    reporter_name: record.reporter_name,
    contact_info: record.contact_info,
    page_path: info.view || '',
    device_info: info,
    app_version: record.app_version,
  };
}

async function send(record, client, retry) {
  if (globalThis.navigator?.onLine === false) return 'อุปกรณ์นี้ยังไม่ได้เชื่อมต่ออินเทอร์เน็ต';
  try {
    const supabase = client ?? platformInbox();
    if (!supabase) return 'ระบบรับเรื่องยังไม่ได้เปิดใช้งาน';
    const request = supabase.from('support_tickets').insert(payloadFor(record));
    if (globalThis.AbortSignal?.timeout) request.abortSignal(AbortSignal.timeout(12000));
    const { error } = await request;
    // The original request may have committed before its response was lost.
    if (!error || (retry && error.code === '23505' && error.message?.includes('support_tickets_pkey'))) {
      return '';
    }
  } catch {
    // Never show raw database errors, project URLs or authentication details.
  }
  return 'ยังยืนยันการรับเรื่องจากทีมงานไม่ได้';
}

async function deliver(scope, record, client, retry = false) {
  const error = await send(record, client, retry);
  const rest = listLocalFeedbackTickets(scope).filter(t => t.id !== record.id);
  const saved = error ? record : {
    id: record.id, ticket_type: record.ticket_type, created_at: record.created_at, syncedToCloud: true,
  };
  const all = [saved, ...rest];
  const pending = all.filter(t => !t.syncedToCloud);
  const receipts = all.filter(t => t.syncedToCloud).slice(0, 10);
  const savedLocally = saveHistory(scope, [...pending, ...receipts]);
  if (error && !savedLocally) {
    return { ok: false, error: error + ' และเบราว์เซอร์เก็บข้อความไว้ไม่ได้ กรุณาคัดลอกข้อความก่อนออกจากหน้านี้' };
  }
  return { ok: true, syncedToCloud: !error, savedLocally, error, ticket: saved };
}

export async function submitFeedbackTicket({
  scope,
  ticketType = 'bug',
  severity = 'normal',
  subject = '',
  message = '',
  reporterName = '',
  contactInfo = '',
  currentView = '',
  includeDeviceInfo = false,
}, client) {
  const title = subject.trim();
  const details = message.trim();
  if (!title || !details) return { ok: false, error: 'กรุณากรอกหัวข้อและรายละเอียด' };
  if (title.length > 120 || details.length > 2000 || reporterName.length > 120 || contactInfo.length > 320) {
    return { ok: false, error: 'ข้อความยาวเกินไป กรุณาเขียนให้สั้นลง' };
  }
  if (!TICKET_TYPES.some(t => t.id === ticketType) || !TICKET_SEVERITIES.some(s => s.id === severity)) {
    return { ok: false, error: 'กรุณาเลือกประเภทเรื่องและระดับผลกระทบอีกครั้ง' };
  }
  const record = {
    id: ticketId(),
    ticket_type: ticketType,
    severity: ticketType === 'bug' ? severity : 'normal',
    subject: title,
    message: details,
    reporter_name: reporterName.trim(),
    contact_info: contactInfo.trim(),
    device_info: includeDeviceInfo ? collectSafeDeviceInfo(currentView) : {},
    app_version: APP_BETA_VERSION,
    created_at: new Date().toISOString(),
    syncedToCloud: false,
  };
  return deliver(scope, record, client);
}

export async function retryFeedbackTicket(scope, id, client) {
  const record = listLocalFeedbackTickets(scope).find(t => t.id === id && !t.syncedToCloud);
  if (!record) return { ok: false, error: 'ไม่พบเรื่องที่รอส่งในแท็บนี้' };
  return deliver(scope, record, client, true);
}
