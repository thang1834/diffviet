// Multi-version comparison (Walter 18/12): the user configures how many
// versions to compare; every version after the first is diffed against
// version 1 (the original), so N versions produce N-1 pairs.

export interface ComparisonPair {
  /** Index of the base version (always 0). */
  base: number
  /** Index of the version compared against the base. */
  other: number
}

/** Clamp a configured version count into [min, max]; non-numbers -> min. */
export function clampVersionCount(value: unknown, min: number, max: number): number {
  const count = typeof value === 'number' ? Math.floor(value) : Number.NaN
  if (!Number.isFinite(count)) return min
  return Math.min(max, Math.max(min, count))
}

/** Pairs to diff for `count` versions: 1↔2, 1↔3, ... (0-based). */
export function comparisonPairs(count: number): ComparisonPair[] {
  const pairs: ComparisonPair[] = []
  for (let other = 1; other < count; other++) pairs.push({ base: 0, other })
  return pairs
}

/** Extra version indexes beyond the classic pair (2, 3, ... 0-based). */
export function extraVersionIndexes(count: number): number[] {
  return comparisonPairs(count).map(pair => pair.other).filter(other => other >= 2)
}
