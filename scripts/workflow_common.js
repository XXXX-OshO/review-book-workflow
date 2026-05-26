const fs = require("fs");
const path = require("path");
const { execFileSync, spawnSync } = require("child_process");

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function writeJson(file, data) {
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n", "utf8");
}

function writeText(file, text) {
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, text, "utf8");
}

function exists(file) {
  return fs.existsSync(file);
}

function nowIso() {
  return new Date().toISOString();
}

function run(command, args, options = {}) {
  return execFileSync(command, args, {
    cwd: options.cwd || process.cwd(),
    encoding: options.encoding || "utf8",
    stdio: options.stdio || ["ignore", "pipe", "pipe"]
  });
}

function tryRun(command, args, options = {}) {
  const timeout = Number(options.timeoutMs || options.timeout || 0);
  const result = spawnSync(command, args, {
    cwd: options.cwd || process.cwd(),
    encoding: options.encoding || "utf8",
    timeout
  });
  return {
    ok: result.status === 0 && !result.error,
    status: result.status,
    signal: result.signal || "",
    error: result.error ? result.error.message : "",
    stdout: result.stdout || "",
    stderr: result.stderr || ""
  };
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      args[key] = true;
    } else {
      args[key] = next;
      i += 1;
    }
  }
  return args;
}

function decodeXml(text) {
  return String(text || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&apos;/g, "'");
}

function unique(items) {
  return [...new Set(items.filter(Boolean))];
}

function relativeFromOutput(projectRoot, assetPath) {
  if (!assetPath) return "";
  if (assetPath.startsWith("assets/")) return assetPath;
  const absolute = path.isAbsolute(assetPath) ? assetPath : path.join(projectRoot, assetPath);
  return path.relative(path.join(projectRoot, "output"), absolute).replace(/\\/g, "/");
}

function resolveAssetStatus(projectRoot, assetPath) {
  if (!assetPath) return "missing";
  const fromOutput = path.join(projectRoot, "output", assetPath);
  const fromRoot = path.join(projectRoot, assetPath);
  if (fs.existsSync(fromOutput) || fs.existsSync(fromRoot)) return "extracted";
  if (/placeholder|missing/i.test(assetPath)) return "placeholder";
  return "missing";
}

module.exports = {
  decodeXml,
  ensureDir,
  exists,
  nowIso,
  parseArgs,
  readJson,
  relativeFromOutput,
  resolveAssetStatus,
  run,
  tryRun,
  unique,
  writeJson,
  writeText
};
