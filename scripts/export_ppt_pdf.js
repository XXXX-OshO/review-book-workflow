const fs = require("fs");
const path = require("path");
const { ensureDir, parseArgs, tryRun } = require("./workflow_common");

function exportPptPdf({ ppt, outDir = "output", projectRoot = process.cwd(), outputName = "visual_source.pdf" }) {
  if (!ppt) throw new Error("Missing --ppt");
  const pptPath = path.resolve(projectRoot, ppt);
  const tmpDir = path.join(projectRoot, outDir, "ppt_pdf");
  ensureDir(tmpDir);
  const result = tryRun("soffice", ["--headless", "--convert-to", "pdf", "--outdir", tmpDir, pptPath]);
  if (!result.ok) throw new Error(`PPT PDF export failed: ${result.stderr || result.stdout}`);
  const generated = path.join(tmpDir, `${path.basename(pptPath, path.extname(pptPath))}.pdf`);
  if (!fs.existsSync(generated)) throw new Error(`PPT PDF export did not create expected file: ${generated}`);
  const finalPath = path.join(projectRoot, outDir, outputName);
  fs.copyFileSync(generated, finalPath);
  return finalPath;
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  console.log(exportPptPdf({ ppt: args.ppt, outDir: args.out || "output", outputName: args.name || "visual_source.pdf" }));
}

module.exports = { exportPptPdf };
