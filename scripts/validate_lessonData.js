const path = require("path");
const { parseArgs, readJson, writeJson } = require("./workflow_common");

function validateLessonData(lessonData) {
  const errors = [];
  const warnings = [];
  const requirePath = (condition, message) => { if (!condition) errors.push(message); };

  requirePath(lessonData.schemaVersion === "review-book.lessonData.v2", "schemaVersion must be review-book.lessonData.v2");
  requirePath(lessonData.metadata, "metadata is required");
  requirePath(Array.isArray(lessonData.metadata?.sourceFiles), "metadata.sourceFiles must be an array");
  requirePath(lessonData.bookStructure?.pageSize, "bookStructure.pageSize is required");
  requirePath(Array.isArray(lessonData.bookStructure?.pageOrder), "bookStructure.pageOrder must be an array");
  requirePath(lessonData.sections?.vocabulary, "sections.vocabulary is required");
  requirePath(lessonData.sections?.phonics, "sections.phonics is required");
  requirePath(lessonData.sections?.copying, "sections.copying is required");
  requirePath(lessonData.sections?.hfw, "sections.hfw is required");
  requirePath(lessonData.sections?.sentences, "sections.sentences is required");

  const pageNos = lessonData.bookStructure?.pageOrder?.map(page => page.pageNo) || [];
  const duplicated = pageNos.filter((pageNo, index) => pageNos.indexOf(pageNo) !== index);
  if (duplicated.length) errors.push(`Duplicate pageNo values: ${duplicated.join(", ")}`);

  const pageTypes = lessonData.bookStructure?.pageOrder?.map(page => page.pageType) || [];
  ["cover", "contents", "back_cover"].forEach(type => {
    if (!pageTypes.includes(type)) warnings.push(`Recommended pageType missing: ${type}`);
  });

  (lessonData.sections.phonics?.items || []).forEach((item, index) => {
    ["letterUpper", "letterLower", "word"].forEach(field => {
      if (!item[field]) errors.push(`phonics.items[${index}].${field} is required`);
    });
  });

  (lessonData.bookStructure.pageOrder || []).forEach((page, index) => {
    if (!page.pageType) errors.push(`pageOrder[${index}].pageType is required`);
    if (page.pageType === "copying_page" && !page.item) warnings.push(`copying_page ${page.pageNo} has no item binding`);
    if (page.pageType === "hfw_page" && !page.word) warnings.push(`hfw_page ${page.pageNo} has no word binding`);
  });

  return { ok: errors.length === 0, errors, warnings };
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  const file = args.input || path.join(args.out || "output", "lessonData.json");
  const result = validateLessonData(readJson(file));
  writeJson(path.join(args.out || "output", "validation_report.json"), result);
  if (!result.ok) {
    console.error(result.errors.join("\n"));
    process.exit(1);
  }
}

module.exports = { validateLessonData };
