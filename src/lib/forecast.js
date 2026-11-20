// FORECAST ENGINE – dự báo ngày về đích, chấm điểm nguy cơ và lập kế hoạch cứu tiến độ.
// Hàm thuần (không đụng trình duyệt) để dễ kiểm thử: nhận dữ liệu nhóm, trả về kết quả.
//
// Ý tưởng:
// 1. Mỗi việc còn lại bao nhiêu giờ = giờ ước tính × (1 − % tiến độ).
// 2. Mỗi thành viên làm được DAILY_HOURS giờ/ngày cho môn này, làm lần lượt từng việc của mình.
// 3. Việc phụ thuộc chỉ bắt đầu sau khi việc trước xong.
// → Xếp lịch giả lập để ra ngày dự kiến xong của từng việc và của cả nhóm.
import { addDays, daysBetween, todayStr, toDateStr } from "./date.js";
import { isDone, memberName, workers, ALL } from "./task.js";
import { PRIORITY } from "./constants.js";

export const DAILY_HOURS = 2;
export const SILENT_DAYS = 3;
// "Deadline an toàn": hạn nội bộ của nhóm sớm hơn hạn nộp thật, để còn thời gian ghép bài và sửa
export const DEFAULT_BUFFER_DAYS = 2;
export function safeDeadlineOf(project) {
  if (!project?.deadline) return null;
  const buffer = Number.isFinite(Number(project.bufferDays)) ? Number(project.bufferDays) : DEFAULT_BUFFER_DAYS;
  return addDays(project.deadline, -Math.max(0, buffer));
}

const maxDate = (a, b) => (!a ? b : !b ? a : a > b ? a : b);
const dayOf = iso => (iso ? toDateStr(new Date(iso)) : null);

export function estimateHours(t) {
  return Number(t.hours) > 0 ? Number(t.hours) : (PRIORITY[t.priority]?.weight || 2) * 2;
}

export function lastCheckin(t) {
  const list = t.checkins || [];
  return list.length ? list[list.length - 1] : null;
}

/** % hoàn thành (0..1): ưu tiên dữ liệu thật (check-in, checklist), nếu không có thì đoán theo trạng thái. */
export function taskProgress(t) {
  if (isDone(t)) return 1;
  if (t.status === "submitted") return 0.95;
  const list = t.checklist || [];
  const fromList = list.length ? list.filter(i => i.done).length / list.length : null;
  const ck = lastCheckin(t);
  const fromCheck = ck ? (Number(ck.pct) || 0) / 100 : null;
  const floor = t.status === "changes" ? 0.7 : 0;
  if (fromList !== null || fromCheck !== null) return Math.min(0.95, Math.max(fromList || 0, fromCheck || 0, floor));
  return { todo: 0, doing: 0.25, help: 0.25, changes: 0.75 }[t.status] ?? 0;
}

/** Lần cuối người làm có động tĩnh (check-in, bàn giao, đổi trạng thái...). */
export function lastActivityDay(t) {
  let d = dayOf(t.lastUpdateAt) || dayOf(t.createdAt);
  for (const c of t.checkins || []) d = maxDate(d, dayOf(c.at));
  for (const h of t.handoffs || []) d = maxDate(d, dayOf(h.at));
  return d;
}

/** Tỷ lệ việc đã duyệt mà thành viên bàn giao trễ hạn (dùng làm "hệ số chậm"). */
function lateRatio(tasks, memberId) {
  const done = tasks.filter(t => isDone(t) && t.assigneeId === memberId && (t.handoffs || []).length);
  if (!done.length) return 0;
  return done.filter(t => dayOf(t.handoffs[0].at) > t.dueDate).length / done.length;
}

function topoOrder(open, byId) {
  const seen = new Set();
  const out = [];
  const visit = (t, stack) => {
    if (seen.has(t.id) || stack.has(t.id)) return;
    stack.add(t.id);
    for (const id of t.dependsOn || []) {
      const dep = byId[id];
      if (dep && !isDone(dep)) visit(dep, stack);
    }
    seen.add(t.id);
    out.push(t);
  };
  [...open]
    .sort((a, b) => (a.dueDate || "9").localeCompare(b.dueDate || "9") || (PRIORITY[b.priority]?.weight || 2) - (PRIORITY[a.priority]?.weight || 2))
    .forEach(t => visit(t, new Set()));
  return out;
}

