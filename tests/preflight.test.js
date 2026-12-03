import test from "node:test";
import assert from "node:assert/strict";
import { checkPreflight, preflightSummary, confirmsWarnings, isGoogleLink, linkAccessHint } from "../src/lib/preflight.js";

const ids = r => r.checks.map(c => c.id);
const check = (r, id) => r.checks.find(c => c.id === id);

test("không có gì để nộp: chặn cứng", () => {
  const r = checkPreflight({ task: {} });
  assert.equal(r.ok, false);
  assert.equal(check(r, "empty").level, "block");
  assert.match(preflightSummary(r), /lỗi cần sửa/);
});

test("link sai định dạng: chặn cứng; link hợp lệ ngoài Google: không cảnh báo quyền xem", () => {
  const bad = checkPreflight({ url: "abc" });
  assert.equal(bad.ok, false);
  assert.equal(check(bad, "link").level, "block");
  const ok = checkPreflight({ url: "https://example.com/bao-cao" });
  assert.equal(ok.ok, true);
  assert.equal(check(ok, "link").level, "pass");
  assert.equal(check(ok, "link-access"), undefined);
});

test("link Google chưa xác nhận: cảnh báo mềm; đã xác nhận: đạt", () => {
  const url = "https://docs.google.com/document/d/abc/edit";
  assert.equal(isGoogleLink(url), true);
  assert.match(linkAccessHint(url), /Bất kỳ ai có đường liên kết/);
  const warn = checkPreflight({ url });
  assert.equal(warn.ok, true);
  assert.equal(check(warn, "link-access").level, "warn");
  assert.equal(warn.needsConfirm, true);
  const pass = checkPreflight({ url, accessConfirmed: true });
  assert.equal(check(pass, "link-access").level, "pass");
});

test("thiếu đầu mục checklist bắt buộc: chặn cứng và nêu tên mục", () => {
  const r = checkPreflight({ text: "nội dung", checklist: [{ text: "Vẽ biểu đồ", done: false }, { text: "Mở bài", done: true }] });
  assert.equal(r.ok, false);
  const c = check(r, "checklist");
  assert.equal(c.level, "block");
  assert.match(c.detail, /Vẽ biểu đồ/);
  assert.doesNotMatch(c.detail, /Mở bài/);
});

test("đầu mục required:false không chặn", () => {
  const r = checkPreflight({ text: "nội dung", checklist: [{ text: "Tuỳ chọn", done: false, required: false }] });
  assert.equal(r.ok, true);
  assert.equal(check(r, "checklist").level, "pass");
});

test("bài dài chưa có nguồn: cảnh báo mềm; có nguồn nhưng chưa trích dẫn: cảnh báo mềm", () => {
  const text = "a".repeat(500);
  const noSrc = checkPreflight({ text, sources: [] });
  assert.equal(noSrc.ok, true);
  assert.equal(check(noSrc, "sources").level, "warn");

  const noCite = checkPreflight({ text, sources: [{ title: "Báo cáo" }] });
  assert.equal(check(noCite, "sources").level, "pass");
  assert.equal(check(noCite, "citation").level, "warn");

  const cited = checkPreflight({ text: `${text} Số liệu 40% [1].`, sources: [{ title: "Báo cáo" }] });
  assert.equal(check(cited, "citation").level, "pass");
  assert.equal(cited.warns.length, 0);
  assert.equal(cited.needsConfirm, false);
});

test("ngữ cảnh legacy không truyền nguồn thì bỏ qua kiểm tra nguồn", () => {
  const r = checkPreflight({ url: "https://example.com/x" });
  assert.equal(check(r, "sources"), undefined);
  assert.equal(check(r, "citation"), undefined);
});

test("chỉ xác nhận cảnh báo khi không còn lỗi chặn", () => {
  const blocking = checkPreflight({ checklist: [{ text: "Còn thiếu", done: false }] });
  assert.equal(confirmsWarnings(blocking, true), false);
  const warn = checkPreflight({ url: "https://docs.google.com/x" });
  assert.equal(confirmsWarnings(warn, false), false);
  assert.equal(confirmsWarnings(warn, true), true);
  assert.equal(confirmsWarnings(checkPreflight({ url: "https://example.com/x" }), false), true);
});

test("danh sách kiểm tra chỉ gồm id duy nhất, không lặp", () => {
  const r = checkPreflight({ url: "https://docs.google.com/document/d/x", text: "a".repeat(500), sources: [] });
  assert.deepEqual([...new Set(ids(r))], ids(r));
});
