// Nhãn hạn của một việc: biết phân biệt "trễ hạn" với "chậm vì đang chờ đầu vào" (phản hồi người dùng #1).
import { blockOf, dueStatus } from "../lib/blocking.js";

export function DueText({ task, names = id => id, className = "" }) {
  const b = blockOf(task.id);
  const s = dueStatus(task, b?.note?.state === "can_work" ? null : b, undefined, names);
  const cls = { bad: "txt-bad", warn: "txt-warn", block: "txt-block" }[s.tone] || "";
  return (
    <span className={`due-txt ${cls} ${className}`} title={s.detail || ""}>
      {s.chip && <span className="chip chip-block">{s.chip}</span>}{s.chip ? " " : ""}{s.text}
    </span>
  );
}
