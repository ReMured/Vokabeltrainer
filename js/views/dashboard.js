import { STATUS_META, STATUS_ORDER } from '../config.js';
import { isGitHubConfigured } from '../githubSync.js';
import { icon } from '../icons.js';
import { computeStats } from '../srs.js';

function renderDonutSvg(stats) {
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const total = stats.total;

  if (total === 0) {
    return `
      <svg viewBox="0 0 148 148" width="148" height="148">
        <circle cx="74" cy="74" r="${radius}" fill="none" stroke="var(--surface-2)" stroke-width="16" />
      </svg>
    `;
  }

  let offset = 0;
  const segments = STATUS_ORDER.map((key) => {
    const count = stats.counts[key];
    if (count === 0) return '';
    const frac = count / total;
    const len = frac * circumference;
    const seg = `
      <circle
        cx="74"
        cy="74"
        r="${radius}"
        fill="none"
        stroke="${STATUS_META[key].color}"
        stroke-width="16"
        stroke-dasharray="${len.toFixed(2)} ${(circumference - len).toFixed(2)}"
        stroke-dashoffset="${(-offset).toFixed(2)}"
        transform="rotate(-90 74 74)"
      />
    `;
    offset += len;
    return seg;
  }).join('');

  return `<svg viewBox="0 0 148 148" width="148" height="148">${segments}</svg>`;
}

