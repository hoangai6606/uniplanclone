// ONTA Admin – hành trình người dùng (dữ liệu tự ghi trong Firestore "journey", không gửi bên thứ ba).
// Mỗi sự kiện: { e, sid, uid?, at, path?, dev?, src?, meta?, err?, space? } – KHÔNG chứa nội dung bài, mật khẩu, token.
// Định nghĩa (hiển thị trong Admin để không hiểu sai):
//  - DAU: người đã đăng nhập có ít nhất 1 hành động có ý nghĩa trong 24 giờ (không tính chỉ mở trang / lỗi).
//  - Kích hoạt: tài khoản mới tạo hoặc tham gia nhóm trong 7 ngày đầu.
//  - Bỏ dở: bắt đầu một bước nhưng không hoàn thành bước kế tiếp trong khung đo (mặc định 24 giờ).

export const EVENTS = [
  "visit", "identify", "page", "click", "js_error", "fs_error",
  "signup_open", "signup_ok", "signup_fail", "login_open", "login_ok", "login_fail", "logout",
  "dashboard", "space_pick", "group_create_open", "setup_step", "group_create", "group_join", "invite_sent", "assign_open", "handover_start", "group_join_request", "group_fail", "task_create",
  "pricing_view", "plan_pick", "checkout_start", "checkout_qr", "pay_ok",
  "rescue_alert", "rescue_detail", "rescue_option", "rescue_done", "feedback",
  "notice_load", "forecast_snap", "forecast_done", "push_on", "zalo_on",
  "start_pick", "plan_preview", "mission_open", "part_claim", "task_ack", "focus_do", "milestone_share", "pro_tool_open", "pro_panel_upgrade", "ai_use"
];
export const PASSIVE = new Set(["visit", "identify", "page", "click", "js_error", "fs_error", "signup_open", "login_open", "signup_fail", "login_fail", "notice_load", "forecast_snap", "forecast_done", "mission_open"]);
const H = 3600000, DAY = 24 * H;
const ms = iso => Date.parse(iso);

/** Gộp phiên ẩn danh với tài khoản: phiên nào có sự kiện kèm uid thì cả phiên thuộc người đó. */
export function subjectsOf(events) {
  const sidUser = {};
  for (const e of events) if (e.uid && e.sid && !sidUser[e.sid]) sidUser[e.sid] = e.uid;
  const key = e => (e.uid || (e.sid && sidUser[e.sid]) || `s:${e.sid || "?"}`);
  const map = new Map();
  for (const e of [...events].sort((a, b) => a.at.localeCompare(b.at))) {
    const k = key(e);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(e);
  }
  return map;
}

/** 4 phễu theo đặc tả. step = [nhãn, các sự kiện tính là đã tới bước, các sự kiện lỗi ở bước này] */
export const FUNNELS = {
  signup: { name: "Đăng ký", note: "ONTA chưa có bước xác thực email nên phễu đi thẳng từ đăng ký tới trang chính.", steps: [
    ["Truy cập ONTA", ["visit"]], ["Mở đăng ký", ["signup_open"]], ["Đăng ký thành công", ["signup_ok"], ["signup_fail"]], ["Vào trang chính", ["dashboard"]]] },
  onboard: { name: "Bắt đầu sử dụng", steps: [
    ["Vào trang chính", ["dashboard"]], ["Chọn không gian", ["space_pick"]], ["Tạo hoặc tham gia nhóm", ["group_create", "group_join", "group_join_request"], ["group_fail"]], ["Tạo công việc đầu tiên", ["task_create"]]] },
  // Đo theo góp ý "ONTA Social Activation": người tạo tới được giá trị đầu tiên chưa, người được mời có nhận phần không
  first: { name: "Bài nhóm đầu tiên", note: "Người tự bắt đầu: chọn cách bắt đầu → xem kế hoạch nháp → tạo nhóm → gửi lời mời.", steps: [
    ["Vào trang chính", ["dashboard"]], ["Chọn cách bắt đầu", ["start_pick"]], ["Xem kế hoạch nháp", ["plan_preview"]], ["Tạo nhóm", ["group_create"], ["group_fail"]], ["Gửi lời mời", ["invite_sent"]]] },
  invitee: { name: "Người được mời", note: "Mở link mời (Mission Card) → đăng ký / đăng nhập → vào nhóm → tự nhận phần hoặc xác nhận việc được giao.", steps: [
    ["Mở link mời", ["mission_open"]], ["Đăng ký / đăng nhập", ["signup_ok", "login_ok", "identify"], ["signup_fail", "login_fail"]], ["Vào nhóm", ["group_join", "group_join_request"], ["group_fail"]], ["Nhận phần / xác nhận việc", ["part_claim", "task_ack"]]] },
  upgrade: { name: "Nâng cấp gói", steps: [
    ["Mở bảng giá", ["pricing_view"]], ["Chọn gói", ["plan_pick"]], ["Tạo mã QR thanh toán", ["checkout_qr"]], ["Thanh toán thành công", ["pay_ok"]]] },
  rescue: { name: "Xử lý Rescue", steps: [
    ["Thấy cảnh báo Rescue", ["rescue_alert"]], ["Xem chi tiết hồ sơ", ["rescue_detail"]], ["Chọn phương án", ["rescue_option"]], ["Cứu thành công (duyệt đạt)", ["rescue_done"]]] }
};

