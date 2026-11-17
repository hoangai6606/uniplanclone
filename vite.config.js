import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Mã phiên bản = thời điểm build theo giờ Việt Nam (vd 261116-2215). Gắn vào sự kiện để Admin so sánh lỗi trước / sau mỗi lần triển khai.
const vn = new Date(Date.now() + 7 * 3600000).toISOString();
const APP_VERSION = process.env.ONTA_VERSION || `${vn.slice(2, 4)}${vn.slice(5, 7)}${vn.slice(8, 10)}-${vn.slice(11, 13)}${vn.slice(14, 16)}`;

export default defineConfig({
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(APP_VERSION) },
  server: { port: 5173, open: true }
});
