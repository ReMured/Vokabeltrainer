import { icon } from './icons.js';
import { playScanSuccessSound } from './sound.js';

let jsQrLoadPromise = null;

function ensureJsQrLoaded() {
  if (typeof window.jsQR === 'function') {
    return Promise.resolve(window.jsQR);
  }
  if (jsQrLoadPromise) return jsQrLoadPromise;

  jsQrLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = './js/vendor/jsqr.min.js';
    script.async = true;
    script.onload = () => {
      if (typeof window.jsQR === 'function') resolve(window.jsQR);
      else reject(new Error('QR-Decoder konnte nicht initialisiert werden.'));
    };
    script.onerror = () => {
      jsQrLoadPromise = null;
      reject(new Error('QR-Decoder-Skript konnte nicht geladen werden.'));
    };
    document.head.appendChild(script);
  });

  return jsQrLoadPromise;
}

async function createNativeDetector() {
  if (typeof window.BarcodeDetector !== 'function') return null;
  try {
    const formats = await window.BarcodeDetector.getSupportedFormats();
    if (formats && formats.includes('qr_code')) {
      return new window.BarcodeDetector({ formats: ['qr_code'] });
    }
  } catch {
    // Not supported on this browser (e.g. iOS Safari) -> fall back to jsQR
  }
  return null;
}

async function decodeFrame(source, canvas, ctx, nativeDetector, jsQrFn) {
  let width = 0;
  let height = 0;
  if (source instanceof HTMLVideoElement) {
    width = source.videoWidth;
    height = source.videoHeight;
  } else {
    width = source.naturalWidth || source.width;
    height = source.naturalHeight || source.height;
  }
  if (!width || !height) return null;

  // Cap resolution at 1000px so high-density Version 13 QR codes stay razor-sharp & fast
  const scale = Math.min(1, 1000 / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  ctx.drawImage(source, 0, 0, w, h);

  if (nativeDetector) {
    try {
      const codes = await nativeDetector.detect(canvas);
      if (codes && codes.length > 0 && codes[0].rawValue) {
        return codes[0].rawValue;
      }
    } catch {
      // Fall through to jsQR
    }
  }

  if (jsQrFn) {
    const imgData = ctx.getImageData(0, 0, w, h);
    const result = jsQrFn(imgData.data, w, h, { inversionAttempts: 'attemptBoth' });
    if (result && result.data) {
      return result.data;
    }
  }

  return null;
}

function loadImageFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Bild konnte nicht geladen werden.'));
    };
    img.src = url;
  });
}

/**
 * Opens an in-app QR code scanner modal that works on BOTH Android Chrome and iPhone/iPad Safari.
 * Automatically stops the camera immediately upon detection, close, backdrop click, or tab hide.
 */
