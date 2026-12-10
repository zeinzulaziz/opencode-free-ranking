import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  ZEN_URL, AA_BASE, AA_MODELS_URL,
  isFreeChatModel, candidateAaSlugs, extractAaIntelligence, extractAaCatalog,
  rankModels, normalizeZenModel, findLostScores,
} from "./lib.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(ROOT, "data", "data.json");
const UA = "Mozilla/5.0 (compatible; zen-free-ranking/1.0; +https://opencode.ai)";
const TIMEOUT_MS = 20000;

async function fetchText(url, tries = 3) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, { signal: ctrl.signal, headers: { "user-agent": UA, accept: "text/html,application/json" } });
      clearTimeout(timer);
      if (res.status === 404) return { status: 404, text: "" };
      if (!res.ok) throw new Error(url + " -> HTTP " + res.status);
      return { status: res.status, text: await res.text() };
    } catch (e) {
      clearTimeout(timer);
      lastErr = e;
      if (i < tries - 1) await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
  }
  throw lastErr;
}

async function previousData() {
  if (!existsSync(OUT)) return null;
  try { return JSON.parse(await readFile(OUT, "utf8")); } catch { return null; }
}

async function main() {
  const zenRes = await fetchText(ZEN_URL);
  const zen = JSON.parse(zenRes.text);
  const all = Array.isArray(zen.data) ? zen.data : [];
  const free = all.filter(isFreeChatModel).map(normalizeZenModel);
  console.log("Free Zen models (price 0):", free.length);

  const aaHome = await fetchText(AA_MODELS_URL);
  const catalog = new Set(extractAaCatalog(aaHome.text).map((c) => c.slug));
  console.log("AA catalog read:", catalog.size, "slugs");

  const prev = await previousData();
  const prevById = new Map(((prev && prev.models) || []).map((m) => [m.id, m]));

  for (const model of free) {
    const raw = all.find((x) => x.id === model.id) || {};
    const candidates = candidateAaSlugs({ ...raw, name: model.name });
    let matched = null;
    for (const slug of candidates) {
      if (matched) break;
      const url = AA_BASE + "/models/" + slug;
      const page = await fetchText(url, 2).catch(() => ({ status: 0, text: "" }));
      if (page.status !== 200 || !page.text) continue;
      const hit = extractAaIntelligence(page.text, slug);
      if (hit) {
        matched = { slug: hit.slug, name: hit.name, url, intelligence: hit.intelligence, effort: hit.effort };
      }
    }
    if (matched) {
      const p = prevById.get(model.id);
      model.aa = matched;
      model.deltaIntelligence = p && p.aa && typeof p.aa.intelligence === "number"
        ? Math.round((matched.intelligence - p.aa.intelligence) * 100) / 100 : null;
      model.isNew = !p;
      console.log(model.id, "-> AA", matched.slug, matched.intelligence);
    } else {
      model.isNew = !prevById.has(model.id);
      console.log(model.id, "-> not rated by AA yet");
    }
  }

  const ranked = rankModels(free);
  const lostScores = findLostScores(prev && prev.models, ranked);
  if (lostScores.length > 0) {
    console.error("Guardrail: model berikut berskor kemarin tapi sekarang tidak dapat skor AA (kemungkinan format halaman AA berubah):");
    for (const lost of lostScores) console.error(" -", lost.id, "prev", lost.prevIntelligence);
    console.error("Sync dibatalkan, data/data.json tidak ditimpa.");
    process.exit(1);
  }
  const ratedCount = ranked.filter((m) => m.aa).length;
  const out = {
    generatedAt: new Date().toISOString(),
    sources: { zen: ZEN_URL, artificialAnalysis: AA_MODELS_URL },
    summary: {
      total: ranked.length,
      rated: ratedCount,
      unrated: ranked.length - ratedCount,
      topModelId: ratedCount ? ranked[0].id : null,
    },
    models: ranked,
  };
  await mkdir(path.dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(out, null, 2) + "\n", "utf8");
  console.log("Wrote", OUT, "| total", out.summary.total, "rated", out.summary.rated);
}

main().catch((e) => { console.error(e); process.exit(1); });
