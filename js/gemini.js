import { makeId } from './storage.js';

/**
 * Resizes an image (File, Blob, or HTMLVideoElement) to a crisp JPEG base64 payload (max 1400px).
 */
export async function captureToCompressedBase64(source, maxDim = 1400, quality = 0.85) {
  let width = 0;
  let height = 0;
  let drawTarget = source;

  if (source instanceof HTMLVideoElement) {
    width = source.videoWidth || 1280;
    height = source.videoHeight || 720;
  } else {
    const img = await loadImageFromBlob(source);
    width = img.naturalWidth || img.width;
    height = img.naturalHeight || img.height;
    drawTarget = img;
  }

  const scale = Math.min(1, maxDim / Math.max(width, height));
  const targetW = Math.max(1, Math.round(width * scale));
  const targetH = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(drawTarget, 0, 0, targetW, targetH);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  return dataUrl.split(',')[1];
}

function loadImageFromBlob(file) {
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

const EXTRACTION_PROMPT = `Du bist ein präziser Assistent für einen Englisch-Deutsch-Vokabeltrainer.
Du erhältst ZWEI Fotos derselben Karteikarte(n):
- Bild 1: Vorderseite
- Bild 2: Rückseite

Wichtige Regeln:
1. Auf den Karten können vorgedruckte Texte UND handgeschriebene Texte oder Sätze gemischt vorkommen. Erkenne BEIDES vollständig und gleichberechtigt, OHNE zwischen gedruckt und handgeschrieben zu unterscheiden.
2. Kombiniere Vorder- und Rückseite zu sauberen Vokabelpaaren (Englisch <-> Deutsch). Falls mehrere Karten nebeneinander fotografiert wurden, gib alle erkannten Vokabeln im Array zurück.
3. Korrigiere offensichtliche OCR-Artefakte, bewahre aber die gemeinten englischen und deutschen Wörter exakt.
4. Übernehme alle auf der Vorder- oder Rückseite stehenden Beispielsätze (egal ob gedruckt oder handgeschrieben) als optionale Zusätze in "examples" (mit "en" und/oder "de"). Wenn kein Beispielsatz vorhanden ist, gib ein leeres Array [] zurück.

Antworte ausschließlich als JSON in diesem Format:
{
  "items": [
    {
      "en": "English word or phrase",
      "de": "Deutsche Übersetzung",
      "examples": [
        { "en": "English example sentence (optional)", "de": "Deutscher Satz (optional)" }
      ]
    }
  ]
}`;

export async function extractVocabFromTwoPhotos(frontBase64, backBase64, settings) {
  const apiKey = settings.geminiApiKey?.trim();
  const model = settings.geminiModel?.trim() || 'gemini-2.5-flash';

  if (!apiKey) {
    throw new Error('NO_API_KEY');
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const payload = {
    contents: [
      {
        parts: [
          { text: EXTRACTION_PROMPT },
          { inlineData: { mimeType: 'image/jpeg', data: frontBase64 } },
          { inlineData: { mimeType: 'image/jpeg', data: backBase64 } },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: 'application/json',
    },
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`Gemini API Fehler (HTTP ${res.status}): ${errBody.slice(0, 180)}`);
  }

  const data = await res.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('Die KI-Antwort konnte nicht als JSON gelesen werden. Bitte erneut scannen.');
  }

  const list = Array.isArray(parsed?.items) ? parsed.items : Array.isArray(parsed) ? parsed : [];

  const extracted = list
    .map((entry) => ({
      tempId: makeId('scan'),
      en: String(entry?.en ?? '').trim(),
      de: String(entry?.de ?? '').trim(),
      examples: Array.isArray(entry?.examples)
        ? entry.examples
            .map((ex) => ({
              id: makeId('ex'),
              en: String(ex?.en ?? '').trim(),
              de: String(ex?.de ?? '').trim(),
            }))
            .filter((ex) => ex.en || ex.de)
        : [],
      tags: [],
    }))
    .filter((entry) => entry.en && entry.de);

  if (extracted.length === 0) {
    throw new Error('NO_VOCAB_FOUND');
  }

  return extracted;
}

/**
 * Demo fallback so users can test the full 2-photo -> tone -> text review -> save flow
 * even before entering a Gemini API key.
 */
export function simulateDemoScanExtraction() {
  return [
    {
      tempId: makeId('scan'),
      en: 'to emphasize',
      de: 'betonen, hervorheben',
      examples: [
        {
          id: makeId('ex'),
          en: 'She emphasized the importance of regular practice.',
          de: 'Sie betonte die Bedeutung von regelmäßigem Üben.',
        },
      ],
      tags: ['Scan-Demo'],
    },
    {
      tempId: makeId('scan'),
      en: 'nevertheless',
      de: 'trotzdem, nichtsdestotrotz',
      examples: [
        {
          id: makeId('ex'),
          en: 'It was raining; nevertheless, we went for a walk.',
          de: '',
        },
      ],
      tags: ['Scan-Demo'],
    },
  ];
}
