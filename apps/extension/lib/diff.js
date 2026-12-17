// DiffViet extension — local line/word diff.
// Pure functions, no DOM, no network. Shared by the side panel UI and tests.
//
// Algorithm: trim common prefix/suffix, then LCS dynamic programming over the
// remaining lines. A cell cap keeps memory bounded; past the cap the result
// degrades to a coarse delete-all/insert-all block (flagged via `coarse`)
// instead of freezing the panel. Changed line pairs get a word-level refine.

export const DEFAULT_MAX_CELLS = 2_000_000;
export const DEFAULT_MAX_LINES = 20_000;
const MAX_WORD_CELLS = 250_000;

/** Split text into lines, normalising CRLF/CR and dropping the final empty
 *  line produced by a trailing newline. Empty text yields no lines. */
export function splitLines(text) {
  if (!text) return [];
  const lines = String(text).replace(/\r\n?/g, "\n").split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

function comparisonKey(line, ignoreWhitespace) {
  return ignoreWhitespace ? line.trim().replace(/\s+/g, " ") : line;
}

/** LCS backtrack over two key arrays. Returns ops in forward order:
 *  { kind: "equal" | "delete" | "insert", leftIndex, rightIndex }. */
function lcsOps(leftKeys, rightKeys) {
  const n = leftKeys.length;
  const m = rightKeys.length;
  const width = m + 1;
  const table = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    const row = i * width;
    const nextRow = (i + 1) * width;
    for (let j = m - 1; j >= 0; j--) {
      table[row + j] =
        leftKeys[i] === rightKeys[j]
          ? table[nextRow + j + 1] + 1
          : Math.max(table[nextRow + j], table[row + j + 1]);
    }
  }
  const ops = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (leftKeys[i] === rightKeys[j]) {
      ops.push({ kind: "equal", leftIndex: i, rightIndex: j });
      i++;
      j++;
    } else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) {
      ops.push({ kind: "delete", leftIndex: i, rightIndex: null });
      i++;
    } else {
      ops.push({ kind: "insert", leftIndex: null, rightIndex: j });
      j++;
    }
  }
  while (i < n) ops.push({ kind: "delete", leftIndex: i++, rightIndex: null });
  while (j < m) ops.push({ kind: "insert", leftIndex: null, rightIndex: j++ });
  return ops;
}

function tokenizeWords(line) {
  return line.split(/(\s+)/).filter((token) => token !== "");
}

/** Word-level refine for one changed line pair. Returns segment lists
 *  [{ kind: "equal" | "delete" | "insert", text }] for each side. */
export function diffWords(leftLine, rightLine) {
  const leftTokens = tokenizeWords(leftLine);
  const rightTokens = tokenizeWords(rightLine);
  if (leftTokens.length * rightTokens.length > MAX_WORD_CELLS) {
    // Too long to refine word by word: mark the whole line as changed.
    return {
      left: [{ kind: "delete", text: leftLine }],
      right: [{ kind: "insert", text: rightLine }],
    };
  }
  const ops = lcsOps(leftTokens, rightTokens);
  const left = [];
  const right = [];
  for (const op of ops) {
    if (op.kind === "equal") {
      left.push({ kind: "equal", text: leftTokens[op.leftIndex] });
      right.push({ kind: "equal", text: rightTokens[op.rightIndex] });
    } else if (op.kind === "delete") {
      left.push({ kind: "delete", text: leftTokens[op.leftIndex] });
    } else {
      right.push({ kind: "insert", text: rightTokens[op.rightIndex] });
    }
  }
  return { left, right };
}

/**
 * Diff two texts line by line.
 * Options: { ignoreWhitespace = false, maxCells, maxLines }.
 * Returns { rows, stats, coarse, truncated } where each row is
 * { type: "equal"|"delete"|"insert"|"replace", leftIndex, rightIndex,
 *   left, right, leftWords?, rightWords? } (null on the absent side).
 */
