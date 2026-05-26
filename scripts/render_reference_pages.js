const fs = require("fs");
const path = require("path");
const { ensureDir, parseArgs, tryRun } = require("./workflow_common");

function renderReferencePages({ pdf, outDir = "output", projectRoot = process.cwd(), resolution = 180 }) {
  if (!pdf) return [];
  const pdfPath = path.resolve(projectRoot, pdf);
  const targetDir = path.join(projectRoot, outDir, "assets", "reference");
  ensureDir(targetDir);

  fs.readdirSync(targetDir)
    .filter(name => /^page-\d+\.png$/.test(name))
    .forEach(name => fs.rmSync(path.join(targetDir, name), { force: true }));

  const prefix = path.join(targetDir, "page");
  const result = tryRun("pdftoppm", ["-r", String(resolution), "-png", pdfPath, prefix]);
  if (!result.ok) throw new Error(`pdftoppm failed: ${result.stderr || result.stdout}`);

  const rendered = fs.readdirSync(targetDir)
    .filter(name => /^page-\d+\.png$/.test(name))
    .sort((a, b) => Number(a.match(/page-(\d+)\.png/)[1]) - Number(b.match(/page-(\d+)\.png/)[1]))
    .map(name => ({
      pageNo: Number(name.match(/page-(\d+)\.png/)[1]),
      path: `assets/reference/${name}`
    }));

  return rendered;
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  renderReferencePages({ pdf: args.pdf, outDir: args.out || "output", resolution: args.resolution || 180 });
}

module.exports = { renderReferencePages };