export function openQrScannerModal({ openModal, closeModal, onDetected, showToast, soundEnabled = true }) {
  let stream = null;
  let scanTimer = null;
  let closed = false;
  let requestId = 0;
  let nativeDetector = null;
  let jsQrFn = null;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  function stopCamera() {
    requestId += 1;
    if (scanTimer) {
      clearTimeout(scanTimer);
      scanTimer = null;
    }
    if (stream) {
      stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      stream = null;
    }
    const videoEl = document.getElementById('qr-scan-video');
    if (videoEl) {
      videoEl.pause();
      videoEl.srcObject = null;
    }
  }

  function cleanupAndClose() {
    if (closed) return;
    closed = true;
    stopCamera();
    document.removeEventListener('visibilitychange', onVisibilityChange);
    closeModal();
  }

  function onVisibilityChange() {
    if (document.hidden) {
      cleanupAndClose();
    }
  }

  document.addEventListener('visibilitychange', onVisibilityChange);

  openModal(
    `
      <div class="modal-header">
        <h3>${icon('qr', 18)} Setup-QR-Code vom PC scannen</h3>
        <button class="icon-btn" id="qr-close-btn" aria-label="Schließen">${icon('x', 18)}</button>
      </div>

      <div class="stack-md">
        <div class="camera-stage" style="aspect-ratio:1/1;max-height:360px;margin-bottom:0;">
          <video id="qr-scan-video" autoplay playsinline muted></video>
          <div class="camera-guide-frame" style="inset:14%;border-color:rgba(99,102,241,0.9);border-style:solid;border-width:3px;"></div>
          <div class="camera-badge-top">QR-Code vom PC-Bildschirm in den Rahmen halten</div>
          <div id="qr-cam-error" style="display:none;position:absolute;inset:0;background:rgba(9,13,22,0.9);align-items:center;justify-content:center;padding:20px;text-align:center;"></div>
        </div>

        <div class="row-between">
          <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
            ${icon('upload', 15)} QR-Foto auswählen
            <input type="file" id="qr-file-input" accept="image/*" style="display:none;" />
          </label>
          <button class="btn btn-ghost btn-sm" id="qr-cancel-btn">Abbrechen (Kamera aus)</button>
        </div>
      </div>
    `,
    () => {
      if (!closed) {
        closed = true;
        stopCamera();
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    }
  );

  const modalRoot = document.getElementById('modal-root');
  modalRoot.querySelector('#qr-close-btn')?.addEventListener('click', cleanupAndClose);
  modalRoot.querySelector('#qr-cancel-btn')?.addEventListener('click', cleanupAndClose);

  function showCameraError(message, isPermissionDenied) {
    const errEl = document.getElementById('qr-cam-error');
    if (!errEl) return;
    errEl.innerHTML = `
      <div class="stack-md" style="align-items:center;max-width:340px;">
        <div style="line-height:1.5;font-size:0.9rem;">${message}</div>
        <button class="btn btn-primary btn-sm" id="qr-retry-cam">
          ${icon('camera', 15)} ${isPermissionDenied ? 'Berechtigung erneut anfragen' : 'Kamera erneut starten'}
        </button>
      </div>
    `;
    errEl.style.display = 'flex';
    errEl.querySelector('#qr-retry-cam')?.addEventListener('click', () => startCamera());
  }

  async function handleDecoded(rawText) {
    if (closed || !rawText) return;
    playScanSuccessSound(soundEnabled);
    cleanupAndClose();
    await onDetected(rawText);
  }

  async function scanLoop(reqId) {
    if (closed || reqId !== requestId) return;
    const videoEl = document.getElementById('qr-scan-video');
    if (videoEl && videoEl.readyState >= 2) {
      try {
        const value = await decodeFrame(videoEl, canvas, ctx, nativeDetector, jsQrFn);
        if (value && !closed && reqId === requestId) {
          await handleDecoded(value);
          return;
        }
      } catch {
        // Continue scanning next frame
      }
    }
    if (!closed && reqId === requestId) {
      scanTimer = setTimeout(() => scanLoop(reqId), 170);
    }
  }

  async function startCamera() {
    stopCamera();
    if (closed) return;
    const reqId = requestId;

    const errEl = document.getElementById('qr-cam-error');
    if (errEl) errEl.style.display = 'none';

    try {
      [nativeDetector, jsQrFn] = await Promise.all([
        createNativeDetector(),
        ensureJsQrLoaded().catch(() => null),
      ]);
    } catch {}

    if (closed || reqId !== requestId) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showCameraError(
        'Kamera-Zugriff im Browser nicht verfügbar (HTTPS erforderlich). Nutze unten „QR-Foto auswählen“.',
        false
      );
      return;
    }

    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 1280 },
        },
        audio: false,
      });

      if (closed || reqId !== requestId) {
        nextStream.getTracks().forEach((t) => t.stop());
        return;
      }

      stream = nextStream;
      const videoEl = document.getElementById('qr-scan-video');
      if (videoEl) {
        videoEl.setAttribute('playsinline', '');
        videoEl.setAttribute('muted', '');
        videoEl.srcObject = stream;
        await videoEl.play().catch(() => {});
      }
      scanLoop(reqId);
    } catch (err) {
      if (closed || reqId !== requestId) return;
      const denied =
        err?.name === 'NotAllowedError' ||
        err?.name === 'PermissionDeniedError' ||
        err?.name === 'SecurityError';
      showCameraError(
        denied
          ? 'Kameraberechtigung verweigert. Bitte Kamera für diese App zulassen und erneut versuchen.'
          : 'Kamera konnte nicht gestartet werden. Du kannst unten auch ein Foto des QR-Codes auswählen.',
        denied
      );
    }
  }

  modalRoot.querySelector('#qr-file-input')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const [det, jsqr] = await Promise.all([
        nativeDetector ? Promise.resolve(nativeDetector) : createNativeDetector(),
        jsQrFn ? Promise.resolve(jsQrFn) : ensureJsQrLoaded().catch(() => null),
      ]);
      const img = await loadImageFile(file);
      const val = await decodeFrame(img, canvas, ctx, det, jsqr);
      if (val) {
        await handleDecoded(val);
      } else {
        showToast('Im ausgewählten Foto wurde kein QR-Code erkannt.');
      }
    } catch {
      showToast('Foto konnte nicht ausgewertet werden.');
    }
  });

  startCamera();
}
