import { STATUS_META, STATUS_ORDER } from '../config.js';
import { icon } from '../icons.js';
import { playCorrectSound, playWrongSound } from '../sound.js';
import { isSpeechSupported, speakEnglish } from '../speech.js';
import { applyReviewResult, checkTypedAnswer, getMasteryStatus, isDueToday } from '../srs.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function renderPractice(container, ctx, params = {}) {
  const { state, updateVocabItem, markPracticeActivity, navigate } = ctx;
  const activeVocab = state.vocab.filter((v) => !v.deleted);
  const allTags = Array.from(new Set(activeVocab.flatMap((v) => v.tags || []))).sort();

  let mode = 'typing'; // 'typing' (default) | 'flashcard'
  let direction = 'de_to_en'; // 'en_to_de' | 'de_to_en' | 'mixed'
  let filter = params.filter || 'due'; // 'due' | 'all' | 'unlearned' | 'unsure' | 'good' | 'very_good'
  let tagFilter = 'all';

  let stage = 'setup'; // 'setup' | 'active' | 'summary'
  let queue = [];
  let index = 0;
  let cardDir = 'de_to_en';
  let flipped = false;
  let showHint = false;
  let typedValue = '';
  let typedCheck = null; // null | { result, expected }
  let sessionStats = { total: 0, good: 0, unsure: 0, wrong: 0 };

  const soundOn = () => state.settings.soundEnabled !== false;
  const accent = () => state.settings.speechAccent || 'en-US';

  function getFilteredPool() {
    return activeVocab.filter((item) => {
      if (tagFilter !== 'all' && !(item.tags || []).includes(tagFilter)) return false;
      if (filter === 'all') return true;
      if (filter === 'due') return isDueToday(item);
      return getMasteryStatus(item) === filter;
    });
  }

  function pickCardDirection() {
    if (direction === 'mixed') return Math.random() < 0.5 ? 'en_to_de' : 'de_to_en';
    return direction;
  }

  function startSession() {
    const pool = getFilteredPool();
    if (pool.length === 0) return;

    queue = shuffle(pool);
    index = 0;
    sessionStats = { total: queue.length, good: 0, unsure: 0, wrong: 0 };
    stage = 'active';
    prepareCard();
    render();
  }

  function prepareCard() {
    flipped = false;
    showHint = false;
    typedValue = '';
    typedCheck = null;
    cardDir = pickCardDirection();

    const current = queue[index];
    if (current && state.settings.autoSpeak && cardDir === 'en_to_de') {
      speakEnglish(current.en, accent());
    }
  }

  async function recordAndNext(rating) {
    const current = queue[index];
    if (!current) return;

    if (rating === 'good') {
      sessionStats.good += 1;
      playCorrectSound(soundOn());
    } else if (rating === 'unsure') {
      sessionStats.unsure += 1;
    } else {
      sessionStats.wrong += 1;
      playWrongSound(soundOn());
    }

    const updated = applyReviewResult(current, rating);
    await updateVocabItem(updated);
    markPracticeActivity();

    index += 1;
    if (index >= queue.length) {
      stage = 'summary';
    } else {
      prepareCard();
    }
    render();
  }

  async function submitTypedAnswer() {
    const current = queue[index];
    if (!current || typedCheck) return;
    const expected = cardDir === 'de_to_en' ? current.en : current.de;
    const check = checkTypedAnswer(typedValue, expected);
    const rating = check.result === 'exact' ? 'good' : 'wrong';
    typedCheck = { ...check, expected, rating };

    if (rating === 'good') {
      sessionStats.good += 1;
      playCorrectSound(soundOn());
    } else {
      sessionStats.wrong += 1;
      playWrongSound(soundOn());
    }

    // Persist immediately so misspelled words are always stored as "Falsch"
    const updated = applyReviewResult(current, rating);
    queue[index] = updated;
    await updateVocabItem(updated);
    markPracticeActivity();

    if (state.settings.autoSpeak) {
      speakEnglish(current.en, accent());
    }
    render();
  }

  function advanceAfterTypedCheck() {
    index += 1;
    if (index >= queue.length) {
      stage = 'summary';
    } else {
      prepareCard();
    }
    render();
  }

  function renderExamplesBlock(examples) {
    if (!examples || examples.length === 0) return '';
    return `
      <div class="example-box">
        <div class="help-text" style="font-weight:700;">Zusatz-Beispielsätze</div>
        ${examples
          .map(
            (ex) => `
              <div class="row-between" style="align-items:flex-start;">
                <div style="flex:1;">
                  ${ex.en ? `<div><strong>${escapeHtml(ex.en)}</strong></div>` : ''}
                  ${ex.de ? `<div class="help-text">${escapeHtml(ex.de)}</div>` : ''}
                </div>
                ${
                  ex.en && isSpeechSupported()
                    ? `<button class="icon-btn" data-speak-text="${escapeHtml(ex.en)}" title="Beispielsatz vorlesen">${icon('volume', 15)}</button>`
                    : ''
                }
              </div>
            `
          )
          .join('')}
      </div>
    `;
  }

  function render() {
    if (stage === 'setup') {
      const poolCount = getFilteredPool().length;

      container.innerHTML = `
        <div class="page-header">
          <div>
            <h1 class="page-title">Vokabel-Abfrage</h1>
            <p class="page-subtitle">Wähle Modus, Richtung und Vokabelauswahl — inkl. Sprachausgabe und Spaced Repetition.</p>
          </div>
        </div>

        <div class="card stack-lg" style="max-width:680px;">
          <div class="field">
            <label>1. Abfragemodus</label>
            <div class="grid-2">
              <button class="btn ${mode === 'typing' ? 'btn-primary' : 'btn-secondary'} btn-lg" data-set-mode="typing">
                Schreibmodus (Eintippen)
              </button>
              <button class="btn ${mode === 'flashcard' ? 'btn-primary' : 'btn-secondary'} btn-lg" data-set-mode="flashcard">
                Karteikarten (Umdrehen)
              </button>
            </div>
          </div>

          <div class="field">
            <label>2. Abfragerichtung</label>
            <div class="row">
              <button class="pill-btn ${direction === 'de_to_en' ? 'active' : ''}" data-set-dir="de_to_en">Deutsch → Englisch</button>
              <button class="pill-btn ${direction === 'en_to_de' ? 'active' : ''}" data-set-dir="en_to_de">Englisch → Deutsch</button>
              <button class="pill-btn ${direction === 'mixed' ? 'active' : ''}" data-set-dir="mixed">Gemischt</button>
            </div>
          </div>

          <div class="field">
            <label>3. Welche Vokabeln üben?</label>
            <div class="row">
              <button class="pill-btn ${filter === 'due' ? 'active' : ''}" data-set-filter="due">Heute fällig</button>
              <button class="pill-btn ${filter === 'all' ? 'active' : ''}" data-set-filter="all">Alle (${activeVocab.length})</button>
              ${STATUS_ORDER.map(
                (st) =>
                  `<button class="pill-btn ${filter === st ? 'active' : ''}" data-set-filter="${st}">${STATUS_META[st].label}</button>`
              ).join('')}
            </div>
          </div>

          ${
            allTags.length > 0
              ? `
                <div class="field">
                  <label for="practice-tag">Lektion / Tag filtern</label>
                  <select id="practice-tag" class="select">
                    <option value="all" ${tagFilter === 'all' ? 'selected' : ''}>Alle Lektionen</option>
                    ${allTags
                      .map((t) => `<option value="${escapeHtml(t)}" ${tagFilter === t ? 'selected' : ''}>${escapeHtml(t)}</option>`)
                      .join('')}
                  </select>
                </div>
              `
              : ''
          }

          <div class="divider"></div>

          <div class="row-between">
            <div>
              <strong>${poolCount} Vokabel${poolCount === 1 ? '' : 'n'} bereit</strong>
              <p class="help-text">${poolCount === 0 ? 'Keine passenden Vokabeln für diesen Filter vorhanden.' : 'Dein Fortschritt wird automatisch gespeichert.'}</p>
            </div>
            <button class="btn btn-primary btn-lg" data-action="start" ${poolCount === 0 ? 'disabled' : ''}>
              ${icon('play', 18)} Abfrage starten
            </button>
          </div>
        </div>
      `;

      container.querySelectorAll('[data-set-mode]').forEach((b) =>
        b.addEventListener('click', () => {
          mode = b.dataset.setMode;
          render();
        })
      );
      container.querySelectorAll('[data-set-dir]').forEach((b) =>
        b.addEventListener('click', () => {
          direction = b.dataset.setDir;
          render();
        })
      );
      container.querySelectorAll('[data-set-filter]').forEach((b) =>
        b.addEventListener('click', () => {
          filter = b.dataset.setFilter;
          render();
        })
      );
      container.querySelector('#practice-tag')?.addEventListener('change', (e) => {
        tagFilter = e.target.value;
        render();
      });
      container.querySelector('[data-action="start"]')?.addEventListener('click', startSession);
      return;
    }

    if (stage === 'summary') {
      const pct = sessionStats.total > 0 ? Math.round((sessionStats.good / sessionStats.total) * 100) : 0;
      container.innerHTML = `
        <div class="card stack-md" style="max-width:560px;margin:20px auto;text-align:center;">
          <h2>Session abgeschlossen!</h2>
          <p class="page-subtitle">Du hast ${sessionStats.total} Vokabel${sessionStats.total === 1 ? '' : 'n'} geübt (${pct} % sicher gewusst).</p>

          <div class="grid-4" style="grid-template-columns:repeat(3,1fr);">
            <div class="stat-card" style="align-items:center;">
              <span class="status-chip status-very_good">Gewusst</span>
              <div class="stat-value" style="color:var(--st-very-good);">${sessionStats.good}</div>
            </div>
            <div class="stat-card" style="align-items:center;">
              <span class="status-chip status-good">Unsicher</span>
              <div class="stat-value" style="color:var(--st-good);">${sessionStats.unsure}</div>
            </div>
            <div class="stat-card" style="align-items:center;">
              <span class="status-chip status-unsure">Falsch</span>
              <div class="stat-value" style="color:var(--st-unsure);">${sessionStats.wrong}</div>
            </div>
          </div>

          <div class="row" style="justify-content:center;margin-top:8px;">
            <button class="btn btn-primary" data-action="again">${icon('refresh', 16)} Neue Runde</button>
            <button class="btn btn-secondary" data-action="to-dashboard">Zur Statistik</button>
          </div>
        </div>
      `;

      container.querySelector('[data-action="again"]')?.addEventListener('click', () => {
        stage = 'setup';
        render();
      });
      container.querySelector('[data-action="to-dashboard"]')?.addEventListener('click', () => navigate('dashboard'));
      return;
    }

    // Active practice session
    const current = queue[index];
    const statusKey = getMasteryStatus(current);
    const promptLang = cardDir === 'en_to_de' ? 'Englisch' : 'Deutsch';
    const answerLang = cardDir === 'en_to_de' ? 'Deutsch' : 'Englisch';
    const promptText = cardDir === 'en_to_de' ? current.en : current.de;
    const answerText = cardDir === 'en_to_de' ? current.de : current.en;
    const progressPct = Math.round(((index) / queue.length) * 100);
    const hasExamples = current.examples && current.examples.length > 0;

    container.innerHTML = `
      <div class="row-between" style="max-width:620px;margin:0 auto 14px;">
        <button class="btn btn-ghost btn-sm" data-action="exit">← Beenden</button>
        <span class="help-text" style="font-weight:700;">Karte ${index + 1} von ${queue.length}</span>
        <span class="status-chip status-${statusKey}">${STATUS_META[statusKey].label}</span>
      </div>

      <div class="stat-bar-track" style="max-width:620px;margin:0 auto 22px;height:8px;">
        <div class="stat-bar-seg" style="width:${progressPct}%;background:var(--primary);"></div>
      </div>

      ${
        mode === 'flashcard'
          ? `
            <div class="flashcard-scene">
              <div class="flashcard ${flipped ? 'flipped' : ''}" id="flashcard-el">
                <div class="flashcard-face flashcard-front">
                  <div class="row-between" style="width:100%;">
                    <span class="tag-chip">${promptLang}</span>
                    ${
                      cardDir === 'en_to_de' && isSpeechSupported()
                        ? `<button class="icon-btn" data-speak-text="${escapeHtml(current.en)}" title="Englisch vorlesen">${icon('volume', 17)}</button>`
                        : '<span></span>'
                    }
                  </div>

                  <div>
                    <div class="flashcard-word">${escapeHtml(promptText)}</div>
                    ${
                      showHint && hasExamples
                        ? `<div class="help-text" style="margin-top:8px;">Tipp: „${escapeHtml(
                            cardDir === 'en_to_de' ? current.examples[0].en || current.examples[0].de : current.examples[0].de || current.examples[0].en
                          )}“</div>`
                        : ''
                    }
                  </div>

                  <div class="row" style="justify-content:center;">
                    ${
                      hasExamples && !showHint
                        ? `<button class="btn btn-ghost btn-sm" data-action="hint">Beispielsatz als Tipp</button>`
                        : ''
                    }
                    <span class="help-text">Klicken zum Umdrehen</span>
                  </div>
                </div>

                <div class="flashcard-face flashcard-back">
                  <div class="row-between" style="width:100%;">
                    <span class="tag-chip">${answerLang}</span>
                    ${
                      isSpeechSupported()
                        ? `<button class="btn btn-secondary btn-sm" data-speak-text="${escapeHtml(current.en)}">${icon('volume', 15)} Anhören</button>`
                        : ''
                    }
                  </div>

                  <div style="width:100%;">
                    <div class="help-text">${escapeHtml(promptText)}</div>
                    <div class="flashcard-word">${escapeHtml(answerText)}</div>
                    ${renderExamplesBlock(current.examples)}
                  </div>

                  <span class="help-text">Wie gut wusstest du diese Vokabel?</span>
                </div>
              </div>
            </div>

            ${
              flipped
                ? `
                  <div class="rating-grid">
                    <button class="rating-btn wrong" data-rate="wrong">
                      Falsch
                      <small>→ Unsicher (heute wieder)</small>
                    </button>
                    <button class="rating-btn unsure" data-rate="unsure">
                      Unsicher
                      <small>→ Morgen wieder</small>
                    </button>
                    <button class="rating-btn good" data-rate="good">
                      Gewusst
                      <small>→ Nächste Stufe</small>
                    </button>
                  </div>
                `
                : `
                  <div style="text-align:center;">
                    <button class="btn btn-primary btn-lg" data-action="flip">Lösung aufdecken</button>
                  </div>
                `
            }
          `
          : `
            <div class="card typing-card stack-md">
              <div class="row-between">
                <span class="tag-chip">${promptLang} → ${answerLang}</span>
                ${
                  cardDir === 'en_to_de' && isSpeechSupported()
                    ? `<button class="btn btn-secondary btn-sm" data-speak-text="${escapeHtml(current.en)}">${icon('volume', 15)} Anhören</button>`
                    : ''
                }
              </div>

              <div class="flashcard-word" style="margin:6px 0;">${escapeHtml(promptText)}</div>

              ${
                hasExamples && !typedCheck
                  ? showHint
                    ? `<div class="help-text">Tipp: „${escapeHtml(
                        cardDir === 'en_to_de' ? current.examples[0].en || current.examples[0].de : current.examples[0].de || current.examples[0].en
                      )}“</div>`
                    : `<div><button class="btn btn-ghost btn-sm" data-action="hint">Beispielsatz als Tipp anzeigen</button></div>`
                  : ''
              }

              <form id="typing-form" class="stack-sm">
                <input
                  id="typing-input"
                  class="input"
                  style="font-size:1.1rem;padding:13px 16px;text-align:center;"
                  placeholder="${answerLang} eintippen…"
                  value="${escapeHtml(typedValue)}"
                  ${typedCheck ? 'disabled' : ''}
                  autocomplete="off"
                  autocapitalize="off"
                  spellcheck="false"
                />
                ${
                  !typedCheck
                    ? `<button type="submit" class="btn btn-primary btn-lg">Prüfen</button>`
                    : ''
                }
              </form>

              ${
                typedCheck
                  ? `
                    <div class="feedback-banner feedback-${typedCheck.result}">
                      ${
                        typedCheck.result === 'exact'
                          ? `Perfekt! Richtig geschrieben: <strong>${escapeHtml(typedCheck.expected)}</strong> (als Gewusst gespeichert)`
                          : `Falsch geschrieben — <strong>als Falsch abgelegt</strong>! Deine Eingabe: „${escapeHtml(typedValue || '—')}“ · Richtige Lösung: <strong>${escapeHtml(typedCheck.expected)}</strong>`
                      }
                    </div>

                    ${
                      isSpeechSupported()
                        ? `<div><button class="btn btn-secondary btn-sm" data-speak-text="${escapeHtml(current.en)}">${icon('volume', 15)} Englisch anhören (${escapeHtml(current.en)})</button></div>`
                        : ''
                    }

                    ${renderExamplesBlock(current.examples)}

                    <div class="row" style="justify-content:center;">
                      <button class="btn ${typedCheck.result === 'exact' ? 'btn-success' : 'btn-primary'} btn-lg" data-action="typing-next" id="typing-next-btn">
                        Nächste Vokabel →
                      </button>
                    </div>
                  `
                  : ''
              }
            </div>
          `
      }
    `;

    wireActiveEvents(current);
  }

  function wireActiveEvents(current) {
    container.querySelector('[data-action="exit"]')?.addEventListener('click', () => {
      stage = 'setup';
      render();
    });

    container.querySelectorAll('[data-speak-text]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        speakEnglish(btn.dataset.speakText, accent());
      });
    });

    container.querySelector('[data-action="hint"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      showHint = true;
      render();
    });

    const flipAction = () => {
      flipped = !flipped;
      if (flipped && state.settings.autoSpeak) {
        speakEnglish(current.en, accent());
      }
      render();
    };

    container.querySelector('#flashcard-el')?.addEventListener('click', flipAction);
    container.querySelector('[data-action="flip"]')?.addEventListener('click', flipAction);

    container.querySelectorAll('[data-rate]').forEach((btn) => {
      btn.addEventListener('click', () => recordAndNext(btn.dataset.rate));
    });

    const typingInput = container.querySelector('#typing-input');
    if (typingInput && !typedCheck) {
      typingInput.focus();
      typingInput.addEventListener('input', (e) => {
        typedValue = e.target.value;
      });
    }

    container.querySelector('#typing-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      submitTypedAnswer();
    });

    const nextBtn = container.querySelector('#typing-next-btn');
    if (nextBtn) {
      nextBtn.addEventListener('click', advanceAfterTypedCheck);
      nextBtn.focus();
    }
  }

  render();
}
