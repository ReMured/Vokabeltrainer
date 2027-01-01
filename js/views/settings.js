import { APP_VERSION } from '../config.js';
import { isGitHubConfigured } from '../githubSync.js';
import { icon } from '../icons.js';
import { renderQrSvg } from '../qrcode.js';
import { openQrScannerModal } from '../qrScanner.js';
import { playSaveSuccessSound, playScanSuccessSound } from '../sound.js';
import { speakEnglish } from '../speech.js';
import { decodeSetupPayload, encodeSetupPayload } from '../storage.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderSettings(container, ctx) {
  const { state, updateSettings, triggerSync, removeDemoVocab, signOutDevice, checkForAppUpdate, showToast, openModal, closeModal } = ctx;
  const s = state.settings;
  const ghReady = isGitHubConfigured(s);
  const hasAnyKeys = Boolean(ghReady || s.geminiApiKey?.trim());
  const hasDemoItems = state.vocab.some((v) => !v.deleted && String(v.id).startsWith('demo_'));

  let showTransferQr = false;

  function buildSetupLink() {
    const code = encodeSetupPayload(state.settings);
    const host = window.location.hostname;
    // When opened locally (e.g. VocabScan.exe on 127.0.0.1), point QR links to the public GitHub Pages URL so phones can open it!
    const base =
      host === '127.0.0.1' || host === 'localhost'
        ? 'https://remured.github.io/Vokabeltrainer/'
        : window.location.href.split('#')[0].split('?')[0];
    return { code, url: `${base}#setup=${code}` };
  }

  function openSignOutModal() {
    const { code } = buildSetupLink();
    const isGh = isGitHubConfigured(state.settings);
    openModal(`
      <div class="modal-header">
        <h3>Auf diesem Gerät abmelden?</h3>
        <button class="icon-btn" data-close-modal aria-label="Schließen">${icon('x', 18)}</button>
      </div>
      <div class="stack-md">
        <p style="margin:0;line-height:1.5;">
          Alle lokal gespeicherten <strong>Vokabeln</strong>, dein <strong>GitHub-Token</strong> und dein <strong>Gemini API-Key</strong> werden auf diesem PC vollständig entfernt.
        </p>
        ${
          hasAnyKeys
            ? `
              <div class="alert alert-info">
                <div>${icon('qr', 18)}</div>
                <div>
                  <strong>Tipp fürs schnelle Wieder-Anmelden:</strong>
                  Kopiere dir vorher deinen persönlichen <strong>Setup-Code</strong> (z. B. in deinen Passwort-Manager). Damit meldest du dich später an jedem PC mit 1 Klick wieder an, ohne GitHub oder Google API neu einzurichten.
                </div>
              </div>
              <div>
                <button type="button" class="btn btn-secondary btn-sm" id="modal-copy-code">
                  ${icon('copy', 15)} Setup-Code vor dem Abmelden kopieren
                </button>
              </div>
            `
            : ''
        }
        <div class="row-between" style="margin-top:4px;">
          <button type="button" class="btn btn-ghost" data-close-modal>Abbrechen</button>
          <div class="row">
            ${
              isGh
                ? `<button type="button" class="btn btn-danger" id="modal-signout-sync">${icon('lock', 16)} Synchronisieren & abmelden</button>`
                : ''
            }
            <button type="button" class="btn ${isGh ? 'btn-secondary' : 'btn-danger'}" id="modal-signout-force">
              ${isGh ? 'Sofort ohne Sync löschen' : 'Lokale Daten löschen'}
            </button>
          </div>
        </div>
      </div>
    `);

    const modalRoot = document.getElementById('modal-root');
    modalRoot.querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', closeModal));

    modalRoot.querySelector('#modal-copy-code')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(code);
        showToast('Setup-Code kopiert!');
      } catch {
        showToast('Konnte nicht kopieren.');
      }
    });

    modalRoot.querySelector('#modal-signout-sync')?.addEventListener('click', async () => {
      const btn = modalRoot.querySelector('#modal-signout-sync');
      btn.disabled = true;
      btn.textContent = 'Synchronisiere…';
      try {
        await signOutDevice({ syncFirst: true });
        closeModal();
      } catch (err) {
        btn.disabled = false;
        btn.textContent = 'Synchronisieren & abmelden';
        showToast(err.message, { duration: 6000 });
      }
    });

    modalRoot.querySelector('#modal-signout-force')?.addEventListener('click', async () => {
      closeModal();
      await signOutDevice({ syncFirst: false });
    });
  }

  function render() {
    const cur = state.settings;
    const isConnected = isGitHubConfigured(cur);
    const hasKeysNow = Boolean(isConnected || cur.geminiApiKey?.trim());
    const { code: setupCode, url: setupUrl } = buildSetupLink();
    const qrSvg = showTransferQr ? renderQrSvg(setupUrl, 280) : null;

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Einstellungen & Privater GitHub-Speicher</h1>
          <p class="page-subtitle">Jede Person verbindet ihr eigenes privates GitHub-Repository — alle Zugangsdaten bleiben ausschließlich lokal in deinem Browser.</p>
        </div>
        ${
          hasKeysNow || state.vocab.filter((v) => !v.deleted).length > 0
            ? `<button class="btn btn-danger" data-action="open-signout">${icon('lock', 16)} Auf diesem Gerät abmelden</button>`
            : ''
        }
      </div>

      <div class="stack-lg">
        ${
          !isConnected
            ? `
              <section class="card stack-sm" style="border-color:var(--primary);">
                <h2 class="card-title" style="margin:0;">${icon('qr', 18)} Schon eingerichtet? Schnellanmeldung per QR-Code oder Setup-Code</h2>
                <p class="help-text">
                  An einem neuen PC oder Smartphone musst du GitHub & Google API <strong>nicht</strong> neu einrichten — scanne einfach den QR-Code vom PC oder füge deinen Setup-Code ein:
                </p>
                <div class="row">
                  <button type="button" class="btn btn-primary" data-action="scan-setup-qr">
                    ${icon('camera', 16)} QR-Code vom PC scannen (Kamera öffnen)
                  </button>
                </div>
                <form id="quick-login-form" class="row" style="align-items:flex-end;">
                  <div class="field" style="flex:1;min-width:220px;">
                    <input id="quick-setup-input" class="input" placeholder="Oder persönlichen Setup-Code hier einfügen…" autocomplete="off" />
                  </div>
                  <button type="submit" class="btn btn-secondary">${icon('check', 16)} Anmelden & Vokabeln laden</button>
                </form>
              </section>
            `
            : ''
        }

        <!-- 1. Private GitHub Storage -->
        <section class="card stack-md">
          <div class="row-between">
            <h2 class="card-title" style="margin:0;">${icon('lock', 18)} Privater GitHub-Ordner (Deine Datenbank)</h2>
            ${
              state.syncStatus.verifiedPrivate
                ? `<span class="status-chip status-very_good">${icon('lock', 13)} Privates Repo verifiziert</span>`
                : ghReady
                  ? `<span class="status-chip status-good">Konfiguriert</span>`
                  : `<span class="status-chip status-unlearned">Noch nicht verbunden</span>`
            }
          </div>

          <div class="alert alert-info">
            <div>${icon('lock', 18)}</div>
            <div>
              <strong>Datenschutz & automatischer Ordner:</strong>
              Da GitHub Ordner nicht einzeln privat schalten kann, verbindet jeder Nutzer sein eigenes <strong>privates</strong> Vokabel-Repository (z. B. <code>meine-vokabeln</code>).
              Den Ordner <code>private/vocab.json</code> legt VocabScan beim ersten Sync <strong>vollautomatisch</strong> für dich an – du musst im Repo keinen Ordner erstellen.
            </div>
          </div>

          <div class="row">
            <a
              class="btn btn-secondary btn-sm"
              href="https://github.com/new?name=meine-vokabeln&description=Privater+VocabScan+Vokabelspeicher"
              target="_blank"
              rel="noopener noreferrer"
            >
              ${icon('plus', 15)} Privates Vokabel-Repo auf GitHub anlegen (vorausgefüllt)
            </a>
            <a
              class="btn btn-secondary btn-sm"
              href="https://github.com/settings/personal-access-tokens/new"
              target="_blank"
              rel="noopener noreferrer"
            >
              ${icon('lock', 15)} Fine-Grained Token direkt erstellen
            </a>
          </div>

          <form id="github-settings-form" class="stack-md">
            <div class="grid-2">
              <div class="field">
                <label for="gh-owner">Dein GitHub-Benutzername</label>
                <input id="gh-owner" class="input" value="${escapeHtml(cur.githubOwner)}" placeholder="z. B. maxmustermann" />
              </div>
              <div class="field">
                <label for="gh-repo">Name deines privaten Repositories</label>
                <input id="gh-repo" class="input" value="${escapeHtml(cur.githubRepo)}" placeholder="z. B. meine-vokabeln" />
              </div>
            </div>

            <div class="grid-2">
              <div class="field">
                <label for="gh-path">Privater Ordner / Dateipfad im Repo</label>
                <input id="gh-path" class="input" value="${escapeHtml(cur.githubFilePath)}" placeholder="private/vocab.json" />
              </div>
              <div class="field">
                <label for="gh-branch">Branch</label>
                <input id="gh-branch" class="input" value="${escapeHtml(cur.githubBranch || 'main')}" placeholder="main" />
              </div>
            </div>

            <div class="field">
              <label for="gh-token">GitHub Fine-Grained Personal Access Token (nur für dieses private Repo)</label>
              <input id="gh-token" class="input" type="password" value="${escapeHtml(cur.githubToken)}" placeholder="github_pat_..." autocomplete="off" />
              <p class="help-text">Der Token wird niemals hochgeladen, sondern nur lokal im Browser gespeichert.</p>
            </div>

            <label class="row" style="cursor:pointer;">
              <input id="gh-require-private" type="checkbox" ${cur.requirePrivateRepo !== false ? 'checked' : ''} />
              <span style="font-size:0.9rem;font-weight:600;">Sicherheitsprüfung: Nur private GitHub-Repositories erlauben (empfohlen)</span>
            </label>

            <div class="row">
              <button type="submit" class="btn btn-primary">${icon('check', 16)} Speichern & Privat-Sync testen</button>
            </div>
          </form>

          <details style="margin-top:4px;">
            <summary style="cursor:pointer;font-weight:700;font-size:0.9rem;color:var(--primary);">
              2-Minuten-Anleitung: Eigenes privates Vokabel-Repository auf GitHub einrichten
            </summary>
            <ol style="margin:10px 0 0;padding-left:20px;line-height:1.7;font-size:0.88rem;color:var(--text-muted);">
              <li>Öffne <strong>github.com/new</strong>, nenne das Repository z. B. <code>meine-vokabeln</code>, stelle es auf <strong>Private</strong> (wichtig!), aktiviere „Add a README file“ und klicke auf <em>Create repository</em>.</li>
              <li><strong>Wichtig:</strong> Gehe nach dem Erstellen zunächst wieder zurück auf die <strong>Übersicht aller deiner Repositories</strong> (oder dein Profil) und öffne dort oben rechts über dein Profilbild die allgemeinen Account-<strong>Settings</strong> (nicht die Repo-Einstellungen).</li>
              <li>Öffne links ganz unten: <strong>Developer settings → Personal access tokens → Fine-grained tokens → Generate new token</strong>.</li>
              <li>Passe <strong>Expiration (Ablaufdatum)</strong> an: Wähle möglichst <strong>No expiration (unbegrenzt)</strong> bzw. – falls dein Konto ein Limit vorgibt – den längstmöglichen Zeitraum (z. B. <em>Custom / 1 Jahr</em>).</li>
              <li>Wähle unter <em>Repository access</em>: <strong>Only select repositories</strong> → wähle genau dein privates Repo <code>meine-vokabeln</code> aus.</li>
              <li>Vergib unter <em>Repository permissions</em>: <strong>Contents → Read and write</strong> (sonst nichts nötig).</li>
              <li>Token generieren, kopieren, oben einfügen und auf <strong>Speichern & Privat-Sync testen</strong> klicken — fertig!</li>
            </ol>
          </details>
        </section>

        <!-- 2. Gemini Vision API -->
        <section class="card stack-md">
          <h2 class="card-title" style="margin:0;">${icon('sparkles', 18)} Gemini Vision API (2-Foto-Kamera-Scan)</h2>
          <form id="gemini-settings-form" class="stack-md">
            <div class="grid-2">
              <div class="field">
                <label for="gemini-key">Google Gemini API-Key</label>
                <input id="gemini-key" class="input" type="password" value="${escapeHtml(cur.geminiApiKey)}" placeholder="AIza..." autocomplete="off" />
                <p class="help-text">Kostenlosen Key erstellen unter <strong>aistudio.google.com/apikey</strong>. Bleibt nur lokal im Browser.</p>
              </div>
              <div class="field">
                <label for="gemini-model">Gemini Modell</label>
                <select id="gemini-model" class="select">
                  <option value="gemini-2.5-flash" ${cur.geminiModel === 'gemini-2.5-flash' ? 'selected' : ''}>gemini-2.5-flash (Empfohlen — sehr genau für Handschrift)</option>
                  <option value="gemini-2.5-flash-lite" ${cur.geminiModel === 'gemini-2.5-flash-lite' ? 'selected' : ''}>gemini-2.5-flash-lite (Schnell & sparsam)</option>
                  <option value="gemini-2.0-flash" ${cur.geminiModel === 'gemini-2.0-flash' ? 'selected' : ''}>gemini-2.0-flash (Fallback)</option>
                </select>
              </div>
            </div>
            <div>
              <button type="submit" class="btn btn-primary">${icon('check', 16)} Gemini-Einstellungen speichern</button>
            </div>
          </form>
        </section>

        <!-- 3. Device Transfer (QR / Setup Code) -->
        <section class="card stack-md">
          <h2 class="card-title" style="margin:0;">${icon('qr', 18)} Auf eigenes Smartphone / Zweitgerät übertragen</h2>
          <p class="help-text">
            Damit du Token und API-Key auf deinem Handy nicht abtippen musst, kannst du deine Einstellungen als persönlichen QR-Code anzeigen oder einen Setup-Code kopieren.
            <strong>Wichtig:</strong> Niemals mit fremden Personen teilen (enthält deine privaten Keys).
          </p>

          <div class="row">
            <button class="btn btn-primary" data-action="scan-setup-qr">
              ${icon('camera', 16)} QR-Code vom PC scannen
            </button>
            <button class="btn btn-secondary" data-action="toggle-qr">
              ${icon('qr', 16)} ${showTransferQr ? 'QR-Code ausblenden' : 'Persönlichen Setup-QR-Code anzeigen'}
            </button>
            <button class="btn btn-secondary" data-action="copy-setup-code">
              ${icon('copy', 16)} Setup-Code kopieren
            </button>
          </div>

          ${
            showTransferQr
              ? `
                <div class="stack-sm" style="align-items:flex-start;">
                  ${
                    qrSvg
                      ? `<div class="qr-box">${qrSvg}</div><p class="help-text">Mit der Handykamera scannen, um die App direkt mit deinen Einstellungen zu öffnen.</p>`
                      : `<div class="alert alert-warn">Setup-Link ist zu lang für einen QR-Code — nutze stattdessen „Setup-Code kopieren“.</div>`
                  }
                </div>
              `
              : ''
          }

          <div class="divider"></div>

          <form id="import-setup-form" class="row" style="align-items:flex-end;">
            <div class="field" style="flex:1;min-width:220px;">
              <label for="setup-code-input">Setup-Code von einem anderen eigenen Gerät einfügen</label>
              <input id="setup-code-input" class="input" placeholder="Setup-Code hier einfügen…" autocomplete="off" />
            </div>
            <button type="submit" class="btn btn-secondary">Übernehmen</button>
          </form>
        </section>

        <!-- 4. Audio, Tones & Appearance -->
        <section class="card stack-md">
          <h2 class="card-title" style="margin:0;">${icon('volume', 18)} Signaltöne, Sprachausgabe & Design</h2>

          <label class="row" style="cursor:pointer;">
            <input id="opt-sound" type="checkbox" ${cur.soundEnabled !== false ? 'checked' : ''} />
            <span style="font-weight:600;font-size:0.92rem;">Signaltöne beim Einscannen & Speichern aktivieren</span>
          </label>

          <div class="row">
            <button class="btn btn-secondary btn-sm" data-action="test-scan-tone">Scan-Signalton testen</button>
            <button class="btn btn-secondary btn-sm" data-action="test-save-tone">Speicher-Signalton testen</button>
          </div>

          <div class="divider"></div>

          <div class="grid-2">
            <div class="field">
              <label for="opt-accent">Englische Sprachausgabe (Akzent)</label>
              <select id="opt-accent" class="select">
                <option value="en-US" ${cur.speechAccent === 'en-US' ? 'selected' : ''}>Amerikanisches Englisch (en-US)</option>
                <option value="en-GB" ${cur.speechAccent === 'en-GB' ? 'selected' : ''}>Britisches Englisch (en-GB)</option>
              </select>
            </div>
            <div class="field">
              <label for="opt-theme">Farbschema</label>
              <select id="opt-theme" class="select">
                <option value="system" ${cur.theme === 'system' ? 'selected' : ''}>System (Automatisch)</option>
                <option value="light" ${cur.theme === 'light' ? 'selected' : ''}>Hell</option>
                <option value="dark" ${cur.theme === 'dark' ? 'selected' : ''}>Dunkel</option>
              </select>
            </div>
          </div>

          <div class="row-between">
            <label class="row" style="cursor:pointer;">
              <input id="opt-autospeak" type="checkbox" ${cur.autoSpeak ? 'checked' : ''} />
              <span style="font-size:0.9rem;">Englische Vokabeln beim Aufdecken automatisch vorlesen</span>
            </label>
            <button class="btn btn-secondary btn-sm" data-action="test-speech">${icon('volume', 15)} Aussprache testen</button>
          </div>

          ${
            hasDemoItems
              ? `
                <div class="divider"></div>
                <div class="row-between">
                  <span class="help-text">Du kannst die 5 mitgelieferten Demo-Vokabeln jederzeit entfernen.</span>
                  <button class="btn btn-danger btn-sm" data-action="clear-demo">${icon('trash', 14)} Demo-Vokabeln entfernen</button>
                </div>
              `
              : ''
          }

          <div class="divider"></div>
          <div class="row-between">
            <span class="help-text">Installierte App-Version: <strong>VocabScan v${APP_VERSION}</strong> (automatische Update-Prüfung aktiv)</span>
            <button class="btn btn-secondary btn-sm" data-action="check-update">${icon('refresh', 14)} Nach Updates suchen</button>
          </div>
        </section>
      </div>
    `;

    // Wire events
    const applySetupCode = async (raw) => {
      if (!raw) return;
      try {
        const cleanCode = raw.includes('#setup=') ? raw.split('#setup=')[1] : raw;
        const decoded = decodeSetupPayload(cleanCode);
        updateSettings(decoded);
        playSaveSuccessSound(state.settings.soundEnabled !== false);
        showToast('Einstellungen vom Setup-Code übernommen!');
        if (isGitHubConfigured(state.settings)) {
          await triggerSync(true);
        }
        render();
      } catch {
        showToast('Ungültiger Setup-Code.');
      }
    };

    container.querySelector('[data-action="open-signout"]')?.addEventListener('click', openSignOutModal);

    container.querySelectorAll('[data-action="scan-setup-qr"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openQrScannerModal({
          openModal,
          closeModal,
          showToast,
          soundEnabled: state.settings.soundEnabled !== false,
          onDetected: async (rawQrText) => {
            await applySetupCode(rawQrText);
          },
        });
      });
    });

    container.querySelector('#quick-login-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const raw = container.querySelector('#quick-setup-input')?.value?.trim() || '';
      await applySetupCode(raw);
    });

    container.querySelector('#github-settings-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      updateSettings({
        githubOwner: container.querySelector('#gh-owner').value.trim(),
        githubRepo: container.querySelector('#gh-repo').value.trim(),
        githubFilePath: container.querySelector('#gh-path').value.trim() || 'private/vocab.json',
        githubBranch: container.querySelector('#gh-branch').value.trim() || 'main',
        githubToken: container.querySelector('#gh-token').value.trim(),
        requirePrivateRepo: container.querySelector('#gh-require-private').checked,
      });
      await triggerSync(true);
      render();
    });

    container.querySelector('#gemini-settings-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      updateSettings({
        geminiApiKey: container.querySelector('#gemini-key').value.trim(),
        geminiModel: container.querySelector('#gemini-model').value,
      });
      playSaveSuccessSound(state.settings.soundEnabled !== false);
      showToast('Gemini-Einstellungen lokal gespeichert.');
      render();
    });

    container.querySelector('[data-action="toggle-qr"]')?.addEventListener('click', () => {
      showTransferQr = !showTransferQr;
      render();
    });

    container.querySelector('[data-action="copy-setup-code"]')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(setupCode);
        showToast('Persönlicher Setup-Code kopiert.');
      } catch {
        showToast('Konnte nicht in die Zwischenablage kopieren.');
      }
    });

    container.querySelector('#import-setup-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const raw = container.querySelector('#setup-code-input').value.trim();
      await applySetupCode(raw);
    });

    container.querySelector('#opt-sound')?.addEventListener('change', (e) => {
      updateSettings({ soundEnabled: e.target.checked });
    });
    container.querySelector('[data-action="test-scan-tone"]')?.addEventListener('click', () => {
      playScanSuccessSound(true);
    });
    container.querySelector('[data-action="test-save-tone"]')?.addEventListener('click', () => {
      playSaveSuccessSound(true);
    });

    container.querySelector('#opt-accent')?.addEventListener('change', (e) => {
      updateSettings({ speechAccent: e.target.value });
    });
    container.querySelector('#opt-autospeak')?.addEventListener('change', (e) => {
      updateSettings({ autoSpeak: e.target.checked });
    });
    container.querySelector('#opt-theme')?.addEventListener('change', (e) => {
      updateSettings({ theme: e.target.value });
    });
    container.querySelector('[data-action="test-speech"]')?.addEventListener('click', () => {
      speakEnglish('Practice makes progress. Ready to learn!', state.settings.speechAccent || 'en-US');
    });

    container.querySelector('[data-action="clear-demo"]')?.addEventListener('click', async () => {
      await removeDemoVocab();
      showToast('Demo-Vokabeln entfernt.');
      render();
    });

    container.querySelector('[data-action="check-update"]')?.addEventListener('click', () => {
      checkForAppUpdate(true);
    });
  }

  render();
}
