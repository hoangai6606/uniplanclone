import test from "node:test";
import assert from "node:assert/strict";
import { planDates } from "../src/lib/studyPlan.js";

const today = "2026-10-30";

test("rải đều các buổi ôn, buổi cuối là ngày trước kỳ thi", () => {
  assert.deepEqual(planDates("2026-11-15", 4, today), ["2026-11-02", "2026-11-06", "2026-11-10", "2026-11-14"]);
});

test("không xếp nhiều buổi hơn số ngày còn lại, không trùng ngày", () => {
  const dates = planDates("2026-11-02", 5, today);
  assert.deepEqual(dates, ["2026-10-30", "2026-10-31", "2026-11-01"]);
});

test("thi hôm nay hoặc đã qua thì không có buổi ôn", () => {
  assert.deepEqual(planDates(today, 3, today), []);
  assert.deepEqual(planDates("2026-10-20", 3, today), []);
});
