import test from "node:test";
import assert from "node:assert/strict";
import { DOC_TEMPLATES, docRoleOf, canEditSection, docSections, wordCount, buildDocWord, buildDocSheet } from "../src/lib/sharedDoc.js";

const project = { name: "Gà con", course: "Khởi nghiệp số", leaderId: "lead", deadline: "2026-11-20",
  doc: { title: "Tiểu luận Khởi nghiệp số", sections: [{ taskId: "t1", title: "Lời mở đầu" }, { taskId: "t2", title: "Chương 1" }, { taskId: "gone", title: "Đã xoá" }], roles: { an: "view", hoa: "edit" } } };
const tasks = [{ id: "t1", assigneeId: "minh", status: "approved", handoffs: [{ snapshot: { text: "Bản đã duyệt" } }] }, { id: "t2", assigneeId: "an", status: "doing" }];

test("mẫu đề tài có đủ phần", () => {
  assert.ok(DOC_TEMPLATES.essay.sections.length >= 5);
  assert.equal(DOC_TEMPLATES.blank.sections.length, 1);
});

test("quyền: nhóm trưởng, biên tập, viết phần của mình, chỉ xem", () => {
  assert.equal(docRoleOf(project, "lead"), "lead");
  assert.equal(docRoleOf(project, "minh"), "write");
  assert.ok(canEditSection(project, tasks[0], "lead"));
  assert.ok(canEditSection(project, tasks[0], "minh"));
  assert.ok(!canEditSection(project, tasks[1], "minh"));   // không sửa phần người khác
  assert.ok(!canEditSection(project, tasks[1], "an"));     // được giao nhưng bị đặt Chỉ xem
  assert.ok(canEditSection(project, tasks[1], "hoa"));     // biên tập sửa mọi phần
});

test("phần của tài liệu theo thứ tự, bỏ việc đã xoá", () => {
  assert.deepEqual(docSections(project, tasks).map(s => s.taskId), ["t1", "t2"]);
});

test("đếm chữ và xuất Word / Excel", () => {
  assert.equal(wordCount("Logistics giữ vai trò **then chốt**"), 6);
  const sections = docSections(project, tasks);
  const drafts = { t1: { text: "Đoạn đang sửa" }, t2: { text: "Nội dung chương 1" } };
  const w = buildDocWord({ project, sections, drafts });
  assert.match(w, /MỤC LỤC/); assert.match(w, /Đoạn đang sửa/); assert.match(w, /Nội dung chương 1/);
  const only = buildDocWord({ project, sections, drafts, approvedOnly: true });
  assert.match(only, /Bản đã duyệt/); assert.doesNotMatch(only, /Nội dung chương 1/);
  const x = buildDocSheet({ project, sections, drafts, nameOf: id => id.toUpperCase(), statusOf: t => t.status });
  assert.match(x, /MINH/); assert.match(x, /<td>3<\/td>/);
});
