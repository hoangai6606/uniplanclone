import test from "node:test";
import assert from "node:assert/strict";
import { DISSOLVE_DAYS, purgeAtOf, dissolveDaysLeft, expiredGroups, dissolveImpact } from "../src/lib/dissolve.js";
import { dissolveEmail } from "../src/lib/dailyNudge.js";

const now = new Date("2026-11-05T00:00:00Z");

test("giữ đúng 7 ngày, đếm lùi không âm", () => {
  const purgeAt = purgeAtOf(now);
  assert.equal(purgeAt, "2026-11-12T00:00:00.000Z");
  assert.equal(dissolveDaysLeft({ purgeAt }, now.getTime()), DISSOLVE_DAYS);
  assert.equal(dissolveDaysLeft({ purgeAt }, now.getTime() + 8 * 864e5), 0);
});

test("chỉ xoá nhóm đã giải tán và đã quá hạn; khôi phục rồi thì không xoá", () => {
  const list = [
    { id: "old", dissolvedAt: "x", purgeAt: "2026-11-04T00:00:00Z" },
    { id: "wait", dissolvedAt: "x", purgeAt: "2026-11-06T00:00:00Z" },
    { id: "back", dissolvedAt: null, purgeAt: null },
    { id: "live" }
  ];
  assert.deepEqual(expiredGroups(list, now.getTime()).map(p => p.id), ["old"]);
});

test("đếm đúng những gì sẽ mất, không tính giảng viên là thành viên", () => {
  const p = { materials: [{}, {}], members: { a: { role: "leader" }, b: { role: "member" }, g: { role: "teacher" } } };
  assert.deepEqual(dissolveImpact(p, [{}, {}, {}]), { tasks: 3, materials: 2, members: 2 });
});

test("email báo giải tán nêu ngày xoá và ai có thể khôi phục; email khôi phục nói rõ nhóm trở lại", () => {
  const e = dissolveEmail({ projectName: "Nhóm A", leaderName: "Ánh", purgeAt: "2026-11-12T00:00:00.000Z", appUrl: "https://onta.app" });
  assert.match(e.subject, /Nhóm A/);
  assert.match(e.text, /Ánh/);
  assert.match(e.text, /12\/11/);
  assert.match(e.text, /khôi phục/);
  assert.match(dissolveEmail({ projectName: "Nhóm A", leaderName: "Ánh", restored: true, appUrl: "https://onta.app" }).subject, /khôi phục/);
});
