export const ZEN_URL = "https://opencode.ai/zen/v1/models";
export const AA_BASE = "https://artificialanalysis.ai";
export const AA_MODELS_URL = AA_BASE + "/models";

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

export function decodeAaHtml(html) {
  return String(html || "").replace(/\\"/g, '"');
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

export function extractAaIntelligence(html, targetSlug) {
  const dec = decodeAaHtml(html);
  const objRe = new RegExp('"id":"' + UUID + '","slug":"([^"]+)","name":"([^"]+)"', "g");
  let best = null;
  let m;
  while ((m = objRe.exec(dec)) !== null) {
    if (m[1] !== targetSlug) continue;
    const chunk = dec.slice(m.index, m.index + 7000);
    const intel = chunk.match(/"intelligenceIndex":([0-9.]+|null)/);
    if (!intel || intel[1] === "null") continue;
    const effort = chunk.match(/"effort":\{"slug":"([^"]+)"/);
    const value = Number(intel[1]);
    if (!best || value > best.intelligence) {
      best = { slug: m[1], name: m[2], intelligence: value, effort: effort ? effort[1] : null };
    }
  }
  return best;
}

export function extractAaCatalog(html) {
  const dec = decodeAaHtml(html);
  const seen = new Map();
  const re = /"slug":"([^"]+)","name":"([^"]+)","deprecated":(true|false)/g;
  let m;
  while ((m = re.exec(dec)) !== null) {
    if (!seen.has(m[1])) seen.set(m[1], { slug: m[1], name: m[2], deprecated: m[3] === "true" });
  }
  return [...seen.values()];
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
