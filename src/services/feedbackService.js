/**
 * feedbackService.js
 * Beta Feedback & Issue Report service.
 * Writes directly to Supabase `public.support_tickets` (Migration 004),
 * with honest local fallback when offline or before Migration 004 is applied.
 */

import { getSupabaseClient } from '../utils/supabase.js';
import { isValidUuid } from './cloudStore.js';

const LOCAL_TICKETS_KEY = 'paruay_beta_feedback_local_v1';
export const APP_BETA_VERSION = 'beta-2.0';

export const TICKET_TYPES = [
  { id: 'bug', label: 'แจ้งบั๊ก / ใช้งานไม่ได้' },
  { id: 'usability', label: 'ใช้งานยาก / งงตรงนี้' },
  { id: 'feature', label: 'อยากให้เพิ่มฟีเจอร์' },
  { id: 'comment', label: 'ความคิดเห็นทั่วไป' },
];

export const TICKET_SEVERITIES = [
  { id: 'low', label: 'เล็กน้อย' },
  { id: 'normal', label: 'ปานกลาง' },
  { id: 'high', label: 'เร่งด่วน (ขายของไม่ได้)' },
];

export const TICKET_STATUS_LABELS = {
  open: 'ใหม่',
  in_progress: 'กำลังดู',
  resolved: 'แก้แล้ว',
  closed: 'ปิดแล้ว',
};

function readLocalTickets() {
  try {
    const raw = localStorage.getItem(LOCAL_TICKETS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeLocalTickets(list) {
  try {
    localStorage.setItem(LOCAL_TICKETS_KEY, JSON.stringify(list.slice(0, 100)));
  } catch {
    // ignore quota errors
  }
}

export function collectSafeDeviceInfo(currentView = '') {
  if (typeof window === 'undefined') return {};
  return {
    screen: `${window.innerWidth}x${window.innerHeight}`,
    userAgent: (navigator.userAgent || '').slice(0, 180),
    language: navigator.language || '',
    online: navigator.onLine !== false,
    view: currentView || '',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
  };
}

export async function submitFeedbackTicket({
  ticketType = 'bug',
  severity = 'normal',
  subject = '',
  message = '',
  reporterName = '',
  reporterEmail = '',
  contactInfo = '',
  currentView = '',
  storeId = null,
  userId = null,
  includeDeviceInfo = true,
}) {
  const cleanSubject = String(subject || '').trim();
  const cleanMessage = String(message || '').trim();

  if (!cleanSubject || !cleanMessage) {
    return { ok: false, error: 'กรุณากรอกหัวข้อและรายละเอียดปัญหา' };
  }

  const deviceInfo = includeDeviceInfo ? collectSafeDeviceInfo(currentView) : {};
  const pagePath =
    typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}` : '';

  const localRecord = {
    id: 'local_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    ticket_type: ticketType,
    severity,
    subject: cleanSubject,
    message: cleanMessage,
    reporter_name: String(reporterName || '').trim(),
    reporter_email: String(reporterEmail || '').trim(),
    contact_info: String(contactInfo || '').trim(),
    page_path: pagePath,
    app_version: APP_BETA_VERSION,
    device_info: deviceInfo,
    status: 'open',
    admin_note: '',
    created_at: new Date().toISOString(),
    syncedToCloud: false,
  };

  const supabase = getSupabaseClient();
  let syncedToCloud = false;
  let cloudError = '';

  if (supabase && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    try {
      const payload = {
        store_id: isValidUuid(storeId) ? storeId : null,
        user_id: isValidUuid(userId) ? userId : null,
        ticket_type: ticketType,
        severity,
        subject: cleanSubject,
        message: cleanMessage,
        reporter_name: localRecord.reporter_name,
        reporter_email: localRecord.reporter_email,
        contact_info: localRecord.contact_info,
        page_path: pagePath,
        app_version: APP_BETA_VERSION,
        device_info: deviceInfo,
        status: 'open',
      };

      const { error } = await supabase.from('support_tickets').insert(payload);
      if (!error) {
        syncedToCloud = true;
      } else {
        // Fallback for older Migration 001 table before Migration 004 columns exist
        if (/column .* does not exist/i.test(error.message || '')) {
          const fallbackRes = await supabase.from('support_tickets').insert({
            store_id: isValidUuid(storeId) ? storeId : null,
            user_id: isValidUuid(userId) ? userId : null,
            subject: `[${ticketType}] ${cleanSubject}`,
            message: `${cleanMessage}\n\nติดต่อกลับ: ${localRecord.contact_info || localRecord.reporter_email || '-'}`,
            status: 'open',
          });
          if (!fallbackRes.error) {
            syncedToCloud = true;
          } else {
            cloudError = fallbackRes.error.message;
          }
        } else {
          cloudError = error.message;
        }
      }
    } catch (err) {
      cloudError = err?.message || 'ส่งข้อมูลเข้าเซิร์ฟเวอร์ไม่สำเร็จ';
    }
  }

  localRecord.syncedToCloud = syncedToCloud;
  const existing = readLocalTickets();
  writeLocalTickets([localRecord, ...existing]);

  return {
    ok: true,
    syncedToCloud,
    cloudError,
    ticket: localRecord,
  };
}

export function listLocalFeedbackTickets() {
  return readLocalTickets();
}

export function updateLocalFeedbackTicket(id, patch) {
  const list = readLocalTickets().map((t) => (t.id === id ? { ...t, ...patch } : t));
  writeLocalTickets(list);
  return list;
}
