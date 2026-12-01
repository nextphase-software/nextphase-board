// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { listItem } from "../packages/board-rules/src/list-lines.ts";
import { segments } from "../packages/board-rules/src/marks.ts";
import { applySplices, itemMetrics, listKey, listPressed, listShortcut, numberInput, toggleList } from "../apps/web/src/text-lists.ts";
import { layoutRuns, lineSources, linkSpans } from "../apps/web/src/text-runs.ts";

const range = (start, end = start) => ({ start, end });
const key = (key, extra = {}) => ({ key, code: "", altKey: false, shiftKey: false, metaKey: false, ctrlKey: false, ...extra });
const apply = (text, operation, marks = []) => applySplices(text, marks, operation.splices);
const word = (piece) => piece.marker ?? piece.text;
const measure = text => [...text].length * 10;

test("X14-W3 exact grammar, touched lines, blanks and platform shortcuts", () => {
  const item = listItem("        999. Done");
  assert.equal(item.level, 5);
  assert.equal(item.number, 999);
  assert.equal(item.prefix, "        999. ");
  for (const text of ["- word", "* word", "01. word", "1000. word", " • word", "          • word", "•word", "\t• word"])
    assert.equal(listItem(text), null, text);
  const text = "One\nTwo\n• Three";
  assert.equal(apply(text, toggleList(text, "bullet", range(4, 8))).text, "One\n• Two\n• Three");
  assert.equal(listPressed([{ text, range: range(8) }]), true);
  assert.equal(listPressed([{ text: "1. one\n  • two" }]), true);
  assert.equal(apply("One\n  \nTwo", toggleList("One\n  \nTwo", "bullet")).text, "• One\n  \n• Two");
  assert.equal(apply("One\n  ", toggleList("One\n  ", "bullet", range(6))).text, "One\n• ");
  assert.equal(listShortcut(key("*", { code: "Digit8", metaKey: true, shiftKey: true }), true), "bullet");
  assert.equal(listShortcut(key("&", { code: "Digit7", ctrlKey: true, shiftKey: true }), false), "number");
  assert.equal(listShortcut(key("*", { code: "Digit8", ctrlKey: true, shiftKey: true, altKey: true }), false), null);
});

test("X14-W3 list keys split a line, clamp levels, step out and preserve the caret", () => {
  const change = (text, at, keyName, modifiers = {}, cell = false) =>
    apply(text, listKey(text, range(at), key(keyName, modifiers), cell)).text;
  assert.equal(change("-", 1, " "), "• ");
  assert.equal(change("  *", 3, " "), "  • ");
  assert.equal(change("• one", 5, "Enter"), "• one\n• ");
  assert.equal(listKey("• one", range(5), key("Backspace")), null);
  assert.equal(change("• one", 2, "Backspace"), "one");
  assert.equal(change("• ", 2, "Enter"), "");
  assert.equal(change("    • ", 6, "Enter"), "  • ");
  assert.equal(change("• a😀b", 4, "Enter"), "• a😀\n• b");
  assert.equal(change("  • word", 2, "Enter"), "  • \n  • word");
  assert.equal(change("        • word", 12, "Tab"), "        • word");
  assert.equal(change("• word", 4, "Tab", { shiftKey: true }), "• word");
  assert.equal(listKey("• word", range(4), key("Tab"), true), null);
  assert.equal(listKey("• word", range(4), key("Enter", { shiftKey: true })), null);
});

