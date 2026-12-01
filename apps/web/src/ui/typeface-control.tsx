// SPDX-License-Identifier: Apache-2.0
import type { KeyboardEvent, MouseEvent } from "react";
import { TYPEFACES, type Typeface, type TypefaceState } from "nextphase-board-rules/typefaces.ts";
import { ListGlyph } from "../icons";
import { isMac } from "../text-links";
import { fontFamily, needFonts } from "../typeface-fonts";

const storedFace = (name: TypefaceState) => name === "simple" || name === "mixed" ? undefined : name;
export function TypefaceLabel({ face }: { face: TypefaceState }) {
  const text = face === "mixed" ? "Mixed" : "Aa";
  const typeface = storedFace(face);
  if (typeface) void needFonts([{ typeface, text }]);
  return <><span style={{ fontFamily: fontFamily(text, { typeface }) }}>{text}</span>
    <span className="typeface-chevron" aria-hidden="true">⌄</span></>;
}
export function loadTypefaceMenu() {
  void needFonts(TYPEFACES.map(({ name, label }) => ({ typeface: storedFace(name), text: "Aa" + label })));
}
export function TypefaceRows({ face, choose }: {
  face: TypefaceState; choose: (event: MouseEvent<HTMLButtonElement>, value: Typeface | undefined) => void;
}) {
  return TYPEFACES.map(({ name, label }) => <button type="button" key={name} className="typeface-row"
    role="menuitemradio" aria-checked={name === face} onClick={event => choose(event, storedFace(name))}>
    <span className="typeface-tick" aria-hidden="true">{name === face ? "✓" : ""}</span>
    <span style={{ fontFamily: fontFamily(label, { typeface: storedFace(name) }) }}>{label}</span>
  </button>);
}

type ObjectMenu = { target: string; field: HTMLTextAreaElement | null; start?: number; end?: number; value?: string };
const opened = new WeakMap<HTMLElement, ObjectMenu>();
const objectTrigger = (root: HTMLElement) => root.querySelector<HTMLButtonElement>(".typeface-trigger")!;
const objectMenu = (root: HTMLElement) => root.querySelector<HTMLElement>(".typeface-menu")!;

function close(root: HTMLElement, focus = false) {
  const capture = opened.get(root);
  if (!capture) return;
  objectTrigger(root).setAttribute("aria-expanded", "false");
  objectMenu(root).hidden = true;
  opened.delete(root);
  if (focus && !capture.field) objectTrigger(root).focus();
}
export function dismissObjectTypeface(field: HTMLTextAreaElement) {
  const root = field.ownerDocument.querySelector<HTMLElement>(".typeface-control:has(.typeface-menu:not([hidden]))");
  if (!root || opened.get(root)?.field !== field) return false;
  close(root);
  return true;
}
function place(root: HTMLElement) {
  const menu = objectMenu(root), box = objectTrigger(root).getBoundingClientRect();
  menu.style.left = Math.max(8, Math.min(box.left, window.innerWidth - menu.offsetWidth - 8)) + "px";
  menu.style.top = Math.max(8, Math.min(box.bottom + 9, window.innerHeight - menu.offsetHeight - 8)) + "px";
}

export function menuKey(event: KeyboardEvent<HTMLElement>, dismiss: () => void) {
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    dismiss();
    return;
  }
  if (!["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
  event.preventDefault();
  event.stopPropagation();
  const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
  if (!buttons.length) return;
  const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
  const index = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
    : (i + (event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
  buttons[index].focus();
}

export function TypefaceControl({ target, face, reason, choose, visible }: {
  target: string; face: TypefaceState; reason: string; choose: (face: Typeface | undefined) => void; visible: boolean;
}) {
  return <span className="typeface-control" ref={root => {
    if (!root) return;
    if (!visible || reason || opened.get(root)?.target !== target) close(root);
    else if (opened.has(root)) place(root);
    const outside = (event: Event) => {
      const capture = opened.get(root);
      if (capture && event.target instanceof Node && !root.contains(event.target) &&
        (event.type === "pointerdown" || event.target !== capture.field)) close(root);
    };
    const rangeChanged = () => {
      const capture = opened.get(root), field = capture?.field;
      if (field && (field.value !== capture.value || field.selectionStart !== capture.start || field.selectionEnd !== capture.end)) close(root);
    };
    const reposition = () => { if (opened.has(root)) place(root); };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside);
    document.addEventListener("selectionchange", rangeChanged);
    window.addEventListener("resize", reposition);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("selectionchange", rangeChanged);
      window.removeEventListener("resize", reposition);
    };
  }}>
    <button type="button" className="typeface-trigger icon-button" aria-label="Typeface" title={reason || "Typeface"}
      disabled={!!reason} aria-haspopup="menu" aria-expanded={false}
      onMouseDown={event => {
        if (document.activeElement instanceof HTMLTextAreaElement && document.activeElement.id === "content") event.preventDefault();
      }}
      onClick={event => {
        const root = event.currentTarget.closest<HTMLElement>(".typeface-control")!;
        if (opened.has(root)) { close(root, true); return; }
        if (!visible) return;
        const current = document.activeElement;
        const field = current instanceof HTMLTextAreaElement && current.id === "content" ? current : null;
        opened.set(root, { target, field, value: field?.value, start: field?.selectionStart, end: field?.selectionEnd });
        event.currentTarget.setAttribute("aria-expanded", "true");
        const menu = objectMenu(root);
        menu.hidden = false;
        loadTypefaceMenu();
        place(root);
        if (!field) (menu.querySelector<HTMLButtonElement>('[aria-checked="true"]') ?? menu.querySelector("button"))?.focus();
      }}>
      <TypefaceLabel face={face} /><span className="tooltip">{reason || "Typeface"}</span>
    </button>
    <div className="typeface-menu" role="menu" aria-label="Typeface" hidden
      onMouseDown={event => {
        const root = event.currentTarget.closest<HTMLElement>(".typeface-control")!;
        if (opened.get(root)?.field) event.preventDefault();
      }} onKeyDown={event => menuKey(event, () => close(event.currentTarget.closest<HTMLElement>(".typeface-control")!, true))}>
      <TypefaceRows face={face} choose={(event, value) => {
        const root = event.currentTarget.closest<HTMLElement>(".typeface-control")!;
        const capture = opened.get(root), field = capture?.field;
        if (!capture || capture.target !== target || !visible || reason) return;
        const valid = !field || field === document.activeElement && field.value === capture.value &&
          field.selectionStart === capture.start && field.selectionEnd === capture.end;
        close(root, true);
        if (valid) choose(value);
      }} />
    </div>
  </span>;
}

export function ListButton({ pressed, reason, run, table = false }: {
  pressed: boolean; reason: string; run: (button: HTMLButtonElement) => void; table?: boolean;
}) {
  const shortcut = isMac(typeof navigator === "undefined" ? "" : navigator.platform) ? "⇧⌘8" : "Ctrl+Shift+8";
  const tooltip = reason || "Bulleted list · " + shortcut;
  return <button type="button" className={table ? "table-format-trigger typeface-list-button" : "icon-button typeface-list-button"}
    aria-label="Bulleted list" title={tooltip} aria-pressed={pressed} disabled={!!reason}
    onMouseDown={event => { if (document.activeElement instanceof HTMLTextAreaElement) event.preventDefault(); }}
    onClick={event => run(event.currentTarget)}>
    <ListGlyph size={table ? 16 : 20} /><span className="tooltip">{tooltip}</span>
  </button>;
}
