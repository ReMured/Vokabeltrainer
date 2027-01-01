export const APP_VERSION = '1.5.3';
export const PUBLIC_APP_URL = 'https://remured.github.io/Vokabeltrainer/';

export const STORAGE_KEYS = {
  VOCAB: 'vocabscan_vocab_v1',
  SETTINGS: 'vocabscan_settings_v1',
  META: 'vocabscan_meta_v1',
};

export const DEFAULT_SETTINGS = {
  githubOwner: '',
  githubRepo: '',
  githubBranch: 'main',
  githubFilePath: 'private/vocab.json',
  githubToken: '',
  requirePrivateRepo: true,
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-flash',
  soundEnabled: true,
  speechAccent: 'en-US',
  autoSpeak: false,
  theme: 'system', // 'light' | 'dark' | 'system'
};

export const STATUS_META = {
  unlearned: {
    key: 'unlearned',
    label: 'Nicht gelernt',
    shortLabel: 'Neu',
    description: 'Noch nicht geübt',
    color: 'var(--st-unlearned)',
    boxDefault: 0,
  },
  unsure: {
    key: 'unsure',
    label: 'Unsicher',
    shortLabel: 'Unsicher',
    description: 'Bald wiederholen',
    color: 'var(--st-unsure)',
    boxDefault: 1,
  },
  good: {
    key: 'good',
    label: 'Gut',
    shortLabel: 'Gut',
    description: 'Auf gutem Weg',
    color: 'var(--st-good)',
    boxDefault: 2,
  },
  very_good: {
    key: 'very_good',
    label: 'Sehr gut',
    shortLabel: 'Sehr gut',
    description: 'Sitzt sicher',
    color: 'var(--st-very-good)',
    boxDefault: 4,
  },
};

export const STATUS_ORDER = ['unlearned', 'unsure', 'good', 'very_good'];

export function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysISO(baseISO, days) {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function createDemoVocab() {
  const today = todayISO();
  const now = new Date().toISOString();
  return [
    {
      id: 'demo_1',
      en: 'ubiquitous',
      de: 'allgegenwärtig',
      examples: [
        {
          id: 'ex_1',
          en: 'Smartphones have become ubiquitous in everyday life.',
          de: 'Smartphones sind im Alltag allgegenwärtig geworden.',
        },
      ],
      tags: ['Demo', 'Alltag'],
      box: 0,
      nextReview: today,
      correctCount: 0,
      wrongCount: 0,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo_2',
      en: 'to procrastinate',
      de: 'aufschieben, trödeln',
      examples: [
        {
          id: 'ex_2',
          en: 'I tend to procrastinate when a task feels too big.',
          de: 'Ich neige zum Aufschieben, wenn eine Aufgabe zu groß wirkt.',
        },
      ],
      tags: ['Demo', 'Arbeit'],
      box: 1,
      nextReview: today,
      correctCount: 1,
      wrongCount: 2,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo_3',
      en: 'resilient',
      de: 'widerstandsfähig, belastbar',
      examples: [
        {
          id: 'ex_3',
          en: 'She proved to be remarkably resilient under pressure.',
          de: 'Sie erwies sich unter Druck als bemerkenswert belastbar.',
        },
      ],
      tags: ['Demo', 'Charakter'],
      box: 2,
      nextReview: addDaysISO(today, 2),
      correctCount: 3,
      wrongCount: 1,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo_4',
      en: 'to accomplish',
      de: 'erreichen, vollbringen',
      examples: [
        {
          id: 'ex_4',
          en: 'We accomplished our goal ahead of schedule.',
          de: 'Wir haben unser Ziel vor dem Zeitplan erreicht.',
        },
      ],
      tags: ['Demo', 'Arbeit'],
      box: 4,
      nextReview: addDaysISO(today, 12),
      correctCount: 6,
      wrongCount: 0,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo_5',
      en: 'reluctant',
      de: 'zögerlich, widerwillig',
      examples: [
        {
          id: 'ex_5',
          en: 'He was reluctant to admit his mistake.',
          de: 'Er war zögerlich, seinen Fehler zuzugeben.',
        },
      ],
      tags: ['Demo', 'Alltag'],
      box: 1,
      nextReview: today,
      correctCount: 0,
      wrongCount: 1,
      createdAt: now,
      updatedAt: now,
    },
  ];
}
