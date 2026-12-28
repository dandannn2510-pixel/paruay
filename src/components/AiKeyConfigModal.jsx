import React, { useState, useEffect } from 'react';
import {
  Key,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  X,
  RefreshCw,
  Eye,
  EyeOff,
  ShieldCheck,
} from 'lucide-react';
import {
  getActiveGeminiApiKey,
  setStoredGeminiApiKey,
  testGeminiApiKey,
  checkSharedAiStatus,
} from '../utils/aiVisionScanner';
import { playClickSound, playCashRegisterChime, playErrorBuzz } from '../utils/sound';

export function AiKeyConfigModal(props) {
  if (!props.isOpen) return null;
  return <AiKeyConfigModalInner {...props} />;
}

function AiKeyConfigModalInner({ isOpen, onClose, onKeySaved }) {
  const [keyInput, setKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testStatus, setTestStatus] = useState('idle');
  const [testErrorMsg, setTestErrorMsg] = useState('');
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [sharedStatus, setSharedStatus] = useState({ configured: false, checked: false });

  useEffect(() => {
    const existing = getActiveGeminiApiKey();
    setKeyInput(existing);
    setTestStatus('idle');
    setTestErrorMsg('');
    setSavedSuccess(false);
    checkSharedAiStatus(true).then((st) => {
      setSharedStatus({ configured: Boolean(st?.configured), checked: true });
    });
  }, [isOpen]);

  const handleTest = async () => {
    if (!keyInput.trim()) {
      setTestStatus('error');
      setTestErrorMsg('กรุณากรอก API Key ก่อนทดสอบ');
      playErrorBuzz();
      return;
    }
    playClickSound();
    setIsTesting(true);
    setTestStatus('idle');
    setTestErrorMsg('');
    try {
      const res = await testGeminiApiKey(keyInput.trim());
      if (res.success) {
        setTestStatus('success');
        playCashRegisterChime();
      } else {
        setTestStatus('error');
        setTestErrorMsg(res.error || 'การเชื่อมต่อไม่สำเร็จ');
        playErrorBuzz();
      }
    } catch (err) {
      setTestStatus('error');
      setTestErrorMsg(err.message || 'เชื่อมต่อไม่สำเร็จ');
      playErrorBuzz();
    } finally {
      setIsTesting(false);
    }
  };

  const handleSave = () => {
    playClickSound();
    setStoredGeminiApiKey(keyInput.trim());
    setSavedSuccess(true);
    playCashRegisterChime();
    onKeySaved?.(keyInput.trim());
    setTimeout(() => onClose(), 600);
  };

  const handleRemove = () => {
    playClickSound();
    setStoredGeminiApiKey('');
    setKeyInput('');
    setTestStatus('idle');
    onKeySaved?.('');
  };

  const hasPersonalKey = Boolean(getActiveGeminiApiKey());

  return (
    <div className="modal-overlay" onClick={onClose} style={{ zIndex: 10000 }}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 520 }}>
        <div className="modal-header">
          <div className="header-info">
            <Key size={20} className="text-primary" />
            <div>
              <h3 className="modal-title">ตั้งค่าอ่านฉลากสินค้าด้วยภาพ (ขั้นสูง)</h3>
              <p className="modal-subtitle">
                ปกติไม่ต้องตั้งค่า ระบบใช้คีย์กลางให้ฟรีอัตโนมัติ
              </p>
            </div>
          </div>
          <button type="button" className="icon-btn close-btn" onClick={onClose} title="ปิด">
            <X size={20} />
          </button>
        </div>

        <div className="modal-form-body">
          <div
            className="inline-alert mb-3"
            style={{
              background: hasPersonalKey || sharedStatus.configured ? '#ECFDF5' : '#F8FAFC',
              borderColor: hasPersonalKey || sharedStatus.configured ? '#A7F3D0' : '#E5E7EB',
              color: hasPersonalKey || sharedStatus.configured ? '#065F46' : '#374151',
            }}
          >
            <ShieldCheck size={18} className="shrink-0" />
            <span>
              {hasPersonalKey
                ? 'กำลังใช้ Gemini API Key ส่วนตัวที่คุณกรอกไว้'
                : sharedStatus.configured
                ? 'พร้อมใช้งานแล้ว — ระบบใช้คีย์กลางของพารวยให้อัตโนมัติ ไม่ต้องกรอกเพิ่ม'
                : sharedStatus.checked
                ? 'ยังไม่ได้ตั้งค่าคีย์กลางบนเซิร์ฟเวอร์ (ระบบจะใช้อ่านตัวหนังสือในเครื่องแทน หรือกรอกคีย์ส่วนตัวด้านล่างได้)'
                : 'กำลังตรวจสอบสถานะคีย์กลาง...'}
            </span>
          </div>

          <div className="pos-card-box mb-3" style={{ padding: '0.85rem', background: '#F8FAFC' }}>
            <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
              <strong className="text-xs">ต้องการใช้คีย์ส่วนตัวแยกต่างหาก? (ไม่บังคับ)</strong>
              <a
                href="https://aistudio.google.com/app/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary btn-xs"
                style={{ textDecoration: 'none' }}
              >
                <span>เปิด Google AI Studio</span>
                <ExternalLink size={12} />
              </a>
            </div>
            <p className="text-xs text-muted">
              คัดลอกคีย์ที่ขึ้นต้นด้วย <code>AIzaSy...</code> มาวางด้านล่าง หากต้องการใช้โควต้าส่วนตัวแยกจากผู้ใช้คนอื่น
            </p>
          </div>

          <div className="form-group mb-3">
            <label className="form-label flex items-center justify-between">
              <span>Google Gemini API Key (ส่วนตัว)</span>
              <button
                type="button"
                className="text-link-btn text-xs flex items-center gap-1"
                onClick={() => setShowKey(!showKey)}
              >
                {showKey ? <EyeOff size={13} /> : <Eye size={13} />}
                <span>{showKey ? 'ซ่อน' : 'แสดง'}</span>
              </button>
            </label>
            <div className="flex gap-2">
              <input
                type={showKey ? 'text' : 'password'}
                className="form-control font-mono text-sm flex-1"
                placeholder="เว้นว่างไว้เพื่อใช้คีย์กลาง"
                value={keyInput}
                onChange={(e) => {
                  setKeyInput(e.target.value);
                  setTestStatus('idle');
                }}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleTest}
                disabled={isTesting || !keyInput.trim()}
              >
                {isTesting ? <RefreshCw size={14} className="animate-spin" /> : 'ทดสอบ'}
              </button>
            </div>
          </div>

          {testStatus === 'success' && (
            <div className="inline-alert inline-alert-success mb-3">
              <CheckCircle2 size={16} />
              <span>เชื่อมต่อสำเร็จ</span>
            </div>
          )}
          {testStatus === 'error' && (
            <div className="inline-alert inline-alert-danger mb-3">
              <AlertCircle size={16} />
              <span>{testErrorMsg}</span>
            </div>
          )}
          {savedSuccess && (
            <div className="inline-alert inline-alert-success mb-3">
              <CheckCircle2 size={16} />
              <span>บันทึกแล้ว</span>
            </div>
          )}
        </div>

        <div className="modal-actions flex items-center justify-between gap-2">
          {hasPersonalKey ? (
            <button type="button" className="btn btn-outline-danger btn-sm" onClick={handleRemove}>
              กลับไปใช้คีย์กลาง
            </button>
          ) : (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
              ปิด
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleSave}
            disabled={!keyInput.trim()}
          >
            บันทึกคีย์ส่วนตัว
          </button>
        </div>
      </div>
    </div>
  );
}
