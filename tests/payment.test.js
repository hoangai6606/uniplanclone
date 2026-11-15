import test from "node:test";
import assert from "node:assert/strict";
import { newPaymentCode, amountOf, codeFromTx, extendUntil, decidePayment, qrUrl } from "../src/lib/payment.js";

const NOW = new Date("2026-11-15T10:00:00+07:00").getTime();
const order = { id: "o1", code: "ONTAAB12CD34", tier: "plus", months: 1, amount: 29000, kind: "project", targetId: "p1", status: "pending" };
const tx = (o = {}) => ({ id: 92704, transferType: "in", transferAmount: 29000, code: "ONTAAB12CD34", content: "ONTAAB12CD34 chuyen tien", ...o });

test("mã thanh toán và số tiền", () => {
  assert.match(newPaymentCode(), /^ONTA[A-Z0-9]{8}$/);
  assert.equal(amountOf("plus", 3), 87000);
  assert.equal(amountOf("pro", 1), 79000);
  assert.equal(amountOf("free", 1), 0);
});

test("tìm mã: dùng code của SePay, nếu trống thì tìm trong nội dung", () => {
  assert.equal(codeFromTx({ code: "ontaab12cd34" }), "ONTAAB12CD34");
  assert.equal(codeFromTx({ code: null, content: "chuyen tien onta-x ONTAZZ99YY88 cam on" }), "ONTAZZ99YY88");
  assert.equal(codeFromTx({ code: null, content: "chuyen tien an trua" }), "");
});

test("kích hoạt đúng: đủ tiền, đúng mã → gia hạn 30 ngày/tháng", () => {
  const d = decidePayment({ tx: tx(), order, current: null, now: NOW });
  assert.equal(d.action, "activate");
  assert.equal(d.billing.tier, "plus");
  assert.equal(d.billing.until, "2026-12-15");
  assert.equal(d.order.status, "paid");
});

test("còn hạn thì cộng tiếp từ hạn cũ", () => {
  const cur = { tier: "plus", untilMs: new Date("2026-11-30T23:59:59+07:00").getTime() };
  assert.equal(decidePayment({ tx: tx(), order, current: cur, now: NOW }).billing.until, "2026-12-30");
});

test("không kích hoạt sai: thiếu tiền, tiền ra, không mã, không có đơn, đơn đã trả", () => {
  assert.equal(decidePayment({ tx: tx({ transferAmount: 20000 }), order, now: NOW }).action, "underpaid");
  assert.equal(decidePayment({ tx: tx({ transferType: "out" }), order, now: NOW }).action, "ignore");
  assert.equal(decidePayment({ tx: tx({ code: null, content: "chuyen tien" }), order, now: NOW }).action, "ignore");
  assert.equal(decidePayment({ tx: tx(), order: null, now: NOW }).action, "unmatched");
  assert.equal(decidePayment({ tx: tx(), order: { ...order, status: "paid" }, now: NOW }).action, "duplicate");
  assert.equal(decidePayment({ tx: tx(), order: { ...order, amount: 1000 }, now: NOW }).action, "underpaid"); // đơn bị sửa giá
});

test("đang Pro mua Plus thì không bị hạ xuống Plus", () => {
  const cur = { tier: "pro", untilMs: new Date("2026-12-01T23:59:59+07:00").getTime() };
  assert.equal(decidePayment({ tx: tx(), order, current: cur, now: NOW }).billing.tier, "pro");
});

test("ảnh VietQR theo tài liệu SePay", () => {
  const u = qrUrl({ acc: "0123456789", bank: "MBBank", amount: 29000, code: "ONTAAB12CD34" });
  assert.match(u, /^https:\/\/vietqr\.app\/img\?/);
  assert.match(u, /acc=0123456789/); assert.match(u, /amount=29000/); assert.match(u, /des=ONTAAB12CD34/);
});
