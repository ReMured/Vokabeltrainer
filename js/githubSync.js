import { sanitizeVocabItem } from './storage.js';

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToUtf8(b64) {
  const clean = String(b64 || '').replace(/\s/g, '');
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function isGitHubConfigured(settings) {
  return Boolean(
    settings.githubOwner?.trim() &&
      settings.githubRepo?.trim() &&
      settings.githubToken?.trim() &&
      settings.githubFilePath?.trim()
  );
}

function headers(token) {
  return {
    Authorization: `Bearer ${token.trim()}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

/**
 * Verifies access to the user's GitHub repository and checks whether it is private.
 */
export async function verifyGitHubRepo(settings) {
  const owner = settings.githubOwner.trim();
  const repo = settings.githubRepo.trim();
  const token = settings.githubToken.trim();

  const res = await fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, {
    headers: headers(token),
  });

  if (res.status === 401) {
    throw new Error('GitHub-Token ungültig oder abgelaufen (401).');
  }
  if (res.status === 404) {
    throw new Error(`Repository "${owner}/${repo}" nicht gefunden oder kein Token-Zugriff (404).`);
  }
  if (!res.ok) {
    throw new Error(`GitHub-Fehler beim Prüfen des Repositories (HTTP ${res.status}).`);
  }

  const data = await res.json();
  return {
    fullName: data.full_name,
    isPrivate: Boolean(data.private),
    defaultBranch: data.default_branch || 'main',
  };
}

/**
 * Non-destructive merge by vocab ID & updatedAt timestamp.
 * Protects existing vocabulary across devices from accidental overwrites.
 */
export function mergeVocabLists(localItems, remoteItems) {
  const map = new Map();

  for (const raw of remoteItems) {
    const item = sanitizeVocabItem(raw);
    map.set(item.id, item);
  }

  for (const raw of localItems) {
    const item = sanitizeVocabItem(raw);
    const existing = map.get(item.id);
    if (!existing) {
      map.set(item.id, item);
    } else {
      const localTs = Date.parse(item.updatedAt || 0) || 0;
      const remoteTs = Date.parse(existing.updatedAt || 0) || 0;
      if (localTs >= remoteTs) {
        map.set(item.id, item);
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    const ta = Date.parse(a.createdAt || 0) || 0;
    const tb = Date.parse(b.createdAt || 0) || 0;
    return tb - ta;
  });
}

/**
 * Non-destructive merge for streak metadata across devices.
 */
export function mergeMeta(localMeta = {}, remoteMeta = {}) {
  const localDate = localMeta.lastPracticeDate || '';
  const remoteDate = remoteMeta.lastPracticeDate || '';
  const localStreak = Number(localMeta.streak || 0);
  const remoteStreak = Number(remoteMeta.streak || 0);

  let lastPracticeDate = null;
  let streak = 0;

  if (localDate && remoteDate) {
    if (localDate > remoteDate) {
      lastPracticeDate = localDate;
      streak = localStreak;
    } else if (remoteDate > localDate) {
      lastPracticeDate = remoteDate;
      streak = remoteStreak;
    } else {
      lastPracticeDate = localDate;
      streak = Math.max(localStreak, remoteStreak);
    }
  } else if (localDate) {
    lastPracticeDate = localDate;
    streak = localStreak;
  } else if (remoteDate) {
    lastPracticeDate = remoteDate;
    streak = remoteStreak;
  }

  return {
    ...localMeta,
    streak,
    lastPracticeDate,
  };
}

async function fetchRemoteFile(settings) {
  const owner = settings.githubOwner.trim();
  const repo = settings.githubRepo.trim();
  const branch = (settings.githubBranch || 'main').trim();
  const filePath = settings.githubFilePath.trim().replace(/^\/+/, '');
  const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');

  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`;
  const res = await fetch(url, {
    headers: headers(settings.githubToken),
    cache: 'no-store',
  });

  if (res.status === 404) {
    return { exists: false, sha: null, items: [], meta: null };
  }
  if (!res.ok) {
    throw new Error(`Konnte Datei auf GitHub nicht lesen (HTTP ${res.status}).`);
  }

  const data = await res.json();
  const text = base64ToUtf8(data.content || '');
  const parsed = text.trim() ? JSON.parse(text) : {};
  const items = Array.isArray(parsed.vocab) ? parsed.vocab : [];
  const meta = parsed.meta && typeof parsed.meta === 'object' ? parsed.meta : null;
  return { exists: true, sha: data.sha, items, meta };
}

async function writeRemoteFile(settings, items, meta, sha) {
  const owner = settings.githubOwner.trim();
  const repo = settings.githubRepo.trim();
  const branch = (settings.githubBranch || 'main').trim();
  const filePath = settings.githubFilePath.trim().replace(/^\/+/, '');
  const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');

  const payload = {
    version: 1,
    updatedAt: new Date().toISOString(),
    meta: {
      streak: Number(meta?.streak || 0),
      lastPracticeDate: meta?.lastPracticeDate || null,
    },
    vocab: items,
  };

  const body = {
    message: `VocabScan Sync (${items.filter((v) => !v.deleted).length} Vokabeln)`,
    content: utf8ToBase64(JSON.stringify(payload, null, 2)),
    branch,
  };
  if (sha) body.sha = sha;

  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: headers(settings.githubToken),
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`GitHub-Speichern fehlgeschlagen (HTTP ${res.status}): ${errText.slice(0, 140)}`);
  }

  return res.json();
}

/**
 * Full safe two-way sync:
 * 1. Verifies the repository is private (when requirePrivateRepo is enabled)
 * 2. Pulls remote private/vocab.json (vocab + streak meta)
 * 3. Merges non-destructively with local items & streak meta
 * 4. Pushes merged result back to GitHub
 */
export async function syncWithGitHub(settings, localItems, localMeta = {}) {
  if (!isGitHubConfigured(settings)) {
    throw new Error('GitHub-Sync ist noch nicht vollständig konfiguriert.');
  }

  const repoInfo = await verifyGitHubRepo(settings);
  if (settings.requirePrivateRepo !== false && !repoInfo.isPrivate) {
    throw new Error(
      `Sicherheitsstopp: Das Repository "${repoInfo.fullName}" ist ÖFFENTLICH. Bitte stelle es auf GitHub auf "Private", damit niemand deine Vokabeln sehen oder ändern kann.`
    );
  }

  // Filter out pure demo cards when syncing with a real existing remote file
  const remote = await fetchRemoteFile(settings);
  const localForMerge =
    remote.exists && remote.items.length > 0
      ? localItems.filter((item) => !String(item.id).startsWith('demo_'))
      : localItems;

  const merged = mergeVocabLists(localForMerge, remote.items);
  const mergedMeta = mergeMeta(localMeta, remote.meta || {});

  // Only push if remote doesn't exist yet or contents/meta differ
  const remoteJson = JSON.stringify({
    vocab: remote.items,
    streak: Number(remote.meta?.streak || 0),
    lastPracticeDate: remote.meta?.lastPracticeDate || null,
  });
  const mergedJson = JSON.stringify({
    vocab: merged,
    streak: Number(mergedMeta.streak || 0),
    lastPracticeDate: mergedMeta.lastPracticeDate || null,
  });
  if (!remote.exists || remoteJson !== mergedJson) {
    await writeRemoteFile(settings, merged, mergedMeta, remote.sha);
  }

  return {
    items: merged,
    meta: mergedMeta,
    repoInfo,
    syncedAt: new Date().toISOString(),
  };
}
