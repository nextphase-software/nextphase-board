// SPDX-License-Identifier: Apache-2.0
export type ListKind = "bullet" | "number";

export function listItem(line: string) {
  const match = /^((?:  ){0,4})(•|[1-9][0-9]{0,2}\.) /.exec(line);
  if (!match) return null;
  const [, indent, marker] = match;
  const number = marker === "•" ? undefined : Number(marker.slice(0, -1));
  return {
    prefix: match[0], marker, level: 1 + indent.length / 2,
    kind: (number === undefined ? "bullet" : "number") as ListKind, number,
  };
}
