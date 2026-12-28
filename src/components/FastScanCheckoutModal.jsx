import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Camera,
  X,
  RefreshCw,
  RotateCw,
  Zap,
  CheckCircle2,
  AlertCircle,
  Plus,
  Minus,
  Trash2,
  ClipboardCheck,
  CreditCard,
  ArrowLeft,
  Volume2,
  VolumeX,
  ScanBarcode,
  Loader2,
  Mic,
  MicOff,
  Link2,
  Sparkles,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { getBrowserBarcodeReader } from '../utils/barcodeScanner';
import { lookupBarcodeWaterfall } from '../services/productHub';
import { analyzeProductWithAI, getActiveGeminiApiKey } from '../utils/aiVisionScanner';
import { bahtToSatang, formatBaht, satangToBaht } from '../utils/money';
import { playScanBeep, playErrorBuzz, playClickSound, unlockAudio } from '../utils/sound';
import { isVoiceInputSupported, startThaiVoiceInput } from '../utils/voiceInput';

const QUICK_PRICES = [5, 7, 10, 12, 15, 20, 25, 30, 35, 40, 50, 60];
const QUICK_LABELS = ['น้ำดื่ม', 'น้ำอัดลม', 'ขนม', 'มาม่า', 'นม', 'เครื่องปรุง', 'ของใช้'];

const SAME_CODE_COOLDOWN_MS = 2800; // Prevent double-counting when holding an item in front of lens
const DIFF_CODE_COOLDOWN_MS = 450;  // Fast multi-item scanning for different products

export function FastScanCheckoutModal(props) {
  if (!props.isOpen) return null;
  return <FastScanCheckoutModalInner {...props} />;
}

