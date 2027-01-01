import { createDemoVocab, DEFAULT_SETTINGS, STORAGE_KEYS, todayISO } from './config.js';

export function makeId(prefix = 'v') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings) {
  localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
}

export function loadVocab() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.VOCAB);
    if (!raw) {
      const demo = createDemoVocab();
      saveVocab(demo);
      return demo;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(sanitizeVocabItem) : [];
  } catch {
    return [];
  }
}

export function saveVocab(items) {
  localStorage.setItem(STORAGE_KEYS.VOCAB, JSON.stringify(items));
}

export function loadMeta() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.META);
    return raw ? JSON.parse(raw) : { streak: 0, lastPracticeDate: null, lastSyncAt: null };
  } catch {
    return { streak: 0, lastPracticeDate: null, lastSyncAt: null };
  }
}

export function saveMeta(meta) {
  localStorage.setItem(STORAGE_KEYS.META, JSON.stringify(meta));
}

export function touchPracticeStreak(meta) {
  const today = todayISO();
  if (meta.lastPracticeDate === today) {
    return meta;
  }

  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const y = yesterdayDate.getFullYear();
  const m = String(yesterdayDate.getMonth() + 1).padStart(2, '0');
  const d = String(yesterdayDate.getDate()).padStart(2, '0');
  const yesterday = `${y}-${m}-${d}`;

  const nextStreak = meta.lastPracticeDate === yesterday ? Number(meta.streak || 0) + 1 : 1;
  const updated = { ...meta, streak: nextStreak, lastPracticeDate: today };
  saveMeta(updated);
  return updated;
}

export function sanitizeVocabItem(raw) {
  const now = new Date().toISOString();
  const examples = Array.isArray(raw?.examples)
    ? raw.examples
        .map((ex) => ({
          id: ex?.id || makeId('ex'),
          en: String(ex?.en ?? '').trim(),
          de: String(ex?.de ?? '').trim(),
        }))
        .filter((ex) => ex.en || ex.de)
    : [];

  const tags = Array.isArray(raw?.tags)
    ? raw.tags.map((t) => String(t).trim()).filter(Boolean)
    : [];

  return {
    id: raw?.id || makeId('v'),
    en: String(raw?.en ?? '').trim(),
    de: String(raw?.de ?? '').trim(),
    examples,
    tags,
    box: Math.max(0, Math.min(5, Number(raw?.box ?? 0))),
    nextReview: raw?.nextReview || todayISO(),
    correctCount: Math.max(0, Number(raw?.correctCount ?? 0)),
    wrongCount: Math.max(0, Number(raw?.wrongCount ?? 0)),
    createdAt: raw?.createdAt || now,
    updatedAt: raw?.updatedAt || now,
    deleted: Boolean(raw?.deleted),
  };
}

export function encodeSetupPayload(settings) {
  const payload = {
    o: settings.githubOwner || '',
    r: settings.githubRepo || '',
    b: settings.githubBranch || 'main',
    p: settings.githubFilePath || 'private/vocab.json',
    t: settings.githubToken || '',
    g: settings.geminiApiKey || '',
    m: settings.geminiModel || 'gemini-2.5-flash',
  };
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeSetupPayload(code) {
  const normalized = code.trim().replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 ? '='.repeat(4 - (normalized.length % 4)) : '';
  const bin = atob(normalized + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const json = new TextDecoder().decode(bytes);
  const p = JSON.parse(json);
  return {
    githubOwner: String(p.o || ''),
    githubRepo: String(p.r || ''),
    githubBranch: String(p.b || 'main'),
    githubFilePath: String(p.p || 'private/vocab.json'),
    githubToken: String(p.t || ''),
    geminiApiKey: String(p.g || ''),
    geminiModel: String(p.m || 'gemini-2.5-flash'),
  };
}
