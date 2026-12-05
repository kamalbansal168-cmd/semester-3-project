/* ============================================================
   LEARNPATH AI — Shared Difficulty Badge Helper (LeetCode Style)
   ============================================================ */

/**
 * Normalizes a difficulty string to 'Easy', 'Medium', or 'Hard'.
 * @param {string} diff
 * @returns {'Easy' | 'Medium' | 'Hard'}
 */
export function normalizeDifficulty(diff) {
  const val = String(diff || 'Easy').trim().toLowerCase();
  if (val === 'hard') return 'Hard';
  if (val === 'medium') return 'Medium';
  return 'Easy';
}

/**
 * Returns the CSS classes for a LeetCode-style difficulty pill.
 * @param {string} diff
 * @returns {string}
 */
export function getDifficultyBadgeClass(diff) {
  const level = normalizeDifficulty(diff);
  if (level === 'Easy') return 'difficulty-pill difficulty-easy badge-strong';
  if (level === 'Medium') return 'difficulty-pill difficulty-medium badge-improving';
  return 'difficulty-pill difficulty-hard badge-needs-practice';
}

/**
 * Renders a LeetCode-style difficulty pill HTML string.
 * @param {string} diff
 * @returns {string}
 */
export function renderDifficultyBadge(diff) {
  const level = normalizeDifficulty(diff);
  return `<span class="badge ${getDifficultyBadgeClass(level)}" title="Difficulty: ${level}">${level}</span>`;
}
