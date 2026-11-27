import test from "node:test";
import assert from "node:assert/strict";
import { zaloText, zaloWhy, zaloReady } from "../api/_zalo.js";

test("Tin Zalo: tiêu đề, nội dung, đường dẫn mở đúng việc", () => {
  const t = zaloText({ title: "Bạn được giao việc mới", body: "Lan giao cho bạn “Chương 2”", url: "/#/projects/p1?tab=tasks&task=t1" }, "https://onta-app.vercel.app/");
  assert.match(t, /^🔔 Bạn được giao việc mới\nLan giao/);
  assert.match(t, /https:\/\/onta-app\.vercel\.app\/#\/projects\/p1\?tab=tasks&task=t1$/);
});

test("Lỗi Zalo dễ hiểu; thiếu token thì chưa sẵn sàng", () => {
  assert.match(zaloWhy({ code: 422 }), /nhắn bot/);
  assert.match(zaloWhy({ code: 429 }), /hạn mức/);
  const old = process.env.ZALO_BOT_TOKEN; delete process.env.ZALO_BOT_TOKEN;
  assert.equal(zaloReady(), false);
  process.env.ZALO_BOT_TOKEN = "123456:abcdefghijklmnop"; assert.equal(zaloReady(), true);
  if (old === undefined) delete process.env.ZALO_BOT_TOKEN; else process.env.ZALO_BOT_TOKEN = old;
});
