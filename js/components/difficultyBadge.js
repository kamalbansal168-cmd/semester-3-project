/* ============================================================
   LEARNPATH AI — Shared LeetCode-Style Difficulty Badge Helper
   ============================================================ */

export function getDifficultyLevel(difficulty) {
  const normalized = String(difficulty || 'Easy').trim().toLowerCase();
  if (normalized === 'hard') return 'hard';
  if (normalized === 'medium') return 'medium';
  return 'easy';
}

export function formatDifficultyLabel(difficulty) {
  const level = getDifficultyLevel(difficulty);
  return level.charAt(0).toUpperCase() + level.slice(1);
}

export function renderDifficultyPill(difficulty, extraClass = '') {
  const level = getDifficultyLevel(difficulty);
  const label = formatDifficultyLabel(difficulty);
  const className = extraClass
    ? `leetcode-diff-pill ${level} ${extraClass}`
    : `leetcode-diff-pill ${level}`;
  return `<span class="${className}" title="Difficulty: ${label}">${label}</span>`;
}

