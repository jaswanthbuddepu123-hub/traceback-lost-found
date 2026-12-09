import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "../src/app.js";
import { FakeRepository } from "./helpers/fakes.js";

const PUBLIC_DIR = fileURLToPath(new URL("../public/", import.meta.url));

async function filesUnder(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await filesUnder(fullPath));
    else files.push(fullPath);
  }
  return files;
}

test("static app shell is semantic, external-only, safe, and lightweight", async () => {
  const files = await filesUnder(PUBLIC_DIR);
  const indexPath = path.join(PUBLIC_DIR, "index.html");
  const html = await readFile(indexPath, "utf8");
  const css = await readFile(path.join(PUBLIC_DIR, "styles.css"), "utf8");
  const mainSource = await readFile(path.join(PUBLIC_DIR, "js", "main.js"), "utf8");
  const viewsSource = await readFile(path.join(PUBLIC_DIR, "js", "views.js"), "utf8");
  assert.match(html, /<html\b[^>]*\blang="en"/i);
  assert.match(html, /<a\b[^>]*class="skip-link"[^>]*href="#main-content"/i);
  assert.match(html, /<header\b/i);
  assert.match(html, /<nav\b[^>]*aria-label="Primary"/i);
  assert.match(html, /<footer\b/i);
  assert.equal((html.match(/<main\b[^>]*id="main-content"/gi) || []).length, 1);
  assert.match(html, /id="global-status"[^>]*role="status"[^>]*aria-live="polite"/i);
  assert.match(mainSource, /"aria-current": "page"/);
  assert.match(mainSource, /location\.hash === "#main-content"/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /#item-photo:focus-visible \+ \.upload-box/);
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)/);
  assert.match(css, /\.site-header\{position:sticky/);
  assert.match(viewsSource, /id:\s*"item-photo"[\s\S]*?name:\s*"image"[\s\S]*?accept:\s*"image\/jpeg,image\/png,image\/webp"/);
  assert.match(viewsSource, /el\("label",\s*\{\s*htmlFor:\s*"item-photo",\s*className:\s*"upload-box"/);
  assert.match(viewsSource, /upload:\s*\[/);
  assert.match(viewsSource, /textContent:\s*"Remove photo"/);
  assert.match(mainSource, /body\.append\(imageInput\.name,\s*file\)/);
  assert.match(mainSource, /URL\.createObjectURL\(file\)/);
  assert.match(mainSource, /URL\.revokeObjectURL\(previewUrl\)/);
  assert.match(mainSource, /event\.key !== "Enter" && event\.key !== " "/);
  assert.doesNotMatch(html, /<style\b/i);
  assert.doesNotMatch(html, /\sstyle\s*=/i);
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.equal(scripts.length, 1);
  assert.match(scripts[0][1], /\bsrc="\/js\/main\.js"/i);
  assert.equal(scripts[0][2].trim(), "");
  assert.doesNotMatch(html, /\b(?:src|href)=["']https?:\/\//i);

  const forbidden = /\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\s*\(|new\s+Function\s*\(|localStorage|sessionStorage)/i;
  let totalBytes = 0;
  let allSource = "";
  for (const file of files) {
    const extension = path.extname(file).toLowerCase();
    assert.equal([".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".woff", ".woff2", ".ttf", ".otf"].includes(extension), false);
    const info = await stat(file);
    totalBytes += info.size;
    const content = await readFile(file, "utf8");
    allSource += `${content}\n`;
    assert.doesNotMatch(content, forbidden, `${path.relative(PUBLIC_DIR, file)} contains an unsafe DOM API`);
  }
  assert.ok(totalBytes < 150 * 1024, `public/ is ${totalBytes} bytes`);
  assert.doesNotMatch(allSource, /\b(?:hiddenTraits|attemptHistory|grade|verdict)\b/i);
});

test("Express serves the shell, JavaScript, and CSS with same-origin CSP", async () => {
  const app = createApp({
    repository: new FakeRepository(),
    sessionSecret: "frontend-static-test-secret",
    enabledDemoLogin: true
  });
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    const home = await fetch(`${baseUrl}/`);
    assert.equal(home.status, 200);
    const policy = home.headers.get("content-security-policy") || "";
    assert.match(policy, /script-src 'self'/);
    assert.match(policy, /style-src 'self'/);
    assert.match(policy, /img-src 'self' data: blob:/);
    assert.match(policy, /base-uri 'self'/);
    assert.match(policy, /form-action 'self'/);

    const javascript = await fetch(`${baseUrl}/js/main.js`);
    assert.equal(javascript.status, 200);
    assert.match(javascript.headers.get("content-type") || "", /javascript/i);
    assert.match(await javascript.text(), /renderFeed/);

    const stylesheet = await fetch(`${baseUrl}/styles.css`);
    assert.equal(stylesheet.status, 200);
    assert.match(stylesheet.headers.get("content-type") || "", /text\/css/i);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
