const fs = require("fs");
const path = require("path");
const { decodeXml, ensureDir, nowIso, parseArgs, run, tryRun, unique, writeJson } = require("./workflow_common");

const EMU_PER_MM = 36000;

function listZipEntries(pptPath) {
  const listing = tryRun("unzip", ["-Z1", pptPath]);
  if (listing.ok) return listing.stdout.split(/\r?\n/).filter(Boolean);
  const fallback = run("unzip", ["-l", pptPath]);
  return fallback.split(/\r?\n/).map(line => line.trim().split(/\s+/).pop()).filter(Boolean);
}

function extractSlideText(pptPath, slideNo) {
  const internal = `ppt/slides/slide${slideNo}.xml`;
  const result = tryRun("unzip", ["-p", pptPath, internal]);
  if (!result.ok) return [];
  const matches = [...result.stdout.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map(match => decodeXml(match[1]).trim());
  return matches.filter(Boolean);
}

function readZipText(zipPath, internalPath) {
  const result = tryRun("unzip", ["-p", zipPath, internalPath]);
  return result.ok ? result.stdout : "";
}

function getAttr(xml, name) {
  const match = String(xml || "").match(new RegExp(`${name}="([^"]*)"`));
  return match ? decodeXml(match[1]) : "";
}

function getTextRuns(xml) {
  return [...String(xml || "").matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)]
    .map(match => decodeXml(match[1]).trim())
    .filter(Boolean);
}

function parseRels(pptPath, slideNo) {
  const relXml = readZipText(pptPath, `ppt/slides/_rels/slide${slideNo}.xml.rels`);
  const rels = {};
  [...relXml.matchAll(/<Relationship\b([^>]*)\/>/g)].forEach(match => {
    const attrs = match[1];
    const id = getAttr(attrs, "Id");
    const target = getAttr(attrs, "Target");
    if (!id || !target) return;
    const normalized = target.startsWith("../") ? `ppt/${target.slice(3)}` : `ppt/slides/${target}`;
    rels[id] = normalized;
  });
  return rels;
}

function parseXfrm(xml) {
  const off = String(xml || "").match(/<a:off\b[^>]*x="(-?\d+)"[^>]*y="(-?\d+)"/);
  const ext = String(xml || "").match(/<a:ext\b[^>]*cx="(-?\d+)"[^>]*cy="(-?\d+)"/);
  const x = off ? Number(off[1]) / EMU_PER_MM : 0;
  const y = off ? Number(off[2]) / EMU_PER_MM : 0;
  const w = ext ? Number(ext[1]) / EMU_PER_MM : 0;
  const h = ext ? Number(ext[2]) / EMU_PER_MM : 0;
  return { x: round2(x), y: round2(y), w: round2(w), h: round2(h) };
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

function parsePictures(slideXml, rels, rawAssetRelDir = "assets/raw") {
  return [...slideXml.matchAll(/<p:pic\b[\s\S]*?<\/p:pic>/g)].map((match, index) => {
    const xml = match[0];
    const cnv = xml.match(/<p:cNvPr\b([^>]*)\/?>/)?.[1] || "";
    const rid = xml.match(/<a:blip\b[^>]*r:embed="([^"]+)"/)?.[1] || "";
    const target = rels[rid] || "";
    return {
      kind: "picture",
      objectIndex: index + 1,
      objectId: getAttr(cnv, "id"),
      objectName: getAttr(cnv, "name"),
      hidden: getAttr(cnv, "hidden") === "1",
      relationshipId: rid,
      target,
      mediaFile: target ? path.basename(target) : "",
      mediaPath: target ? `${rawAssetRelDir}/${path.basename(target)}` : "",
      position: parseXfrm(xml),
      text: getTextRuns(xml)
    };
  });
}

function parseShapes(slideXml) {
  return [...slideXml.matchAll(/<p:sp\b[\s\S]*?<\/p:sp>/g)].map((match, index) => {
    const xml = match[0];
    const cnv = xml.match(/<p:cNvPr\b([^>]*)\/?>/)?.[1] || "";
    return {
      kind: "shape",
      objectIndex: index + 1,
      objectId: getAttr(cnv, "id"),
      objectName: getAttr(cnv, "name"),
      hidden: getAttr(cnv, "hidden") === "1",
      position: parseXfrm(xml),
      text: getTextRuns(xml)
    };
  });
}