test("X14-W3 renumbers only affected runs and preserves marks on the words", () => {
  const old = "4. one\n  8. nested\n9. two\nplain\n5. untouched\n8. unchanged";
  const expected = "4. one\n  8. nested\n5. two\nplain\n5. untouched\n8. unchanged";
  const typed = old.replace("9. two", "1. two");
  assert.equal(apply(typed, numberInput(old, typed, range(20))).text, expected);
  const text = "1. One\n2. Two\n3. Three";
  const marks = [{ start: 10, end: 13, bold: true, link: "https://example.com/" }];
  const changed = apply(text, listKey(text, range(6), key("Enter")), marks);
  assert.equal(changed.text, "1. One\n2. \n3. Two\n4. Three");
  const linked = changed.marks.find(run => run.link);
  assert.equal(changed.text.slice(linked.start, linked.end), "Two");
  const above = apply("999. Task", listKey("999. Task", range(0), key("Enter")));
  assert.equal(above.text, "1. \n2. Task");
  const continuation = apply("999. Task", listKey("999. Task", range(9), key("Enter")));
  assert.equal(continuation.text, "999. Task\n999. ");
  const cut = "1. One\n3. Three";
  assert.equal(apply(cut, numberInput(text, cut, range(7), "deleteByCut")).text, "1. One\n2. Three");
});

test("X14-W3 list keys give a replacement or split prefix the following text's formatting", () => {
  const text = "• a🚀b", link = "https://example.com/";
  const marks = [{ start: 0, end: 4, typeface: "technical" }, { start: 4, end: 5, typeface: "bookish", bold: true, link }];
  const split = apply(text, listKey(text, range(4), key("Enter")), marks);
  assert.equal(split.text, "• a🚀\n• b");
  assert.deepEqual(segments(split.text, split.marks), [
    { text: "• a🚀\n", typeface: "technical" },
    { text: "• ", typeface: "bookish", bold: true },
    { text: "b", typeface: "bookish", bold: true, link },
  ]);
  const indent = apply(split.text, listKey(split.text, range(8), key("Tab")), split.marks);
  assert.deepEqual(segments(indent.text, indent.marks), [
    { text: "• a🚀\n", typeface: "technical" },
    { text: "  • ", typeface: "bookish", bold: true },
    { text: "b", typeface: "bookish", bold: true, link },
  ]);
});

test("X14-W4 hanging wrap, alignment, capped indents and marker link exclusion", () => {
  const text = "• alph bet", link = "https://example.com/";
  const marks = [{ start: 0, end: 10, link, strike: true }];
  const lines = layoutRuns(text, marks, 66, measure, false, { size: 14, align: "left", lists: true });
  assert.deepEqual(lines.map(line => line.pieces.map(word).join("")), ["•alph", "bet"]);
  assert.equal(lines[0].pieces[0].text, "• ");
  assert.equal(lines[0].pieces[0].style.strike, undefined);
  assert.equal(lines[0].pieces[1].x, lines[1].pieces[0].x);
  const spans = linkSpans(text, marks, lines, lineSources(text, lines.map(line => line.pieces.map(piece => piece.text).join(""))), measure);
  assert.equal(spans[0].start, 2);
  assert.equal(spans[0].x, lines[0].pieces[1].x);
  for (const align of ["center", "right"]) {
    const aligned = layoutRuns(text, marks, 66, measure, false, { size: 14, align, lists: true });
    assert.equal(aligned[0].width, 57);
    assert.equal(aligned[1].pieces[0].x, 0);
  }
  assert.deepEqual(itemMetrics(5, 30, 10, 12, 75, "left"), { indent: 34.8, markerX: 0 });
  assert.equal(itemMetrics(5, 30, 10, 12, 35, "left"), null);
  const rtl = "10. مرحبا";
  assert.deepEqual(layoutRuns(rtl, [], 100, measure, true, { size: 14, align: "left", lists: true }),
    layoutRuns(rtl, [], 100, measure, true));
});

test("X14-W3 the primary edit is available when only renumbering would exceed a limit", () => {
  const text = "9. One\n2. " + "x".repeat(985);
  const edit = listKey(text, range(6), key("Enter"));
  assert(apply(text, edit).text.length > 1000);
  assert.equal(apply(text, edit.fallback).text.length, 1000);
  assert.equal(edit.fallback.range.start, 11);
});
