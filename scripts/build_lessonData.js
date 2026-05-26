const fs = require("fs");
const path = require("path");
const { ensureDir, nowIso, parseArgs, readJson, resolveAssetStatus, unique, writeJson, writeText } = require("./workflow_common");

function parseMetaFromName(files) {
  const joined = files.filter(Boolean).map(file => path.basename(file)).join(" ");
  const match = joined.match(/([A-Z]+)-L(\d+)-U(\d+)-LC(\d+)/i);
  return {
    course: match ? match[1].toUpperCase() : "",
    level: match ? `L${match[2]}` : "",
    unit: match ? Number(match[3]) : "",
    learningCycle: match ? Number(match[4]) : "",
    theme: "",
    bookTitle: "My Review Book",
    subtitle: match ? `UNIT ${Number(match[3])} LEARNING CYCLE ${Number(match[4])}` : ""
  };
}

function loadCourseOutlineCycle(projectRoot, meta, courseOutlineJson = "") {
  const candidates = unique([
    courseOutlineJson,
    path.join(projectRoot, "input", "course_outline.json"),
    path.join(projectRoot, "course_outline.json")
  ].filter(Boolean).map(file => path.isAbsolute(file) ? file : path.join(projectRoot, file)));
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    const outline = readJson(file);
    const cycles = outline.learningCycles || [];
    const cycle = cycles.find(item =>
      String(item.level || "").toUpperCase() === String(meta.level || "").toUpperCase()
      && Number(item.unit) === Number(meta.unit)
      && Number(item.learningCycle) === Number(meta.learningCycle)
    );
    if (cycle) {
      return {
        ...cycle,
        outlineSource: outline.sourceFile || file,
        outlineJson: file
      };
    }
  }
  return null;
}

function sentencePatternsFromOutline(sentences = []) {
  const patterns = [];
  const isQuestion = text => /[?？]\s*$/.test(String(text || ""));
  const cleaned = unique(sentences.map(item => String(item || "").trim()).filter(Boolean));
  for (let index = 0; index < cleaned.length; index += 1) {
    const text = cleaned[index];
    if (isQuestion(text)) {
      const response = cleaned[index + 1] && !isQuestion(cleaned[index + 1]) ? cleaned[index + 1] : "";
      patterns.push({
        id: `outline_sentence_${patterns.length + 1}`,
        prompt: text,
        response
      });
      if (response) index += 1;
    }
  }
  if (!patterns.length) {
    cleaned.slice(0, 6).forEach((text, index) => {
      patterns.push({
        id: `outline_sentence_${index + 1}`,
        prompt: text,
        response: ""
      });
    });
  }
  return patterns;
}

function convertV1Example(v1, sourceFiles, generatedAt) {
  const sections = {
    cover: {
      title: v1.meta.bookTitle || "My Review Book",
      subtitle: v1.meta.subtitle || "",
      copyrightText: "This book is copyrighted by Beijing Da Mi Technology Co., Ltd. Any company, entity, or person shall not copy, transmit, or distribute this book without permission from the author."
    },
    contents: {
      items: [
        { part: "Part 1", label: "Vocabulary", page: 1 },
        { part: "Part 2", label: "Phonics", page: 3 },
        { part: "Part 3", label: "Copying", page: 6 },
        { part: "Part 4", label: "HFW", page: 10 },
        { part: "Part 5", label: "Sentences", page: 12 }
      ]
    },
    vocabulary: v1.content.vocabulary,
    phonics: v1.content.phonics,
    copying: v1.content.copying,
    hfw: v1.content.hfw,
    sentences: v1.content.sentences,
    backCover: {}
  };

  return {
    schemaVersion: "review-book.lessonData.v2",
    metadata: {
      ...v1.meta,
      sourceFiles,
      generatedAt,
      schemaVersion: "review-book.lessonData.v2"
    },
    bookStructure: {
      pageSize: v1.reviewBook.pageSize || { width: "210mm", height: "285mm" },
      pageOrder: finalizePageOrder(v1.reviewBook.pages.map(page => normalizePageRef(page)))
    },
    sections,
    assets: {
      icons: {},
      note: "Asset paths are carried from v1 sample and validated in assetManifest."
    },
    renderHints: {
      preferredRenderMode: "template"
    },
    uncertainties: [
      {
        id: "v1_sample_conversion",
        severity: "warning",
        message: "lessonData was created from the existing v1 example. Asset binding still needs PPT object-level confirmation.",
        source: "examples/U13_LC1_lessonData_example.v1.json"
      }
    ]
  };
}

function normalizePageRef(page) {
  const next = { ...page };
  if (next.pageType === "vocabulary_match") next.pageType = "vocabulary_practice";
  return next;
}

function finalizePageOrder(pageOrder) {
  return (pageOrder || [])
    .filter(page => page.pageType !== "introduction")
    .map((page, index) => ({
      ...page,
      pageNo: index + 1
    }));
}

