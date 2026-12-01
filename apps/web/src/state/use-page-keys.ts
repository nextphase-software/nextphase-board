// SPDX-License-Identifier: Apache-2.0
import type { Dispatch, RefObject, SetStateAction } from "react";
import type { BoardV14 as Board } from "nextphase-board-rules/document.ts";
import type { ClipboardCommand } from "../clipboard";
import { listShortcut, type TextAction } from "../text-lists";

import { nativePasteKey } from "../images.ts";
import { isLinkShortcut, isMac } from "../text-links";
import { hiddenIds, type MapCommand } from "../mind-map";

import type { BoardVoting } from "../team/voting";
type Input = {
  page?: string;
  voting?: BoardVoting;
  chooseImages: () => void;
  openExport?: () => boolean;
  openLink?: () => boolean;
  arranging?: () => boolean;
  command: (name: "Undo" | "Redo" | "Duplicate" | "Delete" | "Cut" | MapCommand) => string | undefined;
  clipboardCommand: (name: ClipboardCommand, keyboard?: "canvas" | "descendant") => "native" | void;
  toggleFormat: (action: TextAction) => void;
  model: RefObject<Board>;
  cancel: () => void;
  scene: RefObject<HTMLDivElement | null>;
  busy: boolean;
  composing: boolean;
  select: (value: string | Iterable<string>) => void;
  setInline: Dispatch<SetStateAction<boolean>>;
  panel: string;
  setPanel: Dispatch<SetStateAction<string>>;
  templatesButton: RefObject<HTMLButtonElement | null>;
  objectsButton: RefObject<HTMLButtonElement | null>;
  boardButton: RefObject<HTMLButtonElement | null>;
  infoButton: RefObject<HTMLButtonElement | null>;
  navButton: RefObject<HTMLButtonElement | null>;
};

export function usePageKeys({
  page, voting, chooseImages, openExport, openLink, arranging, command, clipboardCommand, toggleFormat, model, cancel, scene, busy, composing, select,
  setInline, panel, setPanel, templatesButton, objectsButton, boardButton, infoButton, navButton,
}: Input) {
  function pageKeyDown(e: React.KeyboardEvent<HTMLElement>) {
    if (arranging?.()) {
      if (e.key === "Escape") { e.preventDefault(); cancel(); }
      return;
    }
    if(voting?.mode&&e.target===scene.current){if(e.key==='Delete'||e.key==='Backspace')e.preventDefault();return;}
    const nativeText = e.target instanceof Element &&
      !!e.target.closest("input,textarea,[contenteditable]:not([contenteditable=false])");
    // Cmd/Ctrl+Enter adds a child and Cmd/Ctrl+Shift+Enter a sibling, from the
    // canvas or the node editor.
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.altKey && !composing && !e.nativeEvent.isComposing &&
      (e.target === scene.current || e.target instanceof HTMLTextAreaElement && e.target.id === "content")) {
      e.preventDefault();
      command(e.shiftKey ? "Add sibling" : "Add child");
      return;
    }
    if (!nativeText && (e.ctrlKey || e.metaKey) && !e.altKey) {
      const key = e.key.toLowerCase();
      if (e.target === scene.current && !composing && isLinkShortcut(e.nativeEvent)) {
        if (openLink?.()) e.preventDefault();
        return;
      }
      if (key === "e" && e.shiftKey && e.target === scene.current && !composing && !e.nativeEvent.isComposing) {
        const mac = navigator.platform.startsWith("Mac");
        if ((mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) && openExport?.()) e.preventDefault();
        return;
      }
      if (key === "k" && e.shiftKey && !composing && !e.nativeEvent.isComposing) { e.preventDefault(); chooseImages(); return; }
      if (key === "z" || (key === "y" && e.ctrlKey && !e.metaKey && !e.shiftKey)) {
        e.preventDefault();
        if (e.target instanceof Element && e.target.closest(".table-format-menu,.typeface-menu,.link-bar")) return;
        command(key === "y" || e.shiftKey ? "Redo" : "Undo");
        return;
      }
      if (key === "a" && !e.shiftKey && e.target === scene.current) {
        if (!busy && !composing && model.current.objects.length) {
          e.preventDefault();
          const hidden = hiddenIds(model.current.objects);
          select(model.current.objects.filter((o) => o.page === (page ?? model.current.boardId) && !hidden.has(o.id)).map((o) => o.id));
        }
        return;
      }
      if (key === "d" && !e.shiftKey && e.target === scene.current) {
        e.preventDefault();
        command("Duplicate");
        return;
      }
      if (e.target === scene.current && !composing && !e.nativeEvent.isComposing) {
        const list = listShortcut(e, isMac(navigator.platform));
        if (list) { e.preventDefault(); toggleFormat(list); return; }
        const flag = key === "b" && !e.shiftKey ? "bold"
          : key === "i" && !e.shiftKey ? "italic" : key === "x" && e.shiftKey ? "strike" : null;
        if (flag) { e.preventDefault(); toggleFormat(flag); return; }
      }
      if (key === "c" && !e.shiftKey && (e.target === scene.current ||
          e.target instanceof Element && scene.current?.contains(e.target))) {
        const canvas = e.target === scene.current;
        if (clipboardCommand("Copy", canvas ? "canvas" : "descendant") !== "native" && canvas) e.preventDefault();
        return;
      }
      if ((key === "x" || key === "v") && !e.shiftKey && e.target === scene.current) {
        if (key === "v" && nativePasteKey(e.nativeEvent, navigator.platform)) return;
        e.preventDefault();
        clipboardCommand(key === "x" ? "Cut" : "Paste");
        return;
      }
    }
    if (e.target === scene.current && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey &&
      (e.key === "Delete" || e.key === "Backspace")) {
      e.preventDefault();
      command("Delete");
      return;
    }
    if (
      e.key !== "Escape" || composing ||
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      e.target instanceof HTMLSelectElement
    ) return;
    cancel();
    setInline(false);
    if (panel) {
      setPanel("");
      if (panel === "Templates") {
        (templatesButton.current && !templatesButton.current.disabled ? templatesButton.current : scene.current)?.focus();
        return;
      }
      (panel === "Objects"
        ? objectsButton
        : panel === "Board"
        ? boardButton
        : panel === "Information"
        ? infoButton
        : navButton).current?.focus();
    }
  }
  return { pageKeyDown };
}
