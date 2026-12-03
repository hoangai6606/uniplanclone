// Nhắc việc tự động mỗi sáng – chọn ai cần nhận email và vì sao (hàm thuần, chạy được cả trên máy chủ lẫn test).
// Thành viên: chỉ nhận khi có việc trễ / sắp hạn chưa nộp / im lặng lâu / dự báo trễ.
// Nhóm trưởng: nhận bản tóm tắt khi nhóm có vấn đề hoặc có bài chờ duyệt.
import { forecastProject, SILENT_DAYS } from "./forecast.js";
import { isDone, memberName } from "./task.js";
import { daysBetween, formatShort } from "./date.js";

const reasonOf = i => i.overdue ? `trễ ${i.overdue} ngày`
  : i.dueSoon ? (i.dueIn === 0 ? "hạn hôm nay, chưa nộp" : "hạn ngày mai, chưa nộp")
    : i.willBeLate ? `dự kiến trễ ${i.willBeLate} ngày`
      : `${i.silent} ngày chưa cập nhật`;

/**
 * @param {{ projects: object[], tasksByProject: Record<string, object[]>, users: Record<string, {name?, email?, preferences?}>, today: string, appUrl: string }} input
 * @returns {{ members: Array<{uid, to, name, items}>, leaders: Array<{uid, to, name, groups}> }}
 */
export function planDailyEmails({ projects, tasksByProject, users, today, appUrl, everyone = false, reviewsByUser = {} }) {
  const byMember = {};
  const byLeader = {};
  for (const p of projects) {
    const tasks = tasksByProject[p.id] || [];
    if (!tasks.length) continue;
    const f = forecastProject(p, tasks, today);
    const open = tasks.filter(t => !isDone(t) && !t.deferred);
    const link = `${appUrl}/#/projects/${p.id}`;
    const issues = [];
    for (const t of open) {
      if (!t.assigneeId || t.assigneeId === "all" || t.status === "submitted") continue;
      if (p.members?.[t.assigneeId]?.role === "teacher") continue;
      const x = f.tasks[t.id];
      const overdue = t.dueDate && t.dueDate < today ? daysBetween(t.dueDate, today) : 0;
      const dueIn = t.dueDate ? daysBetween(today, t.dueDate) : null;
      const dueSoon = !overdue && dueIn !== null && dueIn <= 1 && !(t.handoffs || []).length;
      const silent = x && x.silentDays >= SILENT_DAYS ? x.silentDays : 0;
      const willBeLate = !overdue && x && x.slack < 0 ? -x.slack : 0;
      if (!overdue && !dueSoon && !silent && !willBeLate) continue;
      const waiting = [...new Set(open.filter(o => (o.dependsOn || []).includes(t.id) && o.assigneeId !== t.assigneeId).map(o => memberName(p, o.assigneeId)))];
      issues.push({ uid: t.assigneeId, projectId: p.id, projectName: p.name, taskId: t.id, title: t.title, dueDate: t.dueDate, overdue, dueIn, dueSoon, silent, willBeLate, waiting, link: `${link}?tab=tasks` });
    }
    for (const i of issues) (byMember[i.uid] ||= []).push({ ...i, reason: reasonOf(i) });
    const waitingReview = open.filter(t => t.status === "submitted").length;
    if (p.leaderId && (issues.length || (f.finish && !f.onTrack) || waitingReview)) {
      (byLeader[p.leaderId] ||= []).push({
        projectId: p.id, projectName: p.name, deadline: p.deadline, finish: f.finish, onTrack: !f.finish || f.onTrack, slack: f.slack,
        waitingReview, overdue: issues.filter(i => i.overdue).length, link: `${link}?tab=rescue`,
        issues: issues.map(i => ({ who: memberName(p, i.uid), title: i.title, reason: reasonOf(i) }))
      });
    }
  }
  // Gửi tới email nhận nhắc riêng (vd. email trường Outlook) nếu người dùng đã đặt, không thì email đăng nhập
  const inbox = uid => users[uid]?.preferences?.notifyEmail || users[uid]?.email;
  // everyone: lấy cả người không nhận email (dùng cho thông báo đẩy lúc 8:00)
  const wants = uid => everyone ? Boolean(users[uid]) : inbox(uid) && users[uid]?.preferences?.emailNudges !== false;
  return {
    members: Object.entries(byMember).filter(([uid]) => wants(uid)).map(([uid, items]) => ({ uid, to: inbox(uid), name: users[uid].name || users[uid].email || "", items, review: reviewsByUser[uid] || null })),
    leaders: Object.entries(byLeader).filter(([uid]) => wants(uid)).map(([uid, groups]) => ({ uid, to: inbox(uid), name: users[uid].name || users[uid].email || "", groups }))
  };
}

