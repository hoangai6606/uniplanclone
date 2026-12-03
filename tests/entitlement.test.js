import test from "node:test";
import assert from "node:assert/strict";
import { proUnlock, seatStatus, canAddMember, perMemberPrice, unlockSummary, proTermEnd, PRO_SEAT_CAP, PRO_TERM_DAYS, PRO_TERM_PRICE, RENEWAL } from "../src/lib/entitlement.js";
import { untilMsOf } from "../src/lib/plans.js";

const today = "2026-11-01";

test("mở khóa Pro một lần: không chu kỳ, 150 ngày, trần 8 chỗ, không tự gia hạn", () => {
  const u = proUnlock({ today, by: "admin1" });
  assert.equal(u.tier, "pro");
  assert.equal(u.kind, "project");
  assert.equal(u.oneTime, true);
  assert.equal(u.termDays, PRO_TERM_DAYS);
  assert.equal(u.seats, PRO_SEAT_CAP);
  assert.equal(u.price, PRO_TERM_PRICE);
  assert.equal(u.until, "2027-03-30");
  assert.equal(u.until, proTermEnd(today));
  assert.equal(u.untilMs, untilMsOf(u.until));
  assert.equal(u.updatedBy, "admin1");
  assert.equal(RENEWAL.autoRenew, false);
  assert.doesNotMatch(JSON.stringify(u), /renewAt|period|cycle|autoRenew/);
});

test("thời hạn tùy chọn và giá tùy chọn vẫn giữ đúng ngày cuối", () => {
  const u = proUnlock({ today, days: 1, seats: 4, price: 100000 });
  assert.equal(u.until, today);
  assert.equal(u.seats, 4);
  assert.equal(u.price, 100000);
  assert.equal(proUnlock({ today, days: 30 }).until, "2026-11-30");
});

test("đếm chỗ: dùng, còn lại, đầy", () => {
  assert.deepEqual(seatStatus(["a", "b"], 4), { used: 2, cap: 4, left: 2, full: false });
  assert.deepEqual(seatStatus(["a", "b", "c", "d"], 4), { used: 4, cap: 4, left: 0, full: true });
  assert.equal(seatStatus(["a"], 4).full, false);
  assert.equal(seatStatus([], 8).used, 0);
});

test("trần 8: thành viên thứ 9 bị chặn", () => {
  const eight = Array.from({ length: 8 }, (_, i) => `u${i}`);
  assert.equal(canAddMember(eight, 8), false);
  assert.equal(canAddMember(eight.slice(0, 7), 8), true);
});

test("giá chia đầu người làm tròn lên, không chia 0", () => {
  assert.equal(perMemberPrice(199000, 4), 49750);
  assert.equal(perMemberPrice(199000, 5), 39800);
  assert.equal(perMemberPrice(199000, 0), 199000);
});

test("tóm tắt gói một lần: còn hạn, hết hạn, chưa mua", () => {
  assert.deepEqual(unlockSummary({ tier: "pro", until: "2026-11-10", oneTime: true, seats: 8, termDays: 150, price: 199000 }, today), {
    active: true, tier: "pro", left: 9, oneTime: true, seats: 8, termDays: 150, price: 199000
  });
  assert.equal(unlockSummary({ tier: "pro", until: "2026-10-31" }, today).active, false);
  assert.equal(unlockSummary(null, today).tier, "free");
});
