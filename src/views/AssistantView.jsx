import React, { useState } from 'react';
import { MessageSquareText, Send, PackageCheck, AlertCircle, ShieldCheck } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  QUICK_ASSISTANT_QUESTIONS,
  askParuayAssistant,
  computeSmartReorder,
} from '../utils/smartAssistant';

export function AssistantView({ onNavigate }) {
  const { products, salesHistory, expenses } = useStore();
  const [query, setQuery] = useState('');
  const [messages, setMessages] = useState(() => [
    {
      id: 'welcome',
      role: 'assistant',
      text: 'สวัสดีครับ เลือกคำถามด้านล่างหรือพิมพ์ถามเกี่ยวกับยอดขาย กำไร สต็อกใกล้หมด และค่าใช้จ่ายของร้านได้เลย ทุกตัวเลขคำนวณจากข้อมูลจริงในร้านของคุณ',
      metrics: [],
    },
  ]);

  const reorderInfo = computeSmartReorder({ products, salesHistory });

  const handleAsk = (textToAsk) => {
    const q = String(textToAsk || query).trim();
    if (!q) return;
    const result = askParuayAssistant(q, { products, salesHistory, expenses });
    setMessages((prev) => [
      ...prev,
      { id: 'u_' + Date.now(), role: 'user', text: q },
      { id: 'a_' + Date.now() + 1, role: 'assistant', text: result.answer, metrics: result.metrics || [] },
    ]);
    setQuery('');
  };

  return (
    <div className="page-shell">
      <div className="section-header">
        <div>
          <h2>ผู้ช่วยเจ้าของร้านพารวย (Smart Assistant)</h2>
          <p className="section-subtitle">
            ตอบคำถามยอดขาย กำไร สต็อก และรายการควรสั่งเพิ่มจากข้อมูลจริงของร้านโดยไม่เดาตัวเลข
          </p>
        </div>
        <span className="status-pill status-normal">
          <ShieldCheck size={14} /> คำนวณจากข้อมูลจริง 100%
        </span>
      </div>

      <div className="dashboard-sections-grid">
        {/* Left: Chat Q&A */}
        <div className="pos-card-box flex flex-col">
          <h3 className="card-box-title">
            <MessageSquareText size={18} className="text-primary" />
            <span>ถามเรื่องร้านของคุณ</span>
          </h3>

          <div className="assistant-quick-chips mb-3">
            {QUICK_ASSISTANT_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                className="quick-chip"
                onClick={() => handleAsk(q)}
              >
                {q}
              </button>
            ))}
          </div>

          <div className="assistant-messages">
            {messages.map((m) => (
              <div key={m.id} className={`assistant-msg ${m.role}`}>
                <div className="assistant-bubble">
                  <p style={{ whiteSpace: 'pre-line' }}>{m.text}</p>
                  {m.metrics && m.metrics.length > 0 && (
                    <div className="assistant-metric-row">
                      {m.metrics.map((mt, idx) => (
                        <div key={idx} className="assistant-metric-pill">
                          <span>{mt.label}</span>
                          <strong className="tabular-nums">{mt.value}</strong>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAsk(query);
            }}
            className="flex gap-2 mt-3"
          >
            <input
              type="text"
              className="form-control flex-1"
              placeholder="พิมพ์คำถาม เช่น วันนี้กำไรเท่าไหร่ หรือ มีอะไรใกล้หมดบ้าง..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button type="submit" className="btn btn-primary">
              <Send size={16} />
              <span>ถาม</span>
            </button>
          </form>
        </div>

        {/* Right: Smart Reorder Suggestions */}
        <div className="pos-card-box">
          <div className="flex items-center justify-between mb-2">
            <h3 className="card-box-title mb-0">
              <PackageCheck size={18} className="text-primary" />
              <span>แนะนำสินค้าที่ควรสั่งเพิ่ม (Smart Reorder)</span>
            </h3>
            {onNavigate && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('restock')}>
                ไปหน้ารับของเข้า
              </button>
            )}
          </div>

          {!reorderInfo.hasEnoughVelocityData && (
            <div className="inline-alert inline-alert-info mb-3">
              <AlertCircle size={16} />
              <span>
                ประวัติการขายมี {reorderInfo.observedSalesDays} วัน (ต้องการอย่างน้อย 3 วันเพื่อคำนวณอัตราขายเฉลี่ยต่อวัน)
                จึงแสดงรายการที่สต็อกต่ำกว่าจุดเตือนขั้นต่ำแทน
              </span>
            </div>
          )}

          {reorderInfo.recommendations.length === 0 ? (
            <p className="text-sm text-muted py-6 text-center">สต็อกสินค้าทุกรายการยังเพียงพอ</p>
          ) : (
            <div className="table-responsive-wrapper">
              <table className="pos-table text-sm">
                <thead>
                  <tr>
                    <th>สินค้า</th>
                    <th>คงเหลือ</th>
                    <th>แนะนำสั่งเพิ่ม</th>
                    <th>งบประมาณทุน</th>
                  </tr>
                </thead>
                <tbody>
                  {reorderInfo.recommendations.map((r) => (
                    <tr key={r.productId}>
                      <td>
                        <strong>{r.name}</strong>
                        {r.daysOfCover !== null && (
                          <span className="block text-xs text-muted">พอขายอีก ~{r.daysOfCover} วัน</span>
                        )}
                      </td>
                      <td className="tabular-nums text-danger font-bold">
                        {r.currentStock} {r.unit}
                      </td>
                      <td className="tabular-nums font-bold text-primary">
                        +{r.suggestedOrderQty} {r.unit}
                      </td>
                      <td className="tabular-nums">
                        {r.estimatedCostBaht > 0 ? `${r.estimatedCostBaht.toLocaleString('th-TH', { minimumFractionDigits: 2 })} ฿` : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
