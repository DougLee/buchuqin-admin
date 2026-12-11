import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const SRC = path.join(ROOT, "src");

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (/\.(ts|vue|css|scss)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function stripComments(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

test("ADR-0004: no demo/mock login backdoors in admin src", () => {
  for (const file of walk(SRC)) {
    const code = stripComments(fs.readFileSync(file, "utf8"));
    assert.doesNotMatch(
      code,
      /['"`]\/?auth\/(?:test-login|mock-login)|admin-mock|ALLOW_TEST_LOGIN/,
      `Mock/demo login backdoor found in ${path.relative(ROOT, file)}`,
    );
  }
});

test("Security: every v-html usage must be sanitized via DOMPurify", () => {
  for (const file of walk(SRC).filter((f) => f.endsWith(".vue"))) {
    const raw = fs.readFileSync(file, "utf8");
    const code = stripComments(raw);
    if (/\bv-html\s*=/.test(code)) {
      assert.match(
        raw,
        /DOMPurify\.sanitize/,
        `Unsanitized v-html in ${path.relative(ROOT, file)}`,
      );
    }
  }
});

test("Night role invariant: store manager pickers only query formal building-manager", () => {
  const files = [
    "src/modules/night/stores/pages/NightStoresPage.vue",
    "src/modules/night/stores/pages/NightStoreDetailPage.vue",
  ];
  for (const rel of files) {
    const code = stripComments(fs.readFileSync(path.join(ROOT, rel), "utf8"));
    assert.doesNotMatch(
      code,
      /intern-building-manager/,
      `intern-building-manager must not be selectable in ${rel}`,
    );
  }
});

test("No stale auto-generated MASTER.md design tokens or broken doc references", () => {
  for (const file of walk(SRC)) {
    const raw = fs.readFileSync(file, "utf8");
    assert.doesNotMatch(
      raw,
      /design-system\/.*MASTER\.md|Fira Code/,
      `Stale design-system reference in ${path.relative(ROOT, file)}`,
    );
  }
});
