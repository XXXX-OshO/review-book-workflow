const path = require("path");
const {
  exists,
  parseArgs,
  readJson,
  writeJson,
  writeText
} = require("./workflow_common");

const PAGE_STANDARDS = [
  ["Cover", "人物和主题画面必须完整，抠图边缘不能出现明显绿底、棋盘格或白边。"],
  ["Contents", "目录人物不能遮挡标题或目录项，装饰只服务页面信息。"],
  ["Vocabulary", "野餐布或同类场景承载物要覆盖全部目标词图片，不让词卡零散漂浮。"],
  ["Phonics", "目标图片要足够大并居中；大留白素材需要在 CSS 中做裁切或缩放补偿。"],
  ["Copying", "必须有字母卡、图片、字幕、统一四线格、小尺寸笔顺示意；不要出现英文笔顺提示语。"],
  ["HFW", "例句、单词和练习区域层次清楚，文本不越界。"],
  ["Sentence", "练习图必须包含对话目标物，不能只有人物；he/she 要和人物性别一致。"],
  ["Back Cover", "群像抠图只清外部背景，不破坏人物眼睛、衣服、皮肤等内部细节。"]
];

function designManifestInfo(projectRoot, outDir) {
  const manifestPath = path.join(projectRoot, outDir, "assets", "design", "manifest.json");
  if (!exists(manifestPath)) return { path: manifestPath, found: false };
  const manifest = readJson(manifestPath);
  if (Array.isArray(manifest)) {
    return {
      path: manifestPath,
      found: true,
      processVersion: manifest.find(item => item.processVersion)?.processVersion || "unknown",
      assets: manifest.length
    };
  }
  return {
    path: manifestPath,
    found: true,
    processVersion: manifest.processVersion || "unknown",
    assets: Array.isArray(manifest.assets) ? manifest.assets.length : 0
  };
}

function collectLessonChecks(lessonData) {
  const warnings = [];
  const sections = lessonData.sections || {};
  const phonicsItems = sections.phonics?.items || [];
  const copyingPages = (lessonData.bookStructure?.pageOrder || []).filter(page => page.pageType === "copying_page");
  const vocabulary = sections.vocabulary?.items || [];
  const vocabWords = new Set(vocabulary.map(item => String(item.word || "").toLowerCase()).filter(Boolean));

  phonicsItems.forEach(item => {
    if (!item.image || !item.word || !item.letterUpper || !item.letterLower) {
      warnings.push(`Phonics item is incomplete: ${JSON.stringify(item)}`);
    }
  });

  copyingPages.forEach(page => {
    if (!page.refId && !page.item && !page.contentId && !page.dataRef) {
      warnings.push(`Copying page ${page.id || page.pageNo || "(unknown)"} has no item/refId.`);
    }
  });

  (sections.sentences?.scenes || []).forEach(scene => {
    const text = (scene.bubbles || []).map(bubble => bubble.text || "").join(" ").toLowerCase();
    if (vocabWords.size && ![...vocabWords].some(word => text.includes(word))) {
      warnings.push(`Sentence scene ${scene.id || "(unknown)"} does not mention a vocabulary target word.`);
    }
    if (/\bhe\b/.test(text) && /\bshe\b/.test(text)) {
      warnings.push(`Sentence scene ${scene.id || "(unknown)"} mixes he and she; check avatar/pronoun consistency.`);
    }
  });

  return warnings;
}

function fileStatus(filePath) {
  return exists(filePath) ? "OK" : "MISSING";
}

function writeStandardsReport({ outDir = "output", projectRoot = process.cwd() } = {}) {
  const absoluteOut = path.resolve(projectRoot, outDir);
  const lessonDataPath = path.join(absoluteOut, "lessonData.json");
  const validationPath = path.join(absoluteOut, "validation_report.json");
  const teacherEditableHtml = path.join(absoluteOut, "teacher_editable.html");

  const lessonData = exists(lessonDataPath) ? readJson(lessonDataPath) : null;
  const validation = exists(validationPath) ? readJson(validationPath) : null;
  const expectedPages = lessonData?.bookStructure?.pageOrder?.length || null;
  const manifestInfo = designManifestInfo(projectRoot, outDir);
  const lessonWarnings = lessonData ? collectLessonChecks(lessonData) : ["lessonData.json is missing."];
  const generatedFiles = [
    ["lessonData.json", lessonDataPath],
    ["validation_report.json", validationPath],
    ["teacher_editable.html", teacherEditableHtml]
  ];

  if ((lessonData?.bookStructure?.pageOrder || []).some(page => page.pageType === "introduction")) {
    lessonWarnings.push("Introduction page should not be generated in the editable-first workflow.");
  }
  if (validation && validation.ok !== true) {
    lessonWarnings.push("validation_report.json is not OK.");
  }

  const report = {
    outDir: absoluteOut,
    generatedAt: new Date().toISOString(),
    ok: lessonWarnings.length === 0 && generatedFiles.every(([, filePath]) => exists(filePath)),
    expectedPages,
    validationOk: validation?.ok === true,
    designAssets: manifestInfo,
    missingFiles: generatedFiles.filter(([, filePath]) => !exists(filePath)).map(([label]) => label),
    warnings: lessonWarnings
  };

  const lines = [
    "# Review Book Standards Report",
    "",
    `Output: \`${absoluteOut}\``,
    "",
    "## Pipeline Artifacts",
    "",
    ...generatedFiles.map(([label, filePath]) => `- [${fileStatus(filePath)}] ${label}`),
    "",
    "## Page Count",
    "",
    `- lessonData pages: ${expectedPages || "unknown"}`,
    "",
    "## Design Asset Processing",
    "",
    manifestInfo.found
      ? `- processVersion: \`${manifestInfo.processVersion}\``
      : "- processVersion: missing design manifest",
    manifestInfo.found ? `- processed design assets: ${manifestInfo.assets}` : "",
    "",
    "## Page-Type SOP",
    "",
    ...PAGE_STANDARDS.map(([name, standard]) => `- ${name}: ${standard}`),
    "",
    "## Required Manual QA",
    "",
    "- Open `teacher_editable.html` first and scan every page for layout, scale, cutout residue, and text overflow.",
    "- Export delivery HTML or original-color PDF from the editor toolbar after teacher edits are complete.",
    "- Confirm copying pages use picture + caption + small stroke-order diagram + consistent handwriting lines.",
    "- Confirm sentence practice pages show the target object, not only a character.",
    "- Confirm pronouns match the visible character: girl/she, boy/he.",
    "",
    "## Warnings",
    "",
    ...(lessonWarnings.length ? lessonWarnings.map(item => `- ${item}`) : ["- None"]),
    ""
  ].filter(line => line !== "");

  writeText(path.join(absoluteOut, "standards_report.md"), lines.join("\n"));
  writeJson(path.join(absoluteOut, "standards_report.json"), report);
  return report;
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  const report = writeStandardsReport({ outDir: args.out || "output", projectRoot: process.cwd() });
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.ok ? 0 : 2);
}

module.exports = { writeStandardsReport };