/**
 * Dự báo cho một nhóm.
 * @returns {{ finish, deadline, slack, onTrack, daysLeft, tasks: Object, criticalPath: string[], members: Array, heat: Object, days: string[] }}
 */
export function forecastProject(project, allTasks, today = todayStr()) {
  // Việc nhóm trưởng đã “tạm gác” (cắt bớt phạm vi) không tính vào dự báo
  const tasks = allTasks.filter(t => !t.deferred);
  const byId = Object.fromEntries(tasks.map(t => [t.id, t]));
  const open = tasks.filter(t => !isDone(t));
  const order = topoOrder(open, byId);
  const laneFree = {};
  const laneLast = {};
  const out = {};

  for (const t of order) {
    const lane = t.assigneeId || "none";
    const p = taskProgress(t);
    const slow = 1 + 0.25 * lateRatio(tasks, t.assigneeId);
    const remaining = Math.round(estimateHours(t) * (1 - p) * slow * 10) / 10;
    const duration = remaining < 0.2 ? 0 : Math.ceil(remaining / DAILY_HOURS);

    let earliest = today;
    let driver = null;
    for (const id of t.dependsOn || []) {
      const f = out[id];
      if (!f) continue;
      const next = f.duration === 0 ? f.finish : addDays(f.finish, 1);
      if (next > earliest) { earliest = next; driver = { kind: "dep", id }; }
    }
    let start = earliest;
    const free = laneFree[lane] || today;
    if (lane !== ALL && lane !== "none" && free > start) { start = free; driver = { kind: "lane", id: laneLast[lane] }; }

    let finish = duration === 0 ? start : addDays(start, duration - 1);
    const ck = lastCheckin(t);
    // Người làm tự hẹn ngày xong: tin nếu ngày đó chưa qua (hẹn đã quá hạn thì bỏ, dùng ước tính)
    if (ck?.eta && duration > 0 && ck.eta >= today) finish = maxDate(start, ck.eta);
    if (duration > 0 && lane !== ALL && lane !== "none") {
      laneFree[lane] = addDays(finish, 1);
      laneLast[lane] = t.id;
    }

    out[t.id] = {
      id: t.id, progress: p, remaining, duration, start, finish, driver,
      slack: t.dueDate ? daysBetween(finish, t.dueDate) : 0,
      silentDays: Math.max(0, daysBetween(lastActivityDay(t) || today, today))
    };
  }

  // Việc nào đang chặn việc nào
  for (const t of open) {
    for (const id of t.dependsOn || []) if (out[id]) (out[id].blocks ||= []).push(t.id);
  }

  const finish = order.reduce((m, t) => maxDate(m, out[t.id].finish), null);
  const deadline = project.deadline || null;
  const slack = finish && deadline ? daysBetween(finish, deadline) : 0;
  const safeDeadline = safeDeadlineOf(project);
  const safeSlack = finish && safeDeadline ? daysBetween(finish, safeDeadline) : 0;

  // Đường găng: lần ngược từ việc xong muộn nhất theo "nguyên nhân" bắt đầu muộn
  const criticalPath = [];
  let cur = order.reduce((m, t) => (!m || out[t.id].finish > out[m].finish ? t.id : m), null);
  while (cur && !criticalPath.includes(cur)) {
    criticalPath.unshift(cur);
    out[cur].critical = true;
    cur = out[cur].driver?.id || null;
  }

  // Điểm nguy cơ có giải thích
  const people = workers(project);
  const ownLoad = {};
  for (const t of open) if (t.assigneeId && t.assigneeId !== ALL) ownLoad[t.assigneeId] = (ownLoad[t.assigneeId] || 0) + out[t.id].remaining;

  for (const t of open) {
    const f = out[t.id];
    const reasons = [];
    let score = 0;
    const add = (pts, text, tone = "warn") => { score += pts; reasons.push({ text, tone, pts }); };
    const dueIn = daysBetween(today, t.dueDate);
    const owner = memberName(project, t.assigneeId);

    if (dueIn < 0 && t.status !== "submitted") add(35, `Đã quá hạn ${-dueIn} ngày`, "bad");
    else if (f.slack < 0) add(Math.min(40, 15 + 8 * -f.slack), `Dự kiến xong ${fmt(f.finish)} – trễ ${-f.slack} ngày so với hạn`, "bad");

    const startDay = t.startDate || dayOf(t.createdAt) || today;
    const span = Math.max(1, daysBetween(startDay, t.dueDate));
    const elapsed = Math.min(1, Math.max(0, daysBetween(startDay, today) / span));
    if (t.status !== "submitted" && elapsed - f.progress >= 0.3) {
      add(15, `Đã qua ${Math.round(elapsed * 100)}% thời gian nhưng mới xong khoảng ${Math.round(f.progress * 100)}%`);
    }
    if (t.status !== "submitted" && f.silentDays >= SILENT_DAYS && t.assigneeId !== ALL) {
      add(Math.min(25, 10 + 3 * (f.silentDays - SILENT_DAYS)), `${owner} ${f.silentDays} ngày không cập nhật`, "bad");
    }
    if (t.checkpointDate && t.checkpointDate < today && !(t.handoffs || []).length && t.status !== "submitted") add(15, "Lỡ mốc bàn giao nháp");
    // Vấn đề "báo đã làm nhưng chưa có kết quả": tự báo tiến độ cao mà chưa nộp file/link nào
    const ckNow = lastCheckin(t);
    const noResult = !(t.handoffs || []).length && t.status !== "submitted";
    if (noResult && ckNow && Number(ckNow.pct) >= 70 && dueIn <= 2) {
      add(15, `Báo đã làm ${ckNow.pct}% nhưng chưa nộp kết quả nào`, "bad");
    } else if (noResult && dueIn >= 0 && dueIn <= 2 && t.assigneeId !== ALL) {
      add(10, `Còn ${dueIn === 0 ? "hôm nay" : `${dueIn} ngày`} mà chưa nộp file/link kết quả`);
    }
    if (t.status === "help") add(10, t.helpNote ? `Đang cần hỗ trợ: “${t.helpNote}”` : "Thành viên đang báo cần hỗ trợ");
    if (t.status === "changes" && dueIn <= 2) add(10, "Bị yêu cầu sửa và sắp hết hạn");
    const lateDep = (t.dependsOn || []).map(id => byId[id]).find(d => d && !isDone(d) && out[d.id] && (out[d.id].slack < 0 || out[d.id].finish >= t.dueDate));
    if (lateDep) add(15, `Đang chờ “${lateDep.title}” (${memberName(project, lateDep.assigneeId)}) – việc đó dự kiến xong muộn`);
    const capacity = Math.max(0, dueIn + 1) * DAILY_HOURS;
    if (t.assigneeId && t.assigneeId !== ALL && ownLoad[t.assigneeId] > capacity && dueIn >= 0) {
      add(10, `${owner} còn ~${Math.round(ownLoad[t.assigneeId])} giờ việc, chỉ có ~${capacity} giờ đến hạn`);
    }
    if (f.blocks?.length) {
      const names = [...new Set(f.blocks.map(id => memberName(project, byId[id]?.assigneeId)))].join(", ");
      add(Math.min(15, 5 * f.blocks.length), `Đang chặn ${f.blocks.length} việc khác (${names})`);
    }
    const nudges = t.nudges || [];
    const lastNudge = nudges.length ? dayOf(nudges[nudges.length - 1].at) : null;
    if (lastNudge && (!lastActivityDay(t) || lastActivityDay(t) < lastNudge)) add(5, `Đã nhắc ${nudges.length} lần nhưng chưa phản hồi`, "bad");
    if (f.critical && f.slack <= 1 && order.length > 1) add(5, "Nằm trên đường găng – trễ việc này là trễ cả nhóm");

    f.score = Math.min(100, score);
    f.level = f.score >= 70 ? "critical" : f.score >= 45 ? "high" : f.score >= 25 ? "medium" : "low";
    f.reasons = reasons.sort((a, b) => b.pts - a.pts);
  }

  // Bản đồ nhiệt: số giờ mỗi người CẦN làm mỗi ngày để kịp hạn (14 ngày tới)
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i));
  const heat = {};
  for (const w of people) heat[w.id] = days.map(() => 0);
  for (const t of open) {
    const ids = t.assigneeId === ALL ? people.map(w => w.id) : [t.assigneeId];
    const f = out[t.id];
    const end = !t.dueDate || t.dueDate < today ? today : t.dueDate;
    const span = Math.max(1, daysBetween(today, end) + 1);
    const perDay = f.remaining / span / (t.assigneeId === ALL ? Math.max(1, people.length) : 1);
    for (const id of ids) {
      if (!heat[id]) continue;
      for (let i = 0; i < Math.min(span, days.length); i++) heat[id][i] += perDay;
    }
  }

  const members = people.map(w => {
    const mine = open.filter(t => t.assigneeId === w.id);
    return {
      id: w.id, name: w.name, role: w.role,
      remaining: Math.round(mine.reduce((s, t) => s + out[t.id].remaining, 0) * 10) / 10,
      open: mine.length,
      late: mine.filter(t => out[t.id].slack < 0).length,
      silent: Math.max(0, ...mine.filter(t => t.status !== "submitted").map(t => out[t.id].silentDays)),
      peak: Math.max(0, ...heat[w.id])
    };
  });

  return {
    finish, deadline, slack, onTrack: !finish || slack >= 0, safeDeadline, safeSlack,
    daysLeft: deadline ? daysBetween(today, deadline) : null,
    tasks: out, criticalPath, members, heat, days,
    openCount: open.length, lateCount: open.filter(t => out[t.id].slack < 0).length, hasTasks: tasks.length > 0
  };
}