const median = xs => { const a = xs.filter(Number.isFinite).sort((x, y) => x - y); if (!a.length) return null; const m = Math.floor(a.length / 2); return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };

/**
 * Tính phễu. windowH: phải tới bước kế trong bao nhiêu giờ (24 hoặc 168). Người tới bước kế muộn hơn được đếm là "quay lại sau".
 * Trả về steps[{ label, reached, converted, dropped, rate, medianH, errors, later, stopped: [subjectKey] }]
 */
export function funnel(events, def, windowH = 24) {
  const subs = subjectsOf(events);
  const out = def.steps.map(([label]) => ({ label, reached: 0, converted: 0, dropped: 0, later: 0, times: [], errors: 0, errCodes: {}, stopped: [] }));
  for (const [key, list] of subs) {
    let prevAt = null;
    for (let i = 0; i < def.steps.length; i++) {
      const [, hit, fails = []] = def.steps[i];
      fails.forEach(f => list.filter(e => e.e === f && (!prevAt || e.at >= prevAt)).forEach(e => { out[i].errors++; const c = e.err || "khác"; out[i].errCodes[c] = (out[i].errCodes[c] || 0) + 1; }));
      const ev = list.find(e => hit.includes(e.e) && (!prevAt || e.at >= prevAt));
      if (!ev) { if (i > 0 && prevAt) { out[i - 1].dropped++; out[i - 1].stopped.push(key); } break; }
      if (i > 0) {
        const dt = (ms(ev.at) - ms(prevAt)) / H;
        if (dt > windowH) { out[i - 1].dropped++; out[i - 1].later++; out[i - 1].stopped.push(key); out[i].reached++; prevAt = ev.at; continue; }
        out[i - 1].converted++; out[i].times.push(dt);
      }
      out[i].reached++;
      prevAt = ev.at;
      if (i === def.steps.length - 1) out[i].converted++;
    }
  }
  return out.map((s, i) => ({ ...s, rate: i === 0 ? null : (out[i - 1].reached ? Math.round((s.reached / out[i - 1].reached) * 100) : null), medianH: median(s.times) }));
}

/** Bước có tỷ lệ rơi lớn nhất (điểm bỏ dở). */
export const worstStep = steps => steps.slice(0, -1).map((s, i) => ({ i, label: s.label, next: steps[i + 1].label, lost: s.reached ? Math.round(((s.reached - steps[i + 1].reached) / s.reached) * 100) : 0 })).filter(x => x.lost > 0).sort((a, b) => b.lost - a.lost)[0] || null;

const inRange = (e, from, to) => e.at >= from && e.at < to;
const iso = t => new Date(t).toISOString();