const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const shell = (body, appUrl) => `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#0f172a;max-width:560px">${body}
<p style="color:#64748b;font-size:12px;margin-top:24px">Email tự động từ ONTA. Tắt email nhắc hoặc đổi email nhận: <a href="${appUrl}/#/account">Cài đặt tài khoản → Thông báo</a>. <a href="${appUrl}">${esc(appUrl.replace(/^https?:\/\//, ""))}</a></p></div>`;

/** Email cho thành viên. `intro` là lời mở đầu (AI viết hoặc mẫu có sẵn). */
// Người chưa bật thông báo: email kèm lời mời bật 1 lần (bấm là mở đúng chỗ bật)
const PUSH_CTA = "Muốn được nhắc ngay trên điện thoại (hoặc Zalo) thay vì đợi email 8:00? Bật 1 lần";
export function memberEmail({ name, items, intro, appUrl, pushOff = false, review = null }) {
  const first = name.split(" ").slice(-1)[0];
  const lines = items.map(i => `• ${i.title} (${i.projectName}) – ${i.reason}${i.waiting.length ? ` · ${i.waiting.join(", ")} đang chờ phần này` : ""}`);
  const enable = `${appUrl}/#/account?focus=notify`;
  const text = [`Chào ${first},`, "", intro, "", ...lines, "", `Cập nhật nhanh (10 giây): ${items[0].link}`, ...(pushOff ? ["", `${PUSH_CTA}: ${enable}`] : []), ...(review?.question ? ["", `Ôn nhanh – ${review.term}: ${review.question}`, `Trả lời 30 giây: ${review.link}`] : [])].join("\n");
  const html = shell(`<p>Chào ${esc(first)},</p><p>${esc(intro)}</p><ul>${items.map(i => `<li><b>${esc(i.title)}</b> <span style="color:#64748b">(${esc(i.projectName)})</span> – <span style="color:#b91c1c">${esc(i.reason)}</span>${i.waiting.length ? `<br><span style="color:#64748b">${esc(i.waiting.join(", "))} đang chờ phần này</span>` : ""}</li>`).join("")}</ul>
<p><a href="${items[0].link}" style="display:inline-block;padding:10px 18px;background:#2563eb;color:#fff;border-radius:10px;text-decoration:none;font-weight:bold">Cập nhật tiến độ (10 giây)</a></p>${review?.question ? `<div style="margin-top:18px;padding:12px 14px;border:1px solid #e2e8f0;border-radius:12px;background:#f8fafc"><b>Ôn nhanh – ${esc(review.term)}</b><p style="margin:6px 0">${esc(review.question)}</p><a href="${review.link}" style="color:#2563eb;font-weight:bold">Trả lời 30 giây →</a></div>` : ""}${pushOff ? `<p style="margin-top:18px;padding:12px 14px;background:#f0f7ff;border-radius:10px">🔔 ${PUSH_CTA}: <a href="${enable}" style="font-weight:bold">Bật thông báo</a></p>` : ""}`, appUrl);
  const late = items.filter(i => i.overdue).length;
  return { subject: `[ONTA] ${items.length} việc cần bạn cập nhật${late ? ` (${late} đã trễ hạn)` : " hôm nay"}`, text, html };
}

/** Lời mở đầu mẫu khi không dùng AI (hoặc AI lỗi). */
export function defaultIntro(items) {
  const waiting = [...new Set(items.flatMap(i => i.waiting))];
  return waiting.length
    ? `${waiting.join(", ")} đang chờ phần của bạn để làm tiếp. Nếu đang vướng, chỉ cần cập nhật % đã làm hoặc báo “cần hỗ trợ” – nhóm trưởng sẽ biết để xoay xở.`
    : "Nhóm cần biết phần của bạn đang tới đâu. Nếu đang vướng, chỉ cần cập nhật % đã làm hoặc báo “cần hỗ trợ” – không cần làm xong mới cập nhật.";
}

