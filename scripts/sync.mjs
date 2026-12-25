import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  ZEN_URL, AA_API_URL, AA_MODELS_URL, OPENROUTER_URL, ARENA_ROWS_URL, ARENA_DATASET_URL,
  isFreeChatModel, isFreeOpenRouterModel, candidateAaSlugs, matchAaFromApiList, matchArenaFromApiList,
  rankModels, normalizeZenModel, normalizeOpenRouterModel, findLostScores,
} from "./lib.mjs";
import { buildPage } from "./build.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(ROOT, "data", "data.json");
const UA = "zen-free-ranking/1.0 (+https://github.com/zeinzulaziz/opencode-free-ranking)";
const TIMEOUT_MS = 20000;
const MAX_AA_PAGES = 10;
const ARENA_PAGE_SIZE = 100;
const MAX_ARENA_PAGES = 20;

async function fetchJson(url, headers, tries = 3, timeoutMs = TIMEOUT_MS) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: ctrl.signal, headers: { "user-agent": UA, accept: "application/json", ...(headers || {}) } });
      clearTimeout(timer);
      if (!res.ok) throw new Error(url + " -> HTTP " + res.status);
      return await res.json();
    } catch (e) {
      clearTimeout(timer);
      lastErr = e;
      if (i < tries - 1) await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
  }
  throw lastErr;
}

async function fetchAaModels(apiKey) {
  const items = [];
  for (let page = 1; page <= MAX_AA_PAGES; page++) {
    const body = await fetchJson(AA_API_URL + "?page=" + page, { "x-api-key": apiKey });
    const data = Array.isArray(body.data) ? body.data : [];
    items.push(...data);
    const pagination = body.pagination || {};
    if (!pagination.has_more) break;
    if (page === MAX_AA_PAGES) throw new Error("AA API pagination exceeds cap of " + MAX_AA_PAGES + " pages");
  }
  return items;
}

async function fetchArenaPage(page) {
  const offset = page * ARENA_PAGE_SIZE;
  // The HF datasets-server filter endpoint is slow (single pages took >20s in
  // Actions and aborted); give Arena fetches a longer timeout.
  const body = await fetchJson(ARENA_ROWS_URL + "&offset=" + offset + "&length=" + ARENA_PAGE_SIZE, null, 3, 60000);
  return body;
}

async function fetchArenaRows() {
  const first = await fetchArenaPage(0);
  const firstRows = Array.isArray(first.rows) ? first.rows : [];
  const total = typeof first.num_rows_total === "number" ? first.num_rows_total : null;
  if (firstRows.length === 0) return [];
  if (total !== null && total > MAX_ARENA_PAGES * ARENA_PAGE_SIZE) {
    throw new Error("Arena rows exceed cap of " + MAX_ARENA_PAGES + " pages");
  }
  const pageCount = total !== null ? Math.ceil(total / ARENA_PAGE_SIZE) : MAX_ARENA_PAGES;
  // Fetch the remaining pages in parallel instead of sequentially.
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, pageCount - 1) }, (_, i) => fetchArenaPage(i + 1))
  );
  const items = [];
  for (const r of firstRows) if (r && r.row) items.push(r.row);
  for (const body of rest) {
    const rows = Array.isArray(body.rows) ? body.rows : [];
    for (const r of rows) if (r && r.row) items.push(r.row);
  }
  return items;
}

async function previousData() {
  if (!existsSync(OUT)) return null;
  try { return JSON.parse(await readFile(OUT, "utf8")); } catch { return null; }
}

