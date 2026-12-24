import { test } from "node:test";
import assert from "node:assert/strict";
import { slugify, isFreeChatModel, candidateAaSlugs, rankModels, findLostScores, matchAaFromApiList, matchArenaFromApiList, arenaSlugFromName, isFreeOpenRouterModel, buildHtml, CSS_TAG, APP_TAG, DATA_MARKER } from "./lib.mjs";

test("slugify", () => {
  assert.equal(slugify("MiMo-V2.6-Flash"), "mimo-v2-6-flash");
  assert.equal(slugify("nvidia/nemotron-3.5-super-vl-120b-a12b"), "nvidia-nemotron-3-5-super-vl-120b-a12b");
});

test("isFreeChatModel only price 0 and chat/decision type", () => {
  const free = { type: "chat", cost: { text: { input: { price: 0 }, output: { price: 0 } } } };
  const paid = { type: "chat", cost: { text: { input: { price: 1 }, output: { price: 0 } } } };
  const embed = { type: "embedding", cost: { text: { input: { price: 0 }, output: { price: 0 } } } };
  const decision = { type: "decision", cost: { text: { input: { price: 0 }, output: { price: 0 } } } };
  const noCost = { type: "chat" };
  assert.equal(isFreeChatModel(free), true);
  assert.equal(isFreeChatModel(paid), false);
  assert.equal(isFreeChatModel(embed), false);
  assert.equal(isFreeChatModel(noCost), false);
  assert.equal(isFreeChatModel(decision), true);
});

test("candidateAaSlugs includes canonical and creator candidates", () => {
  const c = candidateAaSlugs({ id: "hy4-flash-free", name: "Hy4 Flash Free", canonical_id: "tencent/hy4-flash" });
  assert.ok(c.includes("hy4-flash"));
  assert.ok(c.includes("tencent-hy4-flash"));
  const n = candidateAaSlugs({ id: "nemotron-3.5-super-vl-free", name: "Nemotron 3.5 Super VL Free", canonical_id: "nvidia/nemotron-3.5-super-vl-120b-a12b" });
  assert.ok(n.includes("nemotron-3-5-super-vl"));
});

test("matchAaFromApiList cocokkan slug persis dan ambil skor tertinggi", () => {
  const items = [
    { slug: "muse-ember-1-1", name: "Muse Ember 1.1 (Max)", evaluations: { artificial_analysis_intelligence_index: 40.76 } },
    { slug: "muse-ember-1-1", name: "Muse Ember 1.1 (High)", evaluations: { artificial_analysis_intelligence_index: 35.1 } },
    { slug: "tanpa-skor", name: "No Score", evaluations: { artificial_analysis_intelligence_index: null } },
  ];
  const hit = matchAaFromApiList(items, ["muse-ember-1-1"]);
  assert.equal(hit.intelligence, 40.76);
  assert.equal(hit.url, "https://artificialanalysis.ai/models/muse-ember-1-1");
  assert.equal(matchAaFromApiList(items, ["tanpa-skor"]), null);
  assert.equal(matchAaFromApiList(items, ["tidak-ada"]), null);
});

test("rankModels: rated on top by score, unrated below by context", () => {
  const models = [
    { id: "a", context: 100, aa: null },
    { id: "b", context: 10, aa: { intelligence: 20 } },
    { id: "c", context: 999, aa: { intelligence: 40 } },
    { id: "d", context: 500, aa: null },
  ];
  const ranked = rankModels(models);
  assert.deepEqual(ranked.map((x) => x.id), ["c", "b", "d", "a"]);
  assert.equal(ranked[0].aa.rankAmongFree, 1);
});

test("matchArenaFromApiList: slug dari nama Arena, strip kualifikasi dalam kurung, hanya kategori overall", () => {
  const items = [
    { model_name: "MiMo-V2.6-Flash", rating: 1451.24, vote_count: 49539, rank: 58, category: "overall" },
    { model_name: "NVIDIA-Nemotron-3-Ultra-550B-A55B (NVFP4)", rating: 1445.7, vote_count: 11320, rank: 68, category: "overall" },
    { model_name: "MiMo-V2.6-Flash", rating: 1600, vote_count: 10, rank: 1, category: "expert" },
    { model_name: "GLM-5.1", rating: "bukan-angka", vote_count: 1, rank: 45, category: "overall" },
    { model_name: "NVIDIA-Nemotron-3.5-Lightning-30B-A3B (NVFP4)", rating: 1329.1, vote_count: 24815, rank: 246, category: "overall" },
  ];
  assert.equal(arenaSlugFromName("NVIDIA-Nemotron-3-Ultra-550B-A55B (NVFP4)"), "nvidia-nemotron-3-ultra-550b-a55b");
  const mimo = matchArenaFromApiList(items, ["mimo-v2-6-flash"]);
  assert.equal(mimo.rating, 1451.2);
  assert.equal(mimo.votes, 49539);
  assert.equal(mimo.rank, 58);
  assert.equal(matchArenaFromApiList(items, ["nvidia-nemotron-3-ultra-550b-a55b"]).rating, 1445.7);
  assert.equal(matchArenaFromApiList(items, ["glm-5-1"]), null);
  assert.equal(matchArenaFromApiList(items, ["glm-5-3"]), null);
  assert.equal(matchArenaFromApiList(items, ["nvidia-nemotron-3-5-lightning"]).rating, 1329.1);
  assert.equal(matchArenaFromApiList(items, candidateAaSlugs({ id: "nvidia/nemotron-3.5-lightning", name: "Nemotron 3.5 Lightning", canonical_id: "nvidia/nemotron-3.5-lightning-30b-a3b" })).rating, 1329.1);
});