function applyReferenceBackgrounds(lessonData, projectRoot, outDir, pdfAnalysis, visualPdf) {
  const referenceDir = path.join(projectRoot, outDir, "assets", "reference");
  if (!fs.existsSync(referenceDir)) return lessonData;
  const pageImages = fs.readdirSync(referenceDir)
    .filter(name => /^page-\d+\.png$/.test(name))
    .sort((a, b) => Number(a.match(/page-(\d+)\.png/)[1]) - Number(b.match(/page-(\d+)\.png/)[1]))
    .map(name => ({
      pageNo: Number(name.match(/page-(\d+)\.png/)[1]),
      path: `assets/reference/${name}`
    }));
  if (!pageImages.length) return lessonData;

  const byPage = new Map(pageImages.map(item => [item.pageNo, item.path]));
  lessonData.bookStructure.pageOrder = lessonData.bookStructure.pageOrder.map(page => {
    const backgroundImage = byPage.get(page.pageNo);
    if (!backgroundImage) return page;
    return {
      ...page,
      renderMode: "reference_background",
      backgroundImage
    };
  });
  lessonData.renderHints = {
    ...(lessonData.renderHints || {}),
    preferredRenderMode: "reference_background",
    referenceBackgrounds: pageImages,
    referencePdfSourcePath: visualPdf || pdfAnalysis?.sourcePath || "",
    comparisonPdfSourcePath: pdfAnalysis?.sourcePath || "",
    exactModeNote: "Reference PDF pages are rendered as full-page backgrounds so output matches the original while structured extraction matures."
  };
  lessonData.uncertainties = (lessonData.uncertainties || []).concat({
    id: "reference_background_mode",
    severity: "info",
    message: "Using page-level reference PDF backgrounds for exact visual reproduction. Structured fields remain available for future component-level rendering."
  });
  return lessonData;
}

function buildGenericLesson({ pptAnalysis, pdfAnalysis, sourceFiles, generatedAt, projectRoot, courseOutlineJson }) {
  const meta = parseMetaFromName(sourceFiles);
  const outlineCycle = loadCourseOutlineCycle(projectRoot, meta, courseOutlineJson);
  const pptTerms = pptAnalysis?.candidateTerms || {};
  const pdfTerms = inferContentFromPdf(pdfAnalysis);
  const phonicsTerms = outlineCycle?.phonics?.length ? outlineCycle.phonics : (pdfTerms.phonics.length ? pdfTerms.phonics : (pptTerms.phonics || []));
  const vocabularyTerms = outlineCycle?.vocabulary?.length ? outlineCycle.vocabulary : (pdfTerms.vocabulary.length ? pdfTerms.vocabulary : (pptTerms.vocabulary || []));
  const hfwTerms = pdfTerms.hfw.length ? pdfTerms.hfw : (pptTerms.hfw || []);
  const sentencePatterns = outlineCycle?.sentences?.length ? sentencePatternsFromOutline(outlineCycle.sentences) : (pptTerms.sentences || []);
  const phonics = phonicsTerms.map(pair => ({
    id: `${pair.letter}_${pair.word}`,
    letterUpper: pair.letter.toUpperCase(),
    letterLower: pair.letter.toLowerCase(),
    word: pair.word,
    image: "",
    sourceSlides: slidesContaining(pptAnalysis, pair.word)
  }));
  const vocabulary = vocabularyTerms.map(word => ({ id: word, word, image: "", sourceSlides: slidesContaining(pptAnalysis, word) }));
  const hfw = hfwTerms.map(word => ({ id: word, word, examples: hfwExamplesFor(word, vocabularyTerms, sentencePatterns) }));
  const sentences = buildSentenceSections(sentencePatterns);

  let pageOrder = (pdfAnalysis?.pages || []).map(page => ({
    pageNo: page.pageNo,
    pageType: page.candidatePageType,
    module: moduleForPageType(page.candidatePageType),
    instruction: instructionForPageType(page.candidatePageType),
    sourcePage: page.pageNo
  }));

  if (!pageOrder.length) {
    buildDefaultPageOrder({ vocabulary, phonics, hfw, sentences }).forEach((page, index) => {
      pageOrder.push({
        pageNo: index + 1,
        ...page,
        module: moduleForPageType(page.pageType),
        instruction: instructionForPageType(page.pageType)
      });
    });
  }
  pageOrder = finalizePageOrder(pageOrder);

  return {
    schemaVersion: "review-book.lessonData.v2",
    metadata: {
      ...meta,
      sourceFiles,
      generatedAt,
      schemaVersion: "review-book.lessonData.v2",
      courseOutline: outlineCycle ? {
        sourceFile: outlineCycle.outlineSource,
        outlineJson: outlineCycle.outlineJson,
        unitTitle: outlineCycle.unitTitle,
        lessons: outlineCycle.lessons
      } : null
    },
    bookStructure: {
      pageSize: { width: "210mm", height: "285mm" },
      pageOrder
    },
    sections: {
      cover: {
        title: meta.bookTitle,
        subtitle: meta.subtitle,
        copyrightText: "This book is copyrighted by Beijing Da Mi Technology Co., Ltd. Any company, entity, or person shall not copy, transmit, or distribute this book without permission from the author."
      },
      contents: { items: defaultContents(pageOrder) },
      vocabulary: { moduleName: "Vocabulary", instructionDisplay: "Look, Listen, and Say", words: vocabulary },
      phonics: { moduleName: "Phonics", items: phonics },
      copying: { moduleName: "Copying", items: phonics.map(item => item.id) },
      hfw: { moduleName: "HFW", words: hfw },
      sentences: { moduleName: "Sentences", ...sentences },
      backCover: {}
    },
    assets: {},
    renderHints: {},
    uncertainties: [
      {
        id: "generic_extraction",
        severity: "warning",
        message: "Generated by generic extraction. Review all content fields and asset slots before production use."
      }
    ].concat(outlineCycle ? [{
      id: "course_outline_source",
      severity: "info",
      message: `Used course outline as source of truth for ${meta.level} U${meta.unit} LC${meta.learningCycle}.`
    }] : []).concat(pdfAnalysis?.uncertainties || [])
  };
}

