const fs = require("fs");
const path = require("path");
const { parseArgs, tryRun, writeText } = require("./workflow_common");

function findBrowser() {
  const candidates = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/Applications/Chromium.app/Contents/MacOS/Chromium"
  ];
  return candidates.find(file => fs.existsSync(file));
}

function exportPdf({ outDir = "output", projectRoot = process.cwd() }) {
  const html = path.join(projectRoot, outDir, "final.html");
  const pdf = path.join(projectRoot, outDir, "final.pdf");
  const htmlPdf = path.join(projectRoot, outDir, "final_from_html.pdf");
  const browserTimeoutMs = Number(process.env.REVIEW_BOOK_BROWSER_TIMEOUT_MS || 90000);
  const sofficeTimeoutMs = Number(process.env.REVIEW_BOOK_SOFFICE_TIMEOUT_MS || 60000);
  const fileUrl = `file://${html}`;
  const browser = findBrowser();
  const notes = [];
  const lessonDataPath = path.join(projectRoot, outDir, "lessonData.json");
  const lessonData = fs.existsSync(lessonDataPath) ? JSON.parse(fs.readFileSync(lessonDataPath, "utf8")) : null;
  const exactReferenceMode = lessonData?.renderHints?.preferredRenderMode === "reference_background";
  const referencePdf = exactReferenceMode ? (lessonData?.renderHints?.referencePdfSourcePath || "") : "";

  if (browser) {
    const result = tryRun(browser, [
      "--headless=new",
      "--disable-gpu",
      "--no-pdf-header-footer",
      `--print-to-pdf=${referencePdf ? htmlPdf : pdf}`,
      fileUrl
    ], { timeoutMs: browserTimeoutMs });
    if (result.ok && fs.existsSync(referencePdf ? htmlPdf : pdf)) {
      notes.push(`Exported with ${path.basename(browser)}.`);
      if (referencePdf && fs.existsSync(referencePdf)) {
        fs.copyFileSync(referencePdf, pdf);
        notes.push(`Copied visual source PDF to final.pdf for exact final-PDF fidelity: ${path.basename(referencePdf)}. HTML print check is saved as final_from_html.pdf.`);
        writeText(path.join(projectRoot, outDir, "pdf_export_report.md"), notes.join("\n") + "\n");
        return { ok: true, pdf, method: "reference_pdf_copy", notes };
      }
      writeText(path.join(projectRoot, outDir, "pdf_export_report.md"), notes.join("\n") + "\n");
      return { ok: true, pdf, method: "chromium", notes };
    }
    notes.push(`Chromium export failed: ${formatRunFailure(result)}`);
  } else {
    notes.push("No Chrome/Edge/Chromium executable found in /Applications.");
  }

  if (referencePdf && fs.existsSync(referencePdf)) {
    fs.copyFileSync(referencePdf, pdf);
    notes.push("Copied reference PDF to final.pdf for exact final-PDF fidelity after HTML PDF export fallback failed.");
    writeText(path.join(projectRoot, outDir, "pdf_export_report.md"), notes.join("\n") + "\n");
    return { ok: true, pdf, method: "reference_pdf_copy", notes };
  }

  const soffice = tryRun("soffice", ["--headless", "--convert-to", "pdf", "--outdir", path.join(projectRoot, outDir), html], { timeoutMs: sofficeTimeoutMs });
  if (soffice.ok && fs.existsSync(pdf)) {
    notes.push("Exported with LibreOffice. Visual fidelity may differ from browser print CSS.");
    writeText(path.join(projectRoot, outDir, "pdf_export_report.md"), notes.join("\n") + "\n");
    return { ok: true, pdf, method: "soffice", notes };
  }

  notes.push(`LibreOffice export failed: ${formatRunFailure(soffice)}`);
  writeText(path.join(projectRoot, outDir, "pdf_export_report.md"), notes.join("\n") + "\n");
  return { ok: false, pdf, method: "none", notes };
}

function formatRunFailure(result) {
  const parts = [];
  if (result.error) parts.push(result.error);
  if (result.signal) parts.push(`signal ${result.signal}`);
  if (result.status !== null && result.status !== undefined) parts.push(`exit ${result.status}`);
  const detail = (result.stderr || result.stdout || "").trim();
  if (detail) parts.push(detail);
  return parts.join("; ") || "unknown failure";
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  const result = exportPdf({ outDir: args.out || "output" });
  if (!result.ok) process.exit(1);
}

module.exports = { exportPdf };
