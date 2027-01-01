import { STATUS_META, todayISO } from '../config.js';
import {
  captureToCompressedBase64,
  extractVocabFromTwoPhotos,
  simulateDemoScanExtraction,
} from '../gemini.js';
import { icon } from '../icons.js';
import {
  playErrorSound,
  playSaveSuccessSound,
  playScanSuccessSound,
  playShutterSound,
} from '../sound.js';
import {
  downgradeOneLevel,
  findMatchingVocab,
  getDowngradedStatus,
  getMasteryStatus,
  normalizeVocabKey,
} from '../srs.js';
import { makeId } from '../storage.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderScan(container, ctx) {
  const { state, addVocabBatch, navigate, showToast } = ctx;
  const soundOn = () => state.settings.soundEnabled !== false;

  // Camera is strictly OFF by default and only active while scanning (photo1 / photo2 in camera mode)
  let phase = 'idle'; // 'idle' | 'photo1' | 'photo2' | 'analyzing' | 'review'
  let captureMode = 'camera'; // 'camera' | 'upload'
  let frontBase64 = null;
  let backBase64 = null;
  let facingMode = 'environment';
  let stream = null;
  let cameraRequestId = 0;
  let isUnmounted = false;
  let cameraError = '';
  let cameraPermissionDenied = false;
  let permissionStatusObj = null;
  let scanError = '';
  let extractedItems = [];
  let sharedTag = '';
  let isSaving = false;

  function clearPermissionWatcher() {
    if (permissionStatusObj) {
      permissionStatusObj.onchange = null;
      permissionStatusObj = null;
    }
  }

  function stopCamera() {
    cameraRequestId += 1; // Invalidate any in-flight getUserMedia promise
    clearPermissionWatcher();
    if (stream) {
      stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      stream = null;
    }
    const videoEl = container.querySelector('#scan-video');
    if (videoEl) {
      videoEl.pause();
      videoEl.srcObject = null;
    }
  }

  async function startCamera() {
    stopCamera();
    if (isUnmounted || captureMode !== 'camera' || (phase !== 'photo1' && phase !== 'photo2')) {
      return;
    }

    const reqId = cameraRequestId;
    cameraError = '';
    cameraPermissionDenied = false;
    const videoEl = container.querySelector('#scan-video');
    if (!videoEl) return;

    const fallbackEl = container.querySelector('#camera-fallback-msg');
    if (fallbackEl) fallbackEl.style.display = 'none';

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      cameraError =
        'Kamera-API im Browser nicht verfügbar (HTTPS oder localhost erforderlich). Du kannst stattdessen Fotos auswählen.';
      renderCameraNotice();
      return;
    }

    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
        audio: false,
      });

      // Race-condition guard: if user left scan or stopped camera while waiting for permission, stop immediately!
      if (isUnmounted || reqId !== cameraRequestId || captureMode !== 'camera' || (phase !== 'photo1' && phase !== 'photo2')) {
        nextStream.getTracks().forEach((t) => t.stop());
        return;
      }

      stream = nextStream;
      videoEl.srcObject = stream;
      await videoEl.play().catch(() => {});
    } catch (err) {
      if (reqId !== cameraRequestId || isUnmounted) return;
      const isDenied =
        err?.name === 'NotAllowedError' ||
        err?.name === 'PermissionDeniedError' ||
        err?.name === 'SecurityError';
      cameraPermissionDenied = isDenied;

      let browserPermanentlyBlocked = false;
      if (isDenied && navigator.permissions && navigator.permissions.query) {
        try {
          const perm = await navigator.permissions.query({ name: 'camera' });
          if (reqId !== cameraRequestId || isUnmounted) return;
          permissionStatusObj = perm;
          browserPermanentlyBlocked = perm.state === 'denied';
          perm.onchange = () => {
            if (perm.state === 'granted' && !isUnmounted && (phase === 'photo1' || phase === 'photo2') && captureMode === 'camera') {
              startCamera();
            }
          };
        } catch {
          // Permissions API not supported for camera in all browsers
        }
      }

      if (isDenied && browserPermanentlyBlocked) {
        cameraError =
          'Kameraberechtigung wurde im Browser blockiert. Bitte klicke auf „Berechtigung erneut anfragen“ oder gib die Kamera oben in der App-/Adressleiste (Schloss-/Kamera-Symbol → Kamera: Zulassen) frei.';
      } else if (isDenied) {
        cameraError =
          'Kamerazugriff wurde verweigert. Klicke auf „Berechtigung erneut anfragen“, um den Zugriff freizugeben.';
      } else {
        cameraError =
          'Kamera konnte nicht gestartet werden (keine Webcam angeschlossen oder bereits belegt). Du kannst es erneut versuchen oder Fotos auswählen.';
      }
      renderCameraNotice();
    }
  }

  function renderCameraNotice() {
    const el = container.querySelector('#camera-fallback-msg');
    if (el && cameraError) {
      el.innerHTML = `
        <div class="stack-md" style="padding:24px;text-align:center;max-width:440px;align-items:center;">
          <div style="line-height:1.5;">${escapeHtml(cameraError)}</div>
          <div class="row" style="justify-content:center;">
            <button class="btn btn-primary" data-action="retry-camera">
              ${icon('camera', 16)} ${cameraPermissionDenied ? 'Berechtigung erneut anfragen' : 'Kamera erneut starten'}
            </button>
          </div>
        </div>
      `;
      el.style.display = 'flex';
      el.querySelector('[data-action="retry-camera"]')?.addEventListener('click', () => {
        startCamera();
      });
    }
  }

  async function handlePhotoCaptured(base64) {
    playShutterSound(soundOn());

    if (phase === 'photo1') {
      frontBase64 = base64;
      phase = 'photo2';
      render();
      return;
    }

    if (phase === 'photo2') {
      backBase64 = base64;
      stopCamera();
      await runExtraction();
    }
  }

  async function runExtraction() {
    stopCamera(); // Guarantee webcam is turned OFF before analysis starts
    phase = 'analyzing';
    scanError = '';
    render();

    try {
      const items = await extractVocabFromTwoPhotos(frontBase64, backBase64, state.settings);
      // Discard captured photos immediately — user only wants clean text review
      frontBase64 = null;
      backBase64 = null;

      if (!items || items.length === 0) {
        throw new Error('NO_VOCAB_FOUND');
      }

      extractedItems = items;
      phase = 'review';
      playScanSuccessSound(soundOn());
      render();
    } catch (err) {
      if (err.message === 'NO_API_KEY') {
        scanError = 'NO_API_KEY';
      } else if (err.message === 'NO_VOCAB_FOUND') {
        frontBase64 = null;
        backBase64 = null;
        scanError = 'NO_VOCAB_FOUND';
        playErrorSound(soundOn());
      } else {
        scanError = err.message || 'Unbekannter Fehler bei der Texterkennung.';
        playErrorSound(soundOn());
      }
      phase = 'analyzing';
      render();
    }
  }

  function runDemoFallback() {
    stopCamera();
    frontBase64 = null;
    backBase64 = null;
    extractedItems = simulateDemoScanExtraction();
    phase = 'review';
    playScanSuccessSound(soundOn());
    render();
  }

  function cancelToIdle() {
    stopCamera();
    frontBase64 = null;
    backBase64 = null;
    extractedItems = [];
    scanError = '';
    phase = 'idle';
    render();
  }

  function startNewScan(mode = captureMode) {
    captureMode = mode;
    frontBase64 = null;
    backBase64 = null;
    extractedItems = [];
    scanError = '';
    phase = 'photo1';
    render();
  }

  function readReviewFromDom() {
    const cards = container.querySelectorAll('[data-review-idx]');
    const updated = [];
    cards.forEach((card) => {
      const idx = Number(card.dataset.reviewIdx);
      const base = extractedItems[idx] || { tempId: makeId('scan'), examples: [], tags: [] };
      const en = card.querySelector('[data-field="en"]')?.value?.trim() || '';
      const de = card.querySelector('[data-field="de"]')?.value?.trim() || '';
      const tagsRaw = card.querySelector('[data-field="tags"]')?.value || '';
      const tags = tagsRaw
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const exRows = card.querySelectorAll('[data-ex-idx]');
      const examples = [];
      exRows.forEach((row) => {
        const exEn = row.querySelector('[data-ex-field="en"]')?.value?.trim() || '';
        const exDe = row.querySelector('[data-ex-field="de"]')?.value?.trim() || '';
        if (exEn || exDe) {
          examples.push({ id: row.dataset.exId || makeId('ex'), en: exEn, de: exDe });
        }
      });

      updated.push({ ...base, en, de, tags, examples });
    });
    extractedItems = updated;
  }

  async function saveExtracted(andContinue) {
    if (isSaving) return;
    readReviewFromDom();

    const valid = extractedItems.filter((item) => item.en && item.de);
    if (valid.length === 0) {
      showToast('Bitte mindestens eine vollständige Vokabel (Englisch & Deutsch) prüfen.');
      return;
    }

    isSaving = true;
    const now = new Date().toISOString();
    const today = todayISO();
    const sharedTags = sharedTag
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const newEntries = [];
    const newEntriesByKey = new Map();
    const updatedExistingMap = new Map();

    const mergeExamples = (baseExamples, incomingExamples) => {
      const keys = new Set(
        (baseExamples || []).map((ex) => `${(ex.en || '').toLowerCase()}|${(ex.de || '').toLowerCase()}`)
      );
      const merged = [...(baseExamples || [])];
      for (const ex of incomingExamples || []) {
        const k = `${(ex.en || '').toLowerCase()}|${(ex.de || '').toLowerCase()}`;
        if ((ex.en || ex.de) && !keys.has(k)) {
          merged.push(ex);
          keys.add(k);
        }
      }
      return merged;
    };

    for (const item of valid) {
      const existing = findMatchingVocab(state.vocab, item.en);
      if (existing) {
        const base = updatedExistingMap.get(existing.id) || downgradeOneLevel(existing);
        updatedExistingMap.set(existing.id, {
          ...base,
          en: item.en,
          de: item.de,
          examples: mergeExamples(base.examples, item.examples),
          tags: Array.from(new Set([...(base.tags || []), ...sharedTags, ...(item.tags || [])])),
        });
      } else {
        // Also deduplicate within the same scan batch by normalized English word
        const normKey = normalizeVocabKey(item.en);
        if (newEntriesByKey.has(normKey)) {
          const prev = newEntriesByKey.get(normKey);
          prev.examples = mergeExamples(prev.examples, item.examples);
          prev.tags = Array.from(new Set([...prev.tags, ...sharedTags, ...(item.tags || [])]));
        } else {
          const created = {
            id: makeId('v'),
            en: item.en,
            de: item.de,
            examples: item.examples,
            tags: Array.from(new Set([...sharedTags, ...item.tags])),
            box: 0,
            nextReview: today,
            correctCount: 0,
            wrongCount: 0,
            createdAt: now,
            updatedAt: now,
            deleted: false,
          };
          newEntries.push(created);
          newEntriesByKey.set(normKey, created);
        }
      }
    }

    const updatedExisting = Array.from(updatedExistingMap.values());

    if (newEntries.length > 0) {
      await addVocabBatch(newEntries);
    }
    for (const upd of updatedExisting) {
      await ctx.updateVocabItem(upd);
    }

    playSaveSuccessSound(soundOn());
    const msgParts = [];
    if (newEntries.length > 0) {
      msgParts.push(`${newEntries.length} neue Vokabel${newEntries.length === 1 ? '' : 'n'} gespeichert`);
    }
    if (updatedExisting.length > 0) {
      msgParts.push(
        `${updatedExisting.length} vorhandene Vokabel${updatedExisting.length === 1 ? '' : 'n'} um 1 Stufe zurückgestuft`
      );
    }
    showToast(msgParts.join(' · ') + '!');
    isSaving = false;

    if (andContinue) {
      startNewScan(captureMode);
    } else {
      stopCamera();
      navigate('library');
    }
  }

  function render() {
    const step1Class =
      phase === 'idle' ? '' : phase === 'photo1' ? 'active' : 'done';
    const step2Class =
      phase === 'photo2' ? 'active' : phase === 'analyzing' || phase === 'review' ? 'done' : '';
    const step3Class = phase === 'review' ? 'active' : '';

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">2-Foto-Vokabelscan</h1>
          <p class="page-subtitle">Immer 2 Fotos (Vorderseite + Rückseite) — Kamera wird ausschließlich während des aktiven Scans eingeschaltet.</p>
        </div>
        ${
          phase === 'photo1' || phase === 'photo2'
            ? `<button class="btn btn-danger" data-action="stop-scan">${icon('x', 16)} Scan abbrechen (Kamera aus)</button>`
            : ''
        }
      </div>

      <div class="stepper">
        <span class="step-pill ${step1Class}">${step1Class === 'done' ? icon('check', 14) : '1.'} Foto 1: Vorderseite</span>
        <span class="step-pill ${step2Class}">${step2Class === 'done' ? icon('check', 14) : '2.'} Foto 2: Rückseite</span>
        <span class="step-pill ${step3Class}">3. Wort & Rechtschreibung prüfen</span>
      </div>

      ${
        phase === 'idle'
          ? `
            <div class="card stack-md" style="max-width:640px;padding:28px 24px;text-align:center;">
              <div style="margin:0 auto;width:56px;height:56px;border-radius:16px;background:var(--primary-soft);color:var(--primary);display:flex;align-items:center;justify-content:center;">
                ${icon('camera', 28)}
              </div>
              <div>
                <h2 style="margin:0 0 6px;font-size:1.25rem;">Kamera ist aktuell ausgeschaltet</h2>
                <p class="help-text" style="max-width:460px;margin:0 auto;">
                  Starte den 2-Foto-Scan, um Vorder- und Rückseite deiner Karteikarte aufzunehmen. Sobald Foto 2 aufgenommen ist, wird die Kamera automatisch wieder beendet.
                </p>
              </div>
              <div class="row" style="justify-content:center;margin-top:6px;">
                <button class="btn btn-primary btn-lg" data-action="start-camera-scan">
                  ${icon('camera', 18)} Kamera-Scan starten
                </button>
                <button class="btn btn-secondary btn-lg" data-action="start-upload-scan">
                  ${icon('upload', 18)} Fotos ohne Kamera auswählen
                </button>
              </div>
            </div>
          `
          : ''
      }

      ${
        (phase === 'photo1' || phase === 'photo2') && captureMode === 'camera'
          ? `
            <div class="card">
              <div class="camera-stage">
                <video id="scan-video" autoplay playsinline muted></video>
                <div class="camera-guide-frame"></div>
                <div class="camera-badge-top">
                  ${phase === 'photo1' ? 'Schritt 1/2: Vorderseite vor die Kamera halten' : 'Schritt 2/2: Karte umdrehen → Rückseite fotografieren'}
                </div>
                <div id="camera-fallback-msg" style="display:none;position:absolute;inset:0;background:rgba(9,13,22,0.88);align-items:center;justify-content:center;"></div>
              </div>

              <div class="camera-controls">
                <div class="row">
                  <button class="btn btn-secondary" data-action="switch-cam">
                    ${icon('switchCam', 16)} Kamera wechseln
                  </button>
                  <label class="btn btn-secondary" style="cursor:pointer;">
                    ${icon('upload', 16)} Foto auswählen
                    <input type="file" id="scan-file-input" accept="image/*" capture="environment" style="display:none;" />
                  </label>
                </div>

                <button class="shutter-btn" data-action="capture" title="Foto aufnehmen" aria-label="Foto aufnehmen"></button>

                <div class="row">
                  ${
                    phase === 'photo2'
                      ? `<button class="btn btn-ghost" data-action="retake-1">Foto 1 neu aufnehmen</button>`
                      : `<span class="help-text">Tipp: Mit Auslöser oder Leertaste aufnehmen</span>`
                  }
                </div>
              </div>
            </div>
          `
          : ''
      }

      ${
        (phase === 'photo1' || phase === 'photo2') && captureMode === 'upload'
          ? `
            <div class="card stack-md" style="max-width:560px;padding:28px 24px;text-align:center;">
              <h2 style="margin:0;font-size:1.18rem;">
                ${phase === 'photo1' ? 'Schritt 1/2: Foto der Vorderseite wählen' : 'Schritt 2/2: Foto der Rückseite wählen'}
              </h2>
              <p class="help-text">Kamera bleibt ausgeschaltet — wähle einfach die Bilddatei aus.</p>
              <div class="row" style="justify-content:center;">
                <label class="btn btn-primary btn-lg" style="cursor:pointer;">
                  ${icon('upload', 18)} ${phase === 'photo1' ? 'Vorderseite auswählen' : 'Rückseite auswählen'}
                  <input type="file" id="scan-file-input" accept="image/*" style="display:none;" />
                </label>
                ${
                  phase === 'photo2'
                    ? `<button class="btn btn-ghost" data-action="retake-1">Foto 1 neu wählen</button>`
                    : ''
                }
              </div>
            </div>
          `
          : ''
      }

      ${
        phase === 'analyzing'
          ? `
            <div class="card" style="text-align:center;padding:38px 20px;">
              ${
                scanError === 'NO_API_KEY'
                  ? `
                    <div class="stack-md" style="max-width:520px;margin:0 auto;">
                      <div class="alert alert-warn" style="text-align:left;">
                        <div>${icon('sparkles', 20)}</div>
                        <div>
                          <strong>Gemini API-Key noch nicht hinterlegt:</strong>
                          Trage deinen kostenlosen Google Gemini API-Key in den Einstellungen ein, um echte Karteikarten-Fotos automatisch auslesen zu lassen.
                        </div>
                      </div>
                      <div class="row" style="justify-content:center;">
                        <button class="btn btn-primary" data-action="goto-settings">${icon('settings', 16)} Jetzt API-Key eintragen</button>
                        <button class="btn btn-secondary" data-action="demo-extract">${icon('sparkles', 16)} Demo-Erkennung testen</button>
                        <button class="btn btn-ghost" data-action="stop-scan">Abbrechen</button>
                      </div>
                    </div>
                  `
                  : scanError === 'NO_VOCAB_FOUND'
                    ? `
                      <div class="stack-md" style="max-width:540px;margin:0 auto;">
                        <div class="alert alert-danger" style="text-align:left;">
                          <div>${icon('x', 20)}</div>
                          <div>
                            <strong>Fehlermeldung — Keine Vokabel erkannt!</strong><br />
                            Auf den beiden Fotos konnte keine gültige Vokabel (Englisch & Deutsch) eindeutig erkannt werden. Bitte achte auf gutes Licht, scharfen Fokus und gut lesbare Vorder- und Rückseite.
                          </div>
                        </div>
                        <div class="row" style="justify-content:center;">
                          <button class="btn btn-primary" data-action="restart">${icon('camera', 16)} Erneut scannen</button>
                          <button class="btn btn-ghost" data-action="stop-scan">Abbrechen</button>
                        </div>
                      </div>
                    `
                    : scanError
                      ? `
                        <div class="stack-md" style="max-width:540px;margin:0 auto;">
                          <div class="alert alert-danger" style="text-align:left;">
                            <div>${icon('x', 20)}</div>
                            <div><strong>Scan-Fehler:</strong> ${escapeHtml(scanError)}</div>
                          </div>
                          <div class="row" style="justify-content:center;">
                            <button class="btn btn-primary" data-action="retry-extract">${icon('refresh', 16)} Erneut versuchen</button>
                            <button class="btn btn-secondary" data-action="restart">Neu fotografieren</button>
                            <button class="btn btn-ghost" data-action="stop-scan">Abbrechen</button>
                          </div>
                        </div>
                      `
                      : `
                        <div class="stack-md" style="align-items:center;">
                          <div class="spinner"></div>
                          <div>
                            <strong>Gemini Vision liest Vorder- & Rückseite aus…</strong>
                            <p class="help-text">Kamera wurde bereits automatisch beendet. Gedruckte Wörter, Handschrift und Beispielsätze werden zusammengeführt.</p>
                          </div>
                        </div>
                      `
              }
            </div>
          `
          : ''
      }

      ${
        phase === 'review'
          ? `
            <div class="stack-md">
              <div class="alert alert-success">
                <div>${icon('check', 18)}</div>
                <div>
                  <strong>Scan abgeschlossen!</strong> Prüfe kurz Wort, Rechtschreibung und optionale Beispielsätze und speichere danach direkt ab.
                </div>
              </div>

              <div class="card">
                <div class="row-between">
                  <div class="field" style="flex:1;min-width:220px;">
                    <label for="shared-tag-input">Lektion / Tag für alle erkannten Vokabeln (optional)</label>
                    <input id="shared-tag-input" class="input" placeholder="z. B. Unit 5, Business" value="${escapeHtml(sharedTag)}" />
                  </div>
                  <button class="btn btn-secondary" data-action="add-review-row" style="margin-top:20px;">
                    ${icon('plus', 16)} Weitere Zeile hinzufügen
                  </button>
                </div>
              </div>

              <div class="stack-sm">
                ${extractedItems
                  .map((item, idx) => {
                    const existing = findMatchingVocab(state.vocab, item.en);
                    let dupBadgeHtml = '';
                    if (existing) {
                      const curSt = getMasteryStatus(existing);
                      const nextSt = getDowngradedStatus(curSt);
                      const curLabel = STATUS_META[curSt].label;
                      const nextLabel = STATUS_META[nextSt].label;
                      dupBadgeHtml =
                        curSt !== nextSt
                          ? `<span class="status-chip status-unsure">Bereits vorhanden · Rückstufung: ${curLabel} → ${nextLabel}</span>`
                          : `<span class="status-chip status-good">Bereits vorhanden (${curLabel} — heute wieder fällig)</span>`;
                    }
                    return `
                      <div class="review-item" data-review-idx="${idx}">
                        <div class="review-item-header">
                          <div class="row">
                            <strong>Vokabel #${idx + 1}</strong>
                            <span data-dup-slot="${idx}">${dupBadgeHtml}</span>
                          </div>
                          <button class="btn btn-ghost btn-sm" data-remove-row="${idx}" title="Eintrag entfernen">
                            ${icon('trash', 15)} Entfernen
                          </button>
                        </div>

                        <div class="grid-2">
                          <div class="field">
                            <label>Englisch (Rechtschreibung prüfen)</label>
                            <input class="input" data-field="en" value="${escapeHtml(item.en)}" placeholder="z. B. ubiquitous" />
                          </div>
                          <div class="field">
                            <label>Deutsch</label>
                            <input class="input" data-field="de" value="${escapeHtml(item.de)}" placeholder="z. B. allgegenwärtig" />
                          </div>
                        </div>

                        <div class="field">
                          <label>Lektion / Tags (kommagetrennt, optional)</label>
                          <input class="input" data-field="tags" value="${escapeHtml((item.tags || []).join(', '))}" placeholder="z. B. Alltag, Kapitel 2" />
                        </div>

                        <div class="stack-sm">
                          <div class="row-between">
                            <span class="help-text" style="font-weight:600;">Zusatz-Beispielsätze (optional)</span>
                            <button class="btn btn-ghost btn-sm" data-add-ex="${idx}">${icon('plus', 14)} Satz hinzufügen</button>
                          </div>
                          ${(item.examples || [])
                            .map(
                              (ex, exIdx) => `
                                <div class="example-row" data-ex-idx="${exIdx}" data-ex-id="${escapeHtml(ex.id)}">
                                  <input class="input" data-ex-field="en" value="${escapeHtml(ex.en)}" placeholder="Englischer Beispielsatz" />
                                  <input class="input" data-ex-field="de" value="${escapeHtml(ex.de)}" placeholder="Deutsche Übersetzung (optional)" />
                                  <button class="icon-btn" data-remove-ex="${idx}:${exIdx}" title="Satz löschen">${icon('x', 15)}</button>
                                </div>
                              `
                            )
                            .join('')}
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>

              <div class="card">
                <div class="row-between">
                  <button class="btn btn-ghost" data-action="stop-scan">Verwerfen</button>
                  <div class="row">
                    <button class="btn btn-secondary btn-lg" data-action="save-finish">${icon('check', 18)} Speichern & fertig</button>
                    <button class="btn btn-primary btn-lg" data-action="save-next">${icon('camera', 18)} Speichern & nächste Karte</button>
                  </div>
                </div>
              </div>
            </div>
          `
          : ''
      }
    `;

    wireEvents();
    if ((phase === 'photo1' || phase === 'photo2') && captureMode === 'camera') {
      startCamera();
    } else {
      stopCamera();
    }
  }

  function wireEvents() {
    container.querySelector('[data-action="start-camera-scan"]')?.addEventListener('click', () => {
      startNewScan('camera');
    });

    container.querySelector('[data-action="start-upload-scan"]')?.addEventListener('click', () => {
      startNewScan('upload');
    });

    container.querySelectorAll('[data-action="stop-scan"]').forEach((btn) => {
      btn.addEventListener('click', cancelToIdle);
    });

    container.querySelector('[data-action="switch-cam"]')?.addEventListener('click', () => {
      facingMode = facingMode === 'environment' ? 'user' : 'environment';
      startCamera();
    });

    container.querySelector('[data-action="capture"]')?.addEventListener('click', async () => {
      const videoEl = container.querySelector('#scan-video');
      if (!videoEl || !stream || videoEl.readyState < 2) {
        showToast('Kamera ist noch nicht bereit — alternativ unten ein Foto auswählen.');
        return;
      }
      const b64 = await captureToCompressedBase64(videoEl);
      handlePhotoCaptured(b64);
    });

    container.querySelector('#scan-file-input')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const b64 = await captureToCompressedBase64(file);
        handlePhotoCaptured(b64);
      } catch (err) {
        showToast(err.message || 'Bild konnte nicht verarbeitet werden.');
      }
    });

    container.querySelector('[data-action="retake-1"]')?.addEventListener('click', () => {
      frontBase64 = null;
      phase = 'photo1';
      render();
    });

    container.querySelector('[data-action="goto-settings"]')?.addEventListener('click', () => {
      stopCamera();
      navigate('settings');
    });

    container.querySelector('[data-action="demo-extract"]')?.addEventListener('click', runDemoFallback);
    container.querySelector('[data-action="retry-extract"]')?.addEventListener('click', runExtraction);
    container.querySelector('[data-action="restart"]')?.addEventListener('click', () => startNewScan(captureMode));

    container.querySelector('#shared-tag-input')?.addEventListener('input', (e) => {
      sharedTag = e.target.value;
    });

    container.querySelector('[data-action="add-review-row"]')?.addEventListener('click', () => {
      readReviewFromDom();
      extractedItems.push({ tempId: makeId('scan'), en: '', de: '', examples: [], tags: [] });
      render();
    });

    container.querySelectorAll('[data-remove-row]').forEach((btn) => {
      btn.addEventListener('click', () => {
        readReviewFromDom();
        extractedItems.splice(Number(btn.dataset.removeRow), 1);
        render();
      });
    });

    container.querySelectorAll('[data-add-ex]').forEach((btn) => {
      btn.addEventListener('click', () => {
        readReviewFromDom();
        const idx = Number(btn.dataset.addEx);
        extractedItems[idx].examples.push({ id: makeId('ex'), en: '', de: '' });
        render();
      });
    });

    container.querySelectorAll('[data-remove-ex]').forEach((btn) => {
      btn.addEventListener('click', () => {
        readReviewFromDom();
        const [i, j] = btn.dataset.removeEx.split(':').map(Number);
        extractedItems[i].examples.splice(j, 1);
        render();
      });
    });

    container.querySelectorAll('[data-review-idx] [data-field="en"]').forEach((inputEl) => {
      inputEl.addEventListener('input', () => {
        const card = inputEl.closest('[data-review-idx]');
        const idx = card?.dataset.reviewIdx;
        const slot = card?.querySelector(`[data-dup-slot="${idx}"]`);
        if (!slot) return;
        const existing = findMatchingVocab(state.vocab, inputEl.value);
        if (!existing) {
          slot.innerHTML = '';
          return;
        }
        const curSt = getMasteryStatus(existing);
        const nextSt = getDowngradedStatus(curSt);
        const curLabel = STATUS_META[curSt].label;
        const nextLabel = STATUS_META[nextSt].label;
        slot.innerHTML =
          curSt !== nextSt
            ? `<span class="status-chip status-unsure">Bereits vorhanden · Rückstufung: ${curLabel} → ${nextLabel}</span>`
            : `<span class="status-chip status-good">Bereits vorhanden (${curLabel} — heute wieder fällig)</span>`;
      });
    });

    container.querySelector('[data-action="save-finish"]')?.addEventListener('click', () => saveExtracted(false));
    container.querySelector('[data-action="save-next"]')?.addEventListener('click', () => saveExtracted(true));
  }

  const onKeyDown = async (e) => {
    if (e.code === 'Space' && captureMode === 'camera' && (phase === 'photo1' || phase === 'photo2')) {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
      e.preventDefault();
      const videoEl = container.querySelector('#scan-video');
      if (videoEl && stream && videoEl.readyState >= 2) {
        const b64 = await captureToCompressedBase64(videoEl);
        handlePhotoCaptured(b64);
      }
    }
  };

  // Automatically turn OFF the camera if the app window is minimized or backgrounded
  const onVisibilityChange = () => {
    if (document.hidden && stream) {
      cancelToIdle();
    }
  };

  const onPageHide = () => {
    stopCamera();
  };

  window.addEventListener('keydown', onKeyDown);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', onPageHide);

  render();

  // Cleanup hook called by app router when leaving this view
  return () => {
    isUnmounted = true;
    window.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', onPageHide);
    stopCamera();
  };
}
