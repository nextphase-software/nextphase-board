// SPDX-License-Identifier: Apache-2.0
import type { ItemV12 } from "nextphase-board-rules/document.ts";
import type { Rectangle } from "nextphase-board-rules/objects/registry.ts";
import type { ConnectorLayout } from "./connectors.ts";
import type { TableLayout, TableSelection } from "./table.ts";
import type { RunStyle } from "./text-runs.ts";

export type ResolvedItem = ItemV12 & Rectangle & { displayHeight: number; firstLine?: {right:number;centerY:number}; connectorLayout?: ConnectorLayout; tableLayout?: TableLayout; tableSelection?: TableSelection };
export const TEXT_INSET = 20;
export const TEXT_LAYOUT = {
  fontFamily: "system-ui",
  fontSize: 18,
  lineHeight: 1.45,
  wrap: "word",
} as const;

let metricsContext: CanvasRenderingContext2D | null | undefined;
export function baselineOffset(size: number, { family, bold, italic }: RunStyle) {
  if (!family || family === TEXT_LAYOUT.fontFamily || typeof document === "undefined") return 0;
  metricsContext ??= document.createElement("canvas").getContext("2d");
  if (!metricsContext) return 0;
  const shift = (family: string, weight: number, style: string) => {
    metricsContext!.font = `${style} ${weight} ${size}px ${family}`;
    const metrics = metricsContext!.measureText("M");
    return ((metrics.fontBoundingBoxAscent ?? size * 0.91) - (metrics.fontBoundingBoxDescent ?? size * 0.21)) / 2;
  };
  return shift(TEXT_LAYOUT.fontFamily, 400, "normal") - shift(family, bold ? 700 : 400, italic ? "italic" : "normal");
}

type HeightBounds = { y: number; height: number };

export function allowedHeight(y: number): number {
  return Math.min(2000, 1000000 - y);
}

export function neededHeight(lineCount: number, fontSize: number = TEXT_LAYOUT.fontSize): number {
  return Math.ceil(Math.max(1, lineCount) * fontSize * TEXT_LAYOUT.lineHeight) +
    2 * TEXT_INSET;
}

export function savedHeight(object: HeightBounds, lineCount: number, fontSize: number = TEXT_LAYOUT.fontSize): number {
  return Math.min(allowedHeight(object.y), Math.max(object.height, neededHeight(lineCount, fontSize)));
}

// The same bound applies to a browser's display-only extra height. Neither
// calculation mutates saved geometry; only a committed text edit adopts it.
export function displayHeight(object: HeightBounds, lineCount: number, fontSize: number = TEXT_LAYOUT.fontSize): number {
  return savedHeight(object, lineCount, fontSize);
}