/** 6 KPI + so sánh kỳ trước. users: [{id, createdAt}], extra: { activeGroups, mrr } (từ chỉ số nhóm / doanh thu đã có). */
export function overview(events, users, days, now = Date.now(), extra = {}) {
  const P = days * DAY, from = iso(now - P), prevFrom = iso(now - 2 * P), to = iso(now);
  const dauOf = end => new Set(events.filter(e => e.uid && !PASSIVE.has(e.e) && e.at >= iso(end - DAY) && e.at < iso(end)).map(e => e.uid)).size;
  const signups = (a, b) => users.filter(u => u.createdAt && u.createdAt >= a && u.createdAt < b);
  const activation = (a, b) => {
    const cohort = signups(a, b).filter(u => ms(u.createdAt) <= now - DAY);
    if (!cohort.length) return null;
    const act = cohort.filter(u => events.some(e => e.uid === u.id && (e.e === "group_create" || e.e === "group_join") && ms(e.at) - ms(u.createdAt) <= 7 * DAY)).length;
    return Math.round((act / cohort.length) * 100);
  };
  const abandon = (a, b) => {
    const st = funnel(events.filter(e => inRange(e, a, b) || (e.e === "signup_ok" && e.at >= a)), { steps: [["", ["signup_open"]], ["", ["signup_ok"], ["signup_fail"]]] }, 24);
    return st[0].reached ? Math.round((st[0].dropped / st[0].reached) * 100) : null;
  };
  const delta = (a, b) => (a == null || b == null || b === 0 ? null : Math.round(((a - b) / b) * 1000) / 10);
  const cur = { dau: dauOf(now), signups: signups(from, to).length, activation: activation(from, to), abandon: abandon(from, to) };
  const prev = { dau: dauOf(now - P), signups: signups(prevFrom, from).length, activation: activation(prevFrom, from), abandon: abandon(prevFrom, from) };
  return {
    kpis: [
      { k: "dau", label: "DAU", value: cur.dau, change: delta(cur.dau, prev.dau), good: "up", def: "Người đăng nhập có ít nhất 1 hành động có ý nghĩa trong 24 giờ qua" },
      { k: "signups", label: "Đăng ký mới", value: cur.signups, change: delta(cur.signups, prev.signups), good: "up", def: `Tài khoản tạo thành công trong ${days} ngày` },
      { k: "activation", label: "Tỷ lệ kích hoạt", value: cur.activation, unit: "%", change: cur.activation != null && prev.activation != null ? cur.activation - prev.activation : null, pts: true, good: "up", def: "Tài khoản mới tạo hoặc tham gia nhóm trong 7 ngày đầu" },
      { k: "abandon", label: "Tỷ lệ bỏ dở đăng ký", value: cur.abandon, unit: "%", change: cur.abandon != null && prev.abandon != null ? cur.abandon - prev.abandon : null, pts: true, good: "down", def: "Mở đăng ký nhưng không đăng ký thành công trong 24 giờ" },
      { k: "groups", label: "Nhóm hoạt động", value: extra.activeGroups ?? null, good: "up", def: "Nhóm có thao tác thật trong 7 ngày" },
      { k: "mrr", label: "MRR", value: extra.mrr ?? null, money: true, good: "up", def: "Doanh thu định kỳ hằng tháng từ gói đang hiệu lực" }
    ]
  };
}

/** Chuỗi theo ngày: DAU, đăng ký mới, đã kích hoạt (cho biểu đồ). */
export function dailySeries(events, users, days, now = Date.now()) {
  const out = [];
  for (let d = days - 1; d >= 0; d--) {
    const end = now - d * DAY, start = end - DAY;
    const a = iso(start), b = iso(end);
    const dau = new Set(events.filter(e => e.uid && !PASSIVE.has(e.e) && e.at >= a && e.at < b).map(e => e.uid)).size;
    const newU = users.filter(u => u.createdAt && u.createdAt >= a && u.createdAt < b);
    const act = newU.filter(u => events.some(e => e.uid === u.id && (e.e === "group_create" || e.e === "group_join"))).length;
    out.push({ day: new Date(end - 1).toISOString().slice(5, 10), dau, signups: newU.length, activated: act });
  }
  return out;
}

/** Giữ chân theo tuần: trong số người hoạt động tuần trước, bao nhiêu % quay lại tuần này. */
export function weeklyRetention(events, weeks = 6, now = Date.now()) {
  const W = 7 * DAY;
  const activeIn = k => new Set(events.filter(e => e.uid && !PASSIVE.has(e.e) && ms(e.at) >= now - (k + 1) * W && ms(e.at) < now - k * W).map(e => e.uid));
  const out = [];
  for (let k = weeks - 1; k >= 0; k--) {
    const prev = activeIn(k + 1), cur = activeIn(k);
    const back = [...prev].filter(u => cur.has(u)).length;
    out.push({ week: `T-${k}`, base: prev.size, rate: prev.size ? Math.round((back / prev.size) * 100) : null });
  }
  return out;
}

