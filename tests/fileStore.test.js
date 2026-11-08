import { test } from "node:test";
import assert from "node:assert/strict";
import { splitChunks, fileProblem, sizeText, MAX_FILE, CHUNK } from "../src/lib/fileStore.js";

test("chia mẩu rồi ghép lại đúng nội dung", () => {
  const text = "a".repeat(CHUNK * 2 + 5);
  const parts = splitChunks(text);
  assert.equal(parts.length, 3);
  assert.ok(parts.every(p => p.length <= CHUNK));
  assert.equal(parts.join(""), text);
});

test("file 5 MB base64 không vượt 10 mẩu theo quyền Firestore", () => {
  assert.ok(Math.ceil((Math.ceil(MAX_FILE / 3) * 4) / CHUNK) <= 10);
});

test("từ chối file rỗng hoặc quá 5 MB, nhận file hợp lệ", () => {
  assert.match(fileProblem({ size: 0 }), /rỗng/);
  assert.match(fileProblem({ size: MAX_FILE + 1 }), /5 MB/);
  assert.equal(fileProblem({ size: 1200 }), "");
  assert.equal(sizeText(1536 * 1024), "1,5 MB");
});
