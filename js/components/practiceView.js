/* ============================================================
   LEARNPATH AI — Practice Hub & Question Filter View
   ============================================================ */

import { QUESTIONS_DB } from '../data/questions.js';
import { RecommendationEngine } from '../engine/recommendationEngine.js';
import { store } from '../state.js';
import { normalizeDifficulty, renderDifficultyBadge } from '../utils/difficultyBadge.js';

/**
 * Returns non-retest practice questions from QUESTIONS_DB.
 */
export function getRegularPracticeQuestions() {
  return QUESTIONS_DB.filter(q => !q.id.startsWith('retest_'));
}

/**
 * Filters practice questions by topic, difficulty, type, status, and search query.
 */
export function filterPracticeQuestions(regularQuestions, filters = {}) {
  const {
    topicId = 'all',
    difficulty = 'all',
    type = 'all',
    status = 'all',
    searchQuery = ''
  } = filters;

  const query = String(searchQuery || '').trim().toLowerCase();

  return regularQuestions.filter(q => {
    if (topicId !== 'all' && q.topic !== topicId) return false;
    if (difficulty !== 'all' && normalizeDifficulty(q.difficulty).toLowerCase() !== difficulty.toLowerCase()) return false;
    if (type !== 'all' && q.type !== type) return false;

    const isSolved = store.isQuestionSolved(q.id);
    if (status === 'solved' && !isSolved) return false;
    if (status === 'unsolved' && isSolved) return false;

    if (query) {
      const haystack = [q.title, q.question, q.subtopic, q.concept, q.topic]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    return true;
  });
}

/**
 * Renders the filtered list of practice question rows.
 */
export function renderPracticeQuestionsList(filteredQuestions) {
  if (filteredQuestions.length === 0) {
    return `
      <div class="empty-state-card">
        <span class="empty-state-icon">🔍</span>
        <div class="empty-state-title">No questions match your filter</div>
        <div class="empty-state-desc">Try clearing your search query or resetting your filters.</div>
      </div>
    `;
  }

  return filteredQuestions.map((q, idx) => {
    const isSolved = store.isQuestionSolved(q.id);
    const isCoding = q.type === 'CODING';

    return `
      <div class="attempt-row" style="padding: 16px 20px; border-left: ${isSolved ? '4px solid var(--success)' : '1px solid var(--border-color)'};">
        <div style="display: flex; align-items: center; gap: 16px;">
          <div style="width: 32px; height: 32px; border-radius: 50%; background: ${isSolved ? '#ECFDF5' : 'var(--bg-subtle)'}; display: flex; align-items: center; justify-content: center; font-weight: 800; color: ${isSolved ? 'var(--success)' : 'var(--text-muted)'}; flex-shrink: 0;">
            ${isSolved ? '✓' : (idx + 1)}
          </div>
          <div>
            <div style="font-weight: 700; color: var(--text-main); font-size: 0.98rem; margin-bottom: 2px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
              <span>${escapeHtml(q.title || q.question.slice(0, 75))}</span>
              ${isSolved ? `<span class="solved-status-badge">✓ Solved</span>` : ''}
            </div>
            <div style="font-size: 0.8rem; color: var(--text-light); display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
              <span>${escapeHtml(q.subtopic || q.topic)}</span>
              <span>•</span>
              <span class="badge ${isCoding ? 'badge-good' : 'badge-neutral'}">
                ${isCoding ? '💻 Code Playground' : 'MCQ'}
              </span>
            </div>
          </div>
        </div>

        <div style="display: flex; align-items: center; gap: 12px; flex-shrink: 0;">
          ${renderDifficultyBadge(q.difficulty)}
          <button class="btn ${isSolved ? 'btn-secondary' : 'btn-primary'} btn-sm btn-solve-question" data-qid="${q.id}" data-type="${q.type}">
            ${isCoding ? (isSolved ? 'Open Code ✓' : 'Code Now 💻') : (isSolved ? 'Review ✓' : 'Solve →')}
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function computeProgressStats(regularQuestions) {
  const stats = {
    total: regularQuestions.length,
    solved: 0,
    Easy: { total: 0, solved: 0 },
    Medium: { total: 0, solved: 0 },
    Hard: { total: 0, solved: 0 }
  };

  for (const q of regularQuestions) {
    const diff = normalizeDifficulty(q.difficulty);
    const solved = store.isQuestionSolved(q.id);
    stats[diff].total += 1;
    if (solved) {
      stats.solved += 1;
      stats[diff].solved += 1;
    }
  }

  return stats;
}

export function renderPracticeView(state, selectedTopicId = 'all', selectedDifficulty = 'all', options = {}) {
  const {
    searchQuery = '',
    selectedType = 'all',
    selectedStatus = 'all'
  } = options;

  const rec = RecommendationEngine.getPrimaryRecommendation(state);
  const regularQuestions = getRegularPracticeQuestions();
  const stats = computeProgressStats(regularQuestions);
  const overallPct = stats.total > 0 ? Math.round((stats.solved / stats.total) * 100) : 0;

  const filteredQuestions = filterPracticeQuestions(regularQuestions, {
    topicId: selectedTopicId,
    difficulty: selectedDifficulty,
    type: selectedType,
    status: selectedStatus,
    searchQuery
  });

  const hasActiveFilters = selectedTopicId !== 'all' || selectedDifficulty !== 'all' || selectedType !== 'all' || selectedStatus !== 'all' || String(searchQuery).trim() !== '';

  return `
    <div class="practice-hub">
      ${state.activeRecoveryGate && state.activeRecoveryGate.status === 'ACTIVE' ? `
        <div class="recovery-active-alert-banner">
          <div class="recovery-alert-left">
            <span class="gate-alert-pill">🚨 Concept Recovery Active</span>
            <span class="recovery-alert-text">
              You are currently repairing <strong>${escapeHtml(state.activeRecoveryGate.subtopicName)}</strong>. Master this topic first to unlock your next learning milestone!
            </span>
          </div>
          <button class="btn btn-primary btn-sm" data-route="recovery">
            Resume 3-Step Remediation →
          </button>
        </div>
      ` : ''}

      <!-- "Recommended for You" Hero Launcher -->
      <div class="recommendation-hero-card">
        <div class="rec-hero-content">
          <div class="rec-badge-pill">✨ Personalized Recommendation</div>
          <h2 class="rec-hero-title">${escapeHtml(rec.actionTitle)}</h2>
          <p class="rec-hero-desc">${escapeHtml(rec.reason)}</p>
          <button class="btn btn-primary btn-lg" id="btn-launch-rec-action" data-topic="${rec.topicId}" data-route="${rec.route}">
            ${escapeHtml(rec.buttonText || 'Start Recommended Practice →')}
          </button>
        </div>
        <div style="font-size: 4rem; display: flex; align-items: center; justify-content: center;">
          🎯
        </div>
      </div>

      <!-- LeetCode-Style Solved Progress Card -->
      <div class="practice-progress-card">
        <div class="progress-overview-block">
          <div class="progress-overview-top">
            <div>
              <span class="progress-kicker">Practice Progress</span>
              <div class="progress-main-count">
                <strong>${stats.solved}</strong> <span>/ ${stats.total} Solved</span>
              </div>
            </div>
            <span class="progress-pct-pill">${overallPct}%</span>
          </div>
          <div class="progress-bar-container" style="height: 10px;">
            <div class="progress-bar-fill strong" style="width: ${overallPct}%;"></div>
          </div>
        </div>

        <div class="difficulty-stats-grid">
          ${['Easy', 'Medium', 'Hard'].map(level => {
            const item = stats[level];
            const pct = item.total > 0 ? Math.round((item.solved / item.total) * 100) : 0;
            const isActive = selectedDifficulty.toLowerCase() === level.toLowerCase();
            return `
              <button type="button" class="diff-stat-chip ${level.toLowerCase()} ${isActive ? 'active' : ''}" data-quick-diff="${level}" title="Filter by ${level} questions">
                <div class="diff-stat-header">
                  <span class="diff-stat-label">${level}</span>
                  <span class="diff-stat-count"><strong>${item.solved}</strong>/${item.total}</span>
                </div>
                <div class="diff-mini-bar">
                  <div class="diff-mini-fill" style="width: ${pct}%;"></div>
                </div>
              </button>
            `;
          }).join('')}
        </div>
      </div>

      <!-- Filters & Question Bank -->
      <div class="card" style="padding: 24px; display: flex; flex-direction: column; gap: 18px;">
        <div class="practice-bank-header">
          <div>
            <h3 class="card-title">Practice Question Bank</h3>
            <p class="card-subtitle">Choose a problem to code in the LeetCode-style playground or test conceptual clarity.</p>
          </div>
          <div class="practice-results-meta">
            <span id="practice-results-count">Showing ${filteredQuestions.length} of ${stats.total} questions</span>
            ${hasActiveFilters ? `
              <button type="button" class="btn btn-secondary btn-sm" id="btn-reset-practice-filters">
                ↺ Reset Filters
              </button>
            ` : ''}
          </div>
        </div>

        <!-- Search Bar + Dropdown Filters -->
        <div class="practice-toolbar">
          <div class="practice-search-wrap">
            <span class="practice-search-icon">🔍</span>
            <input
              type="text"
              id="practice-search-input"
              class="practice-search-input"
              placeholder="Search questions by title, topic, or concept..."
              value="${escapeHtml(searchQuery)}"
              autocomplete="off"
            />
            <button
              type="button"
              id="btn-clear-practice-search"
              class="practice-search-clear"
              title="Clear search"
              style="display: ${String(searchQuery).trim() ? 'inline-flex' : 'none'};"
            >
              ✕
            </button>
          </div>

          <div class="filter-group practice-filter-controls">
            <select class="filter-select" id="topic-filter" aria-label="Filter by topic">
              <option value="all" ${selectedTopicId === 'all' ? 'selected' : ''}>All Topics</option>
              ${state.topics.map(t => `
                <option value="${t.id}" ${selectedTopicId === t.id ? 'selected' : ''}>${escapeHtml(t.name)} (${t.mastery}%)</option>
              `).join('')}
            </select>

            <select class="filter-select" id="difficulty-filter" aria-label="Filter by difficulty">
              <option value="all" ${selectedDifficulty === 'all' ? 'selected' : ''}>All Difficulty</option>
              <option value="Easy" ${selectedDifficulty === 'Easy' ? 'selected' : ''}>Easy</option>
              <option value="Medium" ${selectedDifficulty === 'Medium' ? 'selected' : ''}>Medium</option>
              <option value="Hard" ${selectedDifficulty === 'Hard' ? 'selected' : ''}>Hard</option>
            </select>

            <select class="filter-select" id="type-filter" aria-label="Filter by question type">
              <option value="all" ${selectedType === 'all' ? 'selected' : ''}>All Types</option>
              <option value="CODING" ${selectedType === 'CODING' ? 'selected' : ''}>Coding</option>
              <option value="MCQ" ${selectedType === 'MCQ' ? 'selected' : ''}>MCQ</option>
            </select>

            <select class="filter-select" id="status-filter" aria-label="Filter by completion status">
              <option value="all" ${selectedStatus === 'all' ? 'selected' : ''}>All Status</option>
              <option value="solved" ${selectedStatus === 'solved' ? 'selected' : ''}>Solved</option>
              <option value="unsolved" ${selectedStatus === 'unsolved' ? 'selected' : ''}>Unsolved</option>
            </select>
          </div>
        </div>

        <!-- Questions List Grid -->
        <div id="practice-questions-list" style="display: flex; flex-direction: column; gap: 12px;">
          ${renderPracticeQuestionsList(filteredQuestions)}
        </div>
      </div>
    </div>
  `;
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
