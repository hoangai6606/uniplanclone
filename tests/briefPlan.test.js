import test from "node:test";
import assert from "node:assert/strict";
import { parseBrief, planToDrafts, detectDeadline, detectKind, detectSize, framePlan } from "../src/lib/briefPlan.js";

const TODAY = "2026-11-29";

test("Đề có mục đánh số → mỗi mục là một phần; yêu cầu trình bày tách riêng", () => {
  const brief = `Đề tài: Chiến lược Marketing cho thương hiệu trà sữa Việt
Nhóm 5 người thực hiện tiểu luận gồm các nội dung:
1. Giới thiệu doanh nghiệp và thị trường
2. Phân tích SWOT
3. Phân khúc khách hàng mục tiêu
4. Đề xuất chiến lược 4P
5. Kết luận
Yêu cầu: font Times New Roman cỡ chữ 13, tối thiểu 15 trang, trích dẫn APA.
Hạn nộp: 20/12/2026`;
  const p = parseBrief(brief, TODAY);
  assert.equal(p.title, "Chiến lược Marketing cho thương hiệu trà sữa Việt");
  assert.equal(p.kind, "Tiểu luận");
  assert.equal(p.deadline, "2026-12-20");
  assert.equal(p.size, 5);
  assert.equal(p.source, "brief");
  assert.deepEqual(p.parts.map(x => x.title), ["Giới thiệu doanh nghiệp và thị trường", "Phân tích SWOT", "Phân khúc khách hàng mục tiêu", "Đề xuất chiến lược 4P", "Kết luận"]);
  assert.ok(p.requirements.some(r => /Times New Roman/.test(r)));
});

test("Đề không có mục → khung theo loại bài; nhận loại thuyết trình", () => {
  const p = parseBrief("Thuyết trình về chuyển đổi số trong ngân hàng, 15 phút, nộp slide trước 5/12", TODAY);
  assert.equal(p.kind, "Thuyết trình");
  assert.equal(p.source, "frame");
  assert.equal(p.deadline, "2026-12-05");
  assert.ok(p.parts.length >= 4);
});

test("Nhận hạn, loại, số người", () => {
  assert.equal(detectDeadline("Deadline 15/1", TODAY), "2027-01-15"); // tháng 1 đã qua → năm sau
  assert.equal(detectDeadline("Buổi 1 ngày 3/11, hạn nộp 10/12/2026", TODAY), "2026-12-10");
  assert.equal(detectDeadline("không có ngày", TODAY), "");
  assert.equal(detectKind("Báo cáo thực tập"), "Báo cáo");
  assert.equal(detectKind("Xây dựng prototype ứng dụng"), "Dự án");
  assert.equal(detectSize("Nhóm 3-5 thành viên"), 5);
});

test("Kế hoạch → việc: phần chưa ai nhận, ghép bài cuối chờ mọi phần", () => {
  const plan = framePlan("Tiểu luận");
  const d = planToDrafts({ ...plan, deadline: "2026-12-20", bufferDays: 2, leaderId: "L", mine: 1, today: TODAY });
  assert.equal(d.length, 6);
  assert.equal(d[0].assigneeId, "");
  assert.equal(d[1].assigneeId, "L");
  const last = d[d.length - 1];
  assert.equal(last.assigneeId, "L");
  assert.equal(last.dueDate, "2026-12-18");
  assert.deepEqual(last.dependsOnIndex, [0, 1, 2, 3, 4]);
  assert.ok(d[0].dueDate < last.dueDate && d[0].dueDate > TODAY);
});
