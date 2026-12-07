import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const templatePath = path.join(root, "ui", "src", "template.html");
const cssPath = path.join(root, "ui", "src", "styles.css");
const entryPath = path.join(root, "ui", "src", "main.js");
const outDir = path.join(root, "ui", "dist");
const outPath = path.join(outDir, "app.html");

const result = await esbuild.build({
  entryPoints: [entryPath],
  bundle: true,
  format: "esm",
  minify: true,
  write: false,
  target: ["es2022"],
});

const jsCode = result.outputFiles[0].text;
const cssCode = fs.readFileSync(cssPath, "utf8");
const template = fs.readFileSync(templatePath, "utf8");

const finalHtml = template
  .replace("/*__INLINE_CSS__*/", () => cssCode)
  .replace("/*__INLINE_JS__*/", () => jsCode);

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outPath, finalHtml, "utf8");

const kb = (Buffer.byteLength(finalHtml, "utf8") / 1024).toFixed(1);
console.log(`Built ${path.relative(root, outPath)} (${kb} KiB)`);
