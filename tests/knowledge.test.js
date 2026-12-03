import test from "node:test";
import assert from "node:assert/strict";
import { extractConcepts, buildNodes, mergeNodes, prerequisiteHits, knowledgeStats, taskText, conceptKey, fold, MIN_TEXT } from "../src/lib/knowledge.js";

const BAI = [
  "Thương mại điện tử là hình thức mua bán hàng hóa và dịch vụ qua mạng Internet và các phương tiện điện tử.",
  "Tỷ lệ chuyển đổi là phần trăm người truy cập hoàn tất một đơn hàng trong kỳ đo.",
  "Giỏ hàng bị bỏ rơi là tình trạng người mua thêm sản phẩm vào giỏ nhưng không hoàn tất thanh toán.",
  "Niềm tin của khách hàng ảnh hưởng trực tiếp tới quyết định mua hàng trực tuyến.",
  "Shopee và Lazada dẫn đầu thị trường nhờ mạng lưới vận chuyển và khuyến mãi thường xuyên.",
  "Nhóm khảo sát 120 sinh viên tại Hà Nội trong tháng 10 để đo hành vi mua sắm."
].join(" ");
const flat = s => String(s).normalize("NFC").replace(/\s+/g, " ").trim();
const today = "2026-11-01";
const now = "2026-11-01T09:00:00.000Z";

test("bóc tách 2–3 khái niệm từ bài đủ dài", () => {
  const list = extractConcepts({ text: BAI, title: "Hành vi mua hàng trực tuyến", course: "Marketing căn bản" });
  assert.ok(list.length >= 2 && list.length <= 3, `nhận ${list.length}`);
  assert.ok(list.some(c => fold(c.term) === fold("Tỷ lệ chuyển đổi")));
  assert.equal(new Set(list.map(c => c.key)).size, list.length);
});

test("định nghĩa luôn là câu trích nguyên văn, không bịa nội dung", () => {
  const body = flat(BAI);
  for (const c of extractConcepts({ text: BAI })) {
    assert.ok(body.includes(c.definition.replace(/…$/, "")), c.definition);
    assert.ok(c.definition.length <= 240);
    assert.ok(c.definition.length >= 12);
  }
});

test("kết quả ổn định và tôn trọng số khái niệm tối đa", () => {
  const a = extractConcepts({ text: BAI });
  const b = extractConcepts({ text: BAI });
  assert.deepEqual(a, b);
  assert.equal(extractConcepts({ text: BAI, max: 1 }).length, 1);
  assert.equal(extractConcepts({ text: BAI, max: 2 }).length, 2);
});

test("bài quá ngắn hoặc chỉ có câu vô nghĩa: không tạo khái niệm", () => {
  assert.deepEqual(extractConcepts({ text: "Quá ngắn." }), []);
  assert.deepEqual(extractConcepts({ text: "a".repeat(MIN_TEXT - 1) }), []);
});

test("khoá khái niệm bỏ dấu và ký tự đặc biệt", () => {
  assert.equal(conceptKey("Tỷ lệ chuyển đổi"), conceptKey("ty le chuyen doi"));
  assert.equal(conceptKey("ROI (Return on Investment)"), "roi-return-on-investment");
});

test("nội dung lấy từ bản chụp gửi duyệt trước, rồi ghi chú, rồi mô tả nhiệm vụ", () => {
  const withSnap = { id: "t1", handoffs: [{ draft: false, snapshot: { text: BAI } }] };
  assert.equal(taskText(withSnap).slice(0, 20), BAI.slice(0, 20));
  const noteOnly = { id: "t2", handoffs: [{ draft: false, note: BAI }] };
  assert.ok(taskText(noteOnly).includes("Tỷ lệ chuyển đổi"));
  const descOnly = { id: "t3", description: BAI, expectedOutput: "Báo cáo 5 trang" };
  assert.ok(taskText(descOnly).includes("Thương mại điện tử"));
  assert.equal(taskText({ id: "t4", description: "ngắn" }), "");
  assert.equal(taskText({ id: "t5", handoffs: [{ draft: true, snapshot: { text: BAI } }], description: "ngắn" }), "");
});

