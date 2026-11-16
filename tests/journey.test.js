import test from "node:test";
import assert from "node:assert/strict";
import { funnel, FUNNELS, worstStep, subjectsOf, overview, alerts, behavior, weeklyRetention, eventLabel } from "../src/lib/journey.js";

const T0 = Date.parse("2026-11-15T00:00:00Z");
const at = h => new Date(T0 + h * 3600000).toISOString();
// 4 khách: A đi hết; B dừng ở mở đăng ký (có lỗi); C đăng ký nhưng không vào trang chính; D vào web rồi rời
const ev = [
  { e: "visit", sid: "a", at: at(0) }, { e: "signup_open", sid: "a", at: at(0.1) }, { e: "signup_ok", sid: "a", uid: "A", at: at(0.2) }, { e: "dashboard", sid: "a", uid: "A", at: at(0.3) },
  { e: "visit", sid: "b", at: at(1) }, { e: "signup_open", sid: "b", at: at(1.1) }, { e: "signup_fail", sid: "b", at: at(1.2), err: "auth/email-already-in-use" },
  { e: "visit", sid: "c", at: at(2) }, { e: "signup_open", sid: "c", at: at(2.1) }, { e: "signup_ok", sid: "c", uid: "C", at: at(2.3) },
  { e: "visit", sid: "d", at: at(3) }
];

test("gộp phiên ẩn danh với tài khoản sau khi đăng ký", () => {
  const s = subjectsOf(ev);
  assert.equal(s.get("A").length, 4); assert.ok(s.has("s:b"));
});

test("phễu đăng ký: số tới bước, tỷ lệ, lỗi theo mã, người dừng", () => {
  const st = funnel(ev, FUNNELS.signup, 24);
  assert.deepEqual(st.map(s => s.reached), [4, 3, 2, 1]);
  assert.equal(st[1].rate, 75); assert.equal(st[3].rate, 50);
  assert.equal(st[2].errors, 1); assert.equal(st[2].errCodes["auth/email-already-in-use"], 1);
  assert.deepEqual(st[1].stopped, ["s:b"]); assert.deepEqual(st[2].stopped, ["C"]);
  assert.equal(worstStep(st).label, "Đăng ký thành công");
  assert.ok(st[1].medianH > 0);
});

test("quá khung đo thì tính bỏ dở nhưng ghi nhận quay lại sau", () => {
  const late = [{ e: "dashboard", uid: "X", sid: "x", at: at(0) }, { e: "space_pick", uid: "X", sid: "x", at: at(30) }];
  const st = funnel(late, FUNNELS.onboard, 24);
  assert.equal(st[0].dropped, 1); assert.equal(st[0].later, 1); assert.equal(st[1].reached, 1);
  assert.equal(funnel(late, FUNNELS.onboard, 168)[0].converted, 1);
});

test("tổng quan: DAU chỉ tính hành động có ý nghĩa, kích hoạt, bỏ dở", () => {
  const now = Date.parse(at(48));
  const users = [{ id: "A", createdAt: at(0.2) }, { id: "C", createdAt: at(2.3) }];
  const e2 = [...ev, { e: "group_create", uid: "A", sid: "a2", at: at(40) }, { e: "page", uid: "C", sid: "c2", at: at(47) }];
  const o = overview(e2, users, 7, now, { activeGroups: 3, mrr: 29000 });
  const k = Object.fromEntries(o.kpis.map(x => [x.k, x]));
  assert.equal(k.dau.value, 1); // C chỉ mở trang → không tính
  assert.equal(k.signups.value, 2);
  assert.equal(k.activation.value, 50);
  assert.equal(k.abandon.value, 33);
  assert.equal(k.mrr.value, 29000);
});

test("cảnh báo và phân tích hành vi", () => {
  const now = Date.parse(at(10));
  const errs = Array.from({ length: 6 }, (_, i) => ({ e: "js_error", sid: "z", at: at(5 + i * 0.1), meta: "x" }));
  assert.ok(alerts(errs, [], now).some(a => a.level === "bad"));
  const b = behavior([{ e: "page", sid: "p", path: "/", at: at(0) }, { e: "click", sid: "p", meta: "cta_signup", at: at(0.01) }, { e: "page", sid: "p", path: "/bang-gia", at: at(0.02) }]);
  assert.equal(b.pages.length, 2); assert.equal(b.clicks[0].key, "cta_signup"); assert.equal(b.exits[0].path, "/bang-gia");
  assert.equal(weeklyRetention([], 3).length, 3);
  assert.equal(eventLabel({ e: "signup_fail", err: "auth/weak-password" }), "Đăng ký thất bại (auth/weak-password)");
});

test("loại hoạt động của admin, kể cả phần ẩn danh trước khi đăng nhập", async () => {
  const { excludeUsers } = await import("../src/lib/journey.js");
  const ev = [{ e: "visit", sid: "x", at: "1" }, { e: "login_ok", sid: "x", uid: "ADMIN", at: "2" }, { e: "visit", sid: "y", at: "3" }, { e: "group_create", sid: "y", uid: "U", at: "4" }];
  assert.deepEqual(excludeUsers(ev, ["ADMIN"]).map(e => e.sid), ["y", "y"]);
});