/** Cảnh báo tự động – là dấu hiệu cần kiểm tra, không phải kết luận. */
export function alerts(events, users, now = Date.now()) {
  const out = [];
  const day = (k = 0) => events.filter(e => ms(e.at) >= now - (k + 1) * DAY && ms(e.at) < now - k * DAY);
  const cnt = (list, t) => list.filter(e => e.e === t).length;
  const d0 = day(0), week = events.filter(e => ms(e.at) >= now - 7 * DAY);
  const so = cnt(d0, "signup_open"), sk = cnt(d0, "signup_ok");
  const wso = cnt(week, "signup_open"), wsk = cnt(week, "signup_ok");
  if (so >= 5 && wso >= 10 && sk / so < 0.8 * (wsk / wso)) out.push({ level: "warn", text: `Tỷ lệ hoàn thành đăng ký 24 giờ qua (${Math.round((sk / so) * 100)}%) thấp hơn trung bình tuần (${Math.round((wsk / wso) * 100)}%). Nên kiểm tra biểu mẫu và lỗi đăng ký.` });
  const sf = cnt(d0, "signup_fail") + cnt(d0, "login_fail");
  if (sf >= 5) out.push({ level: "warn", text: `${sf} lần đăng ký / đăng nhập thất bại trong 24 giờ qua. Xem mã lỗi ở mục Giám sát hệ thống.` });
  const je = cnt(d0, "js_error"), jw = cnt(week, "js_error") / 7;
  if (je >= 5 && je > 3 * jw) out.push({ level: "bad", text: `Lỗi giao diện tăng bất thường: ${je} lỗi trong 24 giờ (trung bình ${jw.toFixed(1)}/ngày).` });
  const fe = cnt(d0, "fs_error");
  if (fe >= 3) out.push({ level: "warn", text: `${fe} thao tác bị từ chối quyền / lỗi lưu dữ liệu trong 24 giờ.` });
  const gf = cnt(week, "group_fail");
  if (gf >= 3) out.push({ level: "warn", text: `${gf} lần tạo / tham gia nhóm thất bại trong 7 ngày – có thể người dùng nhập sai mã mời hoặc gặp lỗi.` });
  const qr = week.filter(e => e.e === "checkout_qr" && ms(e.at) < now - DAY).length, paid = cnt(week, "pay_ok");
  if (qr >= 3 && paid < qr / 3) out.push({ level: "info", text: `${qr} mã QR được tạo nhưng chỉ ${paid} thanh toán thành công trong 7 ngày – kiểm tra webhook SePay hoặc hướng dẫn chuyển khoản.` });
  return out;
}

/** Dòng thời gian của một người / phiên (thay cho "xem lại phiên" khi chưa có công cụ ghi màn hình). */
export const timelineOf = (events, key) => (subjectsOf(events).get(key) || []);

