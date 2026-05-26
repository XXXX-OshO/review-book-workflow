const path = require("path");
const { analyzePpt } = require("./analyze_ppt");
const { analyzePdf } = require("./analyze_pdf");
const { renderReferencePages } = require("./render_reference_pages");
const { exportPptPdf } = require("./export_ppt_pdf");
const { buildLessonData } = require("./build_lessonData");
const { validateLessonData } = require("./validate_lessonData");
const { renderHtml } = require("./render_html");
const { writeStandardsReport } = require("./write_standards_report");
const fs = require("fs");
const { ensureDir, parseArgs, readJson, tryRun, writeJson } = require("./workflow_common");

function listPptInputs(options, projectRoot) {
  const files = [];
  if (options.ppt) files.push(...String(options.ppt).split(",").map(item => item.trim()).filter(Boolean));
  const pptDir = options["ppt-dir"];
  if (pptDir) {
    const absoluteDir = path.resolve(projectRoot, pptDir);
    if (!fs.existsSync(absoluteDir)) throw new Error(`PPT directory not found: ${pptDir}`);
    fs.readdirSync(absoluteDir)
      .filter(name => /\.pptx$/i.test(name) && !name.startsWith("~$"))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .forEach(name => files.push(path.join(pptDir, name)));
  }
  return [...new Set(files)];
}

function safeName(file) {
  return path.basename(file, path.extname(file)).replace(/[^A-Za-z0-9._-]+/g, "_");
}

function mergeCandidateTerms(analyses) {
  const vocabulary = new Set();
  const hfw = new Set();
  const phonicsGroups = new Map();
  const sentences = new Map();
  const wordCandidates = new Set();
  analyses.forEach(analysis => {
    (analysis.candidateTerms?.vocabulary || []).forEach(item => vocabulary.add(item));
    (analysis.candidateTerms?.hfw || []).forEach(item => hfw.add(item));
    const phonics = analysis.candidateTerms?.phonics || [];
    if (phonics.length) {
      const key = phonics.map(item => `${item.letter}_${item.word}`).join("|");
      const current = phonicsGroups.get(key) || { count: 0, phonics };
      current.count += 1;
      phonicsGroups.set(key, current);
    }
    (analysis.candidateTerms?.sentences || []).forEach(item => sentences.set(item.id || `${item.prompt}_${item.response}`, item));
    (analysis.candidateTerms?.wordCandidates || []).forEach(item => wordCandidates.add(item));
  });
  const bestPhonics = [...phonicsGroups.values()]
    .sort((a, b) => b.count - a.count || b.phonics.length - a.phonics.length)[0]?.phonics || [];
  return {
    vocabulary: [...vocabulary],
    hfw: [...hfw],
    phonics: bestPhonics,
    sentences: [...sentences.values()],
    wordCandidates: [...wordCandidates].slice(0, 240)
  };
}

function aggregatePptAnalyses(projectRoot, outDir, analyses) {
  if (!analyses.length) return null;
  let globalSlideNo = 0;
  const slides = [];
  const objectIndex = [];
  analyses.forEach(analysis => {
    analysis.slides.forEach(slide => {
      globalSlideNo += 1;
      slides.push({ ...slide, sourceFile: analysis.sourceFile, globalSlideNo });
    });
    (analysis.objectIndex || []).forEach(object => {
      objectIndex.push({ ...object, sourceFile: analysis.sourceFile });
    });
  });
  const merged = {
    schemaVersion: "review-book.pptAnalysis.v1",
    generatedAt: new Date().toISOString(),
    sourceFile: analyses.map(item => item.sourceFile).join(", "),
    sourceFiles: analyses.map(item => item.sourceFile),
    sourcePath: analyses.map(item => item.sourcePath),
    slideCount: analyses.reduce((sum, item) => sum + item.slideCount, 0),
    mediaCount: analyses.reduce((sum, item) => sum + item.mediaCount, 0),
    rawAssetDir: "assets/raw",
    slides,
    objectIndex,
    candidateTerms: mergeCandidateTerms(analyses),
    parts: analyses
  };
  writeJson(path.join(projectRoot, outDir, "source_analysis", "ppt_analysis.json"), merged);
  return merged;
}

