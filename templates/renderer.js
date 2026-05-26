(function () {
  const data = window.__LESSON_DATA__;
  const book = document.getElementById("book");
  const iconMap = { look: "L", listen: "E", say: "S", circle: "O", copy: "C", match: "M", actOut: "A", read: "R", paste: "P", cut: "X" };

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[ch]));
  }

  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function el(html) {
    const template = document.createElement("template");
    template.innerHTML = html.trim();
    return template.content.firstElementChild;
  }

  function moduleColor(module) {
    return {
      vocabulary: "var(--vocabulary)",
      phonics: "var(--phonics)",
      copying: "var(--copying)",
      hfw: "var(--hfw)",
      sentences: "var(--sentences)"
    }[module] || "var(--vocabulary)";
  }

  function moduleTitle(module, pageType) {
    const value = module || pageType || "";
    if (value === "hfw") return "HFW";
    if (value === "copying") return "Copying";
    if (value === "vocabulary") return "vocabulary";
    if (value === "phonics") return "phonics";
    if (value === "sentences") return "sentences";
    return value;
  }

  function normalizeQuestionMarks(value) {
    return String(value ?? "")
      .replace(/[？﹖❓]/g, "?")
      .replace(/\s+\?/g, "?");
  }

  function asset(path, label) {
    const safePath = path ? String(path).replace(/'/g, "%27") : "";
    return `<div class="asset-slot ${safePath ? "has-asset" : ""}" style="${safePath ? `background-image:url('${safePath}')` : ""}">${esc(label || "asset missing")}</div>`;
  }

  function assetImg(path, label, className = "") {
    const safePath = path ? String(path).replace(/"/g, "&quot;") : "";
    if (!safePath) return `<div class="asset-slot">${esc(label || "asset missing")}</div>`;
    return `<img class="asset-img ${esc(className)}" src="${safePath}" alt="${esc(label || "")}">`;
  }

  function design(id, label, className = "") {
    return `<img class="design-img ${esc(className)}" src="assets/design/design_${String(id).padStart(2, "0")}.png" alt="${esc(label || "")}">`;
  }

  function chrome(page, module, content) {
    const instruction = page.instruction || {};
    const actions = (instruction.actions || []).map(action => `<span class="icon" title="${esc(action)}">${esc(iconMap[action] || action.slice(0, 1).toUpperCase())}</span>`).join("");
    const title = moduleTitle(module, page.pageType);
    return el(`<section class="page activity-page module-${esc(module || page.pageType)}" style="--module-color:${moduleColor(module)}">
      <div class="page-texture"></div>
      <div class="stripe top"></div>
      <div class="stripe bottom"></div>
      <div class="task-rail"><span>Review</span><b>${esc(title)}</b></div>
      <div class="section-header"><div class="unit-pill">Unit ${esc(data.metadata.unit)} LC ${esc(data.metadata.learningCycle)}</div><div class="module-pill">${esc(title)}</div></div>
      <div class="instruction"><span>&raquo;</span><span>${esc(instruction.text || "")}</span><span class="icons">${actions}</span></div>
      <div class="content">${content}</div>
      <div class="page-number">${esc(page.pageNo)}</div>
    </section>`);
  }

  function findById(items, id) {
    return (items || []).find(item => item.id === id);
  }

  function cover() {
    const meta = data.metadata;
    return el(`<section class="page cover story-cover">
      <div class="cover-sun"></div>
      <div class="cover-hill one"></div>
      <div class="cover-hill two"></div>
      <div class="cover-top">
        <div class="cover-brand">VIPKID<br><span>Review Book</span></div>
      </div>
      <div class="cover-title-block">
        <div class="cover-title">${esc(meta.bookTitle || "My Review Book")}</div>
        <div class="cover-subtitle">${esc(meta.subtitle || `UNIT ${meta.unit} LEARNING CYCLE ${meta.learningCycle}`)}</div>
        <div class="cover-tagline">Look, listen, say, circle, copy, and act out.</div>
      </div>
      ${design(10, "students", "cover-kids")}
      <div class="name-box">Name: ____________________</div>
    </section>`);
  }

  function copyrightPage(page) {
    return el(`<section class="page standard-page copyright-page">
      <div class="page-texture"></div>
      <div class="stripe top"></div>
      ${design(33, "reading friends", "copyright-friends")}
      <div class="standard-panel copyright-panel">
        <div class="copyright-badge">For Review</div>
        <h1>Copyright</h1>
        <p>${esc(data.sections.cover.copyrightText || "This book is for student review use only.")}</p>
        <div class="copyright-rules">
          <span>Read</span><span>Practice</span><span>Share in class</span>
        </div>
      </div>
      <div class="page-number">${esc(page.pageNo)}</div>
      <div class="stripe bottom"></div>
    </section>`);
  }

  function contents(page) {
    const rows = (data.sections.contents.items || []).map((row, index) => `<div class="toc-row">
      <em>${index + 1}</em><b>${esc(row.part)}</b><span>${esc(row.label)}</span><span>${esc(row.page)}</span>
    </div>`).join("");
    return el(`<section class="page contents-page">
      <div class="page-texture"></div>
      <div class="stripe top"></div>
      ${design(3, "student", "toc-mascot")}
      <div class="simple-card toc-panel"><h1>Contents</h1><div class="toc-subtitle">Review Route</div>${rows}</div>
      <div class="page-number">${esc(page.pageNo)}</div>
      <div class="stripe bottom"></div>
    </section>`);
  }

  function picnicWordVisual(word) {
    const label = String(word.word || word.id || "").toLowerCase();
    if (label === "water") {
      return `<div class="css-water-glass" aria-label="water"><span></span></div>`;
    }
    if (label === "bread") {
      return `<div class="css-bread" aria-label="bread"><span></span><span></span><span></span></div>`;
    }
    return assetImg(word.image, word.word);
  }

  function vocabularyDisplay(page) {
    const words = data.sections.vocabulary.words || [];
    const cards = words.map((word, index) => `<div class="picnic-word item-${index + 1}" data-word="${esc(word.word)}">
      <div class="picnic-pin">${picnicWordVisual(word)}</div>
      <div class="word-label">${esc(word.word)}</div>
    </div>`).join("");
    return chrome(page, "vocabulary", `<div class="picnic-scene">
      <div class="picnic-sun"></div>
      <div class="picnic-birds"><span></span><span></span><span></span></div>
      <div class="picnic-blanket"></div>
      ${design(4, "student", "scene-kid left")}
      ${design(1, "student", "scene-kid right")}
      ${cards}
    </div>`);
  }

  function vocabularyPractice(page) {
    const words = data.sections.vocabulary.words || [];
    const cards = words.map((word, index) => `<div class="match-tile">
      <span class="match-index">${index + 1}</span>
      ${assetImg(word.image, word.word)}
      <span class="match-line"></span>
      <b>${esc(word.word)}</b>
    </div>`).join("");
    const bank = words.map(word => `<span>${esc(word.word)}</span>`).join("");
    return chrome(page, "vocabulary", `<div class="mission-board">
      ${design(6, "student", "mission-helper")}
      <div class="mission-title">Picnic Words</div>
      <div class="match-grid">${cards}</div>
      <div class="word-bank"><b>Word Bank</b>${bank}</div>
    </div>`);
  }

  function phonicsIntro(page) {
    const all = data.sections.phonics.items || [];
    const ids = page.items || all.slice(0, 2).map(item => item.id);
    const cards = ids.map(id => {
      const item = findById(all, id) || {};
      const pair = `${item.letterUpper || ""}${item.letterLower || ""}`;
      return `<div class="letter-lab-card" data-letter="${esc(pair)}">
        <div class="letter-badge">${esc(item.letterUpper || "")}${esc(item.letterLower || "")}</div>
        <div class="letter-picture">${assetImg(item.image, item.word)}</div>
        <div class="phonics-word">${esc(item.word || id)}</div>
      </div>`;
    }).join("");
    return chrome(page, "phonics", `<div class="letter-lab">
      <div class="lab-path"></div>
      ${design(2, "student", "lab-kid")}
      ${cards}
    </div>`);
  }

  function phonicsCircle(page) {
    const all = data.sections.phonics.items || [];
    const cards = all.map(item => `<div class="sound-stop">
      <div class="sound-picture">${assetImg(item.image, item.word)}</div>
      <div class="choice-row"><span class="choice">${esc(item.letterLower)}</span><span class="choice">${esc(nextLetter(item.letterLower))}</span><span class="choice">${esc(prevLetter(item.letterLower))}</span></div>
    </div>`).join("");
    return chrome(page, "phonics", `<div class="sound-trail">${cards}</div>`);
  }

  function nextLetter(letter) {
    if (!letter) return "";
    return String.fromCharCode(letter.toLowerCase().charCodeAt(0) + 1);
  }

  function prevLetter(letter) {
    if (!letter) return "";
    return String.fromCharCode(Math.max(97, letter.toLowerCase().charCodeAt(0) - 1));
  }

  function copyingPage(page) {
    const item = findById(data.sections.phonics.items || [], page.item) || {};
    const content = `<div class="copy-workbook">
      <div class="copy-card">
        <div class="copy-letter-card">${esc(item.letterUpper || "")}<span>${esc(item.letterLower || "")}</span></div>
        <div class="copy-word-card">
          <div class="copy-image-frame">${assetImg(item.image, item.word)}</div>
          <div class="copy-caption">${wordWithInitial(item.word || page.item, item.letterLower)}</div>
        </div>
      </div>
      <div class="copy-lines">
        ${copyPracticeRow(item.letterUpper, "uppercase")}
        ${copyBlankPracticeRow("uppercase extra")}
        ${copyPracticeRow(item.letterLower, "lowercase")}
        ${copyBlankPracticeRow("lowercase extra")}
      </div>
    </div>`;
    return chrome(page, "copying", content);
  }

  function wordWithInitial(word, letter) {
    const value = String(word || "");
    if (!value) return "";
    const lower = String(letter || "").toLowerCase();
    const first = value.slice(0, 1);
    const rest = value.slice(1);
    if (first.toLowerCase() !== lower) return esc(value);
    return `<b>${esc(first)}</b>${esc(rest)}`;
  }

  function strokeGuide(letter) {
    const guides = {
      I: [
        ["line", 34, 18, 34, 90, 1, 20, 48],
        ["line", 28, 18, 76, 18, 2, 62, 10],
        ["line", 28, 90, 76, 90, 3, 62, 82]
      ],
      i: [
        ["line", 52, 42, 52, 92, 1, 38, 66],
        ["dot", 52, 22, 2, 66, 24]
      ],
      J: [
        ["path", "M70 18 V76 Q70 94 48 94", 1, 76, 54],
        ["line", 42, 18, 80, 18, 2, 66, 10]
      ],
      j: [
        ["path", "M62 42 V82 Q62 100 42 100", 1, 68, 68],
        ["dot", 62, 22, 2, 76, 24]
      ],
      K: [
        ["line", 35, 18, 35, 92, 1, 20, 50],
        ["line", 74, 22, 37, 55, 2, 62, 34],
        ["line", 37, 56, 78, 92, 3, 64, 80]
      ],
      k: [
        ["line", 38, 18, 38, 92, 1, 24, 50],
        ["line", 72, 42, 40, 62, 2, 62, 48],
        ["line", 42, 62, 76, 92, 3, 64, 80]
      ],
      L: [
        ["line", 34, 18, 34, 92, 1, 20, 50],
        ["line", 34, 92, 82, 92, 2, 60, 82]
      ],
      l: [
        ["line", 52, 18, 52, 92, 1, 38, 56]
      ]
    };
    const strokes = guides[letter] || guides.l;
    const shapes = strokes.map(stroke => {
      if (stroke[0] === "line") {
        return `<line x1="${stroke[1]}" y1="${stroke[2]}" x2="${stroke[3]}" y2="${stroke[4]}" marker-end="url(#arrow)"></line><text x="${stroke[6]}" y="${stroke[7]}">${stroke[5]}</text>`;
      }
      if (stroke[0] === "path") {
        return `<path d="${stroke[1]}" marker-end="url(#arrow)"></path><text x="${stroke[3]}" y="${stroke[4]}">${stroke[2]}</text>`;
      }
      return `<circle cx="${stroke[1]}" cy="${stroke[2]}" r="6"></circle><text x="${stroke[4]}" y="${stroke[5]}">${stroke[3]}</text>`;
    }).join("");
    return `<svg class="stroke-diagram" viewBox="0 0 120 120" aria-label="${esc(letter || "")} stroke order">
      <defs><marker id="arrow" markerWidth="5" markerHeight="5" refX="4.4" refY="2.5" orient="auto"><path d="M0,0 L5,2.5 L0,5 Z"></path></marker></defs>
      ${shapes}
    </svg>`;
  }

  function copyPracticeRow(letter, label) {
    return `<div class="copy-practice-row">
      <div class="copy-example">
        <span class="copy-example-letter">${esc(letter || "")}</span>
        ${strokeGuide(letter)}
      </div>
      <div class="copy-line-stack" aria-label="${esc(label)} practice lines">
        <span></span><span></span><span></span><span></span>
      </div>
    </div>`;
  }

  function copyBlankPracticeRow(label) {
    return `<div class="copy-practice-row copy-extra-row">
      <div class="copy-example blank"><span>Coping</span></div>
      <div class="copy-line-stack" aria-label="${esc(label)} practice lines">
        <span></span><span></span><span></span><span></span>
      </div>
    </div>`;
  }

  function hfwPage(page) {
    const item = (data.sections.hfw.words || []).find(word => word.id === page.word || word.word === page.word) || {};
    const examples = (item.examples || []).map(ex => `<div class="sight-example">
      <span>${highlightText(ex.text || item.word, ex.highlight || item.word)}</span>
    </div>`).join("");
    const miniWords = (data.sections.vocabulary.words || []).slice(0, 4).map(word => `<div class="sight-mini">
      ${assetImg(word.image, word.word)}
      <span>${esc(word.word)}</span>
    </div>`).join("");
    return chrome(page, "hfw", `<div class="sight-word-page">
      ${design(8, "student", "sight-helper")}
      <div class="sight-word">${esc(item.word || page.word)}</div>
      <div class="sight-examples">${examples}</div>
      <div class="sight-mini-bank">${miniWords}</div>
      <div class="handwriting-lines"></div>
      <div class="handwriting-lines short"></div>
    </div>`);
  }

  function highlightText(text, highlight) {
    const safeText = esc(text);
    const needle = esc(highlight || "");
    if (!needle) return safeText;
    return safeText.replace(new RegExp(`\\b(${needle.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\$&")})\\b`, "gi"), "<b>$1</b>");
  }

  function sentenceObjectRefs(scene) {
    const vocabulary = data.sections.vocabulary.words || [];
    const text = (scene.bubbles || [])
      .map(b => [b.text, b.template, b.answer].filter(Boolean).join(" "))
      .join(" ")
      .toLowerCase();
    const refs = vocabulary.filter(word => {
      const base = String(word.word || word.id || "").toLowerCase();
      if (!base) return false;
      const variants = new Set([base, `${base}s`]);
      if (/(s|x|z|ch|sh)$/.test(base)) variants.add(`${base}es`);
      if (/[^aeiou]y$/.test(base)) variants.add(`${base.slice(0, -1)}ies`);
      return new RegExp(`\\b(${[...variants].map(escapeRegExp).join("|")})\\b`, "i").test(text);
    });
    if (/\bbasket\b/i.test(text) && !refs.some(word => word.word === "basket")) {
      const basket = vocabulary.find(word => word.word === "basket");
      if (basket) refs.unshift(basket);
    }
    return refs.slice(0, 2);
  }

  function sentenceVisual(scene, index) {
    if (scene.sceneAsset || scene.asset) return asset(scene.sceneAsset || scene.asset, "sentence scene");
    const objects = sentenceObjectRefs(scene);
    const objectImgs = objects.map(item => `<div class="sentence-object" data-word="${esc(item.word)}">${assetImg(item.image, item.word)}</div>`).join("");
    return `<div class="sentence-visual with-objects">
      <div class="sentence-object-row">${objectImgs || `<div class="sentence-object empty"></div>`}</div>
      <img class="sentence-avatar" src="assets/design/design_${String(sentenceAvatarId(scene, index)).padStart(2, "0")}.png" alt="">
    </div>`;
  }

  function sentenceAvatarId(scene, index) {
    const text = (scene.bubbles || [])
      .map(b => [b.text, b.template, b.answer].filter(Boolean).join(" "))
      .join(" ")
      .toLowerCase();
    if (/\bhe\b/.test(text)) return 1;
    if (/\bshe\b/.test(text)) return 4;
    return [1, 7, 4, 8][index % 4];
  }

  function sentencePage(page, cloze) {
    const pages = cloze ? data.sections.sentences.clozePages : data.sections.sentences.dialoguePages;
    const source = (pages || [])[0] || {};
    const scenes = (source.scenes || []).map((scene, index) => {
      const bubbles = (scene.bubbles || []).map(b => `<span class="speech">${esc(normalizeQuestionMarks(b.text || b.template || b.html || ""))}</span>`).join("");
      return `<div class="scene-card sentence-task">${sentenceVisual(scene, index)}<div class="bubble-row">${bubbles}</div></div>`;
    }).join("");
    return chrome(page, "sentences", `<div class="sentence-stage">
      ${design(cloze ? 7 : 14, "students", cloze ? "sentence-helper solo" : "sentence-helper group")}
      <div class="sentence-stack">${scenes}</div>
    </div>`);
  }

  function backCover() {
    return el(`<section class="page back-cover story-back">
      ${design(18, "students", "back-kids")}
      <div class="cover-title">VIPKID<br>Major Course<small>U${esc(data.metadata.unit)} Learning Cycle ${esc(data.metadata.learningCycle)}</small></div>
    </section>`);
  }

  function unknown(page) {
    return chrome(page, page.module || "unknown", `<pre class="unknown">${esc(JSON.stringify(page, null, 2))}</pre>`);
  }

  function renderPage(page) {
    if (page.renderMode === "reference_background" && page.backgroundImage) {
      return el(`<section class="page reference-page"><img src="${esc(page.backgroundImage)}" alt="Reference page ${esc(page.pageNo)}"></section>`);
    }
    switch (page.pageType) {
      case "cover": return cover(page);
      case "copyright": return copyrightPage(page);
      case "contents": return contents(page);
      case "vocabulary_display": return vocabularyDisplay(page);
      case "vocabulary_practice":
      case "vocabulary_match": return vocabularyPractice(page);
      case "phonics_intro": return phonicsIntro(page);
      case "phonics_circle": return phonicsCircle(page);
      case "copying_page": return copyingPage(page);
      case "hfw_page": return hfwPage(page);
      case "sentence_dialogue": return sentencePage(page, false);
      case "sentence_cloze": return sentencePage(page, true);
      case "back_cover": return backCover(page);
      default: return unknown(page);
    }
  }

  function render() {
    book.innerHTML = "";
    (data.bookStructure.pageOrder || []).forEach(page => book.appendChild(renderPage(page)));
  }

  render();
})();
