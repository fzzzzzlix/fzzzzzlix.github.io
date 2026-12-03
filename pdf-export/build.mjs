/*
 * Renders print.html to Felix_Phan_Portfolio.pdf with headless Chromium.
 *
 * Pages are fixed 1280 x 720 sheets laid out by generate.mts, so Paged.js is
 * not injected: its fragmenter would split fixed sheets. Page numbers and the
 * running header are written into each sheet instead.
 *
 * Before printing, every sheet is checked for content that overflows its
 * bounds or sits under the folio, and every image for a failed load.
 */
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { writeFileSync } from "node:fs";

const HERE = dirname(fileURLToPath(import.meta.url));
// Use the project's Playwright if installed, else the machine-wide one.
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require("playwright"); } catch { playwright = require("/opt/node-tools/node_modules/playwright"); }
const { chromium } = playwright;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(pathToFileURL(join(HERE, "print.html")).href, { waitUntil: "load" });
await page.evaluate(async () => {
  await document.fonts.ready;
  await Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))));
});

const problems = await page.evaluate(() => {
  const out = [];
  for (const img of document.images) if (!img.naturalWidth) out.push(`broken image ${img.getAttribute("src")}`);
  document.querySelectorAll(".page").forEach((sheet, i) => {
    const box = sheet.getBoundingClientRect();
    const limit = box.bottom - 44; // keep clear of the folio
    sheet.querySelectorAll(".sheet-body *").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || el.closest(".bleed")) return;
      if (r.bottom > limit + 1 || r.right > box.right - 40 + 1) {
        const txt = (el.textContent || el.getAttribute("src") || "").trim().slice(0, 50);
        out.push(`page ${i + 1}: <${el.tagName.toLowerCase()} class="${el.className}"> overflows (bottom ${Math.round(r.bottom - box.top)}, right ${Math.round(r.right - box.left)}) "${txt}"`);
      }
    });
    // Word economy: no text block over 40 words (script lines and the contents page excepted)
    sheet.querySelectorAll(".sheet-body p, .sheet-body blockquote, .sheet-body li").forEach((el) => {
      if (el.closest(".sp-line, .bp-cell")) return;
      const n = el.textContent.trim().split(/\s+/).length;
      if (n > 40) out.push(`page ${i + 1}: long text block (${n} words) "${el.textContent.trim().slice(0, 40)}"`);
    });
    // Text clipped inside its own box
    sheet.querySelectorAll("p, li, dd, td, th, h1, h2, h3").forEach((el) => {
      if (el.scrollHeight > el.clientHeight + 2 && getComputedStyle(el).overflow !== "visible") out.push(`page ${i + 1}: clipped text "${el.textContent.trim().slice(0, 40)}"`);
    });
  });
  // Deduplicate nested reports: keep the first per page
  const seen = new Set();
  return out.filter((m) => { const k = m.split(":")[0] + m.split("overflows")[0]; if (seen.has(m)) return false; seen.add(m); return true; });
});
writeFileSync(join(HERE, "layout-report.txt"), problems.join("\n") + "\n");
console.log(problems.length ? `layout problems: ${problems.length} (see layout-report.txt)` : "layout: no overflow, no broken images");

await page.pdf({ path: join(HERE, "Felix_Phan_Portfolio.pdf"), printBackground: true, preferCSSPageSize: true, tagged: true });
await browser.close();
console.log("wrote Felix_Phan_Portfolio.pdf");
