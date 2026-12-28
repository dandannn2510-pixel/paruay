/**
 * voiceInput.js
 * Zero-cost browser Thai Voice-to-Text (Web Speech API) for hands-free product naming.
 * Works on Chrome, Android Chrome, Edge, and Safari/iOS Safari (webkitSpeechRecognition).
 */

export function isVoiceInputSupported() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function startThaiVoiceInput({ onResult, onError, onEnd } = {}) {
  if (!isVoiceInputSupported()) {
    onError?.('เบราว์เซอร์นี้ไม่รองรับการพิมพ์ด้วยเสียง');
    return null;
  }

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const recognition = new SpeechRecognition();
  recognition.lang = 'th-TH';
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;
  recognition.continuous = false;

  recognition.onresult = (event) => {
    const transcript = event?.results?.[0]?.[0]?.transcript || '';
    if (transcript.trim()) {
      onResult?.(transcript.trim());
    }
  };

  recognition.onerror = (event) => {
    const msg =
      event?.error === 'not-allowed'
        ? 'กรุณาอนุญาตสิทธิ์ไมโครโฟนเพื่อพูดชื่อสินค้า'
        : 'ฟังเสียงไม่ชัด ลองพูดใหม่อีกครั้ง';
    onError?.(msg);
  };

  recognition.onend = () => {
    onEnd?.();
  };

  try {
    recognition.start();
    return recognition;
  } catch {
    onError?.('ไม่สามารถเปิดไมโครโฟนได้');
    return null;
  }
}