function FastScanCheckoutModalInner({ onClose, onProceedToPayment }) {
  const {
    products,
    cart,
    settings,
    addToCart,
    updateCartItemQty,
    removeFromCart,
    addProduct,
    findDuplicateProduct,
    linkBarcodeToProduct,
  } = useStore();

  const stockTrackingOn = settings.stockTrackingEnabled !== false;

  // 'scan' -> 'review' (camera stops completely during review!)
  const [step, setStep] = useState('scan');
  const [soundOn, setSoundOn] = useState(settings.soundEnabled !== false);
  const soundOnRef = useRef(soundOn);
  soundOnRef.current = soundOn;

  // Camera refs & state
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const scanLoopRef = useRef(null);
  const canvasRef = useRef(null);
  const isMountedRef = useRef(true);
  const lastScannedRef = useRef({ code: '', time: 0 });
  const pausedForAddRef = useRef(false);

  const [camStatus, setCamStatus] = useState('starting'); // 'starting' | 'scanning' | 'error'
  const [camError, setCamError] = useState('');
  const [cameras, setCameras] = useState([]);
  const [cameraIdx, setCameraIdx] = useState(0);
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [rotation, setRotation] = useState(0);
  const rotationRef = useRef(rotation);
  rotationRef.current = rotation;

  // Unmistakable visual feedback state
  const [scanFlash, setScanFlash] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState(null); // { type: 'ok'|'cooldown'|'warn', title, subtitle }
  const [manualInput, setManualInput] = useState('');

  // 3-Second Just-In-Time Quick Add (when scanned barcode is not in store yet)
  const [quickAddBarcode, setQuickAddBarcode] = useState('');
  const [quickAddName, setQuickAddName] = useState('');
  const [quickAddPrice, setQuickAddPrice] = useState('');
  const [quickAddStock, setQuickAddStock] = useState('20');
  const [quickAddImage, setQuickAddImage] = useState('');
  const [quickAddSourceNote, setQuickAddSourceNote] = useState('');
  const [quickAddLoading, setQuickAddLoading] = useState(false);
  const [quickAddMode, setQuickAddMode] = useState('new'); // 'new' | 'link' (ผูกหลายกลิ่น/รสเข้าสินค้าเดิม!)
  const [linkSearch, setLinkSearch] = useState('');
  const [aiReadingPhoto, setAiReadingPhoto] = useState(false);
  const aiPhotoInputRef = useRef(null);
  const [isListeningVoice, setIsListeningVoice] = useState(false);
  const voiceSupported = isVoiceInputSupported();

  pausedForAddRef.current = Boolean(quickAddBarcode);

  const cartTotalSatang = cart.reduce(
    (sum, item) => sum + (item?.subtotalSatang ?? bahtToSatang(item?.subtotal || 0)),
    0
  );
  const cartTotalUnits = cart.reduce(
    (sum, item) => sum + (item?.isWeighted ? 1 : Number(item?.qty) || 1),
    0
  );

  // Stop camera cleanly
  const stopScanLoop = useCallback(() => {
    if (scanLoopRef.current) {
      clearTimeout(scanLoopRef.current);
      scanLoopRef.current = null;
    }
  }, []);

  const stopStream = useCallback(() => {
    stopScanLoop();
    if (streamRef.current) {
      try {
        streamRef.current.getTracks().forEach((t) => t.stop());
      } catch { /* ignore */ }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, [stopScanLoop]);

  const decodeFrame = useCallback(async (video) => {
    if (!video || !isMountedRef.current) return null;
    if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return null;
    const canvas = canvasRef.current;
    if (!canvas) return null;

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const rot = rotationRef.current;
    const swap = rot === 90 || rot === 270;
    canvas.width = swap ? vh : vw;
    canvas.height = swap ? vw : vh;

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    if (rot === 0) {
      ctx.drawImage(video, 0, 0, vw, vh);
    } else {
      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((rot * Math.PI) / 180);
      ctx.drawImage(video, -vw / 2, -vh / 2);
      ctx.restore();
    }

    if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
      try {
        const bd = new window.BarcodeDetector({
          formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'qr_code', 'itf'],
        });
        const results = await bd.detect(canvas);
        if (results?.[0]?.rawValue) return results[0].rawValue.trim();
      } catch { /* fallback */ }
    }

    try {
      const reader = getBrowserBarcodeReader();
      const res = reader.decodeFromCanvas(canvas);
      if (res?.getText?.()) return res.getText().trim();
    } catch { /* normal when no barcode in frame */ }

    return null;
  }, []);

  // Process a scanned barcode (camera OR manual/USB gun)
  const processBarcode = useCallback(
    async (rawCode, { bypassCooldown = false } = {}) => {
      const code = String(rawCode || '').trim();
      if (!code) return;

      const now = Date.now();
      const elapsed = now - lastScannedRef.current.time;
      const isSame = code === lastScannedRef.current.code;

      if (!bypassCooldown) {
        if (isSame && elapsed < SAME_CODE_COOLDOWN_MS) {
          setFeedbackBanner({
            type: 'cooldown',
            title: 'กันนับซ้ำอัตโนมัติ',
            subtitle: 'วางสินค้าลงก่อน หรือกด +1 ที่รายการด้านล่างได้เลย',
          });
          return;
        }
        if (!isSame && elapsed < DIFF_CODE_COOLDOWN_MS) {
          return;
        }
      }

      lastScannedRef.current = { code, time: now };

      // 1. Check store products (primary barcode, multi-scent aliasBarcodes, AND unit/pack barcodes)
      let matchedProd = null;
      let matchedUnit = null;
      for (const p of products) {
        if (p.active === false) continue;
        if (
          String(p.barcode || '').trim() === code ||
          (Array.isArray(p.aliasBarcodes) && p.aliasBarcodes.some((b) => String(b || '').trim() === code))
        ) {
          matchedProd = p;
          break;
        }
        if (Array.isArray(p.units)) {
          const u = p.units.find((unit) => String(unit.barcode || '').trim() === code);
          if (u) {
            matchedProd = p;
            matchedUnit = u;
            break;
          }
        }
      }

      if (matchedProd) {
        unlockAudio();
        if (soundOnRef.current) playScanBeep();
        if (navigator.vibrate) {
          try { navigator.vibrate([90]); } catch { /* ignore */ }
        }
        addToCart(matchedProd, { quantity: 1, selectedUnit: matchedUnit });

        const displayPrice = matchedUnit ? matchedUnit.sellPrice : matchedProd.sellPrice;
        const displayUnit = matchedUnit ? matchedUnit.unitName : matchedProd.unit;
        setScanFlash(true);
        setTimeout(() => {
          if (isMountedRef.current) setScanFlash(false);
        }, 260);
        setFeedbackBanner({
          type: 'ok',
          title: `สแกนติดแล้ว: ${matchedProd.name}`,
          subtitle: `+1 ${displayUnit} · ${formatBaht(displayPrice)}`,
        });
        return;
      }

      // 2. Not in store yet -> Pause camera & open 3-Second Just-In-Time Quick Add with auto lookup!
      unlockAudio();
      if (soundOnRef.current) playErrorBuzz();
      if (navigator.vibrate) {
        try { navigator.vibrate([60, 40, 60]); } catch { /* ignore */ }
      }

      setQuickAddBarcode(code);
      setQuickAddName('');
      setQuickAddPrice('');
      setQuickAddImage('');
      setQuickAddSourceNote('');
      setQuickAddLoading(true);
      setFeedbackBanner({
        type: 'warn',
        title: `ยังไม่มีบาร์โค้ด ${code} ในร้าน`,
        subtitle: 'ใส่ราคาด้านล่างเพื่อบันทึกและลงบิลทันที (ครั้งหน้ายิงติดเลย)',
      });

      try {
        const found = await lookupBarcodeWaterfall(code, products, { allowExternalApi: true });
        if (!isMountedRef.current) return;
        if (found.found && found.globalProduct) {
          setQuickAddName(found.globalProduct.productNameTh || '');
          setQuickAddImage(found.globalProduct.imageUrl || '');
          setQuickAddSourceNote(`ดึงชื่ออัตโนมัติจาก ${found.sourceLabel}`);
        } else {
          setQuickAddSourceNote('ไม่พบชื่อในคลังกลาง พิมพ์ชื่อสั้นๆ กับราคาได้เลย');
        }
      } catch {
        // ignore offline
      } finally {
        if (isMountedRef.current) setQuickAddLoading(false);
      }
    },
    [products, addToCart]
  );

  const startScanLoop = useCallback(() => {
    stopScanLoop();
    let busy = false;
    const tick = async () => {
      if (!isMountedRef.current || !videoRef.current || pausedForAddRef.current) {
        scanLoopRef.current = setTimeout(tick, 180);
        return;
      }
      if (!busy) {
        busy = true;
        try {
          const code = await decodeFrame(videoRef.current);
          if (code && !pausedForAddRef.current) {
            await processBarcode(code);
          }
        } catch { /* ignore */ } finally {
          busy = false;
        }
      }
      if (isMountedRef.current) {
        scanLoopRef.current = setTimeout(tick, 90);
      }
    };
    scanLoopRef.current = setTimeout(tick, 120);
  }, [decodeFrame, processBarcode, stopScanLoop]);

  const startCamera = useCallback(
    async (deviceId = null) => {
      if (!isMountedRef.current) return;
      stopStream();
      setCamStatus('starting');
      setCamError('');
      try {
        const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
        const constraints = {
          video: deviceId
            ? { deviceId: { exact: deviceId }, width: { ideal: isMobile ? 1080 : 1280 }, height: { ideal: isMobile ? 1920 : 720 } }
            : { facingMode: { ideal: 'environment' }, width: { ideal: isMobile ? 1080 : 1280 }, height: { ideal: isMobile ? 1920 : 720 } },
          audio: false,
        };
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        if (!isMountedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          video.setAttribute('playsinline', 'true');
          video.setAttribute('autoplay', 'true');
          video.muted = true;
          await video.play().catch(() => {});
        }
        const track = stream.getVideoTracks()[0];
        if (track) {
          const caps = track.getCapabilities?.() || {};
          setTorchSupported(Boolean(caps.torch));
        }
        if (isMountedRef.current) {
          setCamStatus('scanning');
          startScanLoop();
        }
      } catch (err) {
        if (!isMountedRef.current) return;
        setCamStatus('error');
        setCamError(
          err?.name === 'NotAllowedError'
            ? 'กรุณาอนุญาตสิทธิ์กล้องในเบราว์เซอร์ หรือยิงด้วยปืนบาร์โค้ด/พิมพ์รหัสด้านล่าง'
            : 'ไม่สามารถเปิดกล้องได้ (สามารถใช้ปืนยิงบาร์โค้ดหรือพิมพ์รหัสด้านล่างได้ทันที)'
        );
      }
    },
    [stopStream, startScanLoop]
  );

  // Start camera ONLY during 'scan' step; STOP completely during 'review' step!
  useEffect(() => {
    isMountedRef.current = true;
    unlockAudio();

    if (step !== 'scan') {
      stopStream();
      return () => {};
    }

    const boot = async () => {
      try {
        if (navigator.mediaDevices?.enumerateDevices) {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const cams = devices.filter((d) => d.kind === 'videoinput');
          if (cams.length > 0) {
            setCameras(cams);
            const backIdx = cams.findIndex((c) => /back|rear|environment/i.test(c.label));
            const chosen = backIdx >= 0 ? backIdx : cams.length - 1;
            setCameraIdx(chosen);
            await startCamera(cams[chosen].deviceId);
            return;
          }
        }
      } catch { /* fallback */ }
      await startCamera(null);
    };

    boot();
    return () => {
      stopStream();
    };
  }, [step]);

  useEffect(() => {
    return () => {
      isMountedRef.current = false;
      stopStream();
    };
  }, [stopStream]);

  const saveQuickAddWithPrice = (overridePrice = null) => {
    const priceNum = parseFloat(overridePrice ?? quickAddPrice);
    if (!Number.isFinite(priceNum) || priceNum <= 0) return;

    const cleanName = quickAddName.trim();
    const shortTail = String(quickAddBarcode || '').slice(-4);
    const finalName = cleanName || `สินค้า ${priceNum}฿${shortTail ? ` (#${shortTail})` : ''}`;

    const dup = findDuplicateProduct({ barcode: quickAddBarcode });
    const targetProd = dup?.product
      ? dup.product
      : addProduct({
          name: finalName,
          barcode: quickAddBarcode,
          categoryId: 'cat_dry_food',
          type: 'packaged',
          isWeighted: false,
          unit: 'ชิ้น',
          baseUnit: 'ชิ้น',
          sellPrice: priceNum,
          costPrice: 0,
          stock: stockTrackingOn ? parseFloat(quickAddStock) || 0 : 0,
          minStockAlert: stockTrackingOn ? 5 : 0,
          image: quickAddImage || '',
          needsNameUpdate: !cleanName,
        });

    if (targetProd) {
      addToCart(targetProd, { quantity: 1 });
      if (soundOnRef.current) playScanBeep();
      setFeedbackBanner({
        type: 'ok',
        title: `บันทึกและลงบิลแล้ว: ${targetProd.name}`,
        subtitle: `+1 ชิ้น · ${formatBaht(targetProd.sellPrice)} (ครั้งหน้ายิงติดทันที)`,
      });
    }
    setQuickAddBarcode('');
    lastScannedRef.current = { code: quickAddBarcode, time: Date.now() };
  };

  const handleQuickAddSave = (e) => {
    e.preventDefault();
    saveQuickAddWithPrice();
  };

  const handleVoiceName = () => {
    if (isListeningVoice) return;
    setIsListeningVoice(true);
    startThaiVoiceInput({
      onResult: (text) => {
        setQuickAddName(text);
        setIsListeningVoice(false);
      },
      onError: () => setIsListeningVoice(false),
      onEnd: () => setIsListeningVoice(false),
    });
  };

  const handleAiPhotoRead = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAiReadingPhoto(true);
    setQuickAddSourceNote(
      getActiveGeminiApiKey()
        ? 'AI Gemini กำลังอ่านชื่อสินค้าจากรูป...'
        : 'กำลังอ่านชื่อสินค้าจากรูปด้วย OCR ออฟไลน์...'
    );
    try {
      const res = await analyzeProductWithAI(file);
      if (!isMountedRef.current) return;
      if (res?.name && !res.name.includes('โปรดระบุชื่อ')) {
        setQuickAddName(res.name);
        setQuickAddSourceNote(
          res.aiEngine === 'gemini'
            ? 'AI Gemini อ่านชื่อสินค้าให้แล้ว — แตะราคาขายด้านบนได้เลย!'
            : 'อ่านชื่อจากฉลากด้วย OCR แล้ว (ใส่ Gemini API Key ในตั้งค่าร้านเพื่อความแม่นยำสูงสุด)'
        );
      } else {
        setQuickAddSourceNote('อ่านชื่อจากภาพไม่ชัดเจน พิมพ์สั้นๆ หรือกดปุ่มราคาได้เลย');
      }
    } catch {
      if (isMountedRef.current) setQuickAddSourceNote('อ่านรูปไม่สำเร็จ แตะราคาขายได้เลย');
    } finally {
      if (isMountedRef.current) setAiReadingPhoto(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleLinkToExisting = (targetProd) => {
    const res = linkBarcodeToProduct(targetProd.id, quickAddBarcode);
    if (!res.success) {
      setFeedbackBanner({
        type: 'warn',
        title: res.error || 'ผูกบาร์โค้ดไม่สำเร็จ',
        subtitle: 'ลองเลือกรายการอื่น',
      });
      return;
    }
    const prodToAdd = res.product || targetProd;
    addToCart(prodToAdd, { quantity: 1 });
    if (soundOnRef.current) playScanBeep();
    const aliasCount = (prodToAdd.aliasBarcodes?.length || 0) + 1;
    setFeedbackBanner({
      type: 'ok',
      title: `ผูกเข้ากับ "${prodToAdd.name}" + ลงบิลแล้ว!`,
      subtitle: `ราคา ${formatBaht(prodToAdd.sellPrice)} · สินค้านี้รองรับ ${aliasCount} บาร์โค้ด (หลายกลิ่น/รส)`,
    });
    setQuickAddBarcode('');
    setQuickAddMode('new');
    setLinkSearch('');
    lastScannedRef.current = { code: quickAddBarcode, time: Date.now() };
  };

  const linkableProducts = products
    .filter((p) => p.active !== false && !p.isWeighted)
    .filter((p) => {
      const q = linkSearch.trim().toLowerCase();
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || String(p.sellPrice).includes(q);
    })
    .slice(0, 12);

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    processBarcode(manualInput.trim(), { bypassCooldown: true });
    setManualInput('');
  };

  const handleSwitchCamera = async () => {
    playClickSound();
    if (cameras.length > 1) {
      const next = (cameraIdx + 1) % cameras.length;
      setCameraIdx(next);
      await startCamera(cameras[next].deviceId);
    }
  };

  const handleToggleTorch = async () => {
    playClickSound();
    const track = streamRef.current?.getVideoTracks()[0];
    if (track?.applyConstraints) {
      try {
        await track.applyConstraints({ advanced: [{ torch: !torchOn }] });
        setTorchOn((v) => !v);
      } catch { /* ignore */ }
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content fast-scan-modal animate-scale-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with 2-step indicator */}
        <div className="modal-header">
          <div className="header-info">
            <div className="brand-logo-wrap" style={{ width: 36, height: 36 }}>
              {step === 'scan' ? (
                <ScanBarcode size={19} className="text-white" />
              ) : (
                <ClipboardCheck size={19} className="text-white" />
              )}
            </div>
            <div>
              <h3 className="modal-title">
                {step === 'scan' ? 'สแกนคิดเงินเร็ว (ขั้น 1/2: สแกน)' : 'ตรวจบิลก่อนคิดเงิน (ขั้น 2/2)'}
              </h3>
              <p className="modal-subtitle">
                {step === 'scan'
                  ? 'ยิงติดมีเสียง+แฟลชเขียว · กันนับซ้ำอัตโนมัติ 2.8 วิ'
                  : 'ปิดกล้องแล้ว ตรวจจำนวนและยอดเงินก่อนกดรับเงิน'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="icon-btn"
              title={soundOn ? 'ปิดเสียงปี๊บ' : 'เปิดเสียงปี๊บ'}
              onClick={() => {
                unlockAudio();
                setSoundOn((v) => !v);
              }}
            >
              {soundOn ? <Volume2 size={18} className="text-primary" /> : <VolumeX size={18} className="text-muted" />}
            </button>
            <button type="button" className="icon-btn close-btn" onClick={onClose} aria-label="ปิด">
              <X size={20} />
            </button>
          </div>
        </div>

        {/* STEP 1: LIVE SCAN VIEW */}
        {step === 'scan' && (
          <div className="fast-scan-body">
            {/* Camera Viewport */}
            <div className="fast-scan-camera-box">
              <canvas ref={canvasRef} style={{ display: 'none' }} />
              <video
                ref={videoRef}
                className="scanner-native-video"
                style={{ transform: rotation ? `rotate(${rotation}deg)` : 'none' }}
                playsInline
                muted
                autoPlay
              />
              {scanFlash && <div className="scan-success-flash" aria-hidden="true" />}

              {camStatus === 'scanning' && !quickAddBarcode && (
                <div className="scan-aim-overlay">
                  <div className="laser-line" />
                  <div className="aim-corner top-left" />
                  <div className="aim-corner top-right" />
                  <div className="aim-corner bottom-left" />
                  <div className="aim-corner bottom-right" />
                </div>
              )}

              {camStatus === 'starting' && (
                <div className="scanner-loading-overlay">
                  <RefreshCw className="animate-spin text-primary mb-2" size={28} />
                  <p className="text-xs font-medium">กำลังเปิดกล้อง...</p>
                </div>
              )}

              {camStatus === 'error' && (
                <div className="scanner-error-overlay">
                  <AlertCircle size={28} className="text-danger mb-1" />
                  <p className="text-xs text-center px-4">{camError}</p>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm mt-2"
                    onClick={() => startCamera(cameras[cameraIdx]?.deviceId ?? null)}
                  >
                    <RefreshCw size={14} /> ลองเปิดกล้องใหม่
                  </button>
                </div>
              )}

              {/* Compact camera controls overlay */}
              <div className="fast-scan-cam-controls">
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                >
                  <RotateCw size={13} /> หมุน
                </button>
                {cameras.length > 1 && (
                  <button type="button" className="btn btn-secondary btn-xs" onClick={handleSwitchCamera}>
                    <RefreshCw size={13} /> สลับเลนส์
                  </button>
                )}
                {torchSupported && (
                  <button
                    type="button"
                    className={`btn btn-xs ${torchOn ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={handleToggleTorch}
                  >
                    <Zap size={13} /> {torchOn ? 'ปิดไฟ' : 'ไฟฉาย'}
                  </button>
                )}
              </div>
            </div>

            {/* Unmistakable Feedback Banner */}
            {feedbackBanner && (
              <div
                className={`fast-scan-banner ${
                  feedbackBanner.type === 'ok'
                    ? 'is-ok'
                    : feedbackBanner.type === 'warn'
                    ? 'is-warn'
                    : 'is-cooldown'
                }`}
                role="status"
              >
                {feedbackBanner.type === 'ok' ? (
                  <CheckCircle2 size={20} />
                ) : (
                  <AlertCircle size={20} />
                )}
                <div className="min-w-0">
                  <strong className="block text-sm truncate">{feedbackBanner.title}</strong>
                  <span className="block text-xs opacity-90">{feedbackBanner.subtitle}</span>
                </div>
              </div>
            )}

            {/* 1-Second Price-Only OR Link Multi-Scent Variant OR AI Photo Read */}
            {quickAddBarcode ? (
              <div className="fast-scan-quickadd">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex gap-1">
                    <button
                      type="button"
                      className={`btn btn-xs ${quickAddMode === 'new' ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => setQuickAddMode('new')}
                    >
                      เพิ่มสินค้าใหม่ (1 แตะ)
                    </button>
                    <button
                      type="button"
                      className={`btn btn-xs ${quickAddMode === 'link' ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => setQuickAddMode('link')}
                    >
                      <Link2 size={13} />
                      <span>ผูกสินค้าเดิม (หลายกลิ่น/รส)</span>
                    </button>
                  </div>
                  <span className="font-mono text-xs text-muted">{quickAddBarcode}</span>
                </div>

                {quickAddMode === 'link' ? (
                  <div>
                    <p className="text-xs text-muted mb-2">
                      เช่น น้ำยาปรับผ้านุ่มหลายกลิ่น / ขนมหลายรส ที่ราคาเท่ากัน — ผูกบาร์โค้ดนี้เข้ากับสินค้าเดิมได้เลย ไม่ต้องสร้างซ้ำ!
                    </p>
                    <input
                      type="text"
                      className="form-control form-control-sm mb-2"
                      placeholder="ค้นหาชื่อสินค้าเดิม หรือราคา เช่น น้ำยาปรับผ้านุ่ม, 20..."
                      value={linkSearch}
                      onChange={(e) => setLinkSearch(e.target.value)}
                      autoFocus
                    />
                    <div className="flex flex-col gap-1 mb-2" style={{ maxHeight: 160, overflowY: 'auto' }}>
                      {linkableProducts.length === 0 ? (
                        <p className="text-xs text-muted text-center py-2">ยังไม่มีสินค้าเดิมในร้าน กดแท็บ "เพิ่มสินค้าใหม่" ได้เลย</p>
                      ) : (
                        linkableProducts.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            className="fast-scan-row"
                            style={{ cursor: 'pointer', textAlign: 'left', width: '100%' }}
                            onClick={() => handleLinkToExisting(p)}
                          >
                            <div className="min-w-0 flex-1">
                              <strong className="block text-xs truncate">{p.name}</strong>
                              <span className="text-xs text-muted">
                                {formatBaht(p.sellPrice)} · ผูกอยู่ {(p.aliasBarcodes?.length || 0) + 1} บาร์โค้ด
                              </span>
                            </div>
                            <span className="btn btn-primary btn-xs">ผูก + ลงบิล</span>
                          </button>
                        ))
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm w-full"
                      onClick={() => {
                        setQuickAddBarcode('');
                        setQuickAddMode('new');
                      }}
                    >
                      ข้ามชิ้นนี้
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleQuickAddSave}>
                    {quickAddLoading || aiReadingPhoto ? (
                      <div className="flex items-center gap-2 text-xs text-muted mb-2">
                        <Loader2 size={14} className="animate-spin" />
                        <span>{aiReadingPhoto ? quickAddSourceNote : 'กำลังค้นชื่ออัตโนมัติ... (แตะราคาด้านล่างได้เลยไม่ต้องรอ)'}</span>
                      </div>
                    ) : quickAddSourceNote ? (
                      <p className="text-xs text-muted mb-2">{quickAddSourceNote}</p>
                    ) : null}

                    {/* 1-Tap Quick Price Chips (Tap once -> Instant Save & Scan Next!) */}
                    <div className="quick-price-chips mb-2">
                      {QUICK_PRICES.map((pr) => (
                        <button
                          key={pr}
                          type="button"
                          className={`quick-price-chip ${Number(quickAddPrice) === pr ? 'active' : ''}`}
                          onClick={() => {
                            playClickSound();
                            saveQuickAddWithPrice(pr);
                          }}
                        >
                          {pr}฿
                        </button>
                      ))}
                    </div>

                    {/* Price input first (autoFocus numeric keyboard) */}
                    <div className="form-row mb-2">
                      <div className="form-group flex-1 mb-0">
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.25"
                          min="0.25"
                          className="form-control highlight-cash font-bold"
                          placeholder="พิมพ์ราคาขาย (บาท) *"
                          value={quickAddPrice}
                          onChange={(e) => setQuickAddPrice(e.target.value)}
                          autoFocus
                          required
                        />
                      </div>
                      {stockTrackingOn && (
                        <div className="form-group mb-0" style={{ width: 88 }}>
                          <input
                            type="number"
                            inputMode="numeric"
                            min="0"
                            className="form-control"
                            placeholder="สต็อก"
                            value={quickAddStock}
                            onChange={(e) => setQuickAddStock(e.target.value)}
                          />
                        </div>
                      )}
                    </div>

                    {/* Optional Name + AI Photo Reader + Thai Voice-to-Text */}
                    <input
                      ref={aiPhotoInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      style={{ display: 'none' }}
                      onChange={handleAiPhotoRead}
                    />
                    <div className="flex gap-1 mb-2 flex-wrap">
                      <input
                        type="text"
                        className="form-control form-control-sm flex-1"
                        placeholder="ชื่อสินค้า (เว้นว่างได้)"
                        value={quickAddName}
                        onChange={(e) => setQuickAddName(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={aiReadingPhoto}
                        onClick={() => aiPhotoInputRef.current?.click()}
                        title="ถ่ายรูปหน้าซอง/ขวดให้ AI อ่านชื่อสินค้าอัตโนมัติ"
                      >
                        <Sparkles size={14} />
                        <span>{aiReadingPhoto ? 'กำลังอ่าน...' : 'AI อ่านรูป'}</span>
                      </button>
                      {voiceSupported && (
                        <button
                          type="button"
                          className={`btn btn-sm ${isListeningVoice ? 'btn-primary' : 'btn-secondary'}`}
                          onClick={handleVoiceName}
                          title="กดแล้วพูดชื่อสินค้าเป็นภาษาไทยได้เลย"
                        >
                          {isListeningVoice ? <MicOff size={14} /> : <Mic size={14} />}
                          <span>{isListeningVoice ? 'ฟังอยู่...' : 'พูดชื่อ'}</span>
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1 mb-2">
                      {QUICK_LABELS.map((lbl) => (
                        <button
                          key={lbl}
                          type="button"
                          className="quick-label-chip"
                          onClick={() => setQuickAddName(lbl)}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setQuickAddBarcode('')}
                      >
                        ข้าม
                      </button>
                      <button type="submit" className="btn btn-primary btn-sm flex-1" disabled={!quickAddPrice}>
                        <CheckCircle2 size={15} />
                        <span>บันทึก + ลงบิล + สแกนต่อ</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ) : (
              /* Manual / USB Gun quick bar */
              <form onSubmit={handleManualSubmit} className="flex gap-2 px-4 pt-2">
                <input
                  type="text"
                  className="form-control form-control-sm font-mono flex-1"
                  placeholder="หรือยิงปืน USB / พิมพ์รหัสบาร์โค้ดแล้วกด Enter..."
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                />
                <button type="submit" className="btn btn-secondary btn-sm">
                  เพิ่ม
                </button>
              </form>
            )}

            {/* Live Scanned Mini-Cart */}
            <div className="fast-scan-list">
              {cart.length === 0 ? (
                <p className="text-xs text-muted text-center py-4">
                  ยังไม่มีรายการ — ส่องบาร์โค้ดสินค้าทีละชิ้นได้เลย
                </p>
              ) : (
                cart.map((item) => (
                  <div key={item.cartItemId} className="fast-scan-row">
                    <div className="min-w-0 flex-1">
                      <strong className="block text-sm truncate">{item.name}</strong>
                      <span className="text-xs text-muted">
                        {formatBaht(item.sellPrice)} / {item.unit}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      {!item.isWeighted && (
                        <>
                          <button
                            type="button"
                            className="qty-mini-btn"
                            onClick={() => updateCartItemQty(item.cartItemId, item.qty - 1)}
                            aria-label="ลด"
                          >
                            <Minus size={13} />
                          </button>
                          <span className="font-mono font-bold text-sm px-1">{item.qty}</span>
                          <button
                            type="button"
                            className="qty-mini-btn"
                            onClick={() => updateCartItemQty(item.cartItemId, item.qty + 1)}
                            aria-label="เพิ่ม"
                          >
                            <Plus size={13} />
                          </button>
                        </>
                      )}
                      <strong className="font-mono text-sm ml-2" style={{ minWidth: 64, textAlign: 'right' }}>
                        {satangToBaht(item.subtotalSatang ?? bahtToSatang(item.subtotal)).toFixed(2)}
                      </strong>
                      <button
                        type="button"
                        className="icon-btn-sm text-danger"
                        onClick={() => removeFromCart(item.cartItemId)}
                        aria-label="ลบ"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Footer CTA -> Step 2 Review */}
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                กลับหน้าขาย
              </button>
              <button
                type="button"
                className="btn btn-primary btn-large flex-1"
                disabled={cart.length === 0}
                onClick={() => {
                  playClickSound();
                  setQuickAddBarcode('');
                  setStep('review');
                }}
              >
                <ClipboardCheck size={18} />
                <span>
                  ตรวจบิลก่อนคิดเงิน ({cartTotalUnits} ชิ้น · {formatBaht(satangToBaht(cartTotalSatang))})
                </span>
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: BILL REVIEW BEFORE PAYMENT (Camera OFF!) */}
        {step === 'review' && (
          <div className="fast-scan-body">
            <div className="inline-alert inline-alert-info mx-4 mt-3 mb-2 text-xs">
              <CheckCircle2 size={16} />
              <span>ปิดกล้องสแกนแล้ว ตรวจความถูกต้องของรายการด้านล่างก่อนกดรับเงินได้เลย</span>
            </div>

            <div className="fast-scan-review-list">
              {cart.length === 0 ? (
                <p className="text-sm text-muted text-center py-8">ไม่มีรายการในบิล</p>
              ) : (
                cart.map((item, idx) => (
                  <div key={item.cartItemId} className="fast-scan-row">
                    <div className="min-w-0 flex-1">
                      <strong className="block text-sm">
                        {idx + 1}. {item.name}
                      </strong>
                      <span className="text-xs text-muted">
                        @{formatBaht(item.sellPrice)} / {item.unit}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {!item.isWeighted ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            className="qty-mini-btn"
                            onClick={() => updateCartItemQty(item.cartItemId, item.qty - 1)}
                          >
                            <Minus size={14} />
                          </button>
                          <span className="font-mono font-bold text-sm px-2">{item.qty}</span>
                          <button
                            type="button"
                            className="qty-mini-btn"
                            onClick={() => updateCartItemQty(item.cartItemId, item.qty + 1)}
                          >
                            <Plus size={14} />
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs font-mono">{Number(item.qty).toFixed(3)} กก.</span>
                      )}
                      <strong className="font-mono text-base" style={{ minWidth: 74, textAlign: 'right' }}>
                        {formatBaht(satangToBaht(item.subtotalSatang ?? bahtToSatang(item.subtotal)))}
                      </strong>
                      <button
                        type="button"
                        className="icon-btn-sm text-danger"
                        onClick={() => removeFromCart(item.cartItemId)}
                        aria-label="ลบรายการ"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="fast-scan-review-total">
              <div>
                <span className="text-xs text-muted block">
                  ทั้งหมด {cart.length} รายการ ({cartTotalUnits} ชิ้น)
                </span>
                <strong className="text-base">ยอดรวมที่ต้องชำระ</strong>
              </div>
              <strong className="text-2xl text-primary font-mono">
                {formatBaht(satangToBaht(cartTotalSatang))}
              </strong>
            </div>

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  playClickSound();
                  setStep('scan');
                }}
              >
                <ArrowLeft size={16} />
                <span>สแกนเพิ่ม</span>
              </button>
              <button
                type="button"
                className="btn btn-primary btn-large flex-1"
                disabled={cart.length === 0}
                onClick={() => {
                  playClickSound();
                  onClose();
                  onProceedToPayment();
                }}
              >
                <CreditCard size={18} />
                <span>ไปหน้าคิดเงิน / รับเงิน ({formatBaht(satangToBaht(cartTotalSatang))})</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