export function diffLines(leftText, rightText, options = {}) {
  const ignoreWhitespace = Boolean(options.ignoreWhitespace);
  const maxCells = options.maxCells ?? DEFAULT_MAX_CELLS;
  const maxLines = options.maxLines ?? DEFAULT_MAX_LINES;

  let leftLines = splitLines(leftText);
  let rightLines = splitLines(rightText);
  const truncated = leftLines.length > maxLines || rightLines.length > maxLines;
  if (truncated) {
    leftLines = leftLines.slice(0, maxLines);
    rightLines = rightLines.slice(0, maxLines);
  }

  const leftKeys = leftLines.map((line) => comparisonKey(line, ignoreWhitespace));
  const rightKeys = rightLines.map((line) => comparisonKey(line, ignoreWhitespace));

  // Trim common prefix/suffix so the DP table only covers the changed middle.
  let prefix = 0;
  while (
    prefix < leftKeys.length &&
    prefix < rightKeys.length &&
    leftKeys[prefix] === rightKeys[prefix]
  ) {
    prefix++;
  }
  let suffix = 0;
  while (
    suffix < leftKeys.length - prefix &&
    suffix < rightKeys.length - prefix &&
    leftKeys[leftKeys.length - 1 - suffix] === rightKeys[rightKeys.length - 1 - suffix]
  ) {
    suffix++;
  }
  const midLeft = leftKeys.slice(prefix, leftKeys.length - suffix);
  const midRight = rightKeys.slice(prefix, rightKeys.length - suffix);

  const coarse = midLeft.length * midRight.length > maxCells;
  let midOps;
  if (coarse) {
    midOps = [
      ...midLeft.map((_, i) => ({ kind: "delete", leftIndex: i, rightIndex: null })),
      ...midRight.map((_, j) => ({ kind: "insert", leftIndex: null, rightIndex: j })),
    ];
  } else {
    midOps = lcsOps(midLeft, midRight);
  }

  const ops = [];
  for (let k = 0; k < prefix; k++) ops.push({ kind: "equal", leftIndex: k, rightIndex: k });
  for (const op of midOps) {
    ops.push({
      kind: op.kind,
      leftIndex: op.leftIndex === null ? null : op.leftIndex + prefix,
      rightIndex: op.rightIndex === null ? null : op.rightIndex + prefix,
    });
  }
  for (let k = 0; k < suffix; k++) {
    ops.push({
      kind: "equal",
      leftIndex: leftLines.length - suffix + k,
      rightIndex: rightLines.length - suffix + k,
    });
  }

  // Group consecutive non-equal ops: pair deletes with inserts into replace
  // rows (with word refine), leftovers stay pure delete/insert rows.
  const rows = [];
  const stats = { added: 0, removed: 0, modified: 0, unchanged: 0, similarity: 100 };
  let index = 0;
  while (index < ops.length) {
    const op = ops[index];
    if (op.kind === "equal") {
      rows.push({
        type: "equal",
        leftIndex: op.leftIndex,
        rightIndex: op.rightIndex,
        left: leftLines[op.leftIndex],
        right: rightLines[op.rightIndex],
      });
      stats.unchanged++;
      index++;
      continue;
    }
    const deletes = [];
    const inserts = [];
    while (index < ops.length && ops[index].kind !== "equal") {
      (ops[index].kind === "delete" ? deletes : inserts).push(ops[index]);
      index++;
    }
    const pairs = Math.min(deletes.length, inserts.length);
    for (let k = 0; k < pairs; k++) {
      const left = leftLines[deletes[k].leftIndex];
      const right = rightLines[inserts[k].rightIndex];
      const words = coarse ? null : diffWords(left, right);
      rows.push({
        type: "replace",
        leftIndex: deletes[k].leftIndex,
        rightIndex: inserts[k].rightIndex,
        left,
        right,
        leftWords: words?.left ?? null,
        rightWords: words?.right ?? null,
      });
      stats.modified++;
    }
    for (let k = pairs; k < deletes.length; k++) {
      rows.push({
        type: "delete",
        leftIndex: deletes[k].leftIndex,
        rightIndex: null,
        left: leftLines[deletes[k].leftIndex],
        right: null,
      });
      stats.removed++;
    }
    for (let k = pairs; k < inserts.length; k++) {
      rows.push({
        type: "insert",
        leftIndex: null,
        rightIndex: inserts[k].rightIndex,
        left: null,
        right: rightLines[inserts[k].rightIndex],
      });
      stats.added++;
    }
  }

  const denominator = Math.max(leftLines.length, rightLines.length);
  stats.similarity =
    denominator === 0 ? 100 : Math.round((stats.unchanged / denominator) * 1000) / 10;

  return { rows, stats, coarse, truncated };
}
