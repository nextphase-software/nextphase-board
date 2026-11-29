// SPDX-License-Identifier: Apache-2.0
import { useRef, useState } from "react";
import type { TextSelection } from "nextphase-board-rules/marks.ts";

import type { TableEntry, TableDraft } from "../table";

export function useTextEntry() {
  const [inline, setNativeInline] = useState(false),
    [composing, setComposing] = useState(false),
    [textSelection, setTextSelection] = useState<TextSelection | null>(null);
  const [tableDraft, setTableDraft] = useState<TableDraft | null>(null);
  const current = useRef<TableDraft | null>(null);
  const commit = useRef(() => true);
  const openCell = useRef<TableEntry["openCell"]["current"]>(() => {});
  const editor = useRef<HTMLTextAreaElement | null>(null);
  const range = useRef<{ start: number; end: number } | undefined>(undefined), editRange = useRef(range.current);
  const [, refreshRange] = useState(0);
  const surfaceRevision = useRef(0);
  const composition = useRef<{ base: string; offset: number; changed: boolean } | null>(null);
  function setDraft(draft: TableDraft | null) {
    current.current = draft;
    setTableDraft(draft);
  }
  function setInline(value: React.SetStateAction<boolean>) {
    if (value === false) { setDraft(null); composition.current = null; range.current = undefined; editRange.current = undefined; }
    setNativeInline(value);
  }
  const tableEntry: TableEntry = { endComposition: () => setComposing(false), draft: tableDraft, setDraft, current, commit, openCell, editor,
    range, editRange, surfaceRevision, composition,
    setRange(next) {
      if (range.current?.start === next.start && range.current?.end === next.end) return;
      range.current = next; refreshRange(n => n + 1);
    },
    exitBefore: <T,>(action: () => T, finish: () => void) => () => {
      if (current.current) {
        if (composing || !commit.current()) return;
        finish(); setInline(false);
      }
      return action();
    } };
  return { tableEntry, inline, setInline, composing, setComposing, textSelection, setTextSelection };
}
