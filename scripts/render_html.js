const path = require("path");
const { parseArgs, readJson, writeText } = require("./workflow_common");
const fs = require("fs");

function renderHtml({ outDir = "output", projectRoot = process.cwd() }) {
  const lessonData = readJson(path.join(projectRoot, outDir, "lessonData.json"));
  const template = fs.readFileSync(path.join(projectRoot, "templates", "review_book_template.html"), "utf8");
  const css = fs.readFileSync(path.join(projectRoot, "templates", "styles.css"), "utf8");
  const renderer = fs.readFileSync(path.join(projectRoot, "templates", "renderer.js"), "utf8");
  const editorCss = fs.readFileSync(path.join(projectRoot, "templates", "editor.css"), "utf8");
  const editor = fs.readFileSync(path.join(projectRoot, "templates", "editor.js"), "utf8");
  const title = `${lessonData.metadata.course || "Review Book"} ${lessonData.metadata.level || ""} U${lessonData.metadata.unit || ""} LC${lessonData.metadata.learningCycle || ""}`.trim();
  const editableHtml = template
    .replace("{{TITLE}}", escapeHtml(`${title} Teacher Editable`))
    .replace("{{CSS}}", `${css}\n\n${editorCss}`)
    .replace("{{RENDERER}}", `${renderer}\n\n${editor}`)
    .replace("{{LESSON_DATA_JSON}}", JSON.stringify(lessonData));
  const editableOutputFile = path.join(projectRoot, outDir, "teacher_editable.html");
  writeText(editableOutputFile, editableHtml);
  return { teacherEditableHtml: editableOutputFile };
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[ch]));
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  renderHtml({ outDir: args.out || "output" });
}

module.exports = { renderHtml };