test("rankModels: model tanpa AA tapi ada Arena berada di bawah yang terAA, di atas yang tanpa keduanya", () => {
  const models = [
    { id: "plain", context: 999, aa: null, arena: null },
    { id: "arena-low", context: 1, aa: null, arena: { rating: 1300 } },
    { id: "aa", context: 1, aa: { intelligence: 10 }, arena: { rating: 1500 } },
    { id: "arena-high", context: 1, aa: null, arena: { rating: 1450 } },
  ];
  assert.deepEqual(rankModels(models).map((x) => x.id), ["aa", "arena-high", "arena-low", "plain"]);
});

test("findLostScores menandai model yang masih ada tapi kehilangan skor", () => {
  const prev = [
    { id: "a", aa: { intelligence: 30 } },
    { id: "b", aa: { intelligence: 20 } },
    { id: "c", aa: null },
  ];
  const current = [
    { id: "a", aa: null },
    { id: "b", aa: { intelligence: 25 } },
    { id: "c", aa: null },
  ];
  assert.deepEqual(findLostScores(prev, current), [{ id: "a", prevIntelligence: 30 }]);
});

test("isFreeOpenRouterModel: suffix :free, harga 0, output teks, bukan alias router", () => {
  const base = { id: "google/gemma-4-31b-it:free", pricing: { prompt: "0", completion: "0" }, architecture: { modality: "text+image->text" } };
  assert.equal(isFreeOpenRouterModel(base), true);
  assert.equal(isFreeOpenRouterModel({ ...base, id: "~recursive/flint-latest:free" }), false);
  assert.equal(isFreeOpenRouterModel({ ...base, pricing: { prompt: "0.0000005", completion: "0" } }), false);
  assert.equal(isFreeOpenRouterModel({ ...base, architecture: { modality: "text+image->text+audio" } }), false);
  assert.equal(isFreeOpenRouterModel({ ...base, id: "google/gemma-4-31b-it" }), false);
});

test("candidateAaSlugs menyertakan varian tanpa suffix -it untuk Gemma", () => {
  const g31 = candidateAaSlugs({ id: "google/gemma-4-31b-it", name: "Gemma 4 31B IT", canonical_id: "google/gemma-4-31b-it-20260402" });
  assert.ok(g31.includes("gemma-4-31b"));
  const g26 = candidateAaSlugs({ id: "google/gemma-4-26b-a4b-it", name: "Gemma 4 26B A4B IT", canonical_id: "google/gemma-4-26b-a4b-it-20260403" });
  assert.ok(g26.includes("gemma-4-26b-a4b"));
});

test("rankModels memberi peringkat terpisah per provider", () => {
  const models = [
    { id: "a", provider: "zen", context: 1, aa: { intelligence: 40 } },
    { id: "b", provider: "openrouter", context: 1, aa: { intelligence: 40 } },
    { id: "c", provider: "openrouter", context: 1, aa: { intelligence: 10 } },
  ];
  const byId = Object.fromEntries(rankModels(models).map((m) => [m.id, m.aa.rankAmongFree]));
  assert.deepEqual(byId, { a: 1, b: 1, c: 2 });
});

test("findLostScores memakai key komposit provider", () => {
  const prev = [{ id: "x:free", key: "openrouter:x:free", aa: { intelligence: 12 } }];
  const current = [{ id: "x:free", key: "openrouter:x:free", aa: null }];
  assert.deepEqual(findLostScores(prev, current), [{ id: "openrouter:x:free", prevIntelligence: 12 }]);
});

test("findLostScores mengabaikan model yang hilang dari Zen dan run pertama", () => {
  const prev = [{ id: "gone", aa: { intelligence: 10 } }];
  assert.deepEqual(findLostScores(prev, []), []);
  assert.deepEqual(findLostScores(null, [{ id: "x", aa: null }]), []);
});

test("buildHtml menaruh CSS, data, dan JS inline dalam satu dokumen", () => {
  const tpl = "<head>" + CSS_TAG + APP_TAG + "</head><body><p>hi</p><script>" + DATA_MARKER + "</script></body>";
  const html = buildHtml(tpl, { css: "body{color:red}", js: "console.log(1)", data: { models: [{ id: "x" }] } });
  assert.ok(html.includes("<style>body{color:red}</style>"));
  assert.ok(html.includes('window.__ZENFREE_DATA__ = {"models":[{"id":"x"}]};'));
  assert.ok(html.includes("console.log(1)"));
  assert.ok(!html.includes("assets/styles.css"));
  assert.ok(!html.includes("assets/app.js"));
  assert.ok(!html.includes(DATA_MARKER));
  assert.equal((html.match(/<script/g) || []).length, 1);
});

test("buildHtml meng-escape </script> dari JS dan JSON", () => {
  const tpl = CSS_TAG + APP_TAG + "<script>" + DATA_MARKER + "</script>";
  const html = buildHtml(tpl, { css: "", js: 'var a = "</script>";', data: { name: "</script><b>x</b>" } });
  assert.equal((html.match(/<\/script>/g) || []).length, 1);
  assert.ok(html.includes("<\\/script"));
  assert.ok(html.includes("\\u003c/script"));
});

test("buildHtml menolak template tanpa tag atau penanda, dan CSS dengan </style>", () => {
  assert.throws(() => buildHtml("<p>no markers</p>", { css: "", js: "", data: {} }), /Template harus memuat/);
  assert.throws(() => buildHtml(CSS_TAG + CSS_TAG + APP_TAG + DATA_MARKER, { css: "", js: "", data: {} }), /tepat satu/);
  assert.throws(() => buildHtml(CSS_TAG + APP_TAG + DATA_MARKER, { css: "a{}</style>", js: "", data: {} }), /style/);
});