import assert from "node:assert/strict";
import { test } from "node:test";
import { diffLines, diffWords, splitLines } from "../lib/diff.js";

test("splitLines normalises CRLF and drops the trailing empty line", () => {
  assert.deepEqual(splitLines("a\r\nb\rc\n"), ["a", "b", "c"]);
  assert.deepEqual(splitLines(""), []);
  assert.deepEqual(splitLines("một dòng"), ["một dòng"]);
});

test("identical texts: every row equal, similarity 100", () => {
  const result = diffLines("dòng một\ndòng hai\n", "dòng một\ndòng hai\n");
  assert.equal(result.rows.length, 2);
  assert.ok(result.rows.every((row) => row.type === "equal"));
  assert.deepEqual(result.stats, {
    added: 0,
    removed: 0,
    modified: 0,
    unchanged: 2,
    similarity: 100,
  });
  assert.equal(result.coarse, false);
});

test("both sides empty: no rows, similarity 100", () => {
  const result = diffLines("", "");
  assert.equal(result.rows.length, 0);
  assert.equal(result.stats.similarity, 100);
});

test("added and removed lines are reported with stats", () => {
  const result = diffLines("a\nb\nc", "a\nx\nc\nd");
  const types = result.rows.map((row) => row.type);
  assert.deepEqual(types, ["equal", "replace", "equal", "insert"]);
  assert.equal(result.stats.modified, 1);
  assert.equal(result.stats.added, 1);
  assert.equal(result.stats.removed, 0);
  assert.equal(result.stats.unchanged, 2);
});

test("pure deletion when the right side is empty", () => {
  const result = diffLines("a\nb", "");
  assert.deepEqual(
    result.rows.map((row) => row.type),
    ["delete", "delete"],
  );
  assert.equal(result.stats.removed, 2);
  assert.equal(result.stats.similarity, 0);
});

test("word refine highlights only the changed word in a replace row", () => {
  const result = diffLines("giá thuê là 5 triệu", "giá thuê là 6 triệu");
  assert.equal(result.rows.length, 1);
  const row = result.rows[0];
  assert.equal(row.type, "replace");
  const deleted = row.leftWords.filter((s) => s.kind === "delete").map((s) => s.text);
  const inserted = row.rightWords.filter((s) => s.kind === "insert").map((s) => s.text);
  assert.deepEqual(deleted, ["5"]);
  assert.deepEqual(inserted, ["6"]);
  // Segments reassemble into the original lines.
  assert.equal(row.leftWords.map((s) => s.text).join(""), row.left);
  assert.equal(row.rightWords.map((s) => s.text).join(""), row.right);
});

test("diffWords keeps whitespace tokens so lines reassemble exactly", () => {
  const { left, right } = diffWords("a  b\tc", "a b  d");
  assert.equal(left.map((s) => s.text).join(""), "a  b\tc");
  assert.equal(right.map((s) => s.text).join(""), "a b  d");
});

test("ignoreWhitespace treats re-indented lines as equal, default does not", () => {
  const left = "  dòng một\n\tdòng hai";
  const right = "dòng một\ndòng   hai";
  const strict = diffLines(left, right);
  assert.equal(strict.stats.unchanged, 0);
  const relaxed = diffLines(left, right, { ignoreWhitespace: true });
  assert.equal(relaxed.stats.unchanged, 2);
  assert.equal(relaxed.stats.similarity, 100);
  // Original text is still what gets displayed.
  assert.equal(relaxed.rows[0].left, "  dòng một");
});

test("common prefix/suffix stay equal around a changed middle", () => {
  const result = diffLines("đầu\ngiữa cũ\ncuối", "đầu\ngiữa mới\ncuối");
  assert.deepEqual(
    result.rows.map((row) => row.type),
    ["equal", "replace", "equal"],
  );
  assert.equal(result.rows[1].leftIndex, 1);
  assert.equal(result.rows[1].rightIndex, 1);
});

test("cell cap degrades to coarse mode instead of a huge DP table", () => {
  const left = Array.from({ length: 50 }, (_, i) => `trái ${i}`).join("\n");
  const right = Array.from({ length: 50 }, (_, i) => `phải ${i}`).join("\n");
  const result = diffLines(left, right, { maxCells: 100 });
  assert.equal(result.coarse, true);
  assert.equal(result.stats.modified, 50);
  // Coarse rows carry no word refine.
  assert.equal(result.rows[0].leftWords, null);
});

test("line cap truncates and flags it", () => {
  const left = Array.from({ length: 10 }, (_, i) => `dòng ${i}`).join("\n");
  const result = diffLines(left, left, { maxLines: 4 });
  assert.equal(result.truncated, true);
  assert.equal(result.rows.length, 4);
});
