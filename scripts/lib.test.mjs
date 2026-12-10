import { test } from "node:test";
import assert from "node:assert/strict";
import { slugify, isFreeChatModel, candidateAaSlugs, extractAaIntelligence, rankModels } from "./lib.mjs";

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

test("candidateAaSlugs memuat kandidat canonical dan creator", () => {
  const c = candidateAaSlugs({ id: "hy4-flash-free", name: "Hy4 Flash Free", canonical_id: "tencent/hy4-flash" });
  assert.ok(c.includes("hy4-flash"));
  assert.ok(c.includes("tencent-hy4-flash"));
  const n = candidateAaSlugs({ id: "nemotron-3.5-super-vl-free", name: "Nemotron 3.5 Super VL Free", canonical_id: "nvidia/nemotron-3.5-super-vl-120b-a12b" });
  assert.ok(n.includes("nemotron-3-5-super-vl"));
});

test("extractAaIntelligence membaca objek model yang slugnya sama persis", () => {
  const uuid = "77d3633a-0341-4326-965b-6dd3fc23cb55";
  const html = '\\"id\\":\\"' + uuid + '\\",\\"slug\\":\\"muse-ember-1-1\\",\\"name\\":\\"Muse Ember 1.1 (Max)\\",\\"effort\\":{\\"slug\\":\\"max\\"},\\"intelligenceIndex\\":40.7613,\\"x\\":1';
  const hit = extractAaIntelligence(html, "muse-ember-1-1");
  assert.equal(hit.intelligence, 40.7613);
  assert.equal(hit.effort, "max");
  assert.equal(extractAaIntelligence(html, "model-lain"), null);
});

test("rankModels: rated di atas menurut skor, unrated di bawah menurut context", () => {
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
