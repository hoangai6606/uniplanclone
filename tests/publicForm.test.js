import test from "node:test";
import assert from "node:assert/strict";
import { validateSub, subToRequest } from "../src/lib/publicForm.js";

test("bài gửi hợp lệ", () => {
  const r = validateSub({ name: " Công ty Sao Mai ", contact: "0901 234 567", content: "Thiết kế banner cho chương trình cuối năm, 3 kích thước.", wantDue: "2026-12-20" }, "2026-11-16");
  assert.equal(r.ok, true); assert.equal(r.data.name, "Công ty Sao Mai");
});

test("chặn thiếu thông tin, liên hệ sai, hạn quá khứ, link lạ, ô bẫy", () => {
  const r = validateSub({ name: "", contact: "abc", content: "ngắn", wantDue: "2020-01-01", link: "javascript:alert(1)" }, "2026-11-16");
  assert.deepEqual(Object.keys(r.errors).sort(), ["contact", "content", "link", "name", "wantDue"]);
  assert.equal(validateSub({ name: "A", contact: "a@b.vn", content: "x".repeat(20), website: "spam" }).ok, false);
  assert.equal(validateSub({ name: "A", contact: "a@b.vn", content: "x".repeat(3001) }).errors.content.includes("3000"), true);
});

test("chuyển thành yêu cầu: chờ tiếp nhận, đúng người nhận, giữ thông tin khách", () => {
  const sub = { name: "Sao Mai", contact: "a@b.vn", content: "Thiết kế banner\nChi tiết thêm", wantDue: "", link: "", at: "t0" };
  const req = subToRequest(sub, { id: "f1", title: "Gửi yêu cầu thiết kế", receiverId: "" }, { by: "lan", ownerId: "own", now: "t1" });
  assert.equal(req.status, "new"); assert.equal(req.receiverId, "own"); assert.equal(req.source, "form");
  assert.equal(req.title, "Sao Mai: Thiết kế banner"); assert.deepEqual(req.external, { name: "Sao Mai", contact: "a@b.vn" });
  assert.equal(req.history.length, 2);
});