export const LABEL = { visit: "Vào web", identify: "Phiên gắn với tài khoản", page: "Mở trang", click: "Bấm", js_error: "Lỗi giao diện", fs_error: "Lỗi lưu dữ liệu", signup_open: "Mở đăng ký", signup_ok: "Đăng ký thành công", signup_fail: "Đăng ký thất bại", login_open: "Mở đăng nhập", login_ok: "Đăng nhập", login_fail: "Đăng nhập thất bại", logout: "Đăng xuất", dashboard: "Vào trang chính", space_pick: "Chọn không gian", group_create_open: "Mở biểu mẫu tạo nhóm", setup_step: "Bước tạo nhóm", group_create: "Tạo nhóm", invite_sent: "Sao chép lời mời / mã nhóm", assign_open: "Mở biểu mẫu giao việc", handover_start: "Bắt đầu bàn giao", group_join: "Tham gia nhóm", group_join_request: "Gửi yêu cầu vào nhóm", group_fail: "Tạo / tham gia nhóm thất bại", task_create: "Tạo công việc", pricing_view: "Xem bảng giá", plan_pick: "Chọn gói", checkout_start: "Mở trang thanh toán", checkout_qr: "Tạo mã QR", pay_ok: "Thanh toán thành công", rescue_alert: "Thấy cảnh báo Rescue", rescue_detail: "Mở hồ sơ Rescue", rescue_option: "Chọn phương án Rescue", rescue_done: "Cứu thành công", feedback: "Gửi góp ý", notice_load: "Số thông báo trong ngày (tự ghi)", forecast_snap: "Bản dự báo trong ngày (tự ghi)", forecast_done: "Nhóm xong hết việc (tự ghi)", push_on: "Bật thông báo trên thiết bị", zalo_on: "Kết nối Zalo", start_pick: "Chọn cách bắt đầu", plan_preview: "Xem kế hoạch nháp", mission_open: "Mở link mời nhận phần", part_claim: "Tự nhận phần việc", task_ack: "Xác nhận việc được giao", focus_do: "Bấm việc nên làm ngay", milestone_share: "Chia sẻ mốc của nhóm", pro_tool_open: "Mở công cụ Pro", pro_panel_upgrade: "Bấm nâng Pro từ khung Pro", ai_use: "Dùng ONTA AI" };
export const eventLabel = e => `${LABEL[e.e] || e.e}${e.meta ? ` · ${e.meta}` : ""}${e.err ? ` (${e.err})` : ""}${e.e === "page" && e.path ? ` ${e.path}` : ""}`;

/** Phân tích hành vi: trang xem nhiều, thời gian trung vị trên trang, trang thoát, nút được bấm, phiên có lỗi. */
export function behavior(events) {
  const pages = {}, clicks = {}, exits = {}, dwell = {};
  const bySid = new Map();
  for (const e of [...events].sort((a, b) => a.at.localeCompare(b.at))) { if (!e.sid) continue; if (!bySid.has(e.sid)) bySid.set(e.sid, []); bySid.get(e.sid).push(e); }
  let errSessions = 0, errNoDone = 0;
  for (const list of bySid.values()) {
    const pv = list.filter(e => e.e === "page");
    pv.forEach((p, i) => {
      pages[p.path] = (pages[p.path] || 0) + 1;
      const next = list.find(x => x.at > p.at && x !== p);
      if (next) { const dt = (ms(next.at) - ms(p.at)) / 1000; if (dt < 1800) (dwell[p.path] ||= []).push(dt); }
      if (i === pv.length - 1) exits[p.path] = (exits[p.path] || 0) + 1;
    });
    list.filter(e => e.e === "click" && e.meta).forEach(e => { clicks[e.meta] = (clicks[e.meta] || 0) + 1; });
    if (list.some(e => e.e === "js_error" || e.e === "fs_error")) { errSessions++; if (!list.some(e => ["signup_ok", "group_create", "group_join", "task_create", "pay_ok"].includes(e.e))) errNoDone++; }
  }
  const top = (o, n = 12) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n);
  return {
    sessions: bySid.size,
    pages: top(pages).map(([p, n]) => ({ path: p, views: n, medianSec: median(dwell[p] || []), exits: exits[p] || 0 })),
    clicks: top(clicks, 20).map(([k, n]) => ({ key: k, n })),
    exits: top(exits).map(([p, n]) => ({ path: p, n })),
    errSessions, errNoDone
  };
}

/** Bỏ hoạt động của admin (cả các phiên ẩn danh đã gắn với tài khoản admin) để số liệu chỉ phản ánh người dùng thật. */
export function excludeUsers(events, uids) {
  const ids = new Set(uids);
  const sids = new Set(events.filter(e => e.uid && ids.has(e.uid) && e.sid).map(e => e.sid));
  return events.filter(e => !(e.uid && ids.has(e.uid)) && !(e.sid && sids.has(e.sid)));
}

/** Ngược với excludeUsers: chỉ giữ hoạt động (kể cả phần ẩn danh cùng phiên) của các tài khoản trong danh sách. */
export function onlyUsers(events, uids) {
  const ids = new Set(uids);
  const sids = new Set(events.filter(e => e.uid && ids.has(e.uid) && e.sid).map(e => e.sid));
  return events.filter(e => (e.uid && ids.has(e.uid)) || (e.sid && sids.has(e.sid)));
}
