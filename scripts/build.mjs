import {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  renameSync,
  readdirSync,
} from "node:fs";
import { resolve, relative, join } from "node:path";
import { zipSync, unzipSync } from "fflate";

const root = resolve("extension");
const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
if (manifest.version !== version) throw Error("Version mismatch");
const files = {};
for (const entry of readdirSync(root, {
  recursive: true,
  withFileTypes: true,
})) {
  if (entry.isDirectory()) continue;
  const path = join(entry.parentPath, entry.name);
  const rel = relative(root, path).replaceAll("\\", "/");
  if (
    !entry.isFile() ||
    !/^(?:[a-z-]+\.(?:js|html|css)|manifest\.json|icons\/\d+\.png)$/.test(rel)
  )
    throw Error("Unexpected package file: " + rel);
  files[rel] = readFileSync(path);
}
for (const file of [
  manifest.background.service_worker,
  manifest.side_panel.default_path,
  ...Object.values(manifest.icons),
])
  if (!files[file]) throw Error("Missing " + file);
const zip = zipSync(files, { level: 9, mtime: new Date(2025, 0, 1) });
const contents = unzipSync(zip);
for (const [name, buf] of Object.entries(files))
  if (!buf.equals(contents[name])) throw Error("ZIP mismatch: " + name);
mkdirSync("dist", { recursive: true });
const dest = "dist/Context-Bridge-" + version + ".zip";
writeFileSync(dest, zip);

// Keep the same unpacked path (and extension identity) as the user's v1 release build.
const output = resolve(".output/chrome-mv3");
if (existsSync(join(output, "manifest.json"))) {
  const previous = JSON.parse(
    readFileSync(join(output, "manifest.json"), "utf8"),
  );
  if (previous.name !== manifest.name)
    throw Error("Unexpected extension in build directory");
  if (previous.manifest_version === 3 && previous.version.startsWith("0.")) {
    const backup = resolve(".output/v1-backup-" + Date.now());
    renameSync(output, backup);
    console.log("Previous unpacked build preserved at", backup);
  }
}
for (const [file, bytes] of Object.entries(contents)) {
  const target = join(output, file);
  mkdirSync(resolve(target, ".."), { recursive: true });
  writeFileSync(target, bytes);
}
console.log("Ready:", output, dest, zip.length, "bytes");
