import { STATUS_META, STATUS_ORDER, todayISO } from '../config.js';
import { icon } from '../icons.js';
import { playSaveSuccessSound } from '../sound.js';
import { isSpeechSupported, speakEnglish } from '../speech.js';
import {
  findMatchingVocab,
  getMasteryStatus,
  normalizeVocabKey,
  statusToDefaultBox,
} from '../srs.js';
import { makeId, sanitizeVocabItem } from '../storage.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesText(text, query, mode) {
  const src = String(text ?? '');
  if (!src) return false;
  if (mode === 'whole') {
    const pattern = new RegExp(
      `(^|[^\\p{L}\\p{N}])${escapeRegExp(query)}(?=$|[^\\p{L}\\p{N}])`,
      'iu'
    );
    return pattern.test(src);
  }
  return src.toLowerCase().includes(query.toLowerCase());
}

export function renderLibrary(container, ctx, params = {}) {
  const { state, addVocabBatch, updateVocabItem, deleteVocabItem, restoreVocabItem, showToast, openModal, closeModal } = ctx;

  let searchQuery = '';
  let searchMode = 'partial'; // 'partial' | 'whole'
  let statusFilter = params.status || 'all';
  let tagFilter = 'all';

  const soundOn = () => state.settings.soundEnabled !== false;
  const accent = () => state.settings.speechAccent || 'en-US';

  function getActiveVocab() {
    return state.vocab.filter((v) => !v.deleted);
  }

  function openEditModal(existingItem = null) {
    const isNew = !existingItem;
    const draft = existingItem
      ? {
          ...existingItem,
          examples: (existingItem.examples || []).map((ex) => ({ ...ex })),
          tags: [...(existingItem.tags || [])],
        }
      : {
          id: makeId('v'),
          en: '',
          de: '',
          examples: [],
          tags: [],
          box: 0,
          nextReview: todayISO(),
          correctCount: 0,
          wrongCount: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          deleted: false,
        };

    let selectedStatus = getMasteryStatus(draft);

    function renderModal() {
      openModal(`
        <div class="modal-header">
          <h3>${isNew ? 'Neue Vokabel anlegen' : 'Vokabel bearbeiten'}</h3>
          <button class="icon-btn" data-close-modal aria-label="Schließen">${icon('x', 18)}</button>
        </div>

        <form id="vocab-edit-form" class="stack-md">
          <div class="grid-2">
            <div class="field">
              <label for="edit-en">Englisch *</label>
              <input id="edit-en" class="input" required value="${escapeHtml(draft.en)}" placeholder="z. B. resilient" />
              <div id="edit-en-dup-warn" style="display:none;"></div>
            </div>
            <div class="field">
              <label for="edit-de">Deutsch *</label>
              <input id="edit-de" class="input" required value="${escapeHtml(draft.de)}" placeholder="z. B. widerstandsfähig" />
            </div>
          </div>

          <div class="grid-2">
            <div class="field">
              <label for="edit-tags">Lektion / Tags (kommagetrennt)</label>
              <input id="edit-tags" class="input" value="${escapeHtml(draft.tags.join(', '))}" placeholder="z. B. Unit 3, Alltag" />
            </div>
            <div class="field">
              <label for="edit-status">Lernstatus</label>
              <select id="edit-status" class="select">
                ${STATUS_ORDER.map(
                  (st) =>
                    `<option value="${st}" ${selectedStatus === st ? 'selected' : ''}>${STATUS_META[st].label} — ${STATUS_META[st].description}</option>`
                ).join('')}
              </select>
            </div>
          </div>

          <div class="stack-sm">
            <div class="row-between">
              <label style="font-size:0.82rem;font-weight:600;color:var(--text-muted);">Zusatz-Beispielsätze (optional)</label>
              <button type="button" class="btn btn-secondary btn-sm" id="modal-add-ex">${icon('plus', 14)} Satz hinzufügen</button>
            </div>

            <div id="modal-ex-list" class="stack-sm">
              ${draft.examples
                .map(
                  (ex, idx) => `
                    <div class="example-row" data-m-ex="${idx}" data-ex-id="${escapeHtml(ex.id)}">
                      <input class="input" data-m-field="en" value="${escapeHtml(ex.en)}" placeholder="Englischer Beispielsatz" />
                      <input class="input" data-m-field="de" value="${escapeHtml(ex.de)}" placeholder="Deutsche Übersetzung (optional)" />
                      <button type="button" class="icon-btn" data-m-del-ex="${idx}" title="Satz entfernen">${icon('x', 15)}</button>
                    </div>
                  `
                )
                .join('')}
            </div>
          </div>

          <div class="row-between" style="margin-top:6px;">
            <button type="button" class="btn btn-ghost" data-close-modal>Abbrechen</button>
            <button type="submit" class="btn btn-primary">${icon('check', 16)} ${isNew ? 'Vokabel speichern' : 'Änderungen speichern'}</button>
          </div>
        </form>
      `);

      const modalRoot = document.getElementById('modal-root');

      const syncDraftFromDom = () => {
        draft.en = modalRoot.querySelector('#edit-en')?.value?.trim() || '';
        draft.de = modalRoot.querySelector('#edit-de')?.value?.trim() || '';
        draft.tags = (modalRoot.querySelector('#edit-tags')?.value || '')
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean);
        selectedStatus = modalRoot.querySelector('#edit-status')?.value || selectedStatus;

        const rows = modalRoot.querySelectorAll('[data-m-ex]');
        draft.examples = Array.from(rows).map((row) => ({
          id: row.dataset.exId || makeId('ex'),
          en: row.querySelector('[data-m-field="en"]')?.value?.trim() || '',
          de: row.querySelector('[data-m-field="de"]')?.value?.trim() || '',
        }));
      };

      modalRoot.querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', closeModal));

      const findConflict = (enValue) => {
        const match = findMatchingVocab(state.vocab, enValue);
        if (!match) return null;
        if (!isNew && match.id === existingItem.id) return null;
        return match;
      };

      const updateDupWarning = () => {
        const enInput = modalRoot.querySelector('#edit-en');
        const warnEl = modalRoot.querySelector('#edit-en-dup-warn');
        if (!enInput || !warnEl) return;
        const conflict = findConflict(enInput.value);
        if (conflict) {
          warnEl.style.display = 'block';
          warnEl.innerHTML = `
            <span class="status-chip status-unsure" style="margin-top:4px;">
              Duplikat: „${escapeHtml(conflict.en)}“ (${escapeHtml(conflict.de)}) existiert bereits
            </span>
          `;
        } else {
          warnEl.style.display = 'none';
          warnEl.innerHTML = '';
        }
      };

      modalRoot.querySelector('#edit-en')?.addEventListener('input', updateDupWarning);
      updateDupWarning();

      modalRoot.querySelector('#modal-add-ex')?.addEventListener('click', () => {
        syncDraftFromDom();
        draft.examples.push({ id: makeId('ex'), en: '', de: '' });
        renderModal();
      });

      modalRoot.querySelectorAll('[data-m-del-ex]').forEach((b) => {
        b.addEventListener('click', () => {
          syncDraftFromDom();
          draft.examples.splice(Number(b.dataset.mDelEx), 1);
          renderModal();
        });
      });

      modalRoot.querySelector('#vocab-edit-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        syncDraftFromDom();

        if (!draft.en || !draft.de) {
          showToast('Bitte Englisch und Deutsch ausfüllen.');
          return;
        }

        // Prevent duplicate English words
        const conflict = findConflict(draft.en);
        if (conflict) {
          showToast(`Vokabel „${conflict.en}“ existiert bereits (Duplikate nach englischem Wort nicht erlaubt).`, {
            actionLabel: 'Vorhandene öffnen',
            onAction: () => openEditModal(conflict),
          });
          updateDupWarning();
          return;
        }

        const cleanExamples = draft.examples.filter((ex) => ex.en || ex.de);
        const oldStatus = existingItem ? getMasteryStatus(existingItem) : null;
        const nextBox =
          oldStatus !== selectedStatus ? statusToDefaultBox(selectedStatus) : draft.box;

        const finalItem = sanitizeVocabItem({
          ...draft,
          examples: cleanExamples,
          box: nextBox,
          nextReview: nextBox <= 1 ? todayISO() : draft.nextReview,
          updatedAt: new Date().toISOString(),
        });

        closeModal();
        if (isNew) {
          await addVocabBatch([finalItem]);
          playSaveSuccessSound(soundOn());
          showToast('Neue Vokabel gespeichert!');
        } else {
          await updateVocabItem(finalItem);
          playSaveSuccessSound(soundOn());
          showToast('Vokabel aktualisiert!');
        }
        render();
      });
    }

    renderModal();
  }

  function confirmDelete(item) {
    openModal(`
      <div class="modal-header">
        <h3>Vokabel löschen?</h3>
        <button class="icon-btn" data-close-modal aria-label="Schließen">${icon('x', 18)}</button>
      </div>
      <p style="margin:0 0 18px;line-height:1.5;">
        Möchtest du <strong>${escapeHtml(item.en)}</strong> (${escapeHtml(item.de)}) wirklich entfernen?
        Du kannst das Löschen danach direkt über „Rückgängig“ widerrufen.
      </p>
      <div class="row-between">
        <button class="btn btn-ghost" data-close-modal>Abbrechen</button>
        <button class="btn btn-danger" id="confirm-delete-btn">${icon('trash', 16)} Endgültig löschen</button>
      </div>
    `);

    const modalRoot = document.getElementById('modal-root');
    modalRoot.querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', closeModal));
    modalRoot.querySelector('#confirm-delete-btn')?.addEventListener('click', async () => {
      closeModal();
      await deleteVocabItem(item.id);
      showToast(`„${item.en}“ gelöscht.`, {
        actionLabel: 'Rückgängig',
        onAction: async () => {
          await restoreVocabItem(item.id);
          render();
        },
      });
      render();
    });
  }

  function exportJsonBackup() {
    const active = getActiveVocab();
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      vocab: active,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vocabscan-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Backup mit ${active.length} Vokabeln heruntergeladen.`);
  }

  async function importJsonBackup(file) {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const rawList = Array.isArray(parsed) ? parsed : Array.isArray(parsed.vocab) ? parsed.vocab : [];
      const sanitized = rawList.map(sanitizeVocabItem).filter((v) => v.en && v.de && !v.deleted);
      if (sanitized.length === 0) {
        showToast('Keine gültigen Vokabeln in der Datei gefunden.');
        return;
      }
      // Deduplicate imported items by normalized English word against existing vocab & within file
      const existingKeys = new Set(getActiveVocab().map((v) => normalizeVocabKey(v.en)));
      const uniqueNew = [];
      let skippedDupes = 0;
      for (const item of sanitized) {
        const key = normalizeVocabKey(item.en);
        if (!key || existingKeys.has(key)) {
          skippedDupes += 1;
          continue;
        }
        existingKeys.add(key);
        uniqueNew.push(item);
      }
      if (uniqueNew.length > 0) {
        await addVocabBatch(uniqueNew, { mergeById: true });
        playSaveSuccessSound(soundOn());
      }
      showToast(
        skippedDupes > 0
          ? `${uniqueNew.length} Vokabeln importiert (${skippedDupes} Duplikate übersprungen).`
          : `${uniqueNew.length} Vokabeln importiert!`
      );
      render();
    } catch {
      showToast('JSON-Datei konnte nicht gelesen werden.');
    }
  }

  function render() {
    const active = getActiveVocab();
    const allTags = Array.from(new Set(active.flatMap((v) => v.tags || []))).sort();
    const q = searchQuery.trim();

    const filtered = active.filter((item) => {
      if (statusFilter !== 'all' && getMasteryStatus(item) !== statusFilter) return false;
      if (tagFilter !== 'all' && !(item.tags || []).includes(tagFilter)) return false;
      if (!q) return true;
      const inExamples = (item.examples || []).some(
        (ex) => matchesText(ex.en, q, searchMode) || matchesText(ex.de, q, searchMode)
      );
      const inTags = (item.tags || []).some((t) => matchesText(t, q, searchMode));
      return (
        matchesText(item.en, q, searchMode) ||
        matchesText(item.de, q, searchMode) ||
        inExamples ||
        inTags
      );
    });

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Meine Vokabeln (${active.length})</h1>
          <p class="page-subtitle">Gespeicherte Vokabeln durchsuchen, bearbeiten, Beispielsätze pflegen oder löschen.</p>
        </div>
        <div class="row">
          <button class="btn btn-primary" data-action="add-new">${icon('plus', 16)} Neue Vokabel</button>
          <button class="btn btn-secondary" data-action="export">${icon('download', 16)} Backup</button>
          <label class="btn btn-secondary" style="cursor:pointer;">
            ${icon('upload', 16)} Import
            <input type="file" id="import-json-input" accept="application/json,.json" style="display:none;" />
          </label>
        </div>
      </div>

      <div class="toolbar">
        <div style="position:relative;flex:1;min-width:220px;">
          <input id="lib-search" class="input" placeholder="${searchMode === 'whole' ? 'Ganzwort-Suche (z. B. run)…' : 'Teilwort-Suche (Englisch, Deutsch, Satz, Tag)…'}" value="${escapeHtml(searchQuery)}" />
        </div>
        <select id="lib-search-mode" class="select" style="width:auto;min-width:170px;" aria-label="Suchmodus">
          <option value="partial" ${searchMode === 'partial' ? 'selected' : ''}>Teilwort-Suche</option>
          <option value="whole" ${searchMode === 'whole' ? 'selected' : ''}>Ganzwort-Suche</option>
        </select>
        ${
          allTags.length > 0
            ? `
              <select id="lib-tag-filter" class="select" style="width:auto;min-width:170px;">
                <option value="all" ${tagFilter === 'all' ? 'selected' : ''}>Alle Lektionen</option>
                ${allTags
                  .map((t) => `<option value="${escapeHtml(t)}" ${tagFilter === t ? 'selected' : ''}>${escapeHtml(t)}</option>`)
                  .join('')}
              </select>
            `
            : ''
        }
      </div>

      <div class="filter-pills">
        <button class="pill-btn ${statusFilter === 'all' ? 'active' : ''}" data-status-pill="all">Alle (${active.length})</button>
        ${STATUS_ORDER.map((st) => {
          const count = active.filter((v) => getMasteryStatus(v) === st).length;
          return `<button class="pill-btn ${statusFilter === st ? 'active' : ''}" data-status-pill="${st}">${STATUS_META[st].label} (${count})</button>`;
        }).join('')}
      </div>

      ${
        filtered.length === 0
          ? `
            <div class="card empty-state">
              <p><strong>Keine Vokabeln gefunden.</strong></p>
              <p class="help-text">Passe die Filter an, lege manuell eine Vokabel an oder starte einen 2-Foto-Scan.</p>
            </div>
          `
          : `
            <div class="vocab-list">
              ${filtered
                .map((item) => {
                  const st = getMasteryStatus(item);
                  return `
                    <article class="vocab-row">
                      <div class="vocab-row-main">
                        <div class="vocab-pair">
                          <span class="vocab-en">${escapeHtml(item.en)}</span>
                          <span class="vocab-de">— ${escapeHtml(item.de)}</span>
                        </div>

                        ${
                          item.examples && item.examples.length > 0
                            ? `
                              <div style="margin-top:8px;" class="stack-sm">
                                ${item.examples
                                  .map(
                                    (ex) => `
                                      <div class="help-text" style="border-left:3px solid var(--border);padding-left:10px;">
                                        ${ex.en ? `<div>${escapeHtml(ex.en)}</div>` : ''}
                                        ${ex.de ? `<div style="opacity:0.85;">${escapeHtml(ex.de)}</div>` : ''}
                                      </div>
                                    `
                                  )
                                  .join('')}
                              </div>
                            `
                            : ''
                        }

                        <div class="vocab-meta">
                          <span class="status-chip status-${st}">${STATUS_META[st].label}</span>
                          ${(item.tags || []).map((t) => `<span class="tag-chip">${escapeHtml(t)}</span>`).join('')}
                          <span class="help-text">Richtig: ${item.correctCount} · Falsch: ${item.wrongCount}</span>
                        </div>
                      </div>

                      <div class="vocab-actions">
                        ${
                          isSpeechSupported()
                            ? `<button class="icon-btn" data-speak="${escapeHtml(item.en)}" title="Englisch vorlesen">${icon('volume', 16)}</button>`
                            : ''
                        }
                        <button class="icon-btn" data-edit-id="${escapeHtml(item.id)}" title="Vokabel bearbeiten">${icon('edit', 16)}</button>
                        <button class="icon-btn" data-del-id="${escapeHtml(item.id)}" title="Vokabel löschen">${icon('trash', 16)}</button>
                      </div>
                    </article>
                  `;
                })
                .join('')}
            </div>
          `
      }
    `;

    container.querySelector('[data-action="add-new"]')?.addEventListener('click', () => openEditModal(null));
    container.querySelector('[data-action="export"]')?.addEventListener('click', exportJsonBackup);
    container.querySelector('#import-json-input')?.addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (f) importJsonBackup(f);
    });

    const searchInput = container.querySelector('#lib-search');
    searchInput?.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const restored = container.querySelector('#lib-search');
      if (restored) {
        restored.focus();
        restored.setSelectionRange(pos, pos);
      }
    });

    container.querySelector('#lib-search-mode')?.addEventListener('change', (e) => {
      searchMode = e.target.value;
      render();
    });

    container.querySelector('#lib-tag-filter')?.addEventListener('change', (e) => {
      tagFilter = e.target.value;
      render();
    });

    container.querySelectorAll('[data-status-pill]').forEach((btn) => {
      btn.addEventListener('click', () => {
        statusFilter = btn.dataset.statusPill;
        render();
      });
    });

    container.querySelectorAll('[data-speak]').forEach((btn) => {
      btn.addEventListener('click', () => speakEnglish(btn.dataset.speak, accent()));
    });

    container.querySelectorAll('[data-edit-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = active.find((v) => v.id === btn.dataset.editId);
        if (target) openEditModal(target);
      });
    });

    container.querySelectorAll('[data-del-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = active.find((v) => v.id === btn.dataset.delId);
        if (target) confirmDelete(target);
      });
    });
  }

  render();
}