function parseSlideObjects(pptPath, slideNo, rawAssetRelDir) {
  const slideXml = readZipText(pptPath, `ppt/slides/slide${slideNo}.xml`);
  const rels = parseRels(pptPath, slideNo);
  const pictures = parsePictures(slideXml, rels, rawAssetRelDir);
  const shapes = parseShapes(slideXml);
  const allObjects = pictures.concat(shapes).map(object => ({
    ...object,
    slideNo,
    area: round2((object.position?.w || 0) * (object.position?.h || 0))
  }));
  return {
    relationships: rels,
    objects: allObjects
  };
}

function slideModule(slide) {
  const text = slide.text.join(" ").toLowerCase();
  if (/vocabulary|places at school|people at school|classroom|library|hallway|playground|picnic|basket|sandwich|water|bread/.test(text)) return "vocabulary";
  if (/\bhfw\b|high.frequency|who|there|\bam\b|read|\bhave\b|\band\b/.test(text)) return "hfw";
  if (/act out|what are you doing|who is she|friend is|listen to my teacher|what.?s in your basket|do you like|does (he|she) like|what do you want to drink|i want/.test(text)) return "sentences";
  if (/phonics|letter sound|ant|balloon|cup|desk|elephant|flower|glass|hat|insect|igloo|ink|jump|jam|juice|kite|kiwi|key|lamp|leaf|lion/.test(text)) return "phonics";
  return "unknown";
}

function buildObjectIndex(slides) {
  return slides.flatMap(slide => (slide.objects || []).map(object => ({
    ...object,
    slideModule: slide.module,
    nearbyText: findNearbyText(object, slide.objects || [])
  })));
}

function findNearbyText(object, objects) {
  if (object.kind !== "picture") return [];
  const center = {
    x: object.position.x + object.position.w / 2,
    y: object.position.y + object.position.h / 2
  };
  return objects
    .filter(candidate => candidate.kind === "shape" && candidate.text?.length)
    .map(candidate => {
      const c = {
        x: candidate.position.x + candidate.position.w / 2,
        y: candidate.position.y + candidate.position.h / 2
      };
      const distance = Math.hypot(center.x - c.x, center.y - c.y);
      return { text: candidate.text.join(" "), distance: round2(distance), objectName: candidate.objectName };
    })
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 5);
}

