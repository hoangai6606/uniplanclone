// Mission Card – thẻ mời nhận phần bài nhóm. Hàm thuần dùng chung cho máy chủ (api/mission.js), bản demo và giao diện.
// Người có link chỉ thấy: tên nhóm, hạn, các PHẦN việc (tên, hạn, đã có người nhận chưa + tên gọi người nhận).
// Không lộ email, tài liệu, bài làm, bình luận.
const firstName = n => String(n || "").replace(/\(.*?\)/g, "").trim().split(/\s+/).pop() || "Một bạn";
const done = t => ["approved"].includes(t.status) || t.deferred;

/** Phần mở cho thành viên tự nhận: việc không phải ghép bài cuối, chưa giao ai, chưa xong. */
export const isOpenPart = t => !t.final && !t.deferred && (t.assigneeId === "" || t.assigneeId == null) && t.status !== "approved";
/** Các "phần" của bài: mọi việc trừ việc ghép bài cuối và việc giao chung cả nhóm. */
export const partsOf = tasks => (tasks || []).filter(t => !t.final && t.assigneeId !== "all" && !t.deferred);

export function missionSummary(project, tasks, viewerId = "") {
  // Giữ đúng thứ tự trong đề (order lưu khi tạo); việc thêm sau xếp theo thời điểm tạo
  const parts = partsOf(tasks).sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || String(a.createdAt || "").localeCompare(String(b.createdAt || "")) || String(a.title).localeCompare(String(b.title)))
    .map(t => ({
      id: t.id, title: String(t.title || "").slice(0, 90), dueDate: t.dueDate || "",
      taken: !isOpenPart(t), by: isOpenPart(t) ? "" : firstName(project.members?.[t.assigneeId]?.name), mine: Boolean(viewerId) && t.assigneeId === viewerId, done: done(t)
    }));
  const taken = parts.filter(p => p.taken).length;
  const members = Object.values(project.members || {}).filter(m => m.role !== "teacher").length;
  return {
    name: project.name, course: project.course || "", deadline: project.deadline || "", kind: project.kind || "",
    leader: firstName(project.members?.[project.leaderId]?.name), members, parts, taken, total: parts.length, open: parts.length - taken,
    joinMode: project.joinMode === "open" ? "open" : "approve", closed: Boolean(project.dissolvedAt || project.locked)
  };
}

/** Một dòng tóm tắt để gửi kèm link (Zalo / Messenger) và làm tiêu đề xem trước link. */
export function missionLine(s) {
  if (!s) return "";
  if (!s.total) return `Mời bạn vào nhóm "${s.name}" trên ONTA`;
  return s.open ? `${s.name} – còn ${s.open}/${s.total} phần chưa có người nhận` : `${s.name} – đã đủ người nhận ${s.total} phần`;
}

/** Tin nhắn gửi vào nhóm Zalo kèm link mời. */
export function missionMessage(s, url) {
  const dl = s.deadline ? ` · hạn nộp ${s.deadline.slice(8, 10)}/${s.deadline.slice(5, 7)}` : "";
  const open = s.parts.filter(p => !p.taken).map(p => `▫️ ${p.title}`);
  const taken = s.parts.filter(p => p.taken).map(p => `✅ ${p.title} – ${p.by}`);
  return [`📌 ${s.name}${dl}`, s.open ? `Mọi người vào chọn phần mình làm nhé (còn ${s.open}/${s.total} phần):` : "Các phần đã có người nhận:", ...taken, ...open, "", `👉 Chọn phần: ${url}`].join("\n");
}

/** Đường dẫn mời: /m/MÃ (máy chủ trả trang có xem trước cho Zalo rồi chuyển vào ONTA). */
export const missionUrl = (origin, code) => `${String(origin).replace(/\/$/, "")}/m/${code}`;
