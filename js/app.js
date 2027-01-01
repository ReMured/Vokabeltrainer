import { APP_VERSION, DEFAULT_SETTINGS, PUBLIC_APP_URL, STORAGE_KEYS } from './config.js';
import { isGitHubConfigured, syncWithGitHub } from './githubSync.js';
import { icon } from './icons.js';
import { playSaveSuccessSound } from './sound.js';
import { computeStats, normalizeVocabKey } from './srs.js';
import {
  decodeSetupPayload,
  loadMeta,
  loadSettings,
  loadVocab,
  saveMeta,
  saveSettings,
  saveVocab,
  touchPracticeStreak,
} from './storage.js';
import { renderDashboard } from './views/dashboard.js';
import { renderLibrary } from './views/library.js';
import { renderPractice } from './views/practice.js';
import { renderScan } from './views/scan.js';
import { renderSettings } from './views/settings.js';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Übersicht', icon: 'dashboard' },
  { id: 'scan', label: '2-Foto-Scan', icon: 'camera' },
  { id: 'practice', label: 'Abfrage', icon: 'play' },
  { id: 'library', label: 'Vokabeln', icon: 'book' },
  { id: 'settings', label: 'Einstellungen', icon: 'settings' },
];

const state = {
  route: 'dashboard',
  routeParams: {},
  vocab: loadVocab(),
  settings: loadSettings(),
  meta: loadMeta(),
  syncStatus: {
    state: 'idle', // 'idle' | 'syncing' | 'ok' | 'error'
    message: '',
    verifiedPrivate: false,
  },
};

let activeCleanup = null;
let syncTimer = null;
let deferredInstallPrompt = null;
let swRegistration = null;
let pendingUpdateVersion = null;
let isReloadingForUpdate = false;

function getEffectiveTheme() {
  const pref = state.settings.theme || 'system';
  if (pref === 'dark' || pref === 'light') return pref;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function applyTheme() {
  document.documentElement.setAttribute('data-theme', getEffectiveTheme());
}

function toggleTheme() {
  const next = getEffectiveTheme() === 'dark' ? 'light' : 'dark';
  updateSettings({ theme: next });
  updateThemeButtons();
}

function updateThemeButtons() {
  const isDark = getEffectiveTheme() === 'dark';
  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    const showText = btn.dataset.themeToggle === 'full';
    btn.title = isDark ? 'Zu hellem Design wechseln' : 'Zu dunklem Design wechseln';
    btn.innerHTML = showText
      ? `${icon(isDark ? 'sun' : 'moon', 16)} <span>${isDark ? 'Helles Design' : 'Dunkles Design'}</span>`
      : icon(isDark ? 'sun' : 'moon', 17);
  });
}

function showToast(message, options = {}) {
  const root = document.getElementById('toast-root');
  if (!root) return;

  const toast = document.createElement('div');
  toast.className = 'toast';
  const span = document.createElement('span');
  span.textContent = String(message ?? '');
  toast.appendChild(span);

  if (options.actionLabel && options.onAction) {
    const btn = document.createElement('button');
    btn.className = 'btn btn-sm btn-primary';
    btn.style.padding = '4px 10px';
    btn.textContent = options.actionLabel;
    btn.addEventListener('click', () => {
      options.onAction();
      toast.remove();
    });
    toast.appendChild(btn);
  }

  root.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, options.duration || 4200);
}

let activeModalOnClose = null;

