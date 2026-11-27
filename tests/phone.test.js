import test from "node:test";
import assert from "node:assert/strict";
import { normalizePhone, formatPhone, maskPhone } from "../src/lib/phone.js";

test("Chuẩn hoá số di động VN về dạng 84…", () => {
  assert.equal(normalizePhone("0912345678"), "84912345678");
  assert.equal(normalizePhone("0912 345 678"), "84912345678");
  assert.equal(normalizePhone("+84 912.345.678"), "84912345678");
  assert.equal(normalizePhone("84387654321"), "84387654321");
  assert.equal(normalizePhone("0123456789"), null); // đầu số không phải di động
  assert.equal(normalizePhone("091234567"), null); // thiếu số
  assert.equal(normalizePhone("abc"), null);
  assert.equal(normalizePhone(""), null);
});

test("Hiển thị và che số", () => {
  assert.equal(formatPhone("84912345678"), "0912 345 678");
  assert.equal(maskPhone("84912345678"), "0912 ••• 678");
  assert.equal(formatPhone("x"), "");
});