function fmt(d) {
  const [, m, day] = d.split("-");
  return `${day}/${m}`;
}

// Tổng "độ trễ" để so sánh phương án: trễ của cả nhóm tính nặng gấp 3 lần trễ từng việc.
function lateness(f) {
  const perTask = Object.values(f.tasks).reduce((s, x) => s + Math.max(0, -x.slack), 0);
  return Math.max(0, -f.slack) * 3 + perTask;
}

/**
 * Lập kế hoạch cứu: thử các cách (giao lại, tách việc, gia hạn trong deadline chung) trên bản sao,
 * chọn dần cách giảm trễ nhiều nhất, tối đa `maxSteps` bước. Trả về từng bước + dự báo trước/sau.
 */
export function buildRescuePlan(project, tasks, today = todayStr(), maxSteps = 4) {
  const before = forecastProject(project, tasks, today);
  let cur = tasks.map(t => ({ ...t }));
  let f = before;
  const steps = [];
  const people = workers(project);
  let tmp = 0;

  for (let i = 0; i < maxSteps; i++) {
    if (lateness(f) === 0) break;
    const targets = cur.filter(t => !isDone(t) && f.tasks[t.id] && (f.tasks[t.id].slack < 0 || (f.tasks[t.id].critical && f.slack < 0)));
    const options = [];
    for (const t of targets) {
      const ft = f.tasks[t.id];
      if (t.assigneeId === ALL) continue;
      for (const h of people.filter(p => p.id !== t.assigneeId)) {
        if (ft.progress < 0.3 && t.status !== "submitted") {
          options.push({
            type: "reassign", taskId: t.id, to: h.id,
            title: `Giao “${t.title}” cho ${h.name}`,
            why: `${memberName(project, t.assigneeId)} mới làm ~${Math.round(ft.progress * 100)}%, ${h.name} rảnh hơn`,
            ops: [{ kind: "update", taskId: t.id, patch: { assigneeId: h.id, status: t.status === "help" ? "todo" : t.status } }]
          });
        }
        if (ft.remaining >= 2 && t.status !== "submitted") {
          // Chia đôi phần CÒN LẠI: giữ nguyên % đã làm, việc gốc còn ½ tổng giờ, người hỗ trợ nhận ½ số giờ còn lại
          const half = Math.max(1, Math.round(estimateHours(t) / 2));
          const helperHours = Math.max(1, Math.round((estimateHours(t) * (1 - ft.progress)) / 2));
          const id = `__new${tmp++}`;
          // Việc tách ra không được nhận hạn đã qua: dời tới ngày mai (không vượt deadline chung)
          const tomorrow = addDays(today, 1);
          const splitDue = t.dueDate >= today ? t.dueDate : project.deadline && tomorrow > project.deadline ? project.deadline : tomorrow;
          options.push({
            type: "split", taskId: t.id, to: h.id,
            title: `Tách một nửa “${t.title}” cho ${h.name}`,
            why: `Còn ~${Math.round(ft.remaining)} giờ – chia đôi để làm song song`,
            ops: [
              { kind: "update", taskId: t.id, patch: { hours: half } },
              { kind: "create", tempId: id, task: {
                title: `Hỗ trợ: ${t.title}`, assigneeId: h.id, dueDate: splitDue, checkpointDate: "", priority: t.priority, hours: helperHours,
                expectedOutput: `Phần việc tách từ “${t.title}” để kịp hạn`, description: `Kế hoạch cứu tiến độ: chia việc với ${memberName(project, t.assigneeId)}.`, dependsOn: []
              } }
            ]
          });
        }
      }
      if (ft.slack < 0 && project.deadline && ft.finish <= project.deadline && ft.finish > t.dueDate) {
        options.push({
          type: "extend", taskId: t.id,
          title: `Lùi hạn “${t.title}” đến ${fmt(ft.finish)}`,
          why: "Vẫn kịp deadline chung – dùng thời gian dự phòng thay vì để việc bị trễ",
          ops: [{ kind: "update", taskId: t.id, patch: { dueDate: ft.finish } }]
        });
      }
    }

    let best = null;
    for (const o of options) {
      const sim = applyOps(cur, o.ops);
      const fs = forecastProject(project, sim, today);
      // Lùi hạn chỉ là "chữa cháy" nên được tính điểm thấp hơn giao lại / tách việc
      const gain = (lateness(f) - lateness(fs)) * (o.type === "extend" ? 0.6 : 1);
      if (gain > 0 && (!best || gain > best.gain)) best = { ...o, gain, sim, fs };
    }
    if (!best) break;
    steps.push({ type: best.type, taskId: best.taskId, to: best.to, title: best.title, why: best.why, ops: best.ops, finishAfter: best.fs.finish, slackAfter: best.fs.slack });
    cur = best.sim;
    f = best.fs;
  }

  // Người im lặng: không mô phỏng được nhưng là việc nên làm ngay
  const nudges = tasks.filter(t => !isDone(t) && t.status !== "submitted" && before.tasks[t.id]?.silentDays >= SILENT_DAYS && t.assigneeId && t.assigneeId !== ALL)
    .map(t => ({ type: "nudge", taskId: t.id, title: `Nhắc ${memberName(project, t.assigneeId)} cập nhật “${t.title}”`, why: `${before.tasks[t.id].silentDays} ngày không có động tĩnh` }));

  return { before, after: f, steps, nudges, fixed: f.onTrack && !before.onTrack, improved: lateness(f) < lateness(before) };
}

