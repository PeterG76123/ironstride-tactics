// QR code rendering and camera scanning for pairing.
import QRCode from 'qrcode';
import jsQR from 'jsqr';

export function qrDataUrl(text) {
  return QRCode.toDataURL(text, { errorCorrectionLevel: 'L', margin: 2, width: 320, color: { dark: '#05060d', light: '#ffffff' } });
}

// Ask for the camera early: besides scanning, an active camera permission makes
// browsers expose real local IP candidates, which makes phone-to-phone links reliable.
let stream = null;
export async function startCamera() {
  if (stream) return stream;
  stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
  return stream;
}
export function stopCamera() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
}

// Scan continuously from a <video>; resolves with the first code matching `accept`.
export function scanQR(video, accept = () => true) {
  let stopped = false;
  const detector = 'BarcodeDetector' in window ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const promise = new Promise((resolve) => {
    const tick = async () => {
      if (stopped) return;
      if (video.readyState >= 2 && video.videoWidth) {
        try {
          let text = null;
          if (detector) {
            const codes = await detector.detect(video);
            text = codes[0]?.rawValue || null;
          } else {
            const w = 640, h = Math.round((video.videoHeight / video.videoWidth) * w);
            canvas.width = w; canvas.height = h;
            g.drawImage(video, 0, 0, w, h);
            const img = g.getImageData(0, 0, w, h);
            text = jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' })?.data || null;
          }
          if (text && accept(text)) { stopped = true; resolve(text); return; }
        } catch { /* keep scanning */ }
      }
      setTimeout(tick, detector ? 120 : 180);
    };
    tick();
  });
  promise.stop = () => { stopped = true; };
  return promise;
}