test("buildNodes gắn siêu dữ liệu môn/nhiệm vụ và lịch ôn khởi tạo", () => {
  const task = { id: "t1", title: "Phân tích hành vi mua hàng", status: "approved", handoffs: [{ draft: false, snapshot: { text: BAI } }] };
  const project = { id: "p2", name: "Marketing 01", course: "Marketing căn bản" };
  const nodes = buildNodes({ task, project, today, now });
  assert.ok(nodes.length >= 2);
  for (const n of nodes) {
    assert.equal(n.taskId, "t1");
    assert.equal(n.projectId, "p2");
    assert.equal(n.course, "Marketing căn bản");
    assert.equal(n.taskTitle, task.title);
    assert.equal(n.createdAt, today);
    assert.equal(n.mastery, 0);
    assert.equal(n.stage, 0);
    assert.deepEqual(n.reviews, []);
    assert.equal(n.nextReviewAt, "2026-11-02");
    assert.equal(n.sources[0].projectId, "p2");
    assert.ok(flat(BAI).includes(n.definition.replace(/…$/, "")));
  }
  assert.equal(new Set(nodes.map(n => n.id)).size, nodes.length);
});

test("mergeNodes không nhân đôi theo nhiệm vụ nguồn hoặc theo thuật ngữ", () => {
  const project = { id: "p2", course: "Marketing căn bản" };
  const task = { id: "t1", title: "Bài cũ", handoffs: [{ draft: false, snapshot: { text: BAI } }] };
  const nodes = buildNodes({ task, project, today, now });
  const dup = mergeNodes(nodes, nodes);
  assert.equal(dup.added.length, 0);
  assert.equal(dup.skipped, nodes.length);

  const other = mergeNodes(nodes, buildNodes({ task: { ...task, id: "t9" }, project, today, now }));
  assert.equal(other.added.length, 0, "cùng thuật ngữ thì không thêm mới");
});

test("kiến thức nền: khớp thì hiện, khác môn/không liên quan thì ẩn, bỏ qua cùng dự án", () => {
  const project = { id: "p2", course: "Marketing căn bản" };
  const task = { id: "t1", title: "Bài cũ", handoffs: [{ draft: false, snapshot: { text: BAI } }] };
  const nodes = buildNodes({ task, project, today, now });

  const hit = prerequisiteHits(nodes, { task: { id: "t20", title: "Phân tích tỷ lệ chuyển đổi của Shopee" }, project: { id: "p3", course: "Thương mại điện tử" } });
  assert.ok(hit.length >= 1);
  assert.match(hit[0].node.term, /chuyển đổi/i);

  const none = prerequisiteHits(nodes, { task: { id: "t21", title: "Viết phần kết luận" }, project: { id: "p3" } });
  assert.equal(none.length, 0);

  const sameProject = prerequisiteHits(nodes, { task: { id: "t22", title: "Phân tích tỷ lệ chuyển đổi" }, project });
  assert.equal(sameProject.length, 0);

  const sameTask = prerequisiteHits(nodes, { task: { id: "t1", title: "Phân tích tỷ lệ chuyển đổi" }, project: { id: "p3" } });
  assert.equal(sameTask.length, 0);
});

test("thống kê hồ sơ kiến thức", () => {
  const nodes = [
    { term: "A", course: "Marketing", mastery: 80, reviews: [{ correct: true }] },
    { term: "B", course: "Marketing", mastery: 40, reviews: [{ correct: false }] },
    { term: "C", course: "Tài chính", mastery: 0, reviews: [] }
  ];
  assert.deepEqual(knowledgeStats(nodes), { total: 3, courses: 2, reviewed: 2, mastered: 1, avgMastery: 60 });
  assert.deepEqual(knowledgeStats([]), { total: 0, courses: 0, reviewed: 0, mastered: 0, avgMastery: 0 });
});
