# 0001 — Dependency and toolchain contract

CONTRACT VERSION: 0001 toolchain v7 (2026-12-01)

Status: Draft for [0001-W28 v1](../briefs/0001-W28-typefaces-and-lists.md). When accepted it replaces [toolchain v6](0001-toolchain-v6.md). Every rule of v6 still applies except the changes below. Node 26.13.0 and npm 11.20.0 stay.

## 1. Three font packages

`apps/web`'s `dependencies` gain, exact, licence **OFL-1.1**, no dependencies of their own: `@fontsource/caveat` **5.3.0**, `@fontsource/jetbrains-mono` **5.3.0**, `@fontsource/source-serif-4` **5.3.1**. Nothing else in any manifest changes. The app imports none of their files from JavaScript; `scripts/build-web.mjs` copies from them.

## 2. Lock, inventory and notices

- The accepted lock is [0001-dependency-lock-v6.json](0001-dependency-lock-v6.json), SHA-256 `7014cd0820f687c635689093e71abb547f95184685b81bdc308d3433f54823d4`. The root `package-lock.json` is byte-identical to it. It is v5's plus the three packages and the three dependency lines, made with the pinned npm by

```sh
npm install -w nextphase-board-web --save-exact @fontsource/caveat@5.3.0 @fontsource/jetbrains-mono@5.3.0 @fontsource/source-serif-4@5.3.1 --ignore-scripts --no-audit --no-fund
```

- [Inventory v6](0001-dependency-inventory-v6.json) is v5's plus the three packages (`artifacts` `["web"]`, class `shipped`) and the `apps/web` dependency lines: 220 entries, 116 installed, 26 shipped.
- The web notices become [runtime notices v4](0001-runtime-notices-v4.txt) (switch off: v1 plus the three licences) and [runtime notices v5](0001-runtime-notices-v5.txt) (switch on: v3 plus the three licences). `build-web.mjs` copies v4 or v5; server notices (v2) are unchanged.
- `check-notices.mjs` reads lock v6 and inventory v6, and compares the web notices with v4 and v5 in place of v1 and v3. The metadata skip covers only an absent metadata file; a missing artifact, font or stylesheet fails. It also checks that each copied font package is in inventory v6 as `web`, with its licence file's hash, and, when `apps/web/dist` exists, that `fonts/` and `fonts.css` hold exactly the files and rules of section 3. `npm run audit:licenses` is run after `npm run build`; it passes for either notices variant, and X14-W5 runs the same check for both.

## 3. Fonts in the web build

For each package, at weights 400 and 700, style normal, and style italic for the two packages that have it, and for every subset in the package's `<weight>.css` / `<weight>-italic.css`:

- the `.woff2` is copied to `<out>/fonts/<file name>`;
- `<out>/fonts.css` holds one `@font-face` per file, in package, weight, style, subset order, taken from the package's own CSS: the same `unicode-range`, `font-weight` and `font-style`, `font-family` replaced by `Board Bookish` (Source Serif 4), `Board Technical` (JetBrains Mono) or `Board Scribbled` (Caveat), `src: url("/fonts/<file name>") format("woff2")` only, `font-display: swap`, and `size-adjust: 94%` for Technical and `120%` for Scribbled.

`apps/web/index.html` gains `<link rel="stylesheet" href="/fonts.css">` after the `style.css` link. Both builds (application and fixtures) do this. `serve-web.mjs` serves `.woff2` as `font/woff2`. The content security policy is unchanged: `default-src 'self'` covers fonts. No font is fetched from another host.
