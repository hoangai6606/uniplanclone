import test from "node:test";
import assert from "node:assert/strict";

const fake = (text, chunks) => async (url, opt) => ({ ok: true, json: async () => ({ candidates: [{ finishReason: "STOP", content: { parts: [{ text }] }, groundingMetadata: chunks ? { groundingChunks: chunks } : undefined }] }), _req: { url, body: JSON.parse(opt.body) } });

test("Gemini miễn phí: dàn ý đọc JSON, gửi khoá qua header (không qua URL)", async () => {
  process.env.GEMINI_API_KEY = "k-test";
  let seen;
  globalThis.fetch = async (url, opt) => { seen = { url, opt }; return fake('{"items":[{"heading":"Mở đầu","points":["Bối cảnh"]}],"note":""}')(url, opt); };
  const { callGemini } = await import("../api/ai.js");
  const r = await callGemini({ mode: "outline", context: "Đề tài: X", prompt: "" });
  assert.equal(r.data.items[0].heading, "Mở đầu");
  assert.ok(!seen.url.includes("k-test")); assert.equal(seen.opt.headers["x-goog-api-key"], "k-test");
  assert.equal(JSON.parse(seen.opt.body).generationConfig.responseMimeType, "application/json");
});

test("Gemini Tìm nguồn: chỉ nguồn Google Search thật, bỏ link bịa", async () => {
  globalThis.fetch = fake('```json\n{"items":[{"title":"Tổng cục Thống kê","url":"https://www.gso.gov.vn/so-lieu","why":"Số liệu chính thức"},{"title":"Bịa","url":"https://bia-dat.vn/a","why":"?"}],"note":""}\n```', [{ web: { uri: "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc", title: "gso.gov.vn" } }]);
  const { callGemini } = await import("../api/ai.js");
  const r = await callGemini({ mode: "sources", context: "Đề tài: X" });
  assert.equal(r.data.items.length, 1);
  assert.equal(r.data.items[0].url, "https://www.gso.gov.vn/so-lieu");
  assert.equal(r.data.items[0].why, "Số liệu chính thức");
});

test("Gemini chặn nội dung → báo từ chối, không lỗi", async () => {
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ candidates: [{ finishReason: "SAFETY" }] }) });
  const { callGemini } = await import("../api/ai.js");
  assert.deepEqual(await callGemini({ mode: "chat", context: "x", prompt: "?" }), { refused: true });
});