/** Dự báo nếu chỉ áp dụng một phần các bước của kế hoạch. */
export function simulatePlan(project, tasks, steps, today = todayStr()) {
  return forecastProject(project, applyOps(tasks, steps.flatMap(s => s.ops || [])), today);
}

function applyOps(tasks, ops) {
  let list = tasks.map(t => ({ ...t }));
  for (const op of ops) {
    if (op.kind === "update") list = list.map(t => (t.id === op.taskId ? { ...t, ...op.patch } : t));
    if (op.kind === "create") list.push({ status: "todo", handoffs: [], reviews: [], ...op.task, id: op.tempId, createdAt: new Date().toISOString() });
  }
  return list;
}

/**
 * Gợi ý cắt bớt phạm vi khi chia lại việc vẫn không kịp: tạm gác những việc ít quan trọng nhất,
 * chưa làm nhiều, không có việc khác đang chờ – cho tới khi kịp deadline (tối đa `max` việc).
 * @returns {{ cut: string[], candidates: string[], before, after, enough: boolean } | null}
 */
export function suggestScopeCut(project, tasks, today = todayStr(), max = 4) {
  const before = forecastProject(project, tasks, today);
  if (!before.finish || before.onTrack || !project.deadline) return null;
  const live = tasks.filter(t => !t.deferred);
  const waitedOn = new Set(live.filter(t => !isDone(t)).flatMap(t => t.dependsOn || []));
  const candidates = live
    .filter(t => !isDone(t) && t.status !== "submitted" && !waitedOn.has(t.id) && taskProgress(t) < 0.5 && before.tasks[t.id])
    .sort((a, b) => (PRIORITY[a.priority]?.weight || 2) - (PRIORITY[b.priority]?.weight || 2) || before.tasks[b.id].remaining - before.tasks[a.id].remaining);
  const cut = [];
  let after = before;
  // Việc ưu tiên cao vẫn được liệt kê nhưng không tự chọn – để nhóm trưởng quyết
  for (const t of candidates.filter(x => x.priority !== "high")) {
    if (after.onTrack || cut.length >= max) break;
    cut.push(t.id);
    after = forecastProject(project, tasks.map(x => (cut.includes(x.id) ? { ...x, deferred: true } : x)), today);
  }
  return { cut, candidates: candidates.map(t => t.id), before, after, enough: after.onTrack };
}

