// SPDX-License-Identifier: Apache-2.0
import { readFile, readdir, stat } from "node:fs/promises";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { basename, resolve } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (path) => readFile(resolve(root, path), "utf8");
const json = async (path) => JSON.parse(await read(path));
assert.equal(await read("package-lock.json"), await read("docs/architecture/0001-dependency-lock-v6.json"),
  "Dependency lock differs from accepted contract");
const inventory = await json("docs/architecture/0001-dependency-inventory-v6.json");
const webNotices = await read("docs/architecture/0001-runtime-notices-v4.txt");
const teamNotices = await read("docs/architecture/0001-runtime-notices-v5.txt");
const runtimeNotices = await read("docs/architecture/0001-runtime-notices-v2.txt");
const trim = (text) => text.replace(/(?:\n[ \t]*)+$/, "");

const fontPackages = [
  { name: "caveat", family: "Board Scribbled", adjust: "120%", styles: ["normal"] },
  { name: "jetbrains-mono", family: "Board Technical", adjust: "94%", styles: ["normal", "italic"] },
  { name: "source-serif-4", family: "Board Bookish", styles: ["normal", "italic"] },
];

export async function fontAssets() {
  const files = new Map();
  const rules = [];
  for (const { name, family, adjust, styles } of fontPackages) {
    const entry = inventory.entries.find(e => e.name === "@fontsource/" + name);
    assert(entry?.artifacts.includes("web") && entry.declaredLicense === "OFL-1.1", "Unreviewed font package: " + name);
    const folder = resolve(root, entry.path);
    for (const { file, sha256 } of entry.licenseFiles) {
      assert.equal(createHash("sha256").update(await readFile(resolve(folder, file))).digest("hex"), sha256,
        "Font licence differs from inventory: " + name);
    }
    for (const weight of [400, 700]) for (const style of styles) {
      const css = await readFile(resolve(folder, weight + (style === "italic" ? "-italic" : "") + ".css"), "utf8");
      const faces = [...css.matchAll(/@font-face\s*\{([^}]+)\}/g)];
      assert(faces.length, "Missing package font rules: " + name);
      for (const [, face] of faces) {
        const file = /url\(\.\/files\/([\w-]+\.woff2)\)/.exec(face)?.[1];
        const range = /unicode-range:\s*([^;]+);/.exec(face)?.[1];
        assert(file && range && !files.has(file), "Invalid package font rule: " + name);
        files.set(file, resolve(folder, "files", file));
        rules.push([
          "@font-face {", `  font-family: "${family}";`, `  font-style: ${style};`, `  font-weight: ${weight};`,
          `  src: url("/fonts/${file}") format("woff2");`, "  font-display: swap;", `  unicode-range: ${range};`,
          ...(adjust ? [`  size-adjust: ${adjust};`] : []), "}",
        ].join("\n"));
      }
    }
  }
  return { files, css: rules.join("\n\n") + "\n" };
}

export async function checkFonts(out) {
  const { files, css } = await fontAssets();
  assert.equal(await readFile(resolve(out, "fonts.css"), "utf8"), css, "Distributed font rules differ");
  assert.deepEqual((await readdir(resolve(out, "fonts"))).sort(), [...files.keys()].sort(), "Distributed font files differ");
  for (const [file, original] of files) {
    assert((await readFile(resolve(out, "fonts", file))).equals(await readFile(original)), "Distributed font differs: " + file);
  }
}

function packages(meta, artifact) {
  const entries = new Map();
  for (const input of Object.keys(meta.inputs)) {
    if (!input.includes("node_modules/")) continue;
    const absolute = resolve(root, input);
    const entry = inventory.entries.find((entry) =>
      absolute.startsWith(resolve(root, entry.path) + "/"));
    assert(entry?.artifacts.includes(artifact), "Unreviewed bundle input: " + input);
    entries.set(entry.path, entry);
  }
  return [...entries.values()].sort((a, b) => a.name.localeCompare(b.name, "en"));
}

export async function serverNotices(meta, artifact) {
  let output = `Third-party notices for ${artifact.toUpperCase()}\n\n`;
  for (const entry of packages(meta, artifact)) {
    const folder = resolve(root, entry.path);
    const files = (await readdir(folder)).filter((file) => /^(?:licen[sc]e|copying)(?:\.|$)/i.test(file)).sort();
    assert(files.length, "Bundled package has no licence file: " + entry.name);
    output += `===== ${entry.name} ${entry.version} =====\nDeclared licence: ${entry.declaredLicense}\n`;
    for (const file of files) {
      const bytes = await readFile(resolve(folder, file));
      const accepted = entry.licenseFiles.find((item) => item.file === file);
      assert.equal(createHash("sha256").update(bytes).digest("hex"), accepted?.sha256,
        "Licence text differs from inventory: " + entry.name);
      output += bytes.toString("utf8").replace(/\r\n?/g, "\n") + "\n";
    }
    output += "\n";
  }
  return output;
}

export async function checkBundle(meta, out) {
  // Older builds used the app folder as their working directory. New builds
  // record paths relative to the workspace root.
  packages(meta, "web");
  await checkFiles(out, ["index.html", "style.css", ...Object.keys(meta.outputs).map(file => basename(file))]);
  assert.equal(await readFile(resolve(out, "THIRD_PARTY_NOTICES.txt"), "utf8"),
    Object.keys(meta.inputs).some((input) => input.includes("node_modules/@supabase/auth-js/")) ? teamNotices : webNotices,
    "Distributed web notices differ");
}

export async function checkServerBundle(meta, out, artifact) {
  await checkFiles(out, [artifact + ".mjs"]);
  const file = resolve(out, artifact.toUpperCase() + "_NOTICES.txt");
  const generated = await serverNotices(meta, artifact);
  assert.equal(trim(await readFile(file, "utf8")), trim(generated), "Server notices differ from bundle");
  const header = `Third-party notices for ${artifact.toUpperCase()}`;
  const section = runtimeNotices.slice(runtimeNotices.indexOf(header)).split(/\n(?=Third-party notices for )/)[0];
  assert.equal(trim(generated), trim(section), "Server notices differ from accepted runtime notices");
}

async function checkFiles(out, files) {
  for (const file of files) assert((await stat(resolve(out, file))).isFile(), "Missing distributed file: " + file);
}

export async function auditArtifacts() {
  for (const artifact of ["web", "node", "worker"]) {
    const out = resolve(root, artifact === "web" ? "apps/web/dist" : "apps/server/dist");
    let meta;
    try {
      meta = JSON.parse(await readFile(resolve(out, artifact === "web" ? "meta.json" : artifact + ".meta.json"), "utf8"));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      if (artifact === "web") {
        const existing = await readdir(out).catch(error => {
          if (error.code === "ENOENT") return undefined;
          throw error;
        });
        if (existing) await checkFonts(out);
      }
      continue;
    }
    if (artifact === "web") {
      await checkBundle(meta, out);
      await checkFonts(out);
    } else await checkServerBundle(meta, out, artifact);
  }
  console.log("Accepted lock, runtime inventory and complete distributed notices verified.");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await auditArtifacts();