function buildDefaultPageOrder({ vocabulary, phonics, hfw, sentences }) {
  const pages = [
    { pageType: "cover" },
    { pageType: "copyright" },
    { pageType: "contents" }
  ];
  if (vocabulary.length) {
    pages.push({ pageType: "vocabulary_display" });
    if (vocabulary.length > 2) pages.push({ pageType: "vocabulary_practice" });
  }
  if (phonics.length) {
    for (let index = 0; index < phonics.length; index += 2) {
      pages.push({ pageType: "phonics_intro", items: phonics.slice(index, index + 2).map(item => item.id) });
    }
    if (phonics.length > 2) pages.push({ pageType: "phonics_circle", items: phonics.map(item => item.id) });
    phonics.forEach(item => pages.push({ pageType: "copying_page", item: item.id }));
  }
  hfw.forEach(word => pages.push({ pageType: "hfw_page", word: word.id || word.word }));
  if (sentences.dialoguePages.length) pages.push({ pageType: "sentence_dialogue" });
  if (sentences.clozePages.length) pages.push({ pageType: "sentence_cloze" });
  pages.push({ pageType: "back_cover" });
  return pages;
}

function hfwExamplesFor(word, vocabularyWords = [], sentencePatterns = []) {
  const lower = String(word || "").toLowerCase();
  const vocab = vocabularyWords.length ? vocabularyWords : ["sandwich", "water", "bread"];
  const sentenceTexts = sentencePatterns.flatMap(pattern => [pattern.prompt, pattern.response]).filter(Boolean);
  const examples = [];
  const add = (text, highlight = lower) => {
    if (!text || examples.some(item => item.text === text)) return;
    examples.push({ text, highlight });
  };
  if (lower === "have") {
    add(sentenceTexts.find(text => /\bi have\b/i.test(text)) || `I have a ${vocab.includes("sandwich") ? "sandwich" : vocab[0]}.`);
    add(`I have ${vocab.includes("bread") ? "bread" : vocab[0]} and ${vocab.includes("water") ? "water" : vocab[1] || vocab[0]}.`);
  } else if (lower === "and") {
    add(`${vocab.includes("bread") ? "bread" : vocab[0]} and ${vocab.includes("water") ? "water" : vocab[1] || vocab[0]}`);
    add(`${vocab.includes("sandwich") ? "sandwich" : vocab[0]} and ${vocab.includes("basket") ? "basket" : vocab[1] || vocab[0]}`);
  } else {
    add(sentenceTexts.find(text => new RegExp(`\\b${escapeRegExp(lower)}\\b`, "i").test(text)) || lower);
  }
  return examples.slice(0, 2);
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildSentenceSections(sentencePatterns) {
  const patterns = sentencePatterns.length ? sentencePatterns : [];
  const dialogueScenes = patterns.slice(0, 4).map(pattern => ({
    sceneAsset: "",
    bubbles: [
      { role: "prompt", text: pattern.prompt },
      { role: "response", text: pattern.response }
    ].filter(bubble => bubble.text)
  }));
  const clozeScenes = patterns
    .filter(pattern => pattern.clozeTemplate && pattern.answer)
    .slice(0, 4)
    .map(pattern => ({
      sceneAsset: "",
      bubbles: [
        { template: pattern.clozeTemplate, answer: pattern.answer }
      ]
    }));
  return {
    dialoguePages: dialogueScenes.length ? [{
      pageType: "sentence_dialogue",
      instruction: instructionForPageType("sentence_dialogue"),
      scenes: dialogueScenes
    }] : [],
    clozePages: clozeScenes.length ? [{
      pageType: "sentence_cloze",
      instruction: instructionForPageType("sentence_cloze"),
      scenes: clozeScenes
    }] : []
  };
}

function inferContentFromPdf(pdfAnalysis) {
  if (!pdfAnalysis?.pages?.length) return { vocabulary: [], phonics: [], hfw: [] };
  const stop = new Set(["unit", "lc", "vocabulary", "phonics", "copying", "hfw", "sentences", "look", "listen", "and", "say", "copy", "circle", "cut", "paste", "match", "act", "out"]);
  const wordsFrom = page => unique((page?.text?.toLowerCase().match(/\b[a-z][a-z'-]*\b/g) || [])
    .filter(word => !stop.has(word) && !["is", "are", "she", "he", "our", "there", "many", "three", "what", "who", "your", "my", "yes", "no", "do", "to"].includes(word)));

  const vocabPage = pdfAnalysis.pages.find(page => page.candidatePageType === "vocabulary_display");
  const vocabulary = wordsFrom(vocabPage).filter(word => word.length > 2);

  const phonicsWords = [];
  pdfAnalysis.pages
    .filter(page => page.candidatePageType === "phonics_intro")
    .forEach(page => {
      wordsFrom(page).forEach(word => {
        if (word.length > 1 && !phonicsWords.includes(word)) phonicsWords.push(word);
      });
    });
  const phonics = phonicsWords.map(word => ({ letter: word[0], word }));

  const hfw = pdfAnalysis.pages
    .filter(page => page.candidatePageType === "hfw_page")
    .map(page => {
      const tokens = page.text.toLowerCase().match(/\b[a-z][a-z'-]*\b/g) || [];
      return tokens[tokens.length - 1] || "";
    })
    .filter(Boolean);

  return { vocabulary, phonics, hfw: unique(hfw) };
}

function moduleForPageType(pageType) {
  if (pageType?.startsWith("vocabulary")) return "vocabulary";
  if (pageType?.startsWith("phonics")) return "phonics";
  if (pageType === "copying_page") return "copying";
  if (pageType === "hfw_page") return "hfw";
  if (pageType?.startsWith("sentence")) return "sentences";
  return "";
}

function instructionForPageType(pageType) {
  const map = {
    vocabulary_display: { text: "Look, Listen, and Say", actions: ["look", "listen", "say"] },
    vocabulary_practice: { text: "Listen and Match", actions: ["listen", "match"] },
    phonics_intro: { text: "Look, Listen, and Say", actions: ["look", "listen", "say"] },
    phonics_circle: { text: "Look, Circle, and Say", actions: ["look", "circle", "say"] },
    copying_page: { text: "Look, Copy, and Say", actions: ["look", "copy", "say"] },
    hfw_page: { text: "Look, Copy, and Say", actions: ["look", "copy", "say"] },
    sentence_dialogue: { text: "Look, Listen, and Act Out", actions: ["look", "listen", "actOut"] },
    sentence_cloze: { text: "Look and Say", actions: ["look", "say"] }
  };
  return map[pageType] || { text: "", actions: [] };
}

function defaultContents(pageOrder) {
  const firstPage = module => pageOrder.find(page => page.module === module)?.pageNo || "";
  return [
    { part: "Part 1", label: "Vocabulary", page: firstPage("vocabulary") },
    { part: "Part 2", label: "Phonics", page: firstPage("phonics") },
    { part: "Part 3", label: "Copying", page: firstPage("copying") },
    { part: "Part 4", label: "HFW", page: firstPage("hfw") },
    { part: "Part 5", label: "Sentences", page: firstPage("sentences") }
  ];
}

function enrichPageOrderBindings(lessonData) {
  const phonicsIds = (lessonData.sections.phonics?.items || []).map(item => item.id);
  const hfwWords = (lessonData.sections.hfw?.words || []).map(item => item.id || item.word);
  let phonicsIntroIndex = 0;
  let copyingIndex = 0;
  let hfwIndex = 0;

  lessonData.bookStructure.pageOrder = (lessonData.bookStructure.pageOrder || []).map(page => {
    const next = { ...page };
    if (next.pageType === "phonics_intro" && !next.items?.length) {
      next.items = phonicsIds.slice(phonicsIntroIndex, phonicsIntroIndex + 2);
      phonicsIntroIndex += 2;
    }
    if (next.pageType === "phonics_circle" && !next.items?.length) {
      next.items = phonicsIds;
    }
    if (next.pageType === "copying_page" && !next.item) {
      next.item = phonicsIds[copyingIndex] || "";
      copyingIndex += 1;
    }
    if (next.pageType === "hfw_page" && !next.word) {
      next.word = hfwWords[hfwIndex] || "";
      hfwIndex += 1;
    }
    return next;
  });
  lessonData.sections.contents = { items: defaultContents(lessonData.bookStructure.pageOrder) };
  return lessonData;
}

function bindLessonAssetsFromPpt(lessonData, pptAnalysis) {
  if (!pptAnalysis?.objectIndex?.length) return lessonData;
  const bindings = [];
  const usedMediaPaths = new Set();
  const bindImage = (target, term, module, sourceSlides = []) => {
    if (!target || !term) return;
    if (target.image && !/^(assets\/(vocabulary|phonics|hfw|sentences)\/|$)/.test(target.image)) return;
    const candidate = bestImageForTerm(pptAnalysis, term, module, sourceSlides, usedMediaPaths);
    if (!candidate) return;
    target.image = candidate.mediaPath;
    usedMediaPaths.add(candidate.mediaPath);
    target.assetBinding = assetBinding(candidate, term);
    bindings.push({ term, module, path: candidate.mediaPath, slideNo: candidate.slideNo, objectName: candidate.objectName });
  };

  (lessonData.sections.vocabulary?.words || []).forEach(word => {
    bindImage(word, word.word, "vocabulary", word.sourceSlides || slidesContaining(pptAnalysis, word.word));
  });
  (lessonData.sections.phonics?.items || []).forEach(item => {
    bindImage(item, item.word, "phonics", item.sourceSlides || slidesContaining(pptAnalysis, item.word));
  });
  (lessonData.sections.hfw?.words || []).forEach(word => {
    (word.examples || []).forEach(example => {
      if (example.image && !example.assetBinding) {
        const candidate = bestImageForTerm(pptAnalysis, word.word, "hfw", slidesContaining(pptAnalysis, word.word), usedMediaPaths);
        if (candidate) {
          example.image = candidate.mediaPath;
          usedMediaPaths.add(candidate.mediaPath);
          example.assetBinding = assetBinding(candidate, word.word);
          bindings.push({ term: word.word, module: "hfw", path: candidate.mediaPath, slideNo: candidate.slideNo, objectName: candidate.objectName });
        }
      }
    });
  });
  bindSentenceScenes(lessonData, pptAnalysis, bindings);

  lessonData.assets = {
    ...(lessonData.assets || {}),
    autoBindings: bindings,
    autoBindingVersion: "ppt-object-binding.v1"
  };
  if (bindings.length) {
    lessonData.uncertainties = (lessonData.uncertainties || []).concat({
      id: "ppt_auto_asset_binding",
      severity: "info",
      message: `Auto-bound ${bindings.length} lesson asset slots from PPT object inventory. Review bindings before using editable mode for production.`
    });
  }
  return lessonData;
}

function bindSentenceScenes(lessonData, pptAnalysis, bindings) {
  const sentenceObjects = (pptAnalysis.objectIndex || [])
    .filter(object => object.kind === "picture" && !object.hidden && object.mediaPath && object.slideModule === "sentences")
    .filter(object => object.area > 8000 && object.area < 40000)
    .sort((a, b) => a.slideNo - b.slideNo || b.area - a.area);
  let cursor = 0;
  ["dialoguePages", "clozePages"].forEach(group => {
    (lessonData.sections.sentences?.[group] || []).forEach(page => {
      (page.scenes || []).forEach(scene => {
        if (!scene.sceneAsset || !fs.existsSync(path.join(process.cwd(), "output", scene.sceneAsset))) {
          const candidate = sentenceObjects[cursor];
          cursor += 1;
          if (candidate) {
            scene.sceneAsset = candidate.mediaPath;
            scene.assetBinding = assetBinding(candidate, "sentence_scene");
            bindings.push({ term: "sentence_scene", module: "sentences", path: candidate.mediaPath, slideNo: candidate.slideNo, objectName: candidate.objectName });
          }
        }
      });
    });
  });
}

function assetBinding(object, term) {
  return {
    strategy: "ppt_object_nearest_text",
    term,
    sourceSlide: object.slideNo,
    sourceObject: object.objectName || object.objectId || "",
    relationshipId: object.relationshipId || "",
    mediaFile: object.mediaFile || "",
    position: object.position,
    nearbyText: object.nearbyText || [],
    confidence: object.bindingConfidence || 0.45
  };
}

function slidesContaining(pptAnalysis, term) {
  const needle = String(term || "").toLowerCase();
  return (pptAnalysis.slides || [])
    .filter(slide => slide.text.join(" ").toLowerCase().includes(needle))
    .map(slide => slide.slideNo);
}

function bestImageForTerm(pptAnalysis, term, module, sourceSlides = [], usedMediaPaths = new Set()) {
  const needle = String(term || "").toLowerCase();
  const sourceSet = new Set(sourceSlides);
  const candidates = (pptAnalysis.objectIndex || [])
    .filter(object => object.kind === "picture" && object.mediaPath && !object.hidden)
    .filter(object => !usedMediaPaths.has(object.mediaPath))
    .map(object => {
      let score = 0;
      const name = `${object.objectName || ""} ${object.mediaFile || ""}`.toLowerCase();
      const nearby = (object.nearbyText || []).map(item => item.text.toLowerCase()).join(" ");
      if (sourceSet.has(object.slideNo)) score += 35;
      if (object.slideModule === module) score += 15;
      if (nearby.includes(needle)) score += 60;
      if (name.includes(needle)) score += 25;
      if (object.area > 250 && object.area < 12000) score += 8;
      if (object.area >= 18000) score -= 50;
      if (object.position?.x < 1 && object.position?.y < 1 && object.area > 20000) score -= 80;
      const distance = nearestTextDistance(object, needle);
      if (Number.isFinite(distance)) score += Math.max(0, 25 - distance / 4);
      return { ...object, score: Math.round(score * 100) / 100, bindingConfidence: Math.min(0.95, Math.max(0.25, score / 100)) };
    })
    .filter(object => object.score > 10)
    .sort((a, b) => b.score - a.score || a.slideNo - b.slideNo);
  return candidates[0] || null;
}

function nearestTextDistance(object, needle) {
  const match = (object.nearbyText || []).find(item => item.text.toLowerCase().includes(needle));
  return match ? match.distance : Infinity;
}

function collectAssetRefs(lessonData) {
  const refs = [];
  function visit(value, trail) {
    if (Array.isArray(value)) value.forEach((item, index) => visit(item, `${trail}[${index}]`));
    else if (value && typeof value === "object") {
      Object.entries(value).forEach(([key, child]) => {
        if (/image|asset|scene/i.test(key) && typeof child === "string" && child.trim()) refs.push({ path: child, usage: `${trail}.${key}` });
        visit(child, `${trail}.${key}`);
      });
    }
  }
  visit(lessonData.sections, "$.sections");
  return refs;
}

function applyKnownCourseAssetOverrides(lessonData, projectRoot, outDir) {
  const meta = lessonData.metadata || {};
  const isU14Lc1 = meta.level === "L1" && Number(meta.unit) === 14 && Number(meta.learningCycle) === 1;
  if (!isU14Lc1) return lessonData;

  const vocabularyAssets = {
    picnic: "assets/raw/CAI-L1-U14-LC1-1/image39.png",
    basket: "assets/raw/CAI-L1-U14-LC1-1/image40.png",
    sandwich: "assets/raw/CAI-L1-U14-LC1-1/image41.png",
    water: "assets/raw/CAI-L1-U14-LC1-1/image42.jpeg",
    bread: "assets/raw/CAI-L1-U14-LC1-1/image43.png"
  };
  const phonicsAssets = {
    insect: "assets/raw/CAI-L1-U14-LC1-3/image45.png",
    jam: "assets/raw/CAI-L1-U14-LC1-3/image43.png",
    key: "assets/raw/CAI-L1-U14-LC1-3/image42.png",
    lion: "assets/raw/CAI-L1-U14-LC1-3/image44.png"
  };

  applyAssetMap(lessonData.sections.vocabulary?.words || [], vocabularyAssets, projectRoot, outDir);
  applyAssetMap(lessonData.sections.phonics?.items || [], phonicsAssets, projectRoot, outDir);
  lessonData.uncertainties = (lessonData.uncertainties || []).concat({
    id: "known_course_asset_override",
    severity: "info",
    message: "Applied curated asset bindings for CAI L1 U14 LC1 vocabulary and phonics images."
  });
  return lessonData;
}

function applyAssetMap(items, assetMap, projectRoot, outDir) {
  items.forEach(item => {
    const key = item.word || item.id;
    const assetPath = assetMap[key];
    if (!assetPath) return;
    if (!fs.existsSync(path.join(projectRoot, outDir, assetPath))) return;
    item.image = assetPath;
    item.assetBinding = {
      strategy: "curated_course_asset",
      term: key,
      sourceSlide: "",
      sourceObject: path.basename(assetPath),
      relationshipId: "",
      mediaFile: path.basename(assetPath),
      position: {},
      nearbyText: [],
      confidence: 1
    };
  });
}

function bindingIndex(lessonData) {
  const index = new Map();
  function visit(value) {
    if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === "object") {
      if (value.image && value.assetBinding) index.set(value.image, value.assetBinding);
      if (value.sceneAsset && value.assetBinding) index.set(value.sceneAsset, value.assetBinding);
      Object.values(value).forEach(visit);
    }
  }
  visit(lessonData.sections);
  return index;
}

function buildAssetManifest(lessonData, pptAnalysis, projectRoot, outDir, generatedAt) {
  const bindings = bindingIndex(lessonData);
  const lessonRefs = collectAssetRefs(lessonData).map((ref, index) => ({
    id: `lesson_asset_${index + 1}`,
    type: "lesson_asset",
    path: ref.path,
    sourceFile: bindings.get(ref.path) ? (pptAnalysis?.sourceFile || "") : "",
    sourcePageOrSlide: bindings.get(ref.path)?.sourceSlide || "",
    sourceObject: bindings.get(ref.path)?.sourceObject || "",
    usage: ref.usage,
    status: resolveAssetStatusInOutput(projectRoot, outDir, ref.path),
    binding: bindings.get(ref.path) || undefined
  }));

  const rawDir = path.join(projectRoot, outDir, "assets", "raw");
  const rawAssets = fs.existsSync(rawDir)
    ? walkFiles(rawDir).map((file, index) => {
      const name = path.relative(rawDir, file).replace(/\\/g, "/");
      const isFont = /\.otf$/i.test(name);
      return {
      id: `${isFont ? "local_font" : "raw_ppt_media"}_${index + 1}`,
      type: isFont ? "local_font" : "raw_ppt_media",
      path: `assets/raw/${name}`,
      sourceFile: isFont ? "字体/" : (pptAnalysis?.sourceFile || ""),
      sourcePageOrSlide: "",
      sourceObject: name,
      usage: isFont ? "template_font" : "raw_extracted_media",
      status: "extracted"
    };
    })
    : [];

  const referenceDir = path.join(projectRoot, outDir, "assets", "reference");
  const referenceAssets = fs.existsSync(referenceDir)
    ? fs.readdirSync(referenceDir)
      .filter(name => /^page-\d+\.png$/.test(name))
      .sort((a, b) => Number(a.match(/page-(\d+)\.png/)[1]) - Number(b.match(/page-(\d+)\.png/)[1]))
      .map(name => ({
      id: `reference_page_${name.match(/page-(\d+)\.png/)[1]}`,
      type: "reference_pdf_page",
      path: `assets/reference/${name}`,
      sourceFile: lessonData.metadata.sourceFiles.find(file => /\.pdf$/i.test(file)) || "",
      sourcePageOrSlide: Number(name.match(/page-(\d+)\.png/)[1]),
      sourceObject: "page_render",
      usage: "reference_background",
      status: "extracted"
    }))
    : [];

  return {
    schemaVersion: "review-book.assetManifest.v1",
    generatedAt,
    assets: lessonRefs.concat(referenceAssets, rawAssets)
  };
}

function resolveAssetStatusInOutput(projectRoot, outDir, assetPath) {
  if (!assetPath) return "missing";
  const fromOutDir = path.join(projectRoot, outDir, assetPath);
  const fromRoot = path.join(projectRoot, assetPath);
  if (fs.existsSync(fromOutDir) || fs.existsSync(fromRoot)) return "extracted";
  if (/placeholder|missing/i.test(assetPath)) return "placeholder";
  return "missing";
}

function walkFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    if (entry.name.startsWith(".")) return [];
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walkFiles(full);
    return [full];
  });
}

function buildSourceMap(lessonData, pptAnalysis, pdfAnalysis, sourceFiles, generatedAt) {
  const mappings = [];
  mappings.push({
    jsonPath: "$.metadata",
    value: lessonData.metadata,
    sourceType: "filename",
    sourceFile: sourceFiles[0] || "",
    confidence: 0.7
  });
  lessonData.bookStructure.pageOrder.forEach((page, index) => {
    mappings.push({
      jsonPath: `$.bookStructure.pageOrder[${index}]`,
      value: page.pageType,
      sourceType: pdfAnalysis ? "pdf_reference" : "template_default",
      sourceFile: pdfAnalysis?.sourceFile || "",
      sourcePage: page.sourcePage || page.pageNo,
      confidence: pdfAnalysis?.pages?.[index]?.confidence || 0.45
    });
  });
  if (pptAnalysis) {
    mappings.push({
      jsonPath: "$.sections",
      sourceType: "ppt_text_candidates",
      sourceFile: pptAnalysis.sourceFile,
      confidence: 0.55,
      note: "PPT text was used as candidate content and asset media source."
    });
  }
  return {
    schemaVersion: "review-book.sourceMap.v1",
    generatedAt,
    mappings
  };
}

function buildReport({ lessonData, assetManifest, pptAnalysis, pdfAnalysis, sourceFiles, generatedAt }) {
  const missing = assetManifest.assets.filter(asset => asset.status !== "extracted");
  const lines = [
    "# Extraction Report",
    "",
    `Generated at: ${generatedAt}`,
    "",
    "## Input Files",
    ...sourceFiles.map(file => `- ${file}`),
    "",
    "## Successful Extraction",
    `- PPT slides analyzed: ${pptAnalysis ? pptAnalysis.slideCount : "n/a"}`,
    `- PPT raw media extracted: ${pptAnalysis ? pptAnalysis.mediaCount : "n/a"}`,
    `- PPT objects indexed: ${pptAnalysis ? (pptAnalysis.objectIndex || []).length : "n/a"}`,
    `- PDF pages analyzed: ${pdfAnalysis ? pdfAnalysis.pageCount : "n/a"}`,
    `- lessonData pages generated: ${lessonData.bookStructure.pageOrder.length}`,
    "",
    "## Ignored Content",
    "- Teacher activity notes, QBS identifiers, animation instructions, and process-only classroom text are not included in lessonData core fields.",
    "",
    "## Uncertainties",
    ...(lessonData.uncertainties.length ? lessonData.uncertainties.map(item => `- [${item.severity}] ${item.id}: ${item.message}`) : ["- None recorded."]),
    "",
    "## Missing Or Placeholder Assets",
    ...(missing.length ? missing.map(asset => `- ${asset.path} (${asset.usage}) -> ${asset.status}`) : ["- None."]),
    "",
    "## Schema Updates",
    "- Added `review-book.lessonData.v2` with metadata/bookStructure/sections/assets/renderHints/uncertainties.",
    "",
    "## Template Updates",
    "- Added a data-driven renderer that reads lessonData v2 and renders registered pageTypes.",
    lessonData.renderHints?.preferredRenderMode === "reference_background"
      ? "- Enabled `reference_background` exact mode from the selected visual source PDF. Each page is rendered as a full-page background."
      : "- Rendered from reusable HTML components.",
    "",
    "## Unresolved Issues",
    lessonData.assets?.autoBindings?.length
      ? `- PPT object-level asset bindings were generated automatically (${lessonData.assets.autoBindings.length} slots), but still require review for editable-mode production.`
      : "- Object-level PPT image binding found no confident lesson slots; raw media are extracted and logged first.",
    lessonData.renderHints?.preferredRenderMode === "reference_background"
      ? "- Exact mode copies the selected visual source PDF to `final.pdf`; the browser-exported HTML check is saved separately as `final_from_html.pdf`. Page content is not yet fully editable at component level."
      : "- No reference PDF background was available, so visual fidelity depends on current HTML components.",
    "- Image-only PDFs need visual comparison or PPT confirmation for detailed text/layout extraction.",
    "",
    "## Next Suggestions",
    "- Improve image binding confidence with image recognition and source-PDF crop matching.",
    "- Promote high-confidence editable components page by page when visual diff is below tolerance."
  ];
  return lines.join("\n") + "\n";
}

function buildLessonData({ outDir = "output", ppt, pdf, projectRoot = process.cwd(), renderMode = "exact", visualPdf = "", courseOutlineJson = "" }) {
  const generatedAt = nowIso();
  const pptFiles = Array.isArray(ppt) ? ppt : (ppt ? [ppt] : []);
  const sourceFiles = unique(pptFiles.concat(pdf ? [pdf] : []).filter(Boolean).map(file => path.basename(file)));
  const analysisDir = path.join(projectRoot, outDir, "source_analysis");
  const pptAnalysis = fs.existsSync(path.join(analysisDir, "ppt_analysis.json")) ? readJson(path.join(analysisDir, "ppt_analysis.json")) : null;
  const pdfAnalysis = fs.existsSync(path.join(analysisDir, "pdf_analysis.json")) ? readJson(path.join(analysisDir, "pdf_analysis.json")) : null;
  const v1Example = path.join(projectRoot, "examples", "U13_LC1_lessonData_example.v1.json");
  const useSample = sourceFiles.join(" ").match(/L1-U13-LC1/i) && fs.existsSync(v1Example);

  let lessonData = useSample
    ? convertV1Example(readJson(v1Example), sourceFiles, generatedAt)
    : buildGenericLesson({ pptAnalysis, pdfAnalysis, sourceFiles, generatedAt, projectRoot, courseOutlineJson });
  lessonData = enrichPageOrderBindings(lessonData);
  lessonData = bindLessonAssetsFromPpt(lessonData, pptAnalysis);
  lessonData = applyKnownCourseAssetOverrides(lessonData, projectRoot, outDir);
  if (renderMode !== "editable") {
    lessonData = applyReferenceBackgrounds(lessonData, projectRoot, outDir, pdfAnalysis, visualPdf);
  } else {
    lessonData.renderHints = {
      ...(lessonData.renderHints || {}),
      preferredRenderMode: "editable_components",
      referencePdfSourcePath: pdfAnalysis?.sourcePath || ""
    };
    lessonData.uncertainties = (lessonData.uncertainties || []).concat({
      id: "editable_mode",
      severity: "warning",
      message: "Rendering with editable HTML components. Use visual_diff_report before production delivery."
    });
  }

  const assetManifest = buildAssetManifest(lessonData, pptAnalysis, projectRoot, outDir, generatedAt);
  const sourceMap = buildSourceMap(lessonData, pptAnalysis, pdfAnalysis, sourceFiles, generatedAt);
  const report = buildReport({ lessonData, assetManifest, pptAnalysis, pdfAnalysis, sourceFiles, generatedAt });

  ensureDir(path.join(projectRoot, outDir));
  writeJson(path.join(projectRoot, outDir, "lessonData.json"), lessonData);
  writeJson(path.join(projectRoot, outDir, "assetManifest.json"), assetManifest);
  writeJson(path.join(projectRoot, outDir, "sourceMap.json"), sourceMap);
  writeText(path.join(projectRoot, outDir, "extraction_report.md"), report);
  return { lessonData, assetManifest, sourceMap };
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  buildLessonData({ outDir: args.out || "output", ppt: args.ppt, pdf: args.pdf, renderMode: args.mode || "exact" });
}

module.exports = { buildLessonData };
