import React, { useImperativeHandle, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { analyzeProductWithAI } from '../utils/aiVisionScanner';

// Mount inside the existing product modal. A native dialog keeps focus inside
// this decision, returns focus on close, and treats Escape as manual entry.
export function LabelReaderDialog({ ref }) {
  const { authMode, activeStore } = useAuth();
  const dialogRef = useRef(null);

  useImperativeHandle(ref, () => ({
    read(source, onProgress) {
      return analyzeProductWithAI(source, {
        storeId: authMode === 'cloud_supabase' ? activeStore?.id : null,
        onProgress,
        askPermission: () => new Promise((resolve) => {
          const dialog = dialogRef.current;
          if (!dialog || dialog.open || !dialog.showModal) {
            resolve('manual');
            return;
          }
          dialog.returnValue = 'manual';
          dialog.addEventListener('close', () => resolve(dialog.returnValue), { once: true });
          dialog.showModal();
        }),
      });
    },
  }), [authMode, activeStore?.id]);

  return (
    <dialog
      ref={dialogRef}
      aria-label="อ่านฉลากรูปนี้อย่างไร"
      onClick={(event) => event.stopPropagation()}
      style={{ margin: 'auto', width: 'min(390px, 92vw)', padding: '1.25rem', border: 0, borderRadius: 16, color: '#18372d', boxShadow: '0 10px 70px #0003' }}
    >
      <h3 className="mb-2">อ่านฉลากรูปนี้อย่างไร</h3>
      <p className="text-sm mb-3">
        หากเลือก Gemini พารวยจะส่งรูปนี้ให้ Google ช่วยอ่านชื่อและหมวดสินค้า
        ส่งเฉพาะรูปฉลากที่มีสิทธิ์ใช้ ห้ามส่งใบหน้า ข้อมูลส่วนตัวหรือความลับ Google อาจใช้รูปเพื่อปรับปรุงบริการและให้คนตรวจได้ หากไม่แน่ใจให้อ่านบนเครื่อง
      </p>
      <div style={{ display: 'grid', gap: 8 }}>
        <button type="button" className="btn btn-secondary" onClick={() => dialogRef.current.close('local')}>
          อ่านบนเครื่อง
        </button>
        <button type="button" className="btn btn-primary" onClick={() => dialogRef.current.close('shared')}>
          ส่งให้ Google Gemini อ่าน
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => dialogRef.current.close('manual')}>
          พิมพ์ชื่อเอง
        </button>
      </div>
    </dialog>
  );
}
