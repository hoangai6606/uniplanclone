// Nút tải file bài nộp đã lưu trong ONTA
import { useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { saveBlob, sizeText } from "../lib/fileStore.js";

export function FileLink({ projectId, file, className = "inline-link" }) {
  const { backend, notify } = useApp();
  const [busy, setBusy] = useState(false);
  const get = async () => {
    setBusy(true);
    try {
      const { blob, name } = await backend.downloadFile(projectId, file.id);
      saveBlob(blob, name || file.name);
    } catch (e) { notify(e?.message || "Không tải được file.", "error"); } finally { setBusy(false); }
  };
  return <button type="button" className={`file-link ${className}`} disabled={busy} onClick={get} title="Tải file về máy">📎 {busy ? "Đang tải…" : file.name} <small>({sizeText(file.size)})</small></button>;
}