function cleanGeneratedOutput(projectRoot, outDir) {
  const outputRoot = path.join(projectRoot, outDir);
  [
    "source_analysis",
    "visual_check",
    path.join("assets", "reference"),
    "visual_source.pdf",
    "ppt_pdf",
    "lessonData.json",
    "assetManifest.json",
    "sourceMap.json",
    "final.html",
    "teacher_editable.html",
    "final.pdf",
    "final_from_html.pdf",
    "extraction_report.md",
    "validation_report.json",
    "visual_diff_report.md",
    "standards_report.md",
    "standards_report.json",
    "pdf_export_report.md",
    "contact_sheet_phonics.jpg",
    "contact_sheet_targets.jpg"
  ].forEach(name => {
    const target = path.join(outputRoot, name);
    if (fs.existsSync(target)) fs.rmSync(target, { recursive: true, force: true });
  });
  const rawAssets = path.join(outputRoot, "assets", "raw");
  if (fs.existsSync(rawAssets)) fs.rmSync(rawAssets, { recursive: true, force: true });
}

function copyLocalFonts(projectRoot, outDir) {
  const sourceDir = path.join(projectRoot, "字体");
  const targetDir = path.join(projectRoot, outDir, "assets", "raw");
  if (!fs.existsSync(sourceDir)) return;
  ensureDir(targetDir);
  fs.readdirSync(sourceDir)
    .filter(name => /\.otf$/i.test(name))
    .forEach(name => fs.copyFileSync(path.join(sourceDir, name), path.join(targetDir, name)));
}

function processDesignAssets(projectRoot, outDir) {
  const sourceDir = path.join(projectRoot, "图片素材");
  const targetDir = path.join(projectRoot, outDir, "assets", "design");
  if (!fs.existsSync(sourceDir)) return;
  ensureDir(targetDir);
  const result = tryRun("python3", [path.join(projectRoot, "scripts", "process_design_assets.py"), sourceDir, targetDir], { cwd: projectRoot });
  if (!result.ok) {
    fs.readdirSync(sourceDir)
      .filter(name => /\.png$/i.test(name))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .forEach((name, index) => fs.copyFileSync(path.join(sourceDir, name), path.join(targetDir, `design_${String(index + 1).padStart(2, "0")}.png`)));
  }
}

function findCourseOutlineWorkbook(projectRoot, options = {}) {
  if (options.outline) {
    const explicit = path.resolve(projectRoot, options.outline);
    if (!fs.existsSync(explicit)) throw new Error(`Course outline workbook not found: ${options.outline}`);
    return explicit;
  }
  const candidates = fs.readdirSync(projectRoot)
    .filter(name => /\.xlsx$/i.test(name) && !name.startsWith("~$"))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const preferred = candidates.find(name => /课程大纲|course.*outline|syllabus/i.test(name));
  return preferred ? path.join(projectRoot, preferred) : "";
}

function ensureCourseOutlineJson(projectRoot, options = {}) {
  if (options["no-outline"]) return "";
  const workbook = findCourseOutlineWorkbook(projectRoot, options);
  if (!workbook) return "";
  const output = path.resolve(projectRoot, options["outline-json"] || path.join("input", "course_outline.json"));
  const result = tryRun("python3", [
    path.join(projectRoot, "scripts", "extract_course_outline.py"),
    workbook,
    "--out",
    output
  ], { cwd: projectRoot, timeoutMs: 60000 });
  if (!result.ok) {
    throw new Error(`Course outline extraction failed:\n${result.error || result.stderr || result.stdout}`);
  }
  return output;
}

