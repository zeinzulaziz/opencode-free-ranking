export const ZEN_URL = "https://opencode.ai/zen/v1/models";
export const AA_BASE = "https://artificialanalysis.ai";
export const AA_MODELS_URL = AA_BASE + "/models";
export const AA_API_URL = AA_BASE + "/api/v2/language/models/free";

export function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

function stripParamSuffix(slug) {
  return slug.replace(/-\d+b-a\d+b$/, "").replace(/-\d+b$/, "");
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

export function rankModels(models) {
  const rated = models
    .filter((x) => x.aa && typeof x.aa.intelligence === "number")
    .sort((a, b) => b.aa.intelligence - a.aa.intelligence);
  const unrated = models
    .filter((x) => !(x.aa && typeof x.aa.intelligence === "number"))
    .sort((a, b) => (b.context || 0) - (a.context || 0));
  rated.forEach((x, i) => { x.aa.rankAmongFree = i + 1; });
  return [...rated, ...unrated];
}


export function findLostScores(prevModels, currentModels) {
  const currentById = new Map((currentModels || []).map((m) => [m.id, m]));
  const lost = [];
  for (const prev of prevModels || []) {
    const prevScore = prev.aa && typeof prev.aa.intelligence === "number" ? prev.aa.intelligence : null;
    if (prevScore === null) continue;
    const current = currentById.get(prev.id);
    if (!current) continue;
    const currentScore = current.aa && typeof current.aa.intelligence === "number" ? current.aa.intelligence : null;
    if (currentScore === null) lost.push({ id: prev.id, prevIntelligence: prevScore });
  }
  return lost;
}

export function normalizeZenModel(model) {
  const caps = model.capabilities || {};
  const modalities = model.modalities || {};
  return {
    id: model.id,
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
    deltaIntelligence: null,
    isNew: false,
  };
}
