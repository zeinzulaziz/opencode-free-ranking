export const ZEN_URL = "https://opencode.ai/zen/v1/models";
export const AA_BASE = "https://artificialanalysis.ai";
export const AA_MODELS_URL = AA_BASE + "/models";
export const AA_API_URL = AA_BASE + "/api/v2/language/models/free";
export const ARENA_DATASET_URL = "https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset";
export const ARENA_ROWS_URL = "https://datasets-server.huggingface.co/filter?dataset=lmarena-ai%2Fleaderboard-dataset&config=text&split=latest&where=%22category%22%3D%27overall%27";

export function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

function stripDateSuffix(slug) {
  return slug.replace(/-\d{8}$/, "");
}

function stripParamSuffix(slug) {
  return stripDateSuffix(slug).replace(/-\d+b-a\d+b$/, "").replace(/-\d+b$/, "");
}

export function isFreeChatModel(model) {
  if (!model || (model.type !== "chat" && model.type !== "decision")) return false;
  const cost = model.cost && model.cost.text;
  if (!cost || !cost.input || !cost.output) return false;
  return cost.input.price === 0 && cost.output.price === 0;
}

export function candidateAaSlugs(model) {
  const out = [];
  const push = (s) => {
    const v = slugify(s);
    if (v && !out.includes(v)) out.push(v);
  };
  const canonical = model.canonical_id || "";
  const [creator, ...rest] = canonical.split("/");
  const modelPart = rest.join("/");
  const idBase = String(model.id || "").replace(/-free$/, "");
  if (modelPart) {
    push(modelPart);
    push(creator + "-" + modelPart);
    push(stripDateSuffix(slugify(modelPart)));
    if (creator) push(creator + "-" + stripDateSuffix(slugify(modelPart)));
    push(stripDateSuffix(slugify(modelPart)).replace(/-it$/, ""));
    if (creator) push(creator + "-" + stripDateSuffix(slugify(modelPart)).replace(/-it$/, ""));
    push(stripParamSuffix(slugify(modelPart)));
    if (creator) push(creator + "-" + stripParamSuffix(slugify(modelPart)));
  }
  push(idBase);
  push(stripParamSuffix(slugify(idBase)));
  if (creator) push(creator + "-" + slugify(idBase));
  const nameBase = String(model.name || "").replace(/\s+Free$/i, "");
  push(nameBase);
  if (creator) push(creator + "-" + slugify(nameBase));
  push(stripParamSuffix(slugify(nameBase)));
  return out;
}

export function matchAaFromApiList(items, candidates) {
  const bySlug = new Map();
  for (const item of items || []) {
    const slug = item && item.slug;
    const score = item && item.evaluations ? item.evaluations.artificial_analysis_intelligence_index : null;
    if (!slug || typeof score !== "number") continue;
    const prev = bySlug.get(slug);
    if (!prev || score > prev.intelligence) {
      bySlug.set(slug, {
        slug,
        name: item.name || slug,
        url: AA_BASE + "/models/" + slug,
        intelligence: score,
        effort: null,
      });
    }
  }
  for (const slug of candidates || []) {
    const hit = bySlug.get(slug);
    if (hit) return hit;
  }
  return null;
}

export function arenaSlugFromName(name) {
  return slugify(String(name || "").replace(/\s*\([^)]*\)/g, " "));
}

export function matchArenaFromApiList(items, candidates) {
  const bySlug = new Map();
  const register = (key, entry) => {
    if (!key) return;
    const prev = bySlug.get(key);
    if (!prev || entry.rating > prev.rating) bySlug.set(key, entry);
  };
  for (const item of items || []) {
    if (!item || (item.category && item.category !== "overall")) continue;
    const slug = arenaSlugFromName(item.model_name);
    const rating = Number(item.rating);
    if (!slug || !Number.isFinite(rating)) continue;
    const entry = {
      name: String(item.model_name),
      rating: Math.round(rating * 10) / 10,
      votes: Number.isFinite(Number(item.vote_count)) ? Math.round(Number(item.vote_count)) : 0,
      rank: Number.isFinite(Number(item.rank)) ? Math.round(Number(item.rank)) : null,
    };
    register(slug, entry);
    register(stripParamSuffix(slug), entry);
  }
  for (const slug of candidates || []) {
    const hit = bySlug.get(slug);
    if (hit) return hit;
  }
  return null;
}

export function rankModels(models) {
  const providerOf = (x) => x.provider || "zen";
  const ratedAll = models.filter((x) => x.aa && typeof x.aa.intelligence === "number");
  const byProvider = new Map();
  for (const x of ratedAll) {
    const p = providerOf(x);
    if (!byProvider.has(p)) byProvider.set(p, []);
    byProvider.get(p).push(x);
  }
  for (const list of byProvider.values()) {
    list.sort((a, b) => b.aa.intelligence - a.aa.intelligence);
    list.forEach((x, i) => { x.aa.rankAmongFree = i + 1; });
  }
  const tieBreak = (a, b) =>
    providerOf(a).localeCompare(providerOf(b)) || String(a.id).localeCompare(String(b.id));
  const rated = [...ratedAll].sort((a, b) => b.aa.intelligence - a.aa.intelligence || tieBreak(a, b));
  const unrated = models.filter((x) => !(x.aa && typeof x.aa.intelligence === "number"));
  const arenaFallback = unrated
    .filter((x) => x.arena && typeof x.arena.rating === "number")
    .sort((a, b) => b.arena.rating - a.arena.rating || (b.context || 0) - (a.context || 0) || tieBreak(a, b));
  const rest = unrated
    .filter((x) => !(x.arena && typeof x.arena.rating === "number"))
    .sort((a, b) => (b.context || 0) - (a.context || 0) || tieBreak(a, b));
  return [...rated, ...arenaFallback, ...rest];
}