export function renderDashboard(container, ctx) {
  const { state, navigate, triggerSync } = ctx;
  const stats = computeStats(state.vocab, state.meta);
  const ghReady = isGitHubConfigured(state.settings);

  const learnedTotal = stats.counts.good + stats.counts.very_good;
  const learnedPct = stats.total > 0 ? Math.round((learnedTotal / stats.total) * 100) : 0;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Übersicht & Statistik</h1>
        <p class="page-subtitle">Dein persönlicher Lernstand im Überblick — lokal gespeichert & optional in deinem privaten GitHub-Ordner synchronisiert.</p>
      </div>
      <div class="row">
        ${
          ghReady
            ? `<button class="btn btn-secondary" data-action="sync">${icon('refresh', 16)} Jetzt synchronisieren</button>`
            : `<button class="btn btn-secondary" data-action="goto-settings">${icon('lock', 16)} Privaten GitHub-Ordner verbinden</button>`
        }
      </div>
    </div>

    <div class="hero-banner">
      <div>
        <h2>${stats.dueCount > 0 ? `${stats.dueCount} Vokabel${stats.dueCount === 1 ? '' : 'n'} heute fällig` : 'Alles erledigt für heute!'}</h2>
        <p>
          ${
            stats.total === 0
              ? 'Scanne deine ersten Karteikarten per 2-Foto-Scan oder lege Vokabeln an.'
              : `${stats.total} Vokabeln gesamt · ${learnedPct} % sitzen gut oder sehr gut${stats.accuracy !== null ? ` · ${stats.accuracy} % Trefferquote` : ''}`
          }
        </p>
      </div>
      <div class="hero-actions">
        <button class="btn btn-hero-white btn-lg" data-action="start-due" ${stats.total === 0 ? 'disabled' : ''}>
          ${icon('play', 18)} ${stats.dueCount > 0 ? 'Fällige abfragen' : 'Frei üben'}
        </button>
        <button class="btn btn-hero-glass btn-lg" data-action="goto-scan">
          ${icon('camera', 18)} 2-Foto-Scan
        </button>
      </div>
    </div>

    <div class="stack-lg">
      <section class="card">
        <div class="row-between" style="margin-bottom: 16px;">
          <h2 class="card-title" style="margin: 0;">Vokabel-Statistik nach Lernstand</h2>
          <span class="help-text">Klicke auf eine Stufe, um gezielt zu üben oder zu filtern</span>
        </div>

        <div class="stats-visual-row" style="margin-bottom: 20px;">
          <div class="donut-wrap">
            ${renderDonutSvg(stats)}
            <div class="donut-center">
              <strong>${stats.total}</strong>
              <span>Vokabeln</span>
            </div>
          </div>

          <div style="flex: 1; min-width: 240px;" class="stack-sm">
            <div class="row-between">
              <strong>Fortschrittsverteilung</strong>
              <span class="help-text">${learnedPct} % beherrscht (Gut + Sehr gut)</span>
            </div>
            <div class="stat-bar-track" aria-label="Lernstandsverteilung">
              ${STATUS_ORDER.map((key) => {
                const pct = stats.total > 0 ? (stats.counts[key] / stats.total) * 100 : 0;
                return pct > 0
                  ? `<div class="stat-bar-seg" style="width:${pct.toFixed(2)}%;background:${STATUS_META[key].color};" title="${STATUS_META[key].label}: ${stats.counts[key]}"></div>`
                  : '';
              }).join('')}
            </div>
            <div class="row" style="gap: 14px; margin-top: 4px;">
              <span class="tag-chip">${icon('flame', 14)} Lern-Streak: ${stats.streak} Tag${stats.streak === 1 ? '' : 'e'}</span>
              <span class="tag-chip">${icon('check', 14)} Trefferquote: ${stats.accuracy !== null ? `${stats.accuracy} %` : '—'}</span>
              <span class="tag-chip">${icon('lock', 14)} Speicher: ${ghReady ? `Privat (${state.settings.githubOwner}/${state.settings.githubRepo})` : 'Nur lokal'}</span>
            </div>
          </div>
        </div>

        <div class="grid-4">
          ${STATUS_ORDER.map((key) => {
            const meta = STATUS_META[key];
            const count = stats.counts[key];
            const pct = stats.percentages[key];
            return `
              <div class="stat-card clickable" data-status-card="${key}">
                <div class="row-between">
                  <span class="status-chip status-${key}">${meta.label}</span>
                  <span class="help-text">${pct} %</span>
                </div>
                <div class="stat-value" style="color:${meta.color};">${count}</div>
                <div class="help-text">${meta.description}</div>
                <div class="row" style="margin-top: 4px;">
                  <button class="btn btn-secondary btn-sm" data-practice-status="${key}" ${count === 0 ? 'disabled' : ''}>
                    ${icon('play', 13)} Üben
                  </button>
                  <button class="btn btn-ghost btn-sm" data-filter-status="${key}">
                    Liste
                  </button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </section>

      ${
        !ghReady
          ? `
            <div class="alert alert-info">
              <div>${icon('lock', 20)}</div>
              <div>
                <strong>Privater GitHub-Ordner (für mehrere Geräte & Datenschutz):</strong>
                Aktuell werden deine Vokabeln lokal in diesem Browser gespeichert. Verbinde in den
                <strong>Einstellungen</strong> dein eigenes <strong>privates GitHub-Repository</strong> (<code>private/vocab.json</code>),
                damit du auf PC & Smartphone synchron arbeiten kannst und niemand sonst Zugriff auf deine Vokabeln hat.
              </div>
            </div>
          `
          : ''
      }
    </div>
  `;

  container.querySelector('[data-action="goto-scan"]')?.addEventListener('click', () => navigate('scan'));
  container.querySelector('[data-action="goto-settings"]')?.addEventListener('click', () => navigate('settings'));
  container.querySelector('[data-action="sync"]')?.addEventListener('click', () => triggerSync(true));
  container.querySelector('[data-action="start-due"]')?.addEventListener('click', () => {
    navigate('practice', { filter: stats.dueCount > 0 ? 'due' : 'all' });
  });

  container.querySelectorAll('[data-practice-status]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      navigate('practice', { filter: btn.dataset.practiceStatus });
    });
  });

  container.querySelectorAll('[data-filter-status]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      navigate('library', { status: btn.dataset.filterStatus });
    });
  });
}
