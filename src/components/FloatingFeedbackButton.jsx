import { Megaphone } from 'lucide-react';
import '../styles/feedback-button.css';

/**
 * FloatingFeedbackButton
 * Clean, unobtrusive floating button visible on Landing & inside app views.
 * Positioned carefully so it never obscures the POS checkout button or mobile bottom cart sheet.
 */
export function FloatingFeedbackButton({ onClick, compact = false }) {
  return (
    <button
      type="button"
      className={`floating-feedback-btn ${compact ? 'is-compact' : ''} `}
      onClick={onClick}
      aria-label="แจ้งปัญหาหรือส่งข้อเสนอแนะ"
      title="เจอปัญหาหรืออยากให้ปรับปรุงตรงไหน แจ้งทีมงานได้เลย"
    >
      <Megaphone size={22} strokeWidth={2.4} aria-hidden="true" />
      <span>แจ้งปัญหา</span>
    </button>
  );
}