function openModal(html, onClose = null) {
  const root = document.getElementById('modal-root');
  if (!root) return;
  activeModalOnClose = typeof onClose === 'function' ? onClose : null;
  root.innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop">
      <div class="modal-panel" role="dialog" aria-modal="true">${html}</div>
    </div>
  `;
  root.querySelector('#modal-backdrop')?.addEventListener('click', (e) => {
    if (e.target.id === 'modal-backdrop') closeModal();
  });
}

function closeModal() {
  const cb = activeModalOnClose;
  activeModalOnClose = null;
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
  if (cb) {
    try {
      cb();
    } catch {}
  }
}

function scheduleBackgroundSync() {
  if (!isGitHubConfigured(state.settings)) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    triggerSync(false);
  }, 1200);
}

async function triggerSync(verbose = false) {
  if (!isGitHubConfigured(state.settings)) {
    if (verbose) showToast('Bitte zuerst GitHub-Benutzername, privates Repo & Token ausfüllen.');
    return;
  }

  state.syncStatus = { ...state.syncStatus, state: 'syncing', message: 'Synchronisiere…' };
  renderSyncPills();

  try {
    const result = await syncWithGitHub(state.settings, state.vocab, state.meta);
    state.vocab = result.items;
    saveVocab(state.vocab);
    state.meta = { ...result.meta, lastSyncAt: result.syncedAt };
    saveMeta(state.meta);

    state.syncStatus = {
      state: 'ok',
      message: `Privat synchronisiert (${state.settings.githubRepo})`,
      verifiedPrivate: result.repoInfo.isPrivate,
    };

    if (verbose) {
      playSaveSuccessSound(state.settings.soundEnabled !== false);
      showToast(`Erfolgreich mit privatem Repo "${result.repoInfo.fullName}" synchronisiert!`);
    }

    const modalOpen = Boolean(document.getElementById('modal-root')?.innerHTML?.trim());
    const activeTag = document.activeElement?.tagName;
    const isTypingInForm = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';
    const isInteractiveSession = state.route === 'practice' || state.route === 'scan';

    if (!isInteractiveSession && !modalOpen && !isTypingInForm) {
      renderCurrentViewOnly();
    } else {
      updateBadges();
    }
  } catch (err) {
    state.syncStatus = {
      ...state.syncStatus,
      state: 'error',
      message: err.message || 'Sync fehlgeschlagen',
    };
    if (verbose) {
      showToast(err.message || 'GitHub-Sync fehlgeschlagen.', { duration: 6000 });
    }
  }
  renderSyncPills();
}

function updateSettings(patch) {
  state.settings = { ...state.settings, ...patch };
  saveSettings(state.settings);
  applyTheme();
  updateThemeButtons();
  renderSyncPills();
}

async function addVocabBatch(newItems, { mergeById = false } = {}) {
  // Final safety net: enforce uniqueness by normalized English word across all active vocabulary
  const activeEnKeys = new Set(
    state.vocab.filter((v) => !v.deleted).map((v) => normalizeVocabKey(v.en))
  );

  if (mergeById) {
    const byId = new Map(state.vocab.map((v) => [v.id, v]));
    for (const item of newItems) {
      const enKey = normalizeVocabKey(item.en);
      if (!byId.has(item.id) && enKey && activeEnKeys.has(enKey)) {
        continue;
      }
      byId.set(item.id, item);
      if (!item.deleted && enKey) activeEnKeys.add(enKey);
    }
    state.vocab = Array.from(byId.values());
  } else {
    const dedupedNew = [];
    for (const item of newItems) {
      const enKey = normalizeVocabKey(item.en);
      if (enKey && activeEnKeys.has(enKey)) continue;
      if (enKey) activeEnKeys.add(enKey);
      dedupedNew.push(item);
    }
    state.vocab = [...dedupedNew, ...state.vocab];
  }
  saveVocab(state.vocab);
  updateBadges();
  scheduleBackgroundSync();
}

async function updateVocabItem(updatedItem) {
  state.vocab = state.vocab.map((v) => (v.id === updatedItem.id ? updatedItem : v));
  saveVocab(state.vocab);
  updateBadges();
  scheduleBackgroundSync();
}

async function deleteVocabItem(id) {
  const now = new Date().toISOString();
  state.vocab = state.vocab.map((v) =>
    v.id === id ? { ...v, deleted: true, updatedAt: now } : v
  );
  saveVocab(state.vocab);
  updateBadges();
  scheduleBackgroundSync();
}

async function restoreVocabItem(id) {
  const now = new Date().toISOString();
  state.vocab = state.vocab.map((v) =>
    v.id === id ? { ...v, deleted: false, updatedAt: now } : v
  );
  saveVocab(state.vocab);
  updateBadges();
  scheduleBackgroundSync();
}

async function removeDemoVocab() {
  const now = new Date().toISOString();
  state.vocab = state.vocab.map((v) =>
    String(v.id).startsWith('demo_') ? { ...v, deleted: true, updatedAt: now } : v
  );
  saveVocab(state.vocab);
  updateBadges();
  scheduleBackgroundSync();
}

async function signOutDevice({ syncFirst = true } = {}) {
  clearTimeout(syncTimer);
  if (syncFirst && isGitHubConfigured(state.settings)) {
    try {
      await syncWithGitHub(state.settings, state.vocab, state.meta);
    } catch (err) {
      throw new Error(
        `Abmeldung abgebrochen, da der letzte Sync fehlgeschlagen ist: ${err.message || 'Unbekannter Fehler'}`
      );
    }
  }

  localStorage.removeItem(STORAGE_KEYS.SETTINGS);
  localStorage.removeItem(STORAGE_KEYS.VOCAB);
  localStorage.removeItem(STORAGE_KEYS.META);

  state.settings = { ...DEFAULT_SETTINGS };
  state.vocab = [];
  state.meta = { streak: 0, lastPracticeDate: null, lastSyncAt: null };
  state.syncStatus = { state: 'idle', message: '', verifiedPrivate: false };

  applyTheme();
  navigate('settings');
  showToast('Abgemeldet — alle lokalen Vokabeln, GitHub-Token & Gemini-Key wurden auf diesem Gerät gelöscht.');
}

function markPracticeActivity() {
  state.meta = touchPracticeStreak(state.meta);
}

function navigate(route, params = {}) {
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }
  state.route = route;
  state.routeParams = params;
  renderShell();
  window.scrollTo({ top: 0, behavior: 'instant' });

  // Apply deferred auto-update as soon as user leaves scan/practice
  if (pendingUpdateVersion && isSafeToAutoReload()) {
    applyWebAppUpdate(pendingUpdateVersion);
  }
}

function getSyncLabel() {
  if (!isGitHubConfigured(state.settings)) return { dot: '', text: 'Nur lokal gespeichert' };
  if (state.syncStatus.state === 'syncing') return { dot: 'syncing', text: 'Synchronisiere…' };
  if (state.syncStatus.state === 'error') return { dot: 'error', text: 'Sync-Fehler (Einstellungen)' };
  if (state.syncStatus.state === 'ok') return { dot: 'ok', text: `Privat: ${state.settings.githubRepo}` };
  return { dot: 'ok', text: `GitHub: ${state.settings.githubRepo}` };
}

function updateInstallButtons() {
  const show = Boolean(deferredInstallPrompt);
  document.querySelectorAll('[data-action="install-pwa"]').forEach((btn) => {
    btn.style.display = show ? 'inline-flex' : 'none';
  });
}

async function triggerPwaInstall() {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  try {
    const choice = await deferredInstallPrompt.userChoice;
    if (choice?.outcome === 'accepted') {
      showToast('VocabScan wird als App installiert!');
    }
  } catch {}
  deferredInstallPrompt = null;
  updateInstallButtons();
}

function renderSyncPills() {
  const info = getSyncLabel();
  document.querySelectorAll('[data-sync-dot]').forEach((el) => {
    el.className = `sync-dot ${info.dot}`;
  });
  document.querySelectorAll('[data-sync-label]').forEach((el) => {
    el.textContent = info.text;
  });
}

function updateBadges() {
  const stats = computeStats(state.vocab, state.meta);
  const dueBadge = document.querySelector('[data-due-badge]');
  if (dueBadge) {
    dueBadge.textContent = stats.dueCount > 0 ? String(stats.dueCount) : '';
    dueBadge.style.display = stats.dueCount > 0 ? 'inline-block' : 'none';
  }
}

function createCtx() {
  return {
    state,
    navigate,
    updateSettings,
    addVocabBatch,
    updateVocabItem,
    deleteVocabItem,
    restoreVocabItem,
    removeDemoVocab,
    signOutDevice,
    checkForAppUpdate,
    markPracticeActivity,
    triggerSync,
    showToast,
    openModal,
    closeModal,
  };
}

function renderCurrentViewOnly() {
  const viewContainer = document.getElementById('view-root');
  if (!viewContainer) return;

  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }

  const ctx = createCtx();
  let cleanup = null;

  if (state.route === 'dashboard') {
    cleanup = renderDashboard(viewContainer, ctx);
  } else if (state.route === 'scan') {
    cleanup = renderScan(viewContainer, ctx);
  } else if (state.route === 'practice') {
    cleanup = renderPractice(viewContainer, ctx, state.routeParams);
  } else if (state.route === 'library') {
    cleanup = renderLibrary(viewContainer, ctx, state.routeParams);
  } else if (state.route === 'settings') {
    cleanup = renderSettings(viewContainer, ctx);
  }

  if (typeof cleanup === 'function') {
    activeCleanup = cleanup;
  }
  updateBadges();
}

function renderShell() {
  const app = document.getElementById('app');
  const stats = computeStats(state.vocab, state.meta);
  const syncInfo = getSyncLabel();

  app.innerHTML = `
    <aside class="sidebar">
      <div class="brand">
        <img src="./icon.svg" alt="VocabScan" class="brand-logo" />
        <div>
          <div class="brand-title">VocabScan</div>
          <div class="brand-sub">Englisch-Trainer</div>
        </div>
      </div>

      <nav class="nav-list" aria-label="Hauptnavigation">
        ${NAV_ITEMS.map(
          (item) => `
            <button class="nav-btn ${state.route === item.id ? 'active' : ''}" data-nav="${item.id}">
              ${icon(item.icon, 18)}
              <span>${item.label}</span>
              ${
                item.id === 'practice'
                  ? `<span class="badge" data-due-badge style="${stats.dueCount > 0 ? '' : 'display:none;'}">${stats.dueCount}</span>`
                  : ''
              }
            </button>
          `
        ).join('')}
      </nav>

      <div class="sidebar-footer">
        <button class="btn btn-primary btn-sm" data-action="install-pwa" style="display:${deferredInstallPrompt ? 'inline-flex' : 'none'};width:100%;">
          ${icon('download', 15)} Als App installieren
        </button>
        <button class="sync-pill" data-theme-toggle="full" title="Design wechseln">
          ${icon(getEffectiveTheme() === 'dark' ? 'sun' : 'moon', 16)}
          <span>${getEffectiveTheme() === 'dark' ? 'Helles Design' : 'Dunkles Design'}</span>
        </button>
        <button class="sync-pill" data-action="sync-or-settings" title="GitHub-Sync Status">
          <span class="sync-dot ${syncInfo.dot}" data-sync-dot></span>
          <span data-sync-label style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${syncInfo.text}</span>
        </button>
      </div>
    </aside>

    <div class="main-area">
      <header class="mobile-header">
        <div class="row" style="gap:10px;">
          <img src="./icon.svg" alt="VocabScan" style="width:30px;height:30px;border-radius:8px;" />
          <strong>VocabScan</strong>
        </div>
        <div class="row" style="gap:8px;">
          <button class="btn btn-primary btn-sm" data-action="install-pwa" style="display:${deferredInstallPrompt ? 'inline-flex' : 'none'};" title="Als App installieren">
            ${icon('download', 15)} App
          </button>
          <button class="icon-btn" data-theme-toggle="icon" title="Design wechseln" aria-label="Design wechseln">
            ${icon(getEffectiveTheme() === 'dark' ? 'sun' : 'moon', 17)}
          </button>
          <button class="sync-pill" style="width:auto;" data-action="sync-or-settings">
            <span class="sync-dot ${syncInfo.dot}" data-sync-dot></span>
            <span data-sync-label>${syncInfo.text}</span>
          </button>
        </div>
      </header>

      <main class="content-wrap">
        <div id="view-root"></div>
      </main>
    </div>

    <nav class="mobile-nav" aria-label="Mobile Navigation">
      ${NAV_ITEMS.map(
        (item) => `
          <button class="mobile-nav-btn ${state.route === item.id ? 'active' : ''}" data-nav="${item.id}">
            ${icon(item.icon, 20)}
            <span>${item.label}</span>
          </button>
        `
      ).join('')}
    </nav>
  `;

  app.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.nav));
  });

  app.querySelectorAll('[data-action="install-pwa"]').forEach((btn) => {
    btn.addEventListener('click', triggerPwaInstall);
  });

  app.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    btn.addEventListener('click', toggleTheme);
  });

  app.querySelectorAll('[data-action="sync-or-settings"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (isGitHubConfigured(state.settings)) {
        triggerSync(true);
      } else {
        navigate('settings');
      }
    });
  });

  renderCurrentViewOnly();
}

function checkSetupHashOnLoad() {
  const hash = window.location.hash || '';
  if (!hash.startsWith('#setup=')) return;
  const code = hash.slice('#setup='.length);
  // Immediately clean secret payload from browser address bar
  window.history.replaceState(null, '', window.location.pathname + window.location.search);

  try {
    const decoded = decodeSetupPayload(code);
    openModal(`
      <div class="modal-header">
        <h3>Geräte-Einstellungen übernehmen?</h3>
        <button class="icon-btn" id="setup-cancel-x">${icon('x', 18)}</button>
      </div>
      <p style="margin:0 0 16px;line-height:1.5;">
        Es wurden Konfigurationsdaten über deinen Setup-QR-Code erkannt
        (${decoded.githubOwner && decoded.githubRepo ? `Privates Repo: <strong>${decoded.githubOwner}/${decoded.githubRepo}</strong>` : 'Gemini / GitHub Einstellungen'}).
        Möchtest du diese lokal in diesem Browser speichern?
      </p>
      <div class="row-between">
        <button class="btn btn-ghost" id="setup-cancel">Abbrechen</button>
        <button class="btn btn-primary" id="setup-apply">${icon('check', 16)} Übernehmen & synchronisieren</button>
      </div>
    `);

    document.getElementById('setup-cancel')?.addEventListener('click', closeModal);
    document.getElementById('setup-cancel-x')?.addEventListener('click', closeModal);
    document.getElementById('setup-apply')?.addEventListener('click', async () => {
      closeModal();
      updateSettings(decoded);
      playSaveSuccessSound(state.settings.soundEnabled !== false);
      showToast('Einstellungen übernommen!');
      if (isGitHubConfigured(state.settings)) {
        await triggerSync(true);
      }
      renderShell();
    });
  } catch {
    showToast('Setup-Link war ungültig.');
  }
}

function isLocalDesktopMode() {
  const host = window.location.hostname;
  return host === '127.0.0.1' || host === 'localhost';
}

function isSafeToAutoReload() {
  const modalOpen = Boolean(document.getElementById('modal-root')?.innerHTML?.trim());
  if (modalOpen) return false;
  // Never interrupt an active camera scan or practice session
  return state.route !== 'scan' && state.route !== 'practice';
}

async function applyWebAppUpdate(newVersion) {
  if (isReloadingForUpdate) return;
  const alreadyTried = sessionStorage.getItem('vocabscan_reloaded_ver');
  if (alreadyTried === newVersion) return;

  isReloadingForUpdate = true;
  sessionStorage.setItem('vocabscan_reloaded_ver', newVersion);
  showToast(`Neue Version v${newVersion} gefunden — App wird aktualisiert…`, { duration: 3000 });

  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    if (swRegistration) {
      await swRegistration.update().catch(() => {});
    }
  } catch {}

  setTimeout(() => {
    window.location.reload();
  }, 750);
}

async function checkForAppUpdate(manual = false) {
  if (!window.location.protocol.startsWith('http')) return;

  if (swRegistration) {
    swRegistration.update().catch(() => {});
  }

  const versionUrl = isLocalDesktopMode()
    ? `${PUBLIC_APP_URL}version.json?t=${Date.now()}`
    : `./version.json?t=${Date.now()}`;

  try {
    const res = await fetch(versionUrl, { cache: 'no-store' });
    if (!res.ok) {
      if (manual) showToast('Update-Prüfung momentan nicht erreichbar.');
      return;
    }
    const data = await res.json();
    const remoteVersion = String(data?.version || '').trim();
    if (!remoteVersion || remoteVersion === APP_VERSION) {
      if (manual) showToast(`VocabScan v${APP_VERSION} ist bereits aktuell!`);
      return;
    }

    if (isLocalDesktopMode()) {
      showToast(`Neue Version v${remoteVersion} auf GitHub verfügbar (aktuell v${APP_VERSION}).`, {
        actionLabel: 'Öffnen',
        duration: 8000,
        onAction: () => window.open('https://github.com/ReMured/Vokabeltrainer', '_blank', 'noopener'),
      });
      return;
    }

    pendingUpdateVersion = remoteVersion;
    if (isSafeToAutoReload()) {
      await applyWebAppUpdate(remoteVersion);
    } else {
      showToast(`Neue Version v${remoteVersion} verfügbar!`, {
        actionLabel: 'Jetzt aktualisieren',
        duration: 10000,
        onAction: () => applyWebAppUpdate(remoteVersion),
      });
    }
  } catch {
    if (manual) showToast('Keine Internetverbindung für Update-Prüfung.');
  }
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.location.protocol.startsWith('http')) return;

  const hadController = Boolean(navigator.serviceWorker.controller);

  navigator.serviceWorker
    .register('./sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      swRegistration = reg;
      reg.update().catch(() => {});

      reg.addEventListener('updatefound', () => {
        const worker = reg.installing;
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller && !isLocalDesktopMode()) {
            checkForAppUpdate(false);
          }
        });
      });
    })
    .catch(() => {});

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || isLocalDesktopMode() || isReloadingForUpdate) return;
    if (isSafeToAutoReload()) {
      isReloadingForUpdate = true;
      window.location.reload();
    }
  });
}

function startUpdateMonitor() {
  if (!window.location.protocol.startsWith('http')) return;
  // Check shortly after launch, on returning to the app, and every 5 minutes
  setTimeout(() => checkForAppUpdate(false), 2500);
  setInterval(() => checkForAppUpdate(false), 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      checkForAppUpdate(false);
    }
  });
}

function startDesktopHeartbeat() {
  const host = window.location.hostname;
  if (host !== '127.0.0.1' && host !== 'localhost') return;

  const ping = () => {
    fetch('./__vocabscan_heartbeat', { cache: 'no-store' }).catch(() => {});
  };
  ping();
  setInterval(ping, 3500);

  const sendBye = () => {
    if (navigator.sendBeacon) {
      navigator.sendBeacon('./__vocabscan_bye');
    } else {
      fetch('./__vocabscan_bye', { keepalive: true }).catch(() => {});
    }
  };
  window.addEventListener('pagehide', sendBye);
  window.addEventListener('beforeunload', sendBye);
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  updateInstallButtons();
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  updateInstallButtons();
});

// Bootstrap
applyTheme();
if (window.matchMedia) {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
}
renderShell();
checkSetupHashOnLoad();
registerServiceWorker();
startUpdateMonitor();
startDesktopHeartbeat();

// Auto-sync silently on launch if configured
if (isGitHubConfigured(state.settings)) {
  triggerSync(false);
}