function inferCandidateTerms(slides) {
  const text = slides.flatMap(slide => slide.text).join("\n").toLowerCase();
  const vocabularyGroups = [
    ["picnic", "basket", "sandwich", "water", "bread"],
    ["classroom", "library", "hallway", "playground"],
    ["teacher", "student", "girl", "boy", "friend"]
  ];
  const hfwGroups = [
    ["have", "and"],
    ["am", "read"],
    ["who", "there"]
  ];
  const phonicsGroups = [
    [["i", "insect"], ["j", "jam"], ["k", "key"], ["l", "lion"]],
    [["a", "ant"], ["b", "balloon"], ["c", "cup"], ["d", "desk"]],
    [["e", "elephant"], ["f", "flower"], ["g", "glass"], ["h", "hat"]]
  ];
  const phonicsPairs = [
    ["a", "ant"], ["b", "balloon"], ["c", "cup"], ["d", "desk"],
    ["e", "elephant"], ["f", "flower"], ["g", "glass"], ["h", "hat"],
    ["i", "insect"], ["j", "jam"], ["k", "key"], ["l", "lion"]
  ];
  const words = unique((text.match(/\b[a-z][a-z'-]{1,18}\b/g) || [])
    .filter(word => !["the", "and", "are", "you", "this", "that", "with", "look", "listen", "say", "copy", "circle", "paste", "what", "where"].includes(word)));
  const vocabulary = bestMatchingGroup(vocabularyGroups, text);
  const hfw = bestMatchingGroup(hfwGroups, text);
  const phonics = bestMatchingPhonicsGroup(phonicsGroups, text);
  const sentences = inferSentencePatterns(text);
  return {
    vocabulary: vocabulary.length ? vocabulary : vocabularyGroups.flat().filter(word => text.includes(word)),
    hfw: hfw.length ? hfw : hfwGroups.flat().filter(word => new RegExp(`\\b${word}\\b`, "i").test(text)),
    phonics: phonics.length ? phonics : phonicsPairs.filter(([, word]) => text.includes(word)).map(([letter, word]) => ({ letter, word })),
    sentences,
    wordCandidates: words.slice(0, 120)
  };
}

function bestMatchingGroup(groups, text) {
  const scored = groups
    .map(group => ({
      group,
      score: group.filter(word => new RegExp(`\\b${escapeRegExp(word)}s?\\b`, "i").test(text)).length
    }))
    .filter(item => item.score >= Math.min(2, item.group.length))
    .sort((a, b) => b.score - a.score || a.group.length - b.group.length);
  return scored[0]?.group || [];
}

function bestMatchingPhonicsGroup(groups, text) {
  const scored = groups
    .map(group => ({
      group,
      score: group.filter(([, word]) => new RegExp(`\\b${escapeRegExp(word)}s?\\b`, "i").test(text)).length
    }))
    .filter(item => item.score >= 2)
    .sort((a, b) => b.score - a.score || a.group.length - b.group.length);
  return (scored[0]?.group || []).map(([letter, word]) => ({ letter, word }));
}

function inferSentencePatterns(text) {
  const patterns = [];
  const add = (id, prompt, response, clozeTemplate = "", answer = "") => {
    if (!patterns.some(item => item.id === id)) patterns.push({ id, prompt, response, clozeTemplate, answer });
  };
  if (/what.?s in your basket/.test(text)) add("basket_have", "What's in your basket?", "I have a sandwich.", "I have _____.", "a sandwich");
  if (/do you like/.test(text)) add("do_you_like", "Do you like sandwiches?", "Yes, I do.", "Do you like _____?", "sandwiches");
  if (/does (he|she) like/.test(text)) add("does_like", "Does he like sandwiches?", "Yes, he does.", "Does he like _____?", "sandwiches");
  if (/what do you want to drink/.test(text)) add("want_drink", "What do you want to drink?", "I want water.", "I want _____.", "water");
  if (/what are you doing/.test(text)) add("doing", "What are you doing?", "I am reading.", "I am _____.", "reading");
  if (/who is she/.test(text)) add("who_is_she", "Who is she?", "She is my friend.", "She is my _____.", "friend");
  return patterns;
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function safeName(value) {
  return path.basename(value, path.extname(value)).replace(/[^A-Za-z0-9._-]+/g, "_");
}

function analyzePpt({ ppt, outDir, projectRoot = process.cwd(), assetSubdir = "", outputName = "ppt_analysis.json" }) {
  if (!ppt) throw new Error("Missing --ppt");
  const absolutePpt = path.resolve(projectRoot, ppt);
  const analysisDir = path.join(projectRoot, outDir, "source_analysis");
  const rawAssetRelDir = assetSubdir ? `assets/raw/${assetSubdir}` : "assets/raw";
  const rawAssetDir = path.join(projectRoot, outDir, rawAssetRelDir);
  ensureDir(analysisDir);
  ensureDir(rawAssetDir);

  const entries = listZipEntries(absolutePpt);
  const slideEntries = entries.filter(entry => /^ppt\/slides\/slide\d+\.xml$/.test(entry));
  const slideNumbers = slideEntries.map(entry => Number(entry.match(/slide(\d+)\.xml/)[1])).sort((a, b) => a - b);
  const slides = slideNumbers.map(slideNo => {
    const parsed = parseSlideObjects(absolutePpt, slideNo, rawAssetRelDir);
    const text = unique(extractSlideText(absolutePpt, slideNo));
    const slide = {
      slideNo,
      text,
      module: "",
      relationships: parsed.relationships,
      objects: parsed.objects
    };
    slide.module = slideModule(slide);
    return slide;
  });
  const mediaEntries = entries.filter(entry => entry.startsWith("ppt/media/"));

  if (mediaEntries.length) {
    tryRun("unzip", ["-qq", "-j", "-o", absolutePpt, "ppt/media/*", "-d", rawAssetDir]);
  }

  const analysis = {
    schemaVersion: "review-book.pptAnalysis.v1",
    generatedAt: nowIso(),
    sourceFile: path.basename(absolutePpt),
    sourcePath: absolutePpt,
    slideCount: slideNumbers.length,
    mediaCount: mediaEntries.length,
    rawAssetDir: path.relative(path.join(projectRoot, outDir), rawAssetDir).replace(/\\/g, "/"),
    slides,
    objectIndex: buildObjectIndex(slides),
    candidateTerms: inferCandidateTerms(slides)
  };

  const outFile = path.join(analysisDir, outputName);
  writeJson(outFile, analysis);
  return analysis;
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  analyzePpt({
    ppt: args.ppt,
    outDir: args.out || "output",
    assetSubdir: args["asset-subdir"] || "",
    outputName: args["output-name"] || "ppt_analysis.json"
  });
}

module.exports = { analyzePpt };
