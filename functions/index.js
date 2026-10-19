// Cloud Functions cho UniPlan (tùy chọn – cần gói Blaze của Firebase).
// Mỗi sáng 7:00 (giờ Việt Nam) quét mọi nhóm bằng cùng RISK ENGINE với web,
// rồi gửi email tóm tắt cho nhóm trưởng và thành viên có việc nguy cơ trễ.
// Gửi email dùng extension "Trigger Email from Firestore" (ghi vào collection `mail`).
import { onSchedule } from "firebase-functions/v2/scheduler";
import { logger } from "firebase-functions";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { analyzeProject } from "./shared/risk.js";
import { memberName } from "./shared/task.js";
import { toDateStr } from "./shared/date.js";

initializeApp();
const db = getFirestore();

function vnToday() {
  const now = new Date(Date.now() + 7 * 3600 * 1000);
  return toDateStr(new Date(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export const dailyRiskDigest = onSchedule(
  { schedule: "0 7 * * *", timeZone: "Asia/Ho_Chi_Minh", region: "asia-southeast1" },
  async () => {
    const today = vnToday();
    const projects = await db.collection("projects").get();
    let mails = 0;

    for (const pDoc of projects.docs) {
      const project = { id: pDoc.id, ...pDoc.data() };
      if (project.deadline && project.deadline < today) continue; // dự án đã kết thúc
      const tSnap = await pDoc.ref.collection("tasks").get();
      const tasks = tSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      const { risks, health, high } = analyzeProject(project, tasks, today);
      await pDoc.ref.update({ riskSummary: { checkedAt: new Date().toISOString(), health, high, total: risks.length } });

      const important = risks.filter(r => r.level !== "low");
      if (!important.length) continue;

      // Email cho nhóm trưởng
      const leader = project.members?.[project.leaderId];
      if (leader?.email) {
        await db.collection("mail").add({
          to: leader.email,
          message: {
            subject: `[UniPlan] ${project.name}: ${important.length} vấn đề cần xử lý`,
            html: `<p>Chào ${leader.name},</p><p>Sức khỏe tiến độ nhóm <b>${project.name}</b>: ${health}/100.</p><ul>${
              important.map(r => `<li><b>${r.title}</b> – ${r.detail}</li>`).join("")
            }</ul><p>Mở UniPlan → tab "Cứu tiến độ" để xử lý.</p>`
          }
        });
        mails++;
      }

      // Email cho từng thành viên có việc nguy cơ cao
      const byMember = {};
      for (const r of important) {
        const task = tasks.find(t => t.id === r.taskId);
        if (!task || !task.assigneeId || task.assigneeId === "all" || task.assigneeId === project.leaderId) continue;
        (byMember[task.assigneeId] ||= []).push(r);
      }
      for (const [uid, list] of Object.entries(byMember)) {
        const m = project.members?.[uid];
        if (!m?.email) continue;
        await db.collection("mail").add({
          to: m.email,
          message: {
            subject: `[UniPlan] Nhắc việc nhóm ${project.name}`,
            html: `<p>Chào ${memberName(project, uid)},</p><ul>${list.map(r => `<li>${r.title}</li>`).join("")}</ul><p>Cập nhật tiến độ trên UniPlan giúp nhóm nhé!</p>`
          }
        });
        mails++;
      }
    }
    logger.info(`Đã quét ${projects.size} nhóm, tạo ${mails} email.`);
  }
);