async function main() {
  const aaKey = process.env.AA_API_KEY;
  if (!aaKey) {
    console.error("AA_API_KEY is not set. Scores come from the official free Artificial Analysis API only (no scraping); create a free account at https://artificialanalysis.ai/api-reference, generate a key, and set it as a GitHub Actions secret.");
    process.exit(1);
  }

  const zen = await fetchJson(ZEN_URL);
  const all = Array.isArray(zen.data) ? zen.data : [];
  const zenFree = all.filter(isFreeChatModel).map(normalizeZenModel);
  console.log("Free Zen models (price 0):", zenFree.length);

  const orAll = await fetchJson(OPENROUTER_URL);
  const orList = Array.isArray(orAll.data) ? orAll.data : [];
  const orFree = orList.filter(isFreeOpenRouterModel).map(normalizeOpenRouterModel);
  console.log("Free OpenRouter models (:free, price 0):", orFree.length);

  const entries = [
    ...zenFree.map((model) => ({ model, raw: all.find((x) => x.id === model.id) || {} })),
    ...orFree.map((model) => ({ model, raw: orList.find((x) => x.id === model.id) || {} })),
  ];
  const free = entries.map((e) => e.model);

  const aaItems = await fetchAaModels(aaKey);
  console.log("AA free API models read:", aaItems.length);

  let arenaItems = [];
  try {
    arenaItems = await fetchArenaRows();
    console.log("Arena (LMArena) rows read:", arenaItems.length);
  } catch (e) {
    console.warn("Warning: Arena fetch failed, continuing without Arena ratings:", e && e.message ? e.message : e);
  }

  const prev = await previousData();
  const prevById = new Map(((prev && prev.models) || []).map((m) => [m.key || ((m.provider || "zen") + ":" + m.id), m]));

  for (const { model, raw } of entries) {
    const candidates = candidateAaSlugs({
      id: String(raw.id || model.id).replace(/:free$/, "").replace(/-free$/, ""),
      name: model.name,
      canonical_id: raw.canonical_id || raw.canonical_slug || model.canonicalId || "",
    });
    const matched = matchAaFromApiList(aaItems, candidates);
    if (matched) {
      const p = prevById.get(model.key);
      model.aa = matched;
      model.deltaIntelligence = p && p.aa && typeof p.aa.intelligence === "number"
        ? Math.round((matched.intelligence - p.aa.intelligence) * 100) / 100 : null;
      model.isNew = !p;
      console.log(model.id, "-> AA", matched.slug, matched.intelligence);
    } else {
      model.isNew = !prevById.has(model.key);
      console.log(model.id, "-> not rated by AA yet");
    }
    const arenaMatched = matchArenaFromApiList(arenaItems, candidates);
    if (arenaMatched) {
      model.arena = arenaMatched;
      console.log(model.id, "-> Arena", arenaMatched.name, arenaMatched.rating);
    }
  }

  const ranked = rankModels(free);
  const lostScores = findLostScores(prev && prev.models, ranked);
  if (lostScores.length > 0) {
    console.warn("Warning: the following models had a score yesterday but have none today (AA API shape or slug change suspected); continuing anyway:");
    for (const lost of lostScores) console.warn(" -", lost.id, "prev", lost.prevIntelligence);
  }
  const ratedCount = ranked.filter((m) => m.aa).length;
  const out = {
    generatedAt: new Date().toISOString(),
    sources: { zen: ZEN_URL, openrouter: OPENROUTER_URL, artificialAnalysis: AA_API_URL, attribution: AA_MODELS_URL, arena: ARENA_DATASET_URL },
    summary: {
      total: ranked.length,
      rated: ratedCount,
      arenaRated: ranked.filter((m) => m.arena).length,
      unrated: ranked.length - ratedCount,
      topModelId: ratedCount ? ranked[0].id : null,
      topProvider: ratedCount ? ranked[0].provider || "zen" : null,
      byProvider: Object.fromEntries(["zen", "openrouter"].map((p) => {
        const list = ranked.filter((m) => (m.provider || "zen") === p);
        return [p, { total: list.length, rated: list.filter((m) => m.aa).length }];
      })),
    },
    models: ranked,
  };
  await mkdir(path.dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(out, null, 2) + "\n", "utf8");
  console.log("Wrote", OUT, "| total", out.summary.total, "rated", out.summary.rated);
  const page = await buildPage();
  console.log("Wrote index.html |", page.bytes, "bytes |", page.models, "models inline");
}

main().catch((e) => { console.error(e); process.exit(1); });
