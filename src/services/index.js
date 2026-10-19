import { isFirebaseEnabled } from "./config.js";

/**
 * Trả về backend phù hợp. Firebase chỉ được tải khi đã cấu hình (.env.local),
 * nên chế độ demo chạy được ngay mà không cần tài khoản Firebase.
 */
export async function loadBackend() {
  if (isFirebaseEnabled) {
    const mod = await import("./backend-firebase.js");
    return mod.backend;
  }
  const mod = await import("./backend-local.js");
  return mod.backend;
}