/** Ảnh hưởng nếu thêm / sửa một việc (dùng cảnh báo ngay khi giao việc). */
export function previewAssignment(project, tasks, draft, today = todayStr()) {
  const before = forecastProject(project, tasks, today);
  const list = draft.id ? tasks.map(t => (t.id === draft.id ? { ...t, ...draft } : t)) : [...tasks, { status: "todo", handoffs: [], reviews: [], ...draft, id: "__draft", createdAt: new Date().toISOString() }];
  const after = forecastProject(project, list, today);
  return { before, after, task: after.tasks[draft.id || "__draft"] };
}

// ---------- Nhắc nhở leo thang ----------
export const NUDGE_LEVELS = [
  { level: 1, label: "Nhắc nhẹ", tone: "soft" },
  { level: 2, label: "Nhắc lần 2", tone: "warn" },
  { level: 3, label: "Báo cả nhóm", tone: "bad" },
  { level: 4, label: "Báo giảng viên", tone: "bad" }
];

export function nextNudgeLevel(task) {
  return Math.min(4, (task.nudges || []).length + 1);
}

export function nudgeMessage(level, project, task, { impact = [], fmtDate = d => d, link = "" } = {}) {
  const owner = memberName(project, task.assigneeId);
  const due = fmtDate(task.dueDate);
  const out = task.expectedOutput ? ` (đầu ra: ${task.expectedOutput})` : "";
  const hit = impact.length ? ` Việc này đang để ${impact.join(", ")} chờ làm tiếp.` : "";
  const open = link ? `\nCập nhật tại: ${link}` : "";
  if (level === 1) return `Chào ${owner}, nhóm "${project.name}" nhắc bạn việc "${task.title}"${out}, hạn ${due}.${hit}\nBạn bấm "Cập nhật nhanh" trên ONTA để báo đang làm tới đâu nhé (10 giây thôi). Vướng thì bấm "Cần hỗ trợ" để nhóm xử lý cùng!${open}`;
  if (level === 2) return `${owner} ơi, mình nhắc lần 2: việc "${task.title}" hạn ${due} vẫn chưa có cập nhật.${hit}\nBạn cập nhật tiến độ trong hôm nay giúp nhóm nha. Nếu không kịp, báo sớm để mình chia lại việc, đỡ ảnh hưởng cả nhóm.${open}`;
  if (level === 3) return `[Cập nhật cho cả nhóm "${project.name}"] Việc "${task.title}" (${owner} phụ trách, hạn ${due}) đã được nhắc ${(task.nudges || []).length} lần nhưng chưa có cập nhật.${hit}\nHôm nay nhóm cần chốt: ${owner} báo tiến độ, hoặc nhóm chia lại việc để kịp deadline chung.${open}`;
  return `Kính gửi thầy/cô,\nNhóm "${project.name}" xin báo cáo: việc "${task.title}" giao cho ${owner} (hạn ${due}) đã được nhóm nhắc ${(task.nudges || []).length} lần nhưng chưa có phản hồi. Nhóm đang phân công lại để kịp deadline và xin ghi nhận để đánh giá đóng góp công bằng.\nEm cảm ơn thầy/cô.`;
}

