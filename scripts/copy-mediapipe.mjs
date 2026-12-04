// Copies MediaPipe's wasm runtime into public/ so the app serves it itself
// (same version as the installed package, no third-party CDN at runtime).
import { cpSync, mkdirSync, existsSync } from "node:fs";

const src = "node_modules/@mediapipe/tasks-vision/wasm";
const dest = "public/mediapipe";
if (!existsSync(src)) {
  console.error("MediaPipe not installed. Run npm install first.");
  process.exit(1);
}
mkdirSync(dest, { recursive: true });
for (const f of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) cpSync(`${src}/${f}`, `${dest}/${f}`);
console.log("MediaPipe wasm copied to public/mediapipe");
