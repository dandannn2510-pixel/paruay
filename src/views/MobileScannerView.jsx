import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Smartphone,
  Camera,
  Zap,
  RefreshCw,
  RotateCw,
  CheckCircle2,
  AlertCircle,
  Search,
  ArrowLeft,
  Wifi,
  WifiOff,
  Image as ImageIcon,
  Layers,
  ShoppingBag,
} from 'lucide-react';
import { scanBarcodeFromImageFile } from '../utils/barcodeScanner';
import {
  buildSafeCameraConstraints,
  decodeLiveVideoFrame,
  resetCameraZoomAndFocus,
} from '../utils/liveFrameDecoder';
import { createScannerClient } from '../services/remoteScannerService';
import { playScanBeep, playClickSound, playErrorBuzz, unlockAudio } from '../utils/sound';

export function MobileScannerView({ initialPairCode = '', onExit }) {
  // Pairing room state
  const [pairCode, setPairCode] = useState(
    initialPairCode || localStorage.getItem('paruay_last_joined_pair') || ''
  );
  const [isChangingRoom, setIsChangingRoom] = useState(!initialPairCode && !localStorage.getItem('paruay_last_joined_pair'));
  const [inputRoom, setInputRoom] = useState(initialPairCode || localStorage.getItem('paruay_last_joined_pair') || '');

  // Connection state
  const [channelState, setChannelState] = useState('connecting'); // 'connecting' | 'ready' | 'error' | 'unavailable'
  const [connectionStatus, setConnectionStatus] = useState({ connected: false, hostName: '' });
  const clientRef = useRef(null);

  // Camera state
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const canvasRef = useRef(null);
  const scanLoopRef = useRef(null);
  const isMountedRef = useRef(true);
  const lastScannedRef = useRef({ code: '', time: 0 });
  const fileInputRef = useRef(null);

  const [cameraStatus, setCameraStatus] = useState('starting'); // 'starting' | 'scanning' | 'error'
  const [cameraError, setCameraError] = useState('');
  const [cameras, setCameras] = useState([]);
  const [cameraIdx, setCameraIdx] = useState(0);
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [rotation, setRotation] = useState(0);

  // Feedback state
  const [lastAck, setLastAck] = useState(null);
  const [scanFlash, setScanFlash] = useState(false);
  const [recentScans, setRecentScans] = useState([]);
  const [manualCode, setManualCode] = useState('');
  const [isScanningPhoto, setIsScanningPhoto] = useState(false);

  const rotationRef = useRef(rotation);
  rotationRef.current = rotation;

  // ──────────────────────────────────────────────────────────────────────────
  // Remote Realtime Connection Controller (single lifecycle owner — never double-connects!)
  // ──────────────────────────────────────────────────────────────────────────
  const selectRoom = useCallback((targetCode) => {
    const clean = String(targetCode || '').replace(/\D/g, '').trim();
    if (!clean || clean.length < 3) return;
    try {
      localStorage.setItem('paruay_last_joined_pair', clean);
    } catch {
      // ignore
    }
    setPairCode(clean);
    setInputRoom(clean);
    setIsChangingRoom(false);
  }, []);

  useEffect(() => {
    if (!pairCode || isChangingRoom) return undefined;

    setConnectionStatus({ connected: false, hostName: '' });
    setChannelState('connecting');

    const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent);
    const deviceName = isIos ? 'iPhone มือถือ' : 'Android มือถือ';

    const client = createScannerClient({
      pairCode,
      deviceName,
      onChannelStateChange: (st) => {
        if (isMountedRef.current) setChannelState(st);
      },
      onHostStatusChange: (status) => {
        if (isMountedRef.current) setConnectionStatus(status);
      },
      onScanAck: (ack) => {
        if (!isMountedRef.current) return;
        setLastAck({ ...ack, pending: false });
        setRecentScans((prev) => [
          {
            barcode: ack.barcode,
            productName: ack.productName || 'เพิ่มลงบิลแล้ว',
            price: ack.price || 0,
            cartCount: ack.cartCount || 0,
            time: new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          },
          ...prev.slice(0, 19),
        ]);
      },
    });

    clientRef.current = client;
    return () => {
      if (clientRef.current) {
        clientRef.current.destroy();
        clientRef.current = null;
      }
    };
  }, [pairCode, isChangingRoom]);

  // ──────────────────────────────────────────────────────────────────────────
  // Dispatch Barcode to iPad/PC Host (also auto-detects Pairing QR codes!)
  // ──────────────────────────────────────────────────────────────────────────
  const sendBarcodeToHost = useCallback(
    async (code) => {
      const cleanCode = String(code).trim();
      if (!cleanCode) return;

      // Smart QR auto-pair: if user points scanner camera at the iPad's pairing QR, auto-join that room!
      const pairMatch = cleanCode.match(/[?&]pair=(\d{4,6})/i);
      if (pairMatch && pairMatch[1]) {
        unlockAudio();
        playScanBeep();
        selectRoom(pairMatch[1]);
        setLastAck({
          barcode: `ห้อง ${pairMatch[1]}`,
          productName: `กำลังเชื่อมต่อกับหน้าจอขายห้อง ${pairMatch[1]}...`,
          price: 0,
          pending: false,
        });
        return;
      }

      const now = Date.now();
      const elapsed = now - lastScannedRef.current.time;
      const isSame = cleanCode === lastScannedRef.current.code;
      // 2.8s anti-double-scan lock on same barcode; 450ms fast scan on different barcode
      if (isSame && elapsed < 2800) return;
      if (!isSame && elapsed < 450) return;
      lastScannedRef.current = { code: cleanCode, time: now };

      // Haptic, unlocked iOS sound & bright green flash on phone
      unlockAudio();
      playScanBeep();
      if (navigator.vibrate) {
        try { navigator.vibrate([90]); } catch { /* ignore */ }
      }
      setScanFlash(true);
      setTimeout(() => {
        if (isMountedRef.current) setScanFlash(false);
      }, 240);

      if (!clientRef.current) {
        setLastAck({
          barcode: cleanCode,
          productName: 'ยังไม่ได้กรอกเลขห้อง — แตะปุ่ม "ห้อง" มุมขวาบนก่อน',
          price: 0,
          pending: false,
        });
        playErrorBuzz();
        return;
      }

      setLastAck({
        barcode: cleanCode,
        productName: connectionStatus.connected
          ? 'ส่งเข้าจอคิดเงินแล้ว...'
          : `ส่งไปห้อง ${pairCode} แล้ว (ตรวจให้หน้าจอขายเปิดรับอยู่)`,
        price: 0,
        pending: true,
      });

      const sendRes = await clientRef.current.sendScan(cleanCode);
      if (!sendRes?.sent && isMountedRef.current) {
        setLastAck({
          barcode: cleanCode,
          productName: sendRes?.reason || 'ส่งสัญญาณไม่สำเร็จ ลองสแกนใหม่',
          price: 0,
          pending: false,
        });
        playErrorBuzz();
      }
    },
    [selectRoom, connectionStatus.connected, pairCode]
  );

  // ──────────────────────────────────────────────────────────────────────────
  // Camera Stream & Frame Decode
  // ──────────────────────────────────────────────────────────────────────────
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

  const startScanLoop = useCallback(() => {
    stopScanLoop();
    let isBusy = false;
    let frameCount = 0;

    const tick = async () => {
      if (!isMountedRef.current || !videoRef.current || document.visibilityState !== 'visible') {
        scanLoopRef.current = setTimeout(tick, 300);
        return;
      }

      if (!isBusy) {
        isBusy = true;
        frameCount += 1;
        try {
          const code = await decodeLiveVideoFrame(videoRef.current, {
            rotation: rotationRef.current,
            frameCount,
          });
          if (code) {
            sendBarcodeToHost(code);
          }
        } catch (err) {
          console.warn('[MobileScanner] frame decode error:', err);
        } finally {
          isBusy = false;
        }
      }

      if (isMountedRef.current) {
        // 200ms (~5 FPS) keeps phone cool and 60 FPS smooth while scanning instantly
        scanLoopRef.current = setTimeout(tick, 200);
      }
    };

    scanLoopRef.current = setTimeout(tick, 180);
  }, [sendBarcodeToHost, stopScanLoop]);

  const startCamera = useCallback(async (deviceId = null) => {
    if (!isMountedRef.current) return;
    stopStream();
    setCameraStatus('starting');
    setCameraError('');

    try {
      const constraints = buildSafeCameraConstraints(deviceId);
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

      const { torchSupported: hasTorch } = await resetCameraZoomAndFocus(stream);
      setTorchSupported(hasTorch);

      // Populate lens list AFTER permission is granted (never overrides default 1x wide lens!)
      if (!deviceId && navigator.mediaDevices?.enumerateDevices) {
        navigator.mediaDevices.enumerateDevices().then((devices) => {
          if (!isMountedRef.current) return;
          const cams = devices.filter((d) => d.kind === 'videoinput');
          setCameras(cams);
        }).catch(() => {});
      }

      if (isMountedRef.current) {
        setCameraStatus('scanning');
        startScanLoop();
      }
    } catch (err) {
      console.error('[MobileScanner] Camera failed:', err);
      if (!isMountedRef.current) return;
      setCameraStatus('error');
      setCameraError(err.message || 'เปิดกล้องไม่ได้ กรุณาอนุญาตสิทธิ์กล้อง');
    }
  }, [stopStream, startScanLoop]);

  // Mount lifecycle — ALWAYS open native 1x wide back lens (`startCamera(null)`) so iPhone never picks Telephoto zoom!
  useEffect(() => {
    isMountedRef.current = true;
    unlockAudio();
    startCamera(null);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && isMountedRef.current) {
        const video = videoRef.current;
        const stream = streamRef.current;
        const isEnded = stream?.getVideoTracks().some((t) => t.readyState === 'ended');
        if (!stream || isEnded || video?.paused) {
          startCamera(null);
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      isMountedRef.current = false;
      document.removeEventListener('visibilitychange', handleVisibility);
      stopStream();
    };
  }, []);

  // Controls
  const handleSwitchCamera = async () => {
    playClickSound();
    if (cameras.length > 1) {
      const next = (cameraIdx + 1) % cameras.length;
      setCameraIdx(next);
      await startCamera(cameras[next].deviceId);
    } else {
      await startCamera(null);
    }
  };

  const handleToggleTorch = async () => {
    playClickSound();
    const track = streamRef.current?.getVideoTracks()[0];
    if (track && track.applyConstraints) {
      try {
        await track.applyConstraints({ advanced: [{ torch: !torchOn }] });
        setTorchOn((prev) => !prev);
      } catch (err) {
        console.warn('Torch failed:', err);
      }
    }
  };

  const handleRotate = () => {
    playClickSound();
    setRotation((prev) => (prev + 90) % 360);
  };

  const handlePhotoScan = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsScanningPhoto(true);
    playClickSound();
    try {
      const code = await scanBarcodeFromImageFile(file);
      if (code) {
        sendBarcodeToHost(code);
      } else {
        alert('ไม่พบบาร์โค้ดในภาพ กรุณาถ่ายใหม่ให้ชัดเจน');
      }
    } catch (err) {
      alert('ไม่พบบาร์โค้ดในภาพ กรุณาถ่ายใหม่ให้ชัดเจน');
    } finally {
      setIsScanningPhoto(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleManualSubmit = (e) => {
    e.preventDefault();
    const code = manualCode.trim();
    if (!code) return;
    sendBarcodeToHost(code);
    setManualCode('');
  };

  return (
    <div className="mobile-scanner-view-container animate-fade-in">
      {/* Offscreen Canvas */}
      <canvas ref={canvasRef} style={{ display: 'none' }} />

      {/* Top Floating App Bar */}
      <div className="mobile-scanner-top-bar">
        <div className="flex items-center gap-2">
          {onExit && (
            <button type="button" className="icon-btn text-white" onClick={onExit} title="กลับ">
              <ArrowLeft size={20} />
            </button>
          )}
          <div className="mobile-scanner-title-group">
            <h4 className="text-white font-bold text-sm flex items-center gap-1.5 leading-none">
              <Smartphone size={16} className="text-emerald-400" /> ปืนสแกนเนอร์มือถือ
            </h4>
            <span className="text-[11px] text-slate-300">
              {connectionStatus.connected ? (
                <span className="text-emerald-400 font-medium flex items-center gap-1">
                  <span className="status-dot-pulse bg-emerald-400" /> เชื่อมกับจอขายแล้ว (ห้อง {pairCode})
                </span>
              ) : !pairCode ? (
                <span className="text-amber-300 flex items-center gap-1">
                  <WifiOff size={11} /> ส่อง QR บนจอขาย หรือแตะปุ่ม "ห้อง" เพื่อกรอกเลข 4 ตัว
                </span>
              ) : channelState === 'ready' ? (
                <span className="text-amber-300 flex items-center gap-1">
                  <Wifi size={11} className="animate-pulse" /> เข้าห้อง {pairCode} แล้ว — รอจอขายเปิดรับ...
                </span>
              ) : channelState === 'unavailable' ? (
                <span className="text-red-300 flex items-center gap-1">
                  <WifiOff size={11} /> ไม่พบการตั้งค่าคลาวด์
                </span>
              ) : (
                <span className="text-amber-300 flex items-center gap-1">
                  <Wifi size={11} className="animate-pulse" /> กำลังเชื่อมต่อห้อง {pairCode}...
                </span>
              )}
            </span>
          </div>
        </div>

        {/* Change room button */}
        <button
          type="button"
          className="btn btn-secondary btn-sm text-xs py-1 px-2.5 bg-slate-800/80 border-slate-700 text-white"
          onClick={() => {
            playClickSound();
            setIsChangingRoom(true);
          }}
        >
          <span>ห้อง: <strong>{pairCode || 'เลือก'}</strong></span>
        </button>
      </div>

      {/* Main Camera Viewfinder Box */}
      <div className="mobile-scanner-viewport">
        <video
          ref={videoRef}
          className="mobile-scanner-video"
          style={{ transform: rotation ? `rotate(${rotation}deg)` : 'none' }}
          playsInline
          muted
          autoPlay
        />

        {/* Laser Aim Box */}
        {cameraStatus === 'scanning' && (
          <div className="scan-aim-overlay">
            <div className="laser-line" />
            <div className="aim-corner top-left" />
            <div className="aim-corner top-right" />
            <div className="aim-corner bottom-left" />
            <div className="aim-corner bottom-right" />
            <span className="scan-guide-text">เล็งบาร์โค้ดให้อยู่ในกรอบ ข้อมูลจะเด้งไป iPad ทันที</span>
          </div>
        )}

        {/* Loading Spinner */}
        {cameraStatus === 'starting' && (
          <div className="scanner-loading-overlay">
            <RefreshCw className="animate-spin text-primary mb-2" size={36} />
            <p className="text-sm font-bold text-white">กำลังเปิดกล้องสแกน...</p>
          </div>
        )}

        {/* Camera Error */}
        {cameraStatus === 'error' && (
          <div className="scanner-error-overlay">
            <AlertCircle size={38} className="text-danger mb-2" />
            <p className="text-xs text-white max-w-xs text-center mb-3">{cameraError}</p>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => startCamera(cameras[cameraIdx]?.deviceId ?? null)}
            >
              <RefreshCw size={14} /> ลองเปิดกล้องใหม่
            </button>
          </div>
        )}

        {/* Bright Green Flash when Barcode Scans */}
        {scanFlash && <div className="scan-success-flash" aria-hidden="true" />}

        {/* Live Feedback Card (Sent to iPad) */}
        {lastAck && (
          <div className="mobile-scan-ack-card animate-slide-up">
            <div className="ack-icon-box">
              <CheckCircle2 size={24} className="text-emerald-400" />
            </div>
            <div className="ack-text-box">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-emerald-300">{lastAck.barcode}</span>
                {lastAck.price > 0 && (
                  <span className="text-xs font-bold text-white">{lastAck.price.toFixed(2)} ฿</span>
                )}
              </div>
              <p className="text-xs text-white font-medium truncate mt-0.5">
                {lastAck.productName || 'ส่งเข้าจอคิดเงินเรียบร้อย'}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Camera Toolbar Floating */}
      <div className="mobile-scanner-tools-bar">
        <button
          type="button"
          className="tool-circle-btn"
          onClick={handleRotate}
          title="หมุนมุมกล้อง"
        >
          <RotateCw size={18} />
          <span className="tool-lbl">{rotation}°</span>
        </button>

        {cameras.length > 1 && (
          <button
            type="button"
            className="tool-circle-btn"
            onClick={handleSwitchCamera}
            title="สลับเลนส์"
          >
            <RefreshCw size={18} />
            <span className="tool-lbl">สลับ</span>
          </button>
        )}

        {torchSupported && (
          <button
            type="button"
            className={`tool-circle-btn ${torchOn ? 'active' : ''}`}
            onClick={handleToggleTorch}
            title="เปิด/ปิดไฟ"
          >
            <Zap size={18} />
            <span className="tool-lbl">{torchOn ? 'ปิดไฟ' : 'ไฟ'}</span>
          </button>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          style={{ display: 'none' }}
          onChange={handlePhotoScan}
        />
        <button
          type="button"
          className="tool-circle-btn"
          onClick={() => fileInputRef.current?.click()}
          title="ถ่ายรูปสแกน"
        >
          <ImageIcon size={18} />
          <span className="tool-lbl">{isScanningPhoto ? 'อ่าน...' : 'ถ่ายรูป'}</span>
        </button>
      </div>

      {/* Bottom Manual Barcode Form & Recent Scans */}
      <div className="mobile-scanner-bottom-sheet">
        <form onSubmit={handleManualSubmit} className="mobile-manual-input-form">
          <input
            type="text"
            className="form-control font-mono text-sm flex-1"
            placeholder="พิมพ์รหัสบาร์โค้ดเอง (เช่น 885...)"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
          />
          <button type="submit" className="btn btn-primary btn-sm font-bold px-3">
            ส่งเข้า iPad
          </button>
        </form>

        {recentScans.length > 0 && (
          <div className="mobile-recent-scans-summary">
            <span className="text-[11px] text-slate-400 font-bold block mb-1">
              ประวัติยิงรอบนี้ ({recentScans.length} ชิ้น):
            </span>
            <div className="recent-scans-mini-list">
              {recentScans.slice(0, 3).map((item, idx) => (
                <div key={idx} className="recent-scan-mini-item">
                  <span className="font-mono text-xs text-slate-300">{item.barcode}</span>
                  <span className="text-xs text-white truncate flex-1 mx-2">{item.productName}</span>
                  {item.price > 0 && (
                    <span className="text-xs text-emerald-400 font-bold">{item.price.toFixed(2)}฿</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Change Room PIN Modal */}
      {isChangingRoom && (
        <div className="modal-overlay" onClick={() => setIsChangingRoom(false)}>
          <div
            className="modal-content mobile-room-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 className="font-bold text-base mb-1">กรอกรหัสเชื่อมต่อหน้าจอขาย</h4>
            <p className="text-xs text-muted mb-3">
              กรอกรหัส 4 หลักที่แสดงอยู่บนเครื่องแคชเชียร์ของคุณ
            </p>
            <div className="form-group mb-3">
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                className="form-control text-center font-mono text-2xl font-bold tracking-widest"
                placeholder="เช่น 8821"
                value={inputRoom}
                onChange={(e) => setInputRoom(e.target.value.replace(/\D/g, ''))}
                autoFocus
              />
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setIsChangingRoom(false)}
              >
                ยกเลิก
              </button>
              <button
                type="button"
                className="btn btn-primary flex-1 font-bold"
                onClick={() => selectRoom(inputRoom)}
                disabled={inputRoom.length < 3}
              >
                เชื่อมต่อ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
