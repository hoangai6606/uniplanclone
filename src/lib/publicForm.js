// ONTA Work – Public Form (gói Plus, đặc tả V.2 & IX): khách bên ngoài gửi brief qua liên kết.
// Bài gửi đi vào HÀNG CHỜ TIẾP NHẬN, không tự thành Task. Người tiếp nhận chuyển vào Trung tâm yêu cầu
// (chấp nhận / làm rõ / từ chối như yêu cầu nội bộ) hoặc xoá nếu là rác.
// Giới hạn ở đây phải khớp firestore.rules (forms/{id}/subs).

export const SUB_LIMITS = { name: 120, contact: 120, content: 3000, contentMin: 15, link: 300 };
export const FORM_LIMITS = { title: 120, intro: 600 };

const clean = s => String(s ?? "").replace(/\s+\n/g, "\n").trim();

/** Kiểm tra bài gửi của khách. Trả về { ok, errors: {field: msg}, data }. */
export function validateSub(input, today) {
  const d = {
    name: clean(input.name).slice(0, SUB_LIMITS.name + 1),
    contact: clean(input.contact).slice(0, SUB_LIMITS.contact + 1),
    content: clean(input.content),
    wantDue: String(input.wantDue || ""),
    link: clean(input.link)
  };
  const e = {};
  if (input.website) e.form = "Không gửi được."; // ô bẫy ẩn: người thật không điền
  if (!d.name) e.name = "Nhập tên công ty hoặc tên bạn.";
  else if (d.name.length > SUB_LIMITS.name) e.name = `Tối đa ${SUB_LIMITS.name} ký tự.`;
  if (!d.contact) e.contact = "Nhập email hoặc số điện thoại để bên nhận liên hệ lại.";
  else if (d.contact.length > SUB_LIMITS.contact) e.contact = `Tối đa ${SUB_LIMITS.contact} ký tự.`;
  else if (!/@/.test(d.contact) && (d.contact.match(/\d/g) || []).length < 8) e.contact = "Email hoặc số điện thoại chưa đúng.";
  if (d.content.length < SUB_LIMITS.contentMin) e.content = "Mô tả rõ hơn kết quả bạn cần nhận (ít nhất vài câu).";
  else if (d.content.length > SUB_LIMITS.content) e.content = `Tối đa ${SUB_LIMITS.content} ký tự.`;
  if (d.wantDue && (!/^\d{4}-\d{2}-\d{2}$/.test(d.wantDue) || (today && d.wantDue < today))) e.wantDue = "Hạn mong muốn không hợp lệ.";
  if (d.link && (!/^https?:\/\/\S+$/i.test(d.link) || d.link.length > SUB_LIMITS.link)) e.link = "Đường dẫn cần bắt đầu bằng http:// hoặc https://";
  return { ok: !Object.keys(e).length, errors: e, data: d };
}

/** Bài gửi → yêu cầu trong Trung tâm yêu cầu (trạng thái "Chờ tiếp nhận", người tiếp nhận theo biểu mẫu). */
export function subToRequest(sub, form, { by, ownerId, now = new Date().toISOString() }) {
  const first = sub.content.split("\n").find(Boolean) || sub.content;
  const title = `${sub.name}: ${first.length > 80 ? `${first.slice(0, 80)}…` : first}`;
  return {
    kind: "request", source: "form", formId: form.id, formTitle: form.title,
    title, goal: sub.content, expected: "", dept: "Khách hàng / bên ngoài",
    external: { name: sub.name, contact: sub.contact }, link: sub.link || "",
    receiverId: form.receiverId || ownerId, priority: "medium", wantDue: sub.wantDue || "",
    requesterId: by, status: "new", createdAt: now, submittedAt: sub.at || now,
    history: [{ at: sub.at || now, by: "", action: "form", note: `Gửi qua biểu mẫu “${form.title}”` }, { at: now, by, action: "intake", note: "Đã kiểm tra, chuyển vào Trung tâm yêu cầu" }]
  };
}

export const formUrl = id => `${typeof window !== "undefined" ? window.location.origin : ""}/#/f/${id}`;
