import { addDaysISO, STATUS_ORDER, todayISO } from './config.js';

const INTERVAL_DAYS = [0, 1, 3, 7, 14, 30];

export function getMasteryStatus(item) {
  const box = Number(item?.box ?? 0);
  if (box <= 0) return 'unlearned';
  if (box === 1) return 'unsure';
  if (box <= 3) return 'good';
  return 'very_good';
}

export function statusToDefaultBox(status) {
  switch (status) {
    case 'unlearned':
      return 0;
    case 'unsure':
      return 1;
    case 'good':
      return 2;
    case 'very_good':
      return 4;
    default:
      return 0;
  }
}

export function normalizeVocabKey(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^to\s+/, '');
}

export function findMatchingVocab(items, englishWord) {
  const key = normalizeVocabKey(englishWord);
  if (!key) return null;
  return (
    items.find((item) => !item.deleted && normalizeVocabKey(item.en) === key) || null
  );
}

/**
 * Steps an existing vocabulary item down by one mastery tier when re-scanned:
 * very_good (box 4-5) -> good (box 2)
 * good (box 2-3)      -> unsure (box 1)
 * unsure (box 1)      -> unsure (box 1, due today)
 * unlearned (box 0)   -> unlearned (box 0, due today)
 */
export function getDowngradedStatus(currentStatus) {
  if (currentStatus === 'very_good') return 'good';
  if (currentStatus === 'good') return 'unsure';
  return currentStatus;
}

export function downgradeOneLevel(item) {
  const currentStatus = getMasteryStatus(item);
  const nextStatus = getDowngradedStatus(currentStatus);
  const nextBox = statusToDefaultBox(nextStatus);
  return {
    ...item,
    box: nextBox,
    nextReview: todayISO(),
    updatedAt: new Date().toISOString(),
  };
}

export function applyReviewResult(item, rating) {
  const today = todayISO();
  const now = new Date().toISOString();
  const currentBox = Number(item.box ?? 0);

  let nextBox = currentBox;
  let correctCount = Number(item.correctCount ?? 0);
  let wrongCount = Number(item.wrongCount ?? 0);
  let nextReview = today;

  if (rating === 'wrong') {
    nextBox = 1;
    wrongCount += 1;
    nextReview = today;
  } else if (rating === 'unsure') {
    nextBox = currentBox <= 1 ? 1 : 2;
    nextReview = addDaysISO(today, 1);
  } else {
    // 'good'
    nextBox = Math.min(5, Math.max(1, currentBox + 1));
    correctCount += 1;
    nextReview = addDaysISO(today, INTERVAL_DAYS[nextBox] ?? 7);
  }

  return {
    ...item,
    box: nextBox,
    nextReview,
    correctCount,
    wrongCount,
    updatedAt: now,
  };
}

export function isDueToday(item) {
  const today = todayISO();
  return !item.nextReview || item.nextReview <= today || Number(item.box ?? 0) === 0;
}

export function computeStats(items, meta = {}) {
  const active = items.filter((v) => !v.deleted);
  const counts = {
    unlearned: 0,
    unsure: 0,
    good: 0,
    very_good: 0,
  };

  let dueCount = 0;
  let totalCorrect = 0;
  let totalWrong = 0;

  for (const item of active) {
    const st = getMasteryStatus(item);
    counts[st] += 1;
    if (isDueToday(item)) dueCount += 1;
    totalCorrect += Number(item.correctCount ?? 0);
    totalWrong += Number(item.wrongCount ?? 0);
  }

  const total = active.length;
  const percentages = {};
  for (const key of STATUS_ORDER) {
    percentages[key] = total > 0 ? Math.round((counts[key] / total) * 100) : 0;
  }

  const totalAttempts = totalCorrect + totalWrong;
  const accuracy = totalAttempts > 0 ? Math.round((totalCorrect / totalAttempts) * 100) : null;

  return {
    total,
    counts,
    percentages,
    dueCount,
    accuracy,
    streak: Number(meta.streak ?? 0),
    totalAttempts,
  };
}

function normalizeAnswer(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[.,!?;:"„“‚‘()[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Strict spelling check against expected string (supports multiple meanings separated by , ; /).
 * Any misspelled word is strictly evaluated as 'wrong'.
 * Returns { result: 'exact' | 'wrong', matchedTarget: string }
 */
export function checkTypedAnswer(userInput, expectedRaw) {
  const input = normalizeAnswer(userInput);
  if (!input) return { result: 'wrong', matchedTarget: expectedRaw };

  const candidates = [
    expectedRaw,
    ...String(expectedRaw || '')
      .split(/[,;/]/)
      .map((s) => s.trim())
      .filter(Boolean),
  ];

  // Allow omitting leading English "to " (e.g. "procrastinate" matches "to procrastinate")
  const expanded = [];
  for (const c of candidates) {
    const norm = normalizeAnswer(c);
    if (!norm) continue;
    expanded.push(norm);
    if (norm.startsWith('to ')) {
      expanded.push(norm.slice(3).trim());
    }
  }

  for (const cand of expanded) {
    if (input === cand) {
      return { result: 'exact', matchedTarget: expectedRaw };
    }
  }

  return { result: 'wrong', matchedTarget: expectedRaw };
}
