import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { buildHtml } from "./lib.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const TEMPLATE = path.join(ROOT, "index.template.html");
export const PAGE = path.join(ROOT, "index.html");
export const CSS = path.join(ROOT, "assets", "styles.css");
export const APP = path.join(ROOT, "assets", "app.js");
export const DATA = path.join(ROOT, "data", "data.json");

export async function buildPage() {
  const [template, css, js, rawData] = await Promise.all([
    readFile(TEMPLATE, "utf8"),
    readFile(CSS, "utf8"),
    readFile(APP, "utf8"),
    readFile(DATA, "utf8"),
  ]);
  const data = JSON.parse(rawData);
  const html = buildHtml(template, { css, js, data });
  await writeFile(PAGE, html, "utf8");
  return { bytes: Buffer.byteLength(html), models: Array.isArray(data.models) ? data.models.length : 0 };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildPage()
    .then((r) => console.log("Wrote index.html |", r.bytes, "bytes |", r.models, "models"))
    .catch((e) => { console.error(e); process.exit(1); });
}
