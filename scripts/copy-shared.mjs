// Sao chép logic dùng chung (risk engine) từ web sang Cloud Functions trước khi deploy.
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const target = join(root, "functions", "shared");
mkdirSync(target, { recursive: true });
for (const f of ["risk.js", "task.js", "date.js", "constants.js"]) {
  copyFileSync(join(root, "src", "lib", f), join(target, f));
}
console.log("Đã sao chép risk engine sang functions/shared");
