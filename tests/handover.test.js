import test from "node:test";
import assert from "node:assert/strict";
import { suggestReceivers, keywords } from "../src/lib/handover.js";

const T = "2026-11-15";
const target = { id: "x", title: "Phân tích hành vi khách hàng", expectedOutput: "Mục 3 phân tích", assigneeId: "A", hours: 6, dueDate: "2026-11-20" };

test("từ khoá bỏ dấu, bỏ từ phổ biến", () => {
  assert.deepEqual(keywords("Phân tích hành vi khách hàng"), ["tich", "hanh", "khach", "hang"]);
});

test("đề xuất theo chuyên môn có minh chứng, khả năng làm tiếp, thời gian", () => {
  const tasks = [
    target,
    { id: "b1", title: "Phân tích đối thủ cạnh tranh", assigneeId: "B", status: "approved", hours: 4 },
    { id: "c1", title: "Thiết kế slide", assigneeId: "C", status: "approved", hours: 4 },
    { id: "d1", title: "Tổng hợp", assigneeId: "D", status: "doing", hours: 20, dueDate: "2026-11-18" },
    { id: "d2", title: "Phụ lục", assigneeId: "D", status: "todo", hours: 4, dueDate: "2026-11-10" }
  ];
  const r = suggestReceivers(target, tasks, [{ id: "B", name: "Bình" }, { id: "C", name: "Chi" }, { id: "D", name: "Dũng" }], T);
  assert.equal(r[0].id, "B"); assert.equal(r[0].fit, "good"); assert.equal(r[0].label, "Có cơ sở phù hợp");
  assert.ok(r[0].reasons.some(x => x.k === "skill" && x.ok && /tương tự/.test(x.text)));
  assert.equal(r.find(x => x.id === "C").fit, "limited");
  const d = r.find(x => x.id === "D");
  assert.equal(d.fit, "busy"); assert.ok(d.reasons.some(x => /quá hạn/.test(x.text)));
  assert.equal(r[r.length - 1].id, "D");
});

test("người đã hỗ trợ chính việc này được ưu tiên làm tiếp", () => {
  const t = { ...target, rescue: { helpers: ["C"] } };
  const r = suggestReceivers(t, [t], [{ id: "B", name: "Bình" }, { id: "C", name: "Chi" }], T);
  assert.equal(r[0].id, "C"); assert.ok(r[0].reasons.some(x => x.k === "cont"));
});
