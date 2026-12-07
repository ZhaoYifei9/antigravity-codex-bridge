import fs from "node:fs";
import path from "node:path";

const ALLOWED_IMAGE_EXTS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".bmp",
]);

const MAX_IMAGES = 10;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024; // 20 MiB

/**
 * Validate local image paths before forwarding to Codex App-Server.
 */
export function validateLocalImages(images) {
  if (!images) return [];
  if (!Array.isArray(images)) {
    throw new Error("localImages must be an array of file paths.");
  }
  if (images.length > MAX_IMAGES) {
    throw new Error(`At most ${MAX_IMAGES} local images are allowed per turn.`);
  }

  const resolved = [];
  for (const raw of images) {
    if (typeof raw !== "string" || !raw.trim()) {
      throw new Error("Each entry in localImages must be a non-empty file path.");
    }
    const trimmed = raw.trim();
    if (trimmed.startsWith("\\\\?\\") || trimmed.startsWith("\\\\.\\") || trimmed.startsWith("\\\\")) {
      throw new Error(`Unsupported UNC or device path: ${trimmed}`);
    }
    const abs = path.resolve(trimmed);
    const ext = path.extname(abs).toLowerCase();
    if (!ALLOWED_IMAGE_EXTS.has(ext)) {
      throw new Error(
        `Unsupported image extension '${ext || "(none)"}' for ${abs}. Allowed: ${Array.from(ALLOWED_IMAGE_EXTS).join(", ")}`
      );
    }
    let stat;
    try {
      stat = fs.statSync(abs);
    } catch {
      throw new Error(`Local image file does not exist or is unreadable: ${abs}`);
    }
    if (!stat.isFile()) {
      throw new Error(`Local image path is not a regular file: ${abs}`);
    }
    if (stat.size > MAX_IMAGE_BYTES) {
      throw new Error(
        `Local image exceeds 20 MiB limit (${(stat.size / (1024 * 1024)).toFixed(1)} MiB): ${abs}`
      );
    }
    resolved.push(abs);
  }
  return resolved;
}

/**
 * Build Codex v2 UserInput array from text prompt + validated local image paths.
 */
export function buildUserInput(prompt, localImages = []) {
  if (typeof prompt !== "string" || !prompt.trim()) {
    throw new Error("prompt must be a non-empty string.");
  }
  const images = validateLocalImages(localImages);
  const items = [{ type: "text", text: prompt, text_elements: [] }];
  for (const imgPath of images) {
    items.push({ type: "localImage", path: imgPath });
  }
  return items;
}
