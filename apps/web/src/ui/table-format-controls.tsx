// SPDX-License-Identifier: Apache-2.0
import type { ReactNode } from "react";
import { ALIGNMENTS, COLORS, TEXT_SIZES } from "nextphase-board-rules/styles.ts";
import { cellColor, cellFill, type TableFormatAction, type TableFormatState } from "../table-format";
import { isMac, toUnits, type LinkControls } from "../text-links";
import { LinkGlyph } from "./link-bar";
import { ListButton, loadTypefaceMenu, TypefaceLabel, TypefaceRows } from "./typeface-control";

type Menu = "fill" | "typeface" | "size" | "align" | "actions";
const typefaceTargets = new WeakMap<HTMLElement, string | undefined>();
export type TableFormatModel = {
  state: TableFormatState; editing: boolean; cellLevel: boolean; key: string; revision: number;
  typefaceKey?: string;
  apply(action: TableFormatAction): void;
  copy(): void; paste(): void; export(): void;
  commit(): boolean;
  editor?: { current: HTMLTextAreaElement | null };
  range?: { current: { start: number; end: number } | undefined };
  copyReason: string;
};

export function TableFormatControls({ model, visible, reason, readOnly, link }: {
  model: TableFormatModel; visible: boolean; reason: string; readOnly: boolean; link?: LinkControls["link"];
}) {
  const { state, editing, cellLevel } = model;
  const menuKey = JSON.stringify([model.key, model.revision, visible, editing, readOnly, reason]);
  function restore(button?: HTMLButtonElement) {
    const editor = model.editor?.current, range = model.range?.current;
    if (editing && editor?.isConnected) {
      editor.focus();
      if (range) editor.setSelectionRange(toUnits(editor.value, range.start), toUnits(editor.value, range.end));
    } else if (button?.isConnected && visible) button.focus();
  }
  function close(root: HTMLElement, focus = false) {
    const button = root.querySelector<HTMLButtonElement>('[aria-expanded="true"]');
    button?.setAttribute("aria-expanded", "false");
    root.querySelectorAll<HTMLElement>(".table-format-menu").forEach(menu => { menu.hidden = true; });
    typefaceTargets.delete(root);
    if (focus) restore(button ?? undefined);
  }
  function place(root: HTMLElement) {
    const button = root.querySelector<HTMLButtonElement>('[aria-expanded="true"]');
    const panel = root.querySelector<HTMLDivElement>(".table-format-menu:not([hidden])");
    if (!panel || !button) return;
    const box = button.getBoundingClientRect(), { offsetWidth: width, offsetHeight: height } = panel;
    panel.style.left = Math.max(8, Math.min(box.left, window.innerWidth - width - 8)) + "px";
    panel.style.top = Math.max(8, Math.min(box.bottom + 9, window.innerHeight - height - 8)) + "px";
  }
  const keepField = (e: React.MouseEvent) => { if (editing) e.preventDefault(); };
  function menuButton(name: Menu, label: string, value: ReactNode, disabled = !!reason, ownReason = "") {
    return <button type="button" className={"table-format-trigger" + (name === "typeface" ? " table-typeface-trigger icon-button" : "")}
      aria-label={label} title={ownReason || label}
      disabled={disabled} aria-haspopup="menu" aria-expanded={false} onMouseDown={keepField}
      onClick={e => {
        const button = e.currentTarget, root = button.closest<HTMLElement>(".table-format-controls")!;
        const wasOpen = button.getAttribute("aria-expanded") === "true";
        close(root, wasOpen);
        if (wasOpen || !visible) return;
        button.setAttribute("aria-expanded", "true");
        const panel = root.querySelector<HTMLDivElement>(`[data-format-menu="${name}"]`)!;
        panel.hidden = false;
        if (name === "typeface") { typefaceTargets.set(root, model.typefaceKey); loadTypefaceMenu(); }
        place(root);
        (panel.querySelector<HTMLButtonElement>('[aria-checked="true"]:not(:disabled)') ??
          panel.querySelector<HTMLButtonElement>("button:not(:disabled)") ?? panel).focus();
      }}>{value}<span className="tooltip">{ownReason || reason || label}</span></button>;
  }
  function toggle(kind: "bold" | "strike", label: string, value: string) {
    return <button className="table-format-trigger" aria-label={label} aria-pressed={state[kind]} title={label}
      disabled={!!reason || !state.hasText} onMouseDown={keepField}
      onClick={e => { model.apply({ kind }); restore(e.currentTarget); }}>
      <span className={"table-format-" + kind}>{value}</span><span className="tooltip">{reason || label}</span>
    </button>;
  }
  function row(label: string, action: () => void, checked?: boolean, shortcut?: string, disabled = false) {
    return <button key={label} role={checked === undefined ? "menuitem" : "menuitemradio"} aria-checked={checked} disabled={disabled}
      onClick={e => {
        close(e.currentTarget.closest<HTMLElement>(".table-format-controls")!, shortcut === undefined);
        action();
      }}>
      <span>{label}</span>{shortcut && <small>{shortcut}</small>}
    </button>;
  }
  function menuPanel(name: Menu, label: string, children: ReactNode) {
    return <div className={"table-format-menu" + (name === "actions" ? " table-format-actions" : name === "typeface" ? " table-typeface-menu" : "")}
      hidden data-format-menu={name} data-cell-text-color={editing && name === "fill" ? "" : undefined} role="menu" tabIndex={-1} aria-label={label}
      onKeyDown={e => {
        e.stopPropagation();
        if (e.key === "Escape") {
          e.preventDefault();
          close(e.currentTarget.closest<HTMLElement>(".table-format-controls")!, true);
          return;
        }
        const keys = ["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft", "Home", "End"];
        if (!keys.includes(e.key)) return;
        e.preventDefault();
        const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
        if (!buttons.length) return;
        const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const index = e.key === "Home" ? 0 : e.key === "End" ? buttons.length - 1
          : (i + (e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
        buttons[index].focus();
      }}>{children}</div>;
  }
  const textReason = reason || (state.hasText ? "" : "Add text first");
  const color = editing ? state.color : state.fill;
  const paint = editing ? cellColor : cellFill;
  const colorLabel = editing ? "Text color" : "Cell fill";
  const os = isMac(navigator.platform) ? "⌘" : "Ctrl+";
  return <div key={menuKey} className="table-format-controls" ref={root => {
    if (!root) return;
    if (typefaceTargets.has(root) && typefaceTargets.get(root) !== model.typefaceKey) close(root);
    const outside = (event: Event) => {
      if (!(event.target instanceof Node) || root.contains(event.target) ||
          !root.querySelector(".table-format-menu:not([hidden])")) return;
      close(root);
      if (editing && event.type === "pointerdown" && !model.commit()) {
        event.preventDefault(); event.stopPropagation(); restore();
      }
    };
    const reposition = () => place(root);
    window.addEventListener("resize", reposition);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside);
    return () => {
      window.removeEventListener("resize", reposition);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside);
    };
  }}>
    <span className="divider" aria-hidden="true" />
    {!readOnly && <>
      {menuButton("fill", editing ? "Text color" : "Fill", <>
        <span className="table-format-chip" data-mixed={color === "mixed"} style={{ background: color === "mixed" ? undefined : paint(color) }} />
        <span aria-hidden="true">⌄</span></>, !!reason || editing && !state.hasText)}
      {menuButton("typeface", "Typeface", <TypefaceLabel face={state.typeface} />, !!textReason, textReason)}
      {menuButton("size", "Text size", <>{state.size === "mixed" ? "Mixed sizes" : TEXT_SIZES.find(s => s.name === state.size)?.label}<span aria-hidden="true">⌄</span></>)}
      {toggle("bold", "Bold", "B")}
      {toggle("strike", "Strikethrough", "S")}
      {editing && link && <button className="table-format-trigger" aria-label="Link" title={link.tooltip}
        aria-pressed={link.pressed} disabled={link.disabled || !!reason} onMouseDown={keepField} onClick={link.run}>
        <LinkGlyph name="link" size={16} /><span className="tooltip">{reason || link.tooltip}</span>
      </button>}
      <ListButton table pressed={state.list} reason={textReason} run={button => { model.apply({ kind: "list", value: "bullet" }); restore(button); }} />
      {menuButton("align", "Align", <>{state.align === "center" ? "Centre" : state.align === "right" ? "Right" :
        state.align === "mixed" ? "Mixed" : "Align"}<span aria-hidden="true">⌄</span></>)}
    </>}
    {cellLevel && !editing && menuButton("actions", "Cell actions", "⋯", !!model.copyReason)}
    {!readOnly && <>
      {menuPanel("fill", colorLabel, <><div className="table-format-heading">{colorLabel}</div>
        <div className="table-format-swatches">{[{ name: undefined, label: "Default" }, ...COLORS].map(({ name, label }) =>
          <button key={label} role="menuitemradio" aria-label={label} title={label} aria-checked={name === color}
            style={{ background: paint(name) }} onClick={e => {
              model.apply({ kind: editing ? "color" : "fill", value: name });
              close(e.currentTarget.closest<HTMLElement>(".table-format-controls")!, true);
            }} />)}</div></>)}
      {menuPanel("typeface", "Typeface", <TypefaceRows face={state.typeface} choose={(event, value) => {
        const root = event.currentTarget.closest<HTMLElement>(".table-format-controls")!;
        const valid = typefaceTargets.has(root) && typefaceTargets.get(root) === model.typefaceKey;
        close(root, valid);
        if (valid) model.apply({ kind: "typeface", value });
      }} />)}
      {menuPanel("size", "Text size", TEXT_SIZES.map(({ name, label }) =>
        row(label, () => model.apply({ kind: "size", value: name }), name === state.size)))}
      {menuPanel("align", "Align", ALIGNMENTS.map(({ name, label }) =>
        row(label, () => model.apply({ kind: "align", value: name === "left" ? undefined : name }), name === state.align)))}
    </>}
    {cellLevel && !editing && menuPanel("actions", "Cell actions", <>
      {row("Copy cells", model.copy, undefined, os + "C", !!model.copyReason)}
      {!readOnly && <>
        {row("Paste into cells", model.paste, undefined, os + "V", !!reason)}
        {row("Export selected cells as CSV", model.export, undefined, os === "⌘" ? "⇧⌘E" : "Ctrl+Shift+E", !!reason)}
      </>}
    </>)}
  </div>;
}
