const fs = require("fs");
const path = require("path");
const { ensureDir, parseArgs, tryRun, writeText } = require("./workflow_common");

function pdfInfo(pdfPath) {
  const result = tryRun("pdfinfo", [pdfPath]);
  if (!result.ok) return null;
  const pages = result.stdout.match(/^Pages:\s+(\d+)/m)?.[1] || "";
  const size = result.stdout.match(/^Page size:\s+(.+)$/m)?.[1] || "";
  return { pages, size };
}

function renderPreview(pdfPath, outPrefix) {
  return tryRun("pdftoppm", ["-png", "-f", "1", "-l", "1", pdfPath, outPrefix]);
}

function pixelDiff(projectRoot, imageA, imageB) {
  const result = tryRun("python3", [path.join(projectRoot, "scripts", "pixel_diff.py"), imageA, imageB]);
  if (!result.ok) return null;
  try {
    return JSON.parse(result.stdout);
  } catch {
    return null;
  }
}

function visualCompare({ outDir = "output", reference, projectRoot = process.cwd() }) {
  const finalPdf = path.join(projectRoot, outDir, "final.pdf");
  const visualDir = path.join(projectRoot, outDir, "visual_check");
  ensureDir(visualDir);
  const lines = ["# Visual Diff Report", ""];

  if (!fs.existsSync(finalPdf)) {
    lines.push("- final.pdf does not exist, so visual comparison was skipped.");
    writeText(path.join(projectRoot, outDir, "visual_diff_report.md"), lines.join("\n") + "\n");
    return { ok: false };
  }

  const finalInfo = pdfInfo(finalPdf);
  lines.push("## Final PDF", `- Pages: ${finalInfo?.pages || "unknown"}`, `- Page size: ${finalInfo?.size || "unknown"}`, "");
  renderPreview(finalPdf, path.join(visualDir, "final_page"));

  if (reference) {
    const referencePath = path.resolve(projectRoot, reference);
    const referenceInfo = pdfInfo(referencePath);
    lines.push("## Reference PDF", `- File: ${path.basename(referencePath)}`, `- Pages: ${referenceInfo?.pages || "unknown"}`, `- Page size: ${referenceInfo?.size || "unknown"}`, "");
    renderPreview(referencePath, path.join(visualDir, "reference_page"));
    lines.push("## Comparison Notes");
    lines.push(finalInfo?.pages === referenceInfo?.pages ? "- Page count matches." : "- Page count differs.");
    lines.push(finalInfo?.size === referenceInfo?.size ? "- Page size matches." : "- Page size differs or could not be confirmed.");
    const finalPng = path.join(visualDir, "final_page-01.png");
    const referencePng = path.join(visualDir, "reference_page-01.png");
    const diff = fs.existsSync(finalPng) && fs.existsSync(referencePng) ? pixelDiff(projectRoot, finalPng, referencePng) : null;
    if (diff) {
      lines.push(`- First-page pixel diff ratio: ${diff.differentPixelRatio}`);
      lines.push(`- First-page mean channel diff: ${diff.meanAbsChannelDiff}`);
      lines.push(`- First-page diff bbox: ${diff.diffBoundingBox ? diff.diffBoundingBox.join(", ") : "none"}`);
      fs.writeFileSync(path.join(visualDir, "first_page_pixel_diff.json"), JSON.stringify(diff, null, 2) + "\n", "utf8");
    }
    const htmlPdf = path.join(projectRoot, outDir, "final_from_html.pdf");
    if (fs.existsSync(htmlPdf)) {
      renderPreview(htmlPdf, path.join(visualDir, "html_page"));
      const htmlPng = path.join(visualDir, "html_page-01.png");
      const htmlDiff = fs.existsSync(htmlPng) && fs.existsSync(referencePng) ? pixelDiff(projectRoot, htmlPng, referencePng) : null;
      if (htmlDiff) {
        lines.push(`- HTML-print first-page pixel diff ratio: ${htmlDiff.differentPixelRatio}`);
        fs.writeFileSync(path.join(visualDir, "html_first_page_pixel_diff.json"), JSON.stringify(htmlDiff, null, 2) + "\n", "utf8");
      }
    }
    lines.push("- First-page PNG previews and pixel diff JSON files were rendered into `output/visual_check/`.");
  } else {
    lines.push("## Comparison Notes");
    lines.push("- No reference PDF was provided. Rendered first-page preview for manual inspection.");
  }

  writeText(path.join(projectRoot, outDir, "visual_diff_report.md"), lines.join("\n") + "\n");
  return { ok: true };
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  visualCompare({ outDir: args.out || "output", reference: args.reference });
}

module.exports = { visualCompare };