export function findLostScores(prevModels, currentModels) {
  const keyOf = (m) => m.key || m.id;
  const currentById = new Map((currentModels || []).map((m) => [keyOf(m), m]));
  const lost = [];
  for (const prev of prevModels || []) {
    const prevScore = prev.aa && typeof prev.aa.intelligence === "number" ? prev.aa.intelligence : null;
    if (prevScore === null) continue;
    const current = currentById.get(keyOf(prev));
    if (!current) continue;
    const currentScore = current.aa && typeof current.aa.intelligence === "number" ? current.aa.intelligence : null;
    if (currentScore === null) lost.push({ id: keyOf(prev), prevIntelligence: prevScore });
  }
  return lost;
}

export function normalizeZenModel(model) {
  const caps = model.capabilities || {};
  const modalities = model.modalities || {};
  return {
    id: model.id,
    key: "zen:" + model.id,
    provider: "zen",
    providerId: model.id,
    displayId: "opencode/" + model.id,
    name: model.name || model.id,
    description: model.description || "",
    canonicalId: model.canonical_id || null,
    family: model.family || null,
    openWeights: Boolean(model.open_weights),
    context: model.limit && model.limit.context ? model.limit.context : 0,
    outputLimit: model.limit && model.limit.output ? model.limit.output : 0,
    inputModalities: modalities.input || [],
    outputModalities: modalities.output || [],
    reasoning: Boolean(caps.reasoning && caps.reasoning.supported),
    tools: Boolean(caps.tools && caps.tools.supported),
    structuredOutput: Boolean(caps.structured_output),
    releaseDate: model.release_date || null,
    lastUpdated: model.last_updated || null,
    aa: null,
    arena: null,
    deltaIntelligence: null,
    isNew: false,
  };
}

export const OPENROUTER_URL = "https://openrouter.ai/api/v1/models";

export function isFreeOpenRouterModel(model) {
  if (!model || typeof model.id !== "string") return false;
  if (model.id.startsWith("~")) return false;
  if (!model.id.endsWith(":free")) return false;
  const pricing = model.pricing || {};
  const prompt = Number(pricing.prompt);
  const completion = Number(pricing.completion);
  if (!Number.isFinite(prompt) || !Number.isFinite(completion)) return false;
  if (prompt !== 0 || completion !== 0) return false;
  const modality = (model.architecture && model.architecture.modality) || "";
  const output = modality.split("->")[1] || "";
  return output === "text";
}

export function normalizeOpenRouterModel(model) {
  const modality = (model.architecture && model.architecture.modality) || "";
  const parts = modality.split("->");
  const inputs = parts[0] ? parts[0].split("+").filter(Boolean) : [];
  const params = model.supported_parameters || [];
  const releaseDate = model.created ? new Date(model.created * 1000).toISOString().slice(0, 10) : null;
  return {
    id: model.id,
    key: "openrouter:" + model.id,
    provider: "openrouter",
    providerId: model.id,
    displayId: "openrouter/" + model.id,
    name: model.name || model.id,
    description: model.description || "",
    canonicalId: model.canonical_slug || null,
    family: null,
    openWeights: Boolean(model.is_open_weight),
    context: model.context_length || 0,
    outputLimit: 0,
    inputModalities: inputs,
    outputModalities: ["text"],
    reasoning: params.includes("reasoning"),
    tools: params.includes("tools"),
    structuredOutput: params.includes("response_format") || params.includes("structured_outputs"),
    releaseDate,
    lastUpdated: null,
    aa: null,
    arena: null,
    deltaIntelligence: null,
    isNew: false,
  };
}

export const SOURCE_NOTICE = "<!-- SOURCE TEMPLATE: edit this file, then run `npm run build` to write the deployable index.html (CSS, data, and JS inlined). -->";
export const BUILT_NOTICE = "<!-- GENERATED FILE: built from index.template.html by `npm run build`. Edit the template and rebuild, not this file. -->";

export const CSS_TAG = '<link rel="stylesheet" href="assets/styles.css">';
export const APP_TAG = '<script src="assets/app.js" defer></script>';
export const DATA_MARKER = "/*__BUILD_DATA__*/";

function scriptSafe(source) {
  return String(source).replace(/<\/script/gi, "<\\/script");
}

// Satu file HTML: CSS di head, lalu data dan JS inline di akhir body,
// jadi satu kunjungan hanya butuh satu request.
export function buildHtml(template, { css, js, data }) {
  const html = String(template);
  for (const needle of [CSS_TAG, APP_TAG, DATA_MARKER]) {
    const count = html.split(needle).length - 1;
    if (count !== 1) throw new Error("Template harus memuat tepat satu " + needle + " (ditemukan " + count + ")");
  }
  if (/<\/style/i.test(css)) throw new Error("CSS memuat </style sehingga tidak bisa di-inline");
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return html
    .replace(SOURCE_NOTICE, () => BUILT_NOTICE)
    .replace(CSS_TAG, () => "<style>" + css + "</style>")
    .replace(APP_TAG, () => "")
    .replace(DATA_MARKER, () => "window.__ZENFREE_DATA__ = " + json + ";\n" + scriptSafe(js));
}
