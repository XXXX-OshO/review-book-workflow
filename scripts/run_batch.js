const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const { ensureDir, parseArgs, writeJson, writeText } = require("./workflow_common");

function safeName(value) {
  return String(value || "")
    .replace(/\\/g, "/")
    .split("/")
    .filter(Boolean)
    .pop()
    .replace(/[^A-Za-z0-9._-]+/g, "_");
}

function hasPptx(dir) {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return false;
  return fs.readdirSync(dir).some(name => /\.pptx$/i.test(name) && !name.startsWith("~$"));
}

function discoverBookDirs(projectRoot, options) {
  if (options.books) {
    return String(options.books)
      .split(",")
      .map(item => item.trim())
      .filter(Boolean)
      .map(item => path.resolve(projectRoot, item));
  }

  const inputRoot = path.resolve(projectRoot, options["input-root"] || ".");
  const pattern = new RegExp(options.pattern || "^[A-Z]+-L\\d+-U\\d+-LC\\d+$", "i");
  return fs.readdirSync(inputRoot, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => path.join(inputRoot, entry.name))
    .filter(dir => pattern.test(path.basename(dir)) && hasPptx(dir))
    .sort((a, b) => path.basename(a).localeCompare(path.basename(b), undefined, { numeric: true }));
}

function runOne(projectRoot, bookDir, options) {
  const outRoot = options["out-root"] || "batch_output";
  const outDir = path.join(outRoot, safeName(bookDir));
  const relativeBookDir = path.relative(projectRoot, bookDir) || bookDir;
  const args = [
    path.join(projectRoot, "scripts", "run_pipeline.js"),
    "--ppt-dir",
    relativeBookDir,
    "--out",
    outDir,
    "--mode",
    options.mode || "editable"
  ];
  if (options.reference) args.push("--reference", options.reference);
  const startedAt = new Date().toISOString();

  return new Promise(resolve => {
    const child = spawn(process.execPath, args, { cwd: projectRoot, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", chunk => { stdout += chunk.toString(); });
    child.stderr.on("data", chunk => { stderr += chunk.toString(); });
    child.on("close", code => {
      const artifactCheck = inspectOutputArtifacts(projectRoot, outDir);
      const artifactErrors = artifactCheck.errors;
      const ok = code === 0 && artifactErrors.length === 0;
      resolve({
        bookDir: relativeBookDir,
        outDir,
        ok,
        exitCode: code,
        startedAt,
        finishedAt: new Date().toISOString(),
        artifactCheck,
        stdout: stdout.trim(),
        stderr: [stderr.trim(), ...artifactErrors].filter(Boolean).join("\n")
      });
    });
  });
}

function inspectOutputArtifacts(projectRoot, outDir) {
  const absoluteOut = path.isAbsolute(outDir) ? outDir : path.join(projectRoot, outDir);
  const lessonData = path.join(absoluteOut, "lessonData.json");
  const validationReport = path.join(absoluteOut, "validation_report.json");
  const teacherEditableHtml = path.join(absoluteOut, "teacher_editable.html");
  const standardsReport = path.join(absoluteOut, "standards_report.json");
  const errors = [];
  [
    ["lessonData.json", lessonData],
    ["validation_report.json", validationReport],
    ["teacher_editable.html", teacherEditableHtml],
    ["standards_report.json", standardsReport]
  ].forEach(([label, file]) => {
    if (!fs.existsSync(file)) errors.push(`${label} missing`);
  });
  let standardsOk = false;
  if (fs.existsSync(standardsReport)) {
    try {
      const standards = JSON.parse(fs.readFileSync(standardsReport, "utf8"));
      standardsOk = standards.ok === true;
      if (!standardsOk) {
        const missing = standards.missingFiles?.length ? ` missing: ${standards.missingFiles.join(", ")}` : "";
        const warnings = standards.warnings?.length ? ` warnings: ${standards.warnings.join(" | ")}` : "";
        errors.push(`standards_report.json not OK.${missing}${warnings}`);
      }
    } catch (error) {
      errors.push(`standards_report.json unreadable: ${error.message}`);
    }
  }
  return {
    ok: errors.length === 0,
    lessonData,
    validationReport,
    teacherEditableHtml,
    standardsReport,
    standardsOk,
    errors
  };
}

async function runBatch(options = {}) {
  const projectRoot = process.cwd();
  const jobs = Math.max(1, Number(options.jobs || 2));
  const books = discoverBookDirs(projectRoot, options);
  const outRoot = path.join(projectRoot, options["out-root"] || "batch_output");
  ensureDir(outRoot);

  if (options["dry-run"]) {
    const plan = books.map(bookDir => ({
      bookDir: path.relative(projectRoot, bookDir),
      outDir: path.join(options["out-root"] || "batch_output", safeName(bookDir))
    }));
    console.log(JSON.stringify({ jobs, books: plan }, null, 2));
    return { ok: true, dryRun: true, jobs, books: plan };
  }

  const queue = books.slice();
  const results = [];
  async function worker(workerId) {
    while (queue.length) {
      const bookDir = queue.shift();
      const label = path.relative(projectRoot, bookDir);
      console.log(`[batch:${workerId}] start ${label}`);
      const result = await runOne(projectRoot, bookDir, options);
      results.push(result);
      console.log(`[batch:${workerId}] ${result.ok ? "ok" : "fail"} ${label}`);
    }
  }

  await Promise.all(Array.from({ length: Math.min(jobs, books.length) }, (_, index) => worker(index + 1)));
  results.sort((a, b) => a.bookDir.localeCompare(b.bookDir, undefined, { numeric: true }));

  const report = {
    generatedAt: new Date().toISOString(),
    ok: results.every(item => item.ok),
    jobs,
    total: results.length,
    passed: results.filter(item => item.ok).length,
    failed: results.filter(item => !item.ok).length,
    results
  };
  writeJson(path.join(outRoot, "batch_report.json"), report);
  writeText(path.join(outRoot, "batch_report.md"), renderMarkdownReport(report));
  return report;
}

function renderMarkdownReport(report) {
  return [
    "# Batch Pipeline Report",
    "",
    `Generated at: ${report.generatedAt}`,
    `Jobs: ${report.jobs}`,
    `Total: ${report.total}`,
    `Passed: ${report.passed}`,
    `Failed: ${report.failed}`,
    "",
    "## Books",
    "",
    ...report.results.flatMap(item => {
      const line = `- [${item.ok ? "OK" : "FAIL"}] ${item.bookDir} -> \`${item.outDir}\``;
      const errors = item.artifactCheck?.errors || [];
      return errors.length ? [line, ...errors.map(error => `  - ${error}`)] : [line];
    }),
    ""
  ].join("\n");
}

if (require.main === module) {
  runBatch(parseArgs(process.argv.slice(2)))
    .then(report => {
      if (!report.dryRun) console.log(JSON.stringify({
        ok: report.ok,
        total: report.total,
        passed: report.passed,
        failed: report.failed
      }, null, 2));
      process.exit(report.ok ? 0 : 1);
    })
    .catch(error => {
      console.error(error.stack || error.message);
      process.exit(1);
    });
}

module.exports = { runBatch, discoverBookDirs };
