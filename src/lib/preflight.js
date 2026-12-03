// F15 – Smart Pre-flight Check: rà 3 nhóm lỗi trước khi chuyển bài sang "Chờ duyệt".
// Chạy bằng quy tắc, không AI, dùng được ở gói Free, có test.
//
// Phân loại (chốt trong docs/TRIEN_KHAI_F14_F19.md):
//  - Chặn cứng: link sai định dạng, thiếu đầu mục checklist bắt buộc, không có gì để nộp.
//  - Cảnh báo mềm: link Google chưa xác nhận quyền xem, chưa có nguồn, có nguồn nhưng chưa trích dẫn.
import { normalizeUrl } from "./utils.js";

export const LEVEL = { block: "block", warn: "warn", pass: "pass" };
export const GOOGLE_HOSTS = ["docs.google.com", "drive.google.com", "sheets.google.com", "slides.google.com", "forms.gle"];
export const SOURCES_MIN_CHARS = 400;

const validLink = url => {
  const raw = String(url || "").trim();
  if (!raw || /\s/.test(raw)) return false;
  try {
    const u = new URL(normalizeUrl(raw));
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    return u.hostname === "localhost" || /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(u.hostname);
  } catch { return false; }
};

const hostOf = url => {
  try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; }
};

export const isGoogleLink = url => Boolean(url) && GOOGLE_HOSTS.includes(hostOf(url));

export const linkHost = url => hostOf(url);

/** Hướng dẫn cụ thể theo loại link, để người nộp sửa được ngay. */
export function linkAccessHint(url) {
  const host = hostOf(url);
  if (host === "docs.google.com") return "Mở tài liệu → Chia sẻ → “Bất kỳ ai có đường liên kết” → Người xem.";
  if (host === "drive.google.com") return "Chuột phải tệp → Chia sẻ → “Bất kỳ ai có đường liên kết” → Người xem.";
  if (host === "forms.gle") return "Biểu mẫu phải ở chế độ công khai, không yêu cầu đăng nhập nội bộ.";
  if (host === "sheets.google.com" || host === "slides.google.com") return "Mở tệp → Chia sẻ → “Bất kỳ ai có đường liên kết” → Người xem.";
  if (!host) return "Dán đầy đủ đường dẫn bắt đầu bằng https://";
  return "Mở link ở cửa sổ ẩn danh để chắc chắn người ngoài nhóm xem được.";
}

/**
 * @param {{
 *   task?: object, url?: string, file?: object|null, note?: string,
 *   checklist?: Array<{ text: string, done?: boolean, required?: boolean }>,
 *   sources?: Array<object>, text?: string, accessConfirmed?: boolean,
 *   requireSources?: boolean
 * }} input
 * @returns {{ ok: boolean, blocks: object[], warns: object[], passes: object[], checks: object[], needsConfirm: boolean }}
 */
export function checkPreflight({
  task = {},
  url = "",
  file = null,
  note = "",
  checklist,
  sources,
  text,
  accessConfirmed = false,
  requireSources
} = {}) {
  const checks = [];
  const add = (id, level, label, detail, fix) => checks.push({ id, level, label, detail: detail || "", fix: fix || "" });

  const cleanUrl = String(url || "").trim();
  const hasUrl = Boolean(cleanUrl);
  const hasText = typeof text === "string" && text.trim().length > 0;
  const hasList = Array.isArray(checklist);
  const hasSources = Array.isArray(sources);
  const hasEvidence = Boolean(file) || hasUrl || hasText || String(note || "").trim().length > 0;

  if (!hasEvidence) {
    add("empty", LEVEL.block, "Chưa có nội dung để nộp", "Chọn file, dán link hoặc viết nội dung rồi gửi lại.");
  } else {
    add("empty", LEVEL.pass, "Đã có nội dung nộp");
  }

  if (hasUrl) {
    if (validLink(cleanUrl)) add("link", LEVEL.pass, "Link đúng định dạng", linkHost(cleanUrl));
    else add("link", LEVEL.block, "Link chưa đúng định dạng", "Kiểm tra lại hoặc xoá link nếu chỉ nộp file.", "Dán link bắt đầu bằng https://");
  }

  if (hasUrl && isGoogleLink(cleanUrl)) {
    if (accessConfirmed) add("link-access", LEVEL.pass, "Đã xác nhận quyền xem link Google");
    else add("link-access", LEVEL.warn, "Chưa xác nhận quyền xem link Google",
      "Link Google thường để chế độ hạn chế nên nhóm trưởng không mở được.",
      linkAccessHint(cleanUrl));
  }

  if (hasList) {
    const required = checklist.filter(i => i && i.done !== true && i.required !== false);
    if (required.length) {
      add("checklist", LEVEL.block, `Còn ${required.length} đầu mục bắt buộc chưa xong`,
        required.map(i => i.text).filter(Boolean).join("; "),
        "Tick đủ các đầu mục trong Checklist của nhiệm vụ.");
    } else add("checklist", LEVEL.pass, "Đã xong các đầu mục bắt buộc");
  }

  const longText = hasText && (text || "").trim().length >= SOURCES_MIN_CHARS;
  const wantsSources = requireSources === undefined ? longText || hasSources : Boolean(requireSources);
  if (hasSources && wantsSources) {
    if (!sources.length) {
      add("sources", LEVEL.warn, "Chưa gắn nguồn tham khảo", "Bài dài nhưng chưa có nguồn nào trong mục Nguồn.",
        "Lưu ít nhất một nguồn ở cột trái rồi chèn trích dẫn.");
    } else {
      const cited = hasText && /\[\d+\]/.test(text || "");
      add("sources", LEVEL.pass, "Đã có nguồn tham khảo");
      if (hasText && !cited) {
        add("citation", LEVEL.warn, "Có nguồn nhưng chưa chèn trích dẫn",
          "Chưa thấy câu nào dùng dấu [1], [2]… trong bài.",
          "Đặt con trỏ ở cuối câu rồi bấm “Trích dẫn” ở nguồn tương ứng.");
      } else if (hasText) add("citation", LEVEL.pass, "Đã chèn trích dẫn trong bài");
    }
  }

  const blocks = checks.filter(c => c.level === LEVEL.block);
  const warns = checks.filter(c => c.level === LEVEL.warn);
  const passes = checks.filter(c => c.level === LEVEL.pass);
  return { ok: blocks.length === 0, blocks, warns, passes, checks, needsConfirm: warns.length > 0 };
}

/** Một dòng tóm tắt để hiển thị cạnh nút gửi. */
export function preflightSummary(result) {
  if (!result) return "";
  if (result.blocks.length) return `${result.blocks.length} lỗi cần sửa trước khi gửi`;
  if (result.warns.length) return `${result.warns.length} điểm cần bạn xác nhận`;
  return "Sẵn sàng gửi";
}

/** Các cảnh báo mềm đã được người nộp xác nhận hết chưa. */
export function confirmsWarnings(result, confirmed) {
  if (!result) return true;
  if (result.blocks.length) return false;
  if (!result.warns.length) return true;
  return Boolean(confirmed);
}
