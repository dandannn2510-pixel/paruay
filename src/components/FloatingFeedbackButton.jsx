import React from 'react';
import { MessageSquarePlus } from 'lucide-react';

/**
 * FloatingFeedbackButton
 * Clean, unobtrusive floating button visible on Landing & inside app views.
 * Positioned carefully so it never obscures the POS checkout button or mobile bottom cart sheet.
 */
export function FloatingFeedbackButton({ onClick, compact = false, shiftUp = false }) {
  return (
    <button
      type="button"
      className={`floating-feedback-btn ${compact ? 'is-compact' : ''} ${shiftUp ? 'is-shifted' : ''}`}
      onClick={onClick}
      aria-label="แจ้งปัญหาหรือส่งข้อเสนอแนะ"
      title="เจอปัญหาหรืออยากให้ปรับปรุงตรงไหน แจ้งทีมงานได้เลย"
    >
      <MessageSquarePlus size={18} />
      <span>แจ้งปัญหา</span>
    </button>
  );
}