// ---------- Phản hồi người dùng #5: dự báo phải nói rõ căn cứ và độ chắc chắn ----------
/**
 * Bọc kết quả forecastProject thành dự báo CÓ ĐIỀU KIỆN:
 *  - Khoảng ngày [sớm nhất, muộn nhất] thay vì một ngày tuyệt đối; khoảng rộng hơn khi có việc bị chặn, chờ duyệt, ít lịch sử.
 *  - Căn cứ dự báo (việc còn lại, bị chặn, chờ duyệt, lịch sử hoàn thành, dự phòng).
 *  - Thiếu dữ liệu → mode "rough" (chỉ ước lượng thô) hoặc "none" (từ chối đưa ngày).
 *  - KHÔNG gắn % độ chính xác: ONTA chưa kiểm định dự báo trên đủ nhóm thật.
 * → { mode: "ok" | "rough" | "none", low, high, basis: [string], why, verdict: "ok" | "risk" | "late" }
 */
export function forecastRange(project, allTasks, f, today = todayStr(), blockOf = () => null) {
  const tasks = allTasks.filter(t => !t.deferred);
  const open = tasks.filter(t => !isDone(t));
  const done = tasks.filter(isDone);
  const withHistory = done.filter(t => (t.handoffs || []).some(h => !h.draft)).length;
  const blocked = open.filter(t => blockOf(t.id)?.blocked).length;
  const waitingReview = open.filter(t => t.status === "submitted").length;
  const noDue = open.filter(t => !t.dueDate).length;
  const noSignal = open.filter(t => !(t.checkins || []).length && !(t.handoffs || []).length && t.status === "todo").length;
  const basis = [`${open.length} nhiệm vụ còn lại`];
  if (blocked) basis.push(`${blocked} nhiệm vụ đang bị chặn bởi đầu vào`);
  if (waitingReview) basis.push(`${waitingReview} bàn giao đang chờ duyệt`);
  if (noDue) basis.push(`${noDue} nhiệm vụ chưa có hạn`);
  basis.push(withHistory >= 3 ? `Dùng tốc độ thực tế từ ${withHistory} việc đã hoàn thành` : `Thiếu lịch sử đủ dài để ước lượng chắc chắn (${withHistory} việc đã hoàn thành)`);
  if (!open.length) return { mode: "none", basis, why: "Không còn việc mở – không cần dự báo.", verdict: "ok" };
  if (!f.finish || noDue === open.length) return { mode: "none", basis, why: "Chưa đủ dữ liệu để dự báo ngày hoàn thành: các việc còn lại chưa có hạn hoặc chưa có thông tin tiến độ.", verdict: "risk" };
  // Độ rộng khoảng: chờ duyệt (+1 ngày cho duyệt / sửa), bị chặn (+2 ngày), ít lịch sử (+30% thời gian còn lại, tối thiểu 1 ngày)
  const remainDays = Math.max(0, daysBetween(today, f.finish));
  const spread = (waitingReview ? 1 : 0) + (blocked ? 2 : 0) + (withHistory >= 3 ? Math.ceil(remainDays * 0.15) : Math.max(1, Math.ceil(remainDays * 0.3)));
  const low = f.finish, high = addDays(f.finish, spread);
  const rough = withHistory < 3 && noSignal > open.length / 2;
  if (project.deadline) basis.push(`Đã tính dự phòng: hạn an toàn ${fmt(f.safeDeadline || project.deadline)} trước deadline ${fmt(project.deadline)}`);
  const verdict = !project.deadline ? "risk" : low > project.deadline ? "late" : high > project.deadline ? "risk" : "ok";
  return { mode: rough ? "rough" : "ok", low, high, basis, why: rough ? "Ước lượng thô: phần lớn việc còn lại chưa có cập nhật tiến độ và nhóm chưa có lịch sử hoàn thành – chưa thể đưa một ngày cụ thể." : "", verdict };
}
