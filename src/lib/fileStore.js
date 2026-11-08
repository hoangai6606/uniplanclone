// File nộp bài lưu trong Firestore: chia thành nhiều mẩu base64 vì mỗi tài liệu Firestore tối đa 1 MB.
export const MAX_FILE = 5 * 1024 * 1024;
export const CHUNK = 700000; // ký tự base64 mỗi mẩu, dưới giới hạn 1 MB của một tài liệu
export const ACCEPT = ".doc,.docx,.pdf,.ppt,.pptx,.xls,.xlsx,.csv,.txt,.zip,.rar,.png,.jpg,.jpeg";

export const sizeText = n => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Lý do không nhận file, hoặc chuỗi rỗng nếu được. */
export function fileProblem(file) {
  if (!file) return "Chưa chọn file.";
  if (!file.size) return "File rỗng, hãy chọn lại.";
  if (file.size > MAX_FILE) return `File ${sizeText(file.size)}, vượt mức 5 MB. Hãy nén file hoặc nộp bằng link Google Drive.`;
  return "";
}

export const splitChunks = (text, size = CHUNK) => Array.from({ length: Math.ceil(text.length / size) || 1 }, (_, i) => text.slice(i * size, (i + 1) * size));

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] || "");
    r.onerror = () => reject(new Error("Không đọc được file trên máy."));
    r.readAsDataURL(file);
  });
}

export function base64ToBlob(text, type) {
  const bin = atob(text);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: type || "application/octet-stream" });
}

export function saveBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// Bản demo: giữ file trong IndexedDB của trình duyệt, vì localStorage quá nhỏ
const DB = "onta_demo_files";
function idb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("files");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function idbPut(key, value) {
  const db = await idb();
  await new Promise((resolve, reject) => { const tx = db.transaction("files", "readwrite"); tx.objectStore("files").put(value, key); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
}
export async function idbGet(key) {
  const db = await idb();
  return new Promise((resolve, reject) => { const req = db.transaction("files").objectStore("files").get(key); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
}