function assertPipelineComplete({ standards }, options = {}) {
  if (options["allow-incomplete"]) return;
  const errors = [];
  if (!standards?.ok) {
    const missing = standards?.missingFiles?.length ? ` Missing files: ${standards.missingFiles.join(", ")}.` : "";
    const warnings = standards?.warnings?.length ? ` Warnings: ${standards.warnings.join(" | ")}.` : "";
    errors.push(`Standards report is not OK.${missing}${warnings}`);
  }
  if (errors.length) {
    const error = new Error(`Pipeline completed with missing or invalid required artifacts:\n${errors.join("\n")}`);
    error.pipelineErrors = errors;
    throw error;
  }
}

function runPipeline(options) {
  const projectRoot = process.cwd();
  const outDir = options.out || "output";
  cleanGeneratedOutput(projectRoot, outDir);
  ensureDir(path.join(projectRoot, outDir, "source_analysis"));
  ensureDir(path.join(projectRoot, outDir, "assets", "raw"));
  copyLocalFonts(projectRoot, outDir);
  processDesignAssets(projectRoot, outDir);
  const courseOutlineJson = ensureCourseOutlineJson(projectRoot, options);

  const pptInputs = listPptInputs(options, projectRoot);
  let pptAnalysis = null;
  if (pptInputs.length) {
    const analyses = pptInputs.map((ppt, index) => analyzePpt({
      ppt,
      outDir,
      projectRoot,
      assetSubdir: pptInputs.length > 1 ? safeName(ppt) : "",
      outputName: pptInputs.length > 1 ? `ppt_analysis_${String(index + 1).padStart(2, "0")}_${safeName(ppt)}.json` : "ppt_analysis.json"
    }));
    pptAnalysis = pptInputs.length > 1 ? aggregatePptAnalyses(projectRoot, outDir, analyses) : analyses[0];
  }
  if (options.pdf) {
    analyzePdf({ pdf: options.pdf, outDir, projectRoot });
  }
  if (!pptInputs.length && !options.pdf) throw new Error("Provide at least one input: --ppt, --ppt-dir, or --pdf");

  const pdfAnalysisPath = path.join(projectRoot, outDir, "source_analysis", "pdf_analysis.json");
  const pdfAnalysis = fs.existsSync(pdfAnalysisPath) ? readJson(pdfAnalysisPath) : null;
  const renderMode = options.mode || "editable";
  const shouldUseWorkbookPpt = renderMode !== "editable"
    && pptInputs.length === 1
    && pptAnalysis
    && (!pdfAnalysis || pptAnalysis.slideCount === pdfAnalysis.pageCount);
  const visualPdf = shouldUseWorkbookPpt
    ? exportPptPdf({ ppt: pptInputs[0], outDir, projectRoot, outputName: "visual_source.pdf" })
    : "";

  if (visualPdf || options["render-reference"]) {
    renderReferencePages({ pdf: visualPdf || options.pdf, outDir, projectRoot, resolution: options.resolution || 180 });
  }

  buildLessonData({ outDir, ppt: pptInputs, pdf: options.pdf, projectRoot, renderMode, visualPdf, courseOutlineJson });
  const lessonDataPath = path.join(projectRoot, outDir, "lessonData.json");
  const validation = validateLessonData(readJson(lessonDataPath));
  writeJson(path.join(projectRoot, outDir, "validation_report.json"), validation);
  if (!validation.ok) throw new Error(`lessonData validation failed:\n${validation.errors.join("\n")}`);

  renderHtml({ outDir, projectRoot });
  const standards = writeStandardsReport({ outDir, projectRoot });
  assertPipelineComplete({ standards }, options);

  return {
    outDir,
    validation,
    standards
  };
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  try {
    const result = runPipeline(args);
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error.stack || error.message);
    process.exit(1);
  }
}

module.exports = { runPipeline };