/** Báo thành viên khi nhóm bị giải tán, hoặc được khôi phục. */
export function dissolveEmail({ projectName, leaderName, purgeAt, restored = false, appUrl }) {
  const day = purgeAt ? formatShort(String(purgeAt).slice(0, 10)) : "";
  const subject = restored ? `[ONTA] Nhóm "${projectName}" đã được khôi phục` : `[ONTA] Nhóm "${projectName}" đã được giải tán`;
  const body = restored
    ? [`${leaderName} đã khôi phục nhóm "${projectName}". Nhóm và toàn bộ dữ liệu đã trở lại trong ONTA của bạn.`]
    : [`${leaderName} đã giải tán nhóm "${projectName}". Nhóm tạm ẩn khỏi ONTA của bạn.`,
      `Dữ liệu được giữ tới ngày ${day}, sau đó bị xoá vĩnh viễn. Nếu cần giữ lại bài làm hoặc tài liệu, hãy nhờ ${leaderName} khôi phục nhóm trước ngày đó.`];
  return { subject, text: [...body, "", appUrl].join("\n"), html: shell(body.map(p => `<p>${esc(p)}</p>`).join(""), appUrl) };
}

/** Email tóm tắt buổi sáng cho nhóm trưởng. */
export function leaderEmail({ name, groups, today, appUrl, noPush = 0 }) {
  const noPushLine = noPush ? `${noPush} thành viên chưa bật thông báo – chỉ nhận email nên dễ lỡ việc. Vào nhóm › Thành viên › Nhắc bật.` : "";
  const first = name.split(" ").slice(-1)[0];
  // Nhóm có việc đã quá hạn thì không báo "kịp hạn" dù dự báo tổng còn kịp
  const bad = g => !g.onTrack || g.overdue > 0;
  const status = g => !g.onTrack ? `dự kiến trễ ${-g.slack} ngày (về đích ${formatShort(g.finish)}, deadline ${formatShort(g.deadline)})`
    : g.overdue ? `${g.overdue} việc đã quá hạn – cần xử lý ngay` : "đang kịp hạn";
  const text = [`Chào ${first}, tình hình nhóm sáng ${formatShort(today)}:`, "", ...groups.flatMap(g => [
    `■ ${g.projectName}: ${status(g)}${g.waitingReview ? ` · ${g.waitingReview} bài chờ bạn duyệt` : ""}`,
    ...g.issues.map(i => `   - ${i.who}: ${i.title} – ${i.reason}`), `   Mở Cứu tiến độ: ${g.link}`, ""
  ]), "Các thành viên trên đã được ONTA nhắc qua email.", ...(noPushLine ? [noPushLine] : [])].join("\n");
  const html = shell(`<p>Chào ${esc(first)}, tình hình nhóm sáng ${formatShort(today)}:</p>${groups.map(g => `<div style="margin:12px 0;padding:12px 14px;border:1px solid #e2e8f0;border-radius:12px">
<b>${esc(g.projectName)}</b> – <span style="color:${bad(g) ? "#b91c1c" : "#15803d"}">${esc(status(g))}</span>${g.waitingReview ? ` · ${g.waitingReview} bài chờ bạn duyệt` : ""}
${g.issues.length ? `<ul>${g.issues.map(i => `<li>${esc(i.who)}: ${esc(i.title)} – ${esc(i.reason)}</li>`).join("")}</ul>` : ""}
<a href="${g.link}">Mở Cứu tiến độ →</a></div>`).join("")}<p style="color:#64748b">Các thành viên trên đã được ONTA nhắc qua email.</p>${noPushLine ? `<p style="padding:12px 14px;background:#fffbeb;border-radius:10px;color:#92400e">${esc(noPushLine)}</p>` : ""}`, appUrl);
  const nBad = groups.filter(bad).length;
  return { subject: nBad ? `[ONTA] ${nBad} nhóm có nguy cơ trễ – tóm tắt sáng ${formatShort(today)}` : `[ONTA] Tóm tắt nhóm sáng ${formatShort(today)}`, text, html };
}
