# PPT → lessonData.json 抽取规则模板 v1

适用场景：把 **原版互动课件 PPT** 转换成 **Review Book / Workbook HTML 模板可读取的 `lessonData.json`**。

本规则以当前样例为基准：

- 输入 PPT：`CAI-L1-U13-LC1-2.pptx`
- 对照 PDF：`CAI-L1-U13-LC1(1).pdf`
- 输出目标：供 `review_book_v4_pixel_locked_template.html` 或同类像素级 HTML 模板渲染

> 核心原则：PPT 是“教学过程素材库”，PDF 是“最终 Review Book 静态成稿参考”。不要把 PPT 每一页等同于 PDF 每一页。正确做法是从 PPT 中抽取知识点与素材，再按 PDF 的 Review Book 页面结构重组。

---

## 0. 总体工作流

```text
original.pptx
  ↓
PPT 文本 / 图片 / 对象 / 备注抽取
  ↓
识别课件内容模块：Vocabulary / Phonics / HFW / Sentences
  ↓
结合成稿 PDF 校准 Review Book 页面结构与顺序
  ↓
生成 lessonData.json
  ↓
生成 assetManifest.json
  ↓
生成 sourceMap.json
  ↓
固定 HTML 模板渲染
  ↓
导出 PDF
```

## 0.1 Object-level asset extraction upgrade

The automation must index PPT objects, not only unzip `ppt/media`.

For every slide, extract:

- text runs
- picture objects
- shape objects
- relationship id (`rId`)
- `rId -> ppt/media/*` target
- object name
- hidden status
- x/y/w/h coordinates converted from EMU to mm
- nearby text boxes for each picture
- inferred slide module

Asset binding should prefer:

1. picture objects on source slides where the target word appears
2. picture objects whose nearby text contains the target term
3. objects inside the expected module section
4. non-hidden, non-full-slide images
5. unique media files per binding pass unless the slot explicitly allows reuse

Low-confidence bindings must stay in `assetBinding` metadata and be called out in the report.

## 0.2 Editable Review Book visual SOP

Editable mode is allowed to improve the original static layout, but it must follow the Review Book visual standards:

- Use curated `图片素材/` assets when they make the page clearer, but every image must support the target teaching point.
- Cutouts should remove outside background only by default. Internal cleanup is allowlist-based so character eyes, clothes, skin, and hair are not damaged.
- Vocabulary pages should use one coherent scene carrier. For picnic lessons, all target food and object cards should sit on or visually belong to the picnic blanket.
- Sentence practice scenes must show the target object or food being discussed. A character-only scene is not enough.
- Pronouns must match the visible character: girl/she, boy/he.
- Copying pages must include the letter, an example image, a caption word, consistent handwriting lines, and a compact stroke-order diagram. Do not use English stroke prose such as "1 down | 2 top".
- Phonics and circle-practice images must be large enough to identify. Assets with oversized transparent canvases need template-level crop or scale compensation.

Every pipeline run should generate `visual_check/contact_sheet_all.jpg` and `standards_report.md`; these are required QA artifacts for editable Review Book output.

---

## 1. 三个输出文件的职责

### 1.1 `lessonData.json`

只放最终 Review Book 需要显示的课程内容和页面数据。

包括：

- unit / learningCycle / theme
- vocabulary words
- phonics letters and words
- copying items
- HFW words and example sentences
- sentence dialogue / cloze content
- 每一页 pageType 和对应数据

不放：

- PPT 里的中文制作备注
- QBS 编号
- 答题时间
- 老师活动说明
- PPT 动效说明
- 互动课件按钮逻辑

除非另建 `teachingMeta` 字段，不要把这些混进 Review Book 的核心数据。

---

### 1.2 `assetManifest.json`

只放素材登记。

包括：

- 素材 ID
- 素材类型
- 保存路径
- 来源 slide
- 来源 shape / group
- 是否为动画
- 是否需要取静帧
- 是否已人工确认

示例：

```json
{
  "assets": [
    {
      "id": "vocab_classroom_img",
      "type": "vocabulary_image",
      "path": "assets/vocabulary/classroom.png",
      "source": {
        "file": "CAI-L1-U13-LC1-2.pptx",
        "slide": 4,
        "shapeName": "UNKNOWN"
      },
      "isAnimated": false,
      "needsReview": true
    }
  ]
}
```

---

### 1.3 `sourceMap.json`

只放“这个 JSON 字段是从哪里来的”。

作用：方便排错、复核、回溯。

示例：

```json
{
  "mappings": [
    {
      "jsonPath": "$.content.phonics.items[0].word",
      "value": "ant",
      "sourceType": "ppt_text",
      "sourceFile": "CAI-L1-U13-LC1-2.pptx",
      "sourceSlide": 9,
      "confidence": 0.95
    },
    {
      "jsonPath": "$.reviewBook.pages[15].bubbles[0].text",
      "value": "What are you doing?",
      "sourceType": "pdf_reference",
      "sourceFile": "CAI-L1-U13-LC1(1).pdf",
      "sourcePage": 16,
      "confidence": 0.9
    }
  ]
}
```

---

## 2. 文件角色与优先级

### 2.1 PPT 的角色

PPT 负责提供：

- 课程知识点来源
- 单词 / 字母 / 高频词 / 句型
- 原始插图、人物、背景、动图
- 互动课件中的音频/动效线索
- 活动说明里的目标词和正确答案

### 2.2 PDF 的角色

PDF 负责提供：

- Review Book 最终页数
- 页面类型顺序
- 静态成稿布局
- 每页实际进入 Review Book 的内容
- 某些 PPT 未以可读文本暴露的气泡文本 / 填空文本

### 2.3 冲突优先级

当 PPT 和 PDF 不一致时，按以下规则处理：

1. **最终 Review Book 页面内容以 PDF 为准**
2. **图片和素材优先从 PPT 原始对象中抽取**
3. **Review Book 页面顺序以 PDF 为准**
4. **知识点候选池以 PPT 为准，但最终入选项以 PDF 校准**
5. **若 PPT 和 PDF 都不清晰，标记 `needsReview: true`，不要猜测**

---

## 3. 当前样例的结构判断

### 3.1 PPT 模块区间

当前 PPT 是一套互动课件，共 37 页。可按以下区间理解：

| PPT slide | 模块 | 抽取用途 |
|---:|---|---|
| 1 | Learning Content 总览 | 提取 unit 核心词、字母、HFW 候选 |
| 3-5 | Places at School / Vocabulary | 提取主题、场景词汇、词汇图片 |
| 6-16 | Phonics: a / b | 提取 a, b 字母音与目标词 ant, balloon |
| 17-27 | Phonics: c / d | 提取 c, d 字母音与目标词 cup, desk |
| 28-34 | HFW / Sentence Practice | 提取 am, read 及例句 |
| 35 | 综合复习 | 可作为交叉验证，不作为主要来源 |
| 36-37 | Goodbye / closing | Review Book 默认忽略 |

### 3.2 成稿 PDF 页面结构

当前 PDF 是 Review Book 成稿，共 18 页：

| PDF page | pageType | 内容 |
|---:|---|---|
| 1 | cover | 封面 |
| 2 | copyright | 版权页 |
| 3 | introduction | 说明页 |
| 4 | contents | 目录页 |
| 5 | vocabulary_display | Vocabulary 展示 |
| 6 | vocabulary_match | Vocabulary 匹配练习 |
| 7 | phonics_intro | Aa / Bb |
| 8 | phonics_intro | Cc / Dd |
| 9 | phonics_circle | a/b/c/d 圈选 |
| 10 | copying_page | Aa / ant |
| 11 | copying_page | Bb / balloon |
| 12 | copying_page | Cc / cup |
| 13 | copying_page | Dd / desk |
| 14 | hfw_page | am |
| 15 | hfw_page | read |
| 16 | sentence_dialogue | 完整句型对话 |
| 17 | sentence_cloze | 挖空句型练习 |
| 18 | back_cover | 封底 |

---

## 4. 总数据结构：`lessonData.json`

建议使用以下顶层结构：

```json
{
  "schemaVersion": "review-book.lessonData.v1",
  "meta": {},
  "content": {},
  "reviewBook": {},
  "assetSlots": {},
  "validation": {}
}
```

---

## 5. `meta` 抽取规则

### 5.1 字段

```json
{
  "meta": {
    "course": "CAI",
    "level": "L1",
    "unit": 13,
    "learningCycle": 1,
    "theme": "Places at School",
    "bookTitle": "My Review Book",
    "subtitle": "UNIT 13 LEARNING CYCLE 1",
    "majorCourseLabel": "Major Course",
    "website": "www.vipkid.com.cn",
    "language": "en-US"
  }
}
```

### 5.2 抽取来源

优先级：

1. 文件名：`CAI-L1-U13-LC1-2.pptx`
2. PDF 封面 / 目录 / 封底
3. PPT slide 3 的主题标题
4. 人工配置

### 5.3 当前样例应抽取

```json
{
  "course": "CAI",
  "level": "L1",
  "unit": 13,
  "learningCycle": 1,
  "theme": "Places at School"
}
```

---

## 6. Vocabulary 抽取规则

### 6.1 目标字段

```json
{
  "content": {
    "vocabulary": {
      "moduleName": "Vocabulary",
      "instructionDisplay": "Look, Listen, and Say",
      "words": [
        {
          "id": "classroom",
          "word": "classroom",
          "image": "assets/vocabulary/classroom.png",
          "sourceSlides": [3, 4],
          "reviewBookPages": [5, 6]
        }
      ]
    }
  }
}
```

### 6.2 当前样例入选词

最终 Review Book 入选：

```json
["classroom", "library", "hallway", "playground"]
```

### 6.3 抽取规则

从 PPT 中识别 Vocabulary 候选词：

- slide 3 歌词中出现：`classroom`, `playground`, `hallway`, `library`
- slide 4 语音测评备注中出现：`library`, `hallway`, `classroom`
- slide 5 选择题音频与正确答案中出现：`playground`

然后用 PDF 校准最终 Review Book 顺序：

- PDF page 5 展示页顺序：`classroom`, `library`, `hallway`, `playground`
- PDF page 6 匹配页需要图片和词条都进入练习

### 6.4 排除规则

不要抽取：

- 歌词完整文本
- `Where is he?` 等歌曲句子
- PPT 的 `Goal` / `Activity`
- 中文课件备注
- 答题时间 / QBS 编号

这些可以进入 `teachingMeta`，但不能进入 Review Book 核心 vocabulary。

---

## 7. Vocabulary 页面数据规则

### 7.1 `vocabulary_display` 页面

```json
{
  "pageType": "vocabulary_display",
  "module": "Vocabulary",
  "instruction": {
    "text": "Look, Listen, and Say",
    "actions": ["look", "listen", "say"]
  },
  "cards": [
    { "wordId": "classroom", "positionKey": "topLeft" },
    { "wordId": "library", "positionKey": "topRight" },
    { "wordId": "hallway", "positionKey": "middleLeft" },
    { "wordId": "playground", "positionKey": "middleRight" }
  ],
  "sceneAsset": "assets/vocabulary/vocab_display_scene.png"
}
```

### 7.2 `vocabulary_match` 页面

```json
{
  "pageType": "vocabulary_match",
  "module": "Vocabulary",
  "instruction": {
    "text": "Listen and Match",
    "actions": ["listen", "match"]
  },
  "leftImages": [
    { "wordId": "playground", "image": "assets/vocabulary/playground.png" },
    { "wordId": "classroom", "image": "assets/vocabulary/classroom.png" },
    { "wordId": "hallway", "image": "assets/vocabulary/hallway.png" },
    { "wordId": "library", "image": "assets/vocabulary/library.png" }
  ],
  "rightLabels": ["classroom", "hallway", "playground", "library"],
  "answers": [
    { "imageWordId": "playground", "labelWordId": "playground" },
    { "imageWordId": "classroom", "labelWordId": "classroom" },
    { "imageWordId": "hallway", "labelWordId": "hallway" },
    { "imageWordId": "library", "labelWordId": "library" }
  ]
}
```

---

## 8. Phonics 抽取规则

### 8.1 目标字段

```json
{
  "content": {
    "phonics": {
      "moduleName": "Phonics",
      "items": [
        {
          "id": "a_ant",
          "letterUpper": "A",
          "letterLower": "a",
          "sound": "/æ/",
          "word": "ant",
          "highlightLetter": "a",
          "image": "assets/phonics/ant.png",
          "sourceSlides": [1, 9],
          "reviewBookPages": [7, 9, 10]
        }
      ]
    }
  }
}
```

### 8.2 当前样例入选 phonics item

```json
[
  { "letterUpper": "A", "letterLower": "a", "word": "ant" },
  { "letterUpper": "B", "letterLower": "b", "word": "balloon" },
  { "letterUpper": "C", "letterLower": "c", "word": "cup" },
  { "letterUpper": "D", "letterLower": "d", "word": "desk" }
]
```

### 8.3 选择目标词的规则

PPT 里每个字母可能有多个教学候选词，例如：

- a: apple / alligator / ant
- b: boy / bee / balloon
- c: cat / cow / cup
- d: dog / door / desk

但 Review Book 最终只选：

- a → ant
- b → balloon
- c → cup
- d → desk

选择规则：

1. 优先选择 PPT `Listen and Say` 页面里“introduced to the letter sound word”的目标词
2. 同时必须出现在 PDF 的 Phonics / Copying 页面中
3. 若一个字母有多个词，排除只用于歌曲或课堂扩展的词
4. 若 PDF 与 PPT 冲突，以 PDF 为准，并在 `sourceMap` 记录冲突

### 8.4 来源 slide

| Letter | Target word | PPT source slide | PDF page |
|---|---|---:|---:|
| A/a | ant | 9 | 7, 9, 10 |
| B/b | balloon | 13 | 7, 9, 11 |
| C/c | cup | 20 | 8, 9, 12 |
| D/d | desk | 24 | 8, 9, 13 |

---

## 9. Phonics 页面数据规则

### 9.1 `phonics_intro` 页面

每页两个 item。

```json
{
  "pageType": "phonics_intro",
  "module": "Phonics",
  "instruction": {
    "text": "Look, Listen, and Say",
    "actions": ["look", "listen", "say"]
  },
  "items": ["a_ant", "b_balloon"]
}
```

第二页：

```json
{
  "pageType": "phonics_intro",
  "module": "Phonics",
  "instruction": {
    "text": "Look, Listen, and Say",
    "actions": ["look", "listen", "say"]
  },
  "items": ["c_cup", "d_desk"]
}
```

### 9.2 `phonics_circle` 页面

```json
{
  "pageType": "phonics_circle",
  "module": "Phonics",
  "instruction": {
    "text": "Look, Circle, and Say",
    "actions": ["look", "circle", "say"]
  },
  "rows": [
    {
      "imageItems": ["a_ant", "b_balloon"],
      "choices": ["a", "c", "d", "b"],
      "answers": ["a", "b"]
    },
    {
      "imageItems": ["c_cup", "d_desk"],
      "choices": ["c", "b", "a", "d"],
      "answers": ["c", "d"]
    }
  ]
}
```

---

## 10. Copying 抽取规则

### 10.1 Copying 数据来自 Phonics

Copying 页不要重新从 PPT 猜。直接复用 `content.phonics.items`。

对应关系：

```json
{
  "content": {
    "copying": {
      "moduleName": "Copying",
      "instructionDisplay": "Look, Copy, and Say",
      "items": ["a_ant", "b_balloon", "c_cup", "d_desk"]
    }
  }
}
```

### 10.2 每页 Copying 数据

```json
{
  "pageType": "copying_page",
  "module": "Copying",
  "instruction": {
    "text": "Look, Copy, and Say",
    "actions": ["look", "copy", "say"]
  },
  "phonicsItemId": "a_ant",
  "letterColor": "#ec008c",
  "modelCard": {
    "showLetterPair": true,
    "showImage": true,
    "showWord": true
  },
  "handwriting": {
    "upperModelAsset": "assets/handwriting/A_model.png",
    "lowerModelAsset": "assets/handwriting/a_model.png",
    "gridType": "four-line-three-space",
    "renderGridByTemplate": true
  }
}
```

### 10.3 四线三格规则

四线三格不要从 PPT 截图。

正确分工：

```text
四线三格线条 = HTML 模板绘制
笔顺字母图 = assets/handwriting/
字母内容 = lessonData.json
```

如果 PPT 或 PDF 中存在笔顺编号字母，应抽为独立透明 PNG/SVG：

```text
assets/handwriting/A_model.png
assets/handwriting/a_model.png
assets/handwriting/B_model.png
assets/handwriting/b_model.png
...
```

---

## 11. HFW 抽取规则

### 11.1 目标字段

```json
{
  "content": {
    "hfw": {
      "moduleName": "HFW",
      "words": [
        {
          "id": "am",
          "word": "am",
          "examples": [
            {
              "text": "I am Mike.",
              "highlight": "am",
              "image": "assets/hfw/am_mike.png"
            },
            {
              "text": "I am Meg.",
              "highlight": "am",
              "image": "assets/hfw/am_meg.png"
            }
          ]
        }
      ]
    }
  }
}
```

### 11.2 当前样例入选 HFW

```json
[
  {
    "word": "am",
    "examples": ["I am Mike.", "I am Meg."]
  },
  {
    "word": "read",
    "examples": ["I read.", "I read.", "We like to read."]
  }
]
```

### 11.3 来源规则

- PPT slide 28 提供 HFW 候选：`am`, `read`
- PPT slide 30 提供：`I am Mike.`
- PPT slide 32 提供：`I am Meg.`
- PPT slide 34 提供：`We like to read.`
- PDF page 14-15 校准最终 Review Book 例句

### 11.4 特别注意

PPT 中的 `I am reading.` 是句型练习内容，不应该自动归入 `read` 的 HFW 示例，除非成稿 PDF 使用了它。

HFW 页中目标词需要在句子内高亮：

```json
{
  "text": "I am Mike.",
  "tokens": [
    { "text": "I ", "highlight": false },
    { "text": "am", "highlight": true },
    { "text": " Mike.", "highlight": false }
  ]
}
```

---

## 12. Sentences 抽取规则

### 12.1 目标字段

```json
{
  "content": {
    "sentences": {
      "moduleName": "Sentences",
      "dialoguePages": [],
      "clozePages": []
    }
  }
}
```

### 12.2 当前样例完整句型页

PDF page 16：

```json
{
  "pageType": "sentence_dialogue",
  "module": "Sentences",
  "instruction": {
    "text": "Look, Listen, and Act Out",
    "actions": ["look", "listen", "actOut"]
  },
  "scenes": [
    {
      "sceneAsset": "assets/sentences/scene_reading_1.png",
      "bubbles": [
        { "text": "What are you doing?", "role": "question" },
        { "text": "I’m reading.", "role": "answer" }
      ]
    },
    {
      "sceneAsset": "assets/sentences/scene_reading_2.png",
      "bubbles": [
        { "text": "What is Mike doing?", "role": "question" },
        { "text": "He’s sleeping.", "role": "answer" }
      ]
    }
  ]
}
```

### 12.3 当前样例挖空页

PDF page 17：

```json
{
  "pageType": "sentence_cloze",
  "module": "Sentences",
  "instruction": {
    "text": "Look and Say",
    "actions": ["look", "say"]
  },
  "scenes": [
    {
      "sceneAsset": "assets/sentences/scene_reading_cloze_1.png",
      "bubbles": [
        {
          "template": "What _____ _____ _____?",
          "answer": "What are you doing?"
        },
        {
          "template": "I’m _______ .",
          "answer": "I’m reading."
        }
      ]
    },
    {
      "sceneAsset": "assets/sentences/scene_reading_cloze_2.png",
      "bubbles": [
        {
          "template": "_____ _____ Anna _____?",
          "answer": "What is Anna doing?"
        },
        {
          "template": "_______ _______.",
          "answer": "She’s reading."
        }
      ]
    }
  ]
}
```

### 12.4 来源规则

Sentences 是最容易出现 PPT 文本抽不全的模块，因为有些内容可能在图片里或气泡里。

优先级：

1. 如果 PPT 气泡文字是独立 text shape，从 PPT 抽取
2. 如果 PPT 里只抽到句型练习句，如 `I am reading.`，但 Review Book PDF 出现完整对话，则以 PDF page 16-17 为目标输出
3. 如果 PDF 中气泡为图片文字，必须使用人工/视觉识别校准，并标记 `sourceType: pdf_reference`
4. 对于 cloze 页，必须同时保留 `template` 和 `answer`

---

## 13. Review Book pages 生成规则

最终 `reviewBook.pages` 应该显式列出每一页：

```json
{
  "reviewBook": {
    "pageSize": {
      "width": "210mm",
      "height": "285mm"
    },
    "pages": [
      { "pageNo": 1, "pageType": "cover" },
      { "pageNo": 2, "pageType": "copyright" },
      { "pageNo": 3, "pageType": "introduction" },
      { "pageNo": 4, "pageType": "contents" },
      { "pageNo": 5, "pageType": "vocabulary_display" },
      { "pageNo": 6, "pageType": "vocabulary_match" },
      { "pageNo": 7, "pageType": "phonics_intro", "items": ["a_ant", "b_balloon"] },
      { "pageNo": 8, "pageType": "phonics_intro", "items": ["c_cup", "d_desk"] },
      { "pageNo": 9, "pageType": "phonics_circle" },
      { "pageNo": 10, "pageType": "copying_page", "item": "a_ant" },
      { "pageNo": 11, "pageType": "copying_page", "item": "b_balloon" },
      { "pageNo": 12, "pageType": "copying_page", "item": "c_cup" },
      { "pageNo": 13, "pageType": "copying_page", "item": "d_desk" },
      { "pageNo": 14, "pageType": "hfw_page", "word": "am" },
      { "pageNo": 15, "pageType": "hfw_page", "word": "read" },
      { "pageNo": 16, "pageType": "sentence_dialogue" },
      { "pageNo": 17, "pageType": "sentence_cloze" },
      { "pageNo": 18, "pageType": "back_cover" }
    ]
  }
}
```

---

## 14. 素材抽取命名规范

### 14.1 文件夹结构

```text
assets/
├── cover/
├── shared/
│   ├── characters/
│   ├── icons/
│   └── backgrounds/
├── vocabulary/
├── phonics/
├── hfw/
├── sentences/
└── handwriting/
```

### 14.2 命名规则

```text
vocabulary/classroom.png
vocabulary/library.png
vocabulary/hallway.png
vocabulary/playground.png

phonics/ant.png
phonics/balloon.png
phonics/cup.png
phonics/desk.png

handwriting/A_model.png
handwriting/a_model.png
handwriting/B_model.png
handwriting/b_model.png

hfw/am_mike.png
hfw/am_meg.png
hfw/read_mike.png
hfw/read_meg.png

sentences/scene_reading_1.png
sentences/scene_reading_2.png
sentences/scene_reading_cloze_1.png
sentences/scene_reading_cloze_2.png
```

### 14.3 动图处理规则

PPT 里提到“小手”和部分角色是动图。Review Book PDF 是静态物料，因此默认：

- 小手动图不进入 Review Book
- 角色 GIF 如需进入 Review Book，取最清晰静帧
- 在 `assetManifest.json` 标记：

```json
{
  "isAnimated": true,
  "usedAsStaticFrame": true,
  "selectedFrame": "best_visible_frame"
}
```

---

## 15. PPT 对象命名规范：未来强烈建议

为了让 Codex 自动抽取更稳，未来制作 PPT 时请在选择窗格中给关键对象命名。

### 15.1 Vocabulary

```text
vocab.classroom.label
vocab.classroom.image
vocab.library.label
vocab.library.image
vocab.hallway.label
vocab.hallway.image
vocab.playground.label
vocab.playground.image
```

### 15.2 Phonics

```text
phonics.a.letter
phonics.a.targetWord.ant.label
phonics.a.targetWord.ant.image
phonics.b.targetWord.balloon.label
phonics.b.targetWord.balloon.image
phonics.c.targetWord.cup.label
phonics.c.targetWord.cup.image
phonics.d.targetWord.desk.label
phonics.d.targetWord.desk.image
```

### 15.3 HFW

```text
hfw.am.word
hfw.am.example.1.text
hfw.am.example.1.image
hfw.am.example.2.text
hfw.am.example.2.image

hfw.read.word
hfw.read.example.1.text
hfw.read.example.1.image
hfw.read.example.2.text
hfw.read.example.2.image
```

### 15.4 Sentences

```text
sentence.dialogue.1.scene
sentence.dialogue.1.bubble.question
sentence.dialogue.1.bubble.answer
sentence.dialogue.2.scene
sentence.dialogue.2.bubble.question
sentence.dialogue.2.bubble.answer

sentence.cloze.1.scene
sentence.cloze.1.bubble.question.template
sentence.cloze.1.bubble.question.answer
sentence.cloze.1.bubble.answer.template
sentence.cloze.1.bubble.answer.answer
```

---

## 16. 抽取算法建议

### 16.1 第一轮：粗抽取

从 PPT 中提取：

- 所有 text shape 文本
- 所有图片对象
- 所有 group 内图片与文本
- slide 编号
- shape 坐标
- shape 名称
- notes / speaker notes

输出 `pptRaw.json`。

### 16.2 第二轮：模块识别

根据关键词识别模块：

```text
Vocabulary: Places at School / classroom / hallway / library / playground
Phonics: letter sound / a / b / c / d / ant / balloon / cup / desk
HFW: am / read / high frequency word
Sentences: I am Mike / I am reading / We like to read / What are you doing
```

### 16.3 第三轮：目标项选择

从候选池中选最终 Review Book 项：

- vocabulary 取 PDF 展示页与匹配页出现的词
- phonics 取 PDF Phonics/Copying 出现的目标词
- HFW 取 PDF HFW 页出现的词和例句
- sentences 取 PDF Sentences 页出现的完整句与挖空句

### 16.4 第四轮：素材配对

按以下方式匹配图片：

1. 若对象命名中含目标词，直接匹配
2. 若图片附近文本是目标词，按最近邻匹配
3. 若 PDF 页面有目标位置但 PPT 无对象名，人工确认
4. 若无法确定，输出占位路径并标记 `needsReview: true`

### 16.5 第五轮：生成并校验

生成：

- `lessonData.json`
- `assetManifest.json`
- `sourceMap.json`
- `extractionReport.md`

---

## 17. 校验规则

### 17.1 必须通过

```text
[ ] meta.unit 存在
[ ] meta.learningCycle 存在
[ ] meta.theme 存在
[ ] vocabulary.words 数量 ≥ 4
[ ] phonics.items 数量 = 4
[ ] 每个 phonics item 都有 uppercase / lowercase / word / image
[ ] copying.items 与 phonics.items 一一对应
[ ] hfw.words 数量 ≥ 2
[ ] 每个 HFW 至少有 1 个 example
[ ] sentence_dialogue 至少有 2 组问答
[ ] sentence_cloze 同时保存 template 和 answer
[ ] reviewBook.pages 页码连续
[ ] 每个 image path 在 assetManifest 中存在
[ ] 所有 needsReview 字段已人工处理或明确保留
```

### 17.2 当前样例的预期校验结果

```text
Unit: 13
LC: 1
Theme: Places at School
Vocabulary: classroom, library, hallway, playground
Phonics: Aa-ant, Bb-balloon, Cc-cup, Dd-desk
Copying: 4 pages
HFW: am, read
Sentences: dialogue + cloze
Review Book pages: 18
```

---

## 18. Codex 可直接使用的提示词模板

```text
你是一个课件内容抽取与教材生成工程师。

任务：
把 input/original.pptx 和 reference/final.pdf 转换成 output/lessonData.json、output/assetManifest.json、output/sourceMap.json。

重要原则：
1. PPT 是课程过程素材库，不是最终 Review Book 页序。
2. PDF 是最终 Review Book 静态成稿参考，页面结构和最终入选内容以 PDF 为准。
3. lessonData.json 只放 Review Book 需要显示的内容，不要混入 PPT 里的中文制作备注、QBS、答题时间、Goal、Activity。
4. 图片素材从 PPT 原始对象中抽取，保存到 assets/ 对应文件夹。
5. 若 PPT 和 PDF 不一致，以 PDF 的 Review Book 内容为准，并在 sourceMap.json 记录冲突。
6. 若某个字段无法确定，不要猜，设置 needsReview: true，并写入 extractionReport.md。

请按以下步骤执行：
A. 解析 PPT，提取每页文本、图片、对象名称、坐标、备注。
B. 解析 PDF，确认 Review Book 页数、页面类型、每页文本。
C. 根据规则识别 meta、vocabulary、phonics、copying、hfw、sentences。
D. 生成 lessonData.json。
E. 抽取并保存素材，生成 assetManifest.json。
F. 为每一个核心字段生成 sourceMap.json。
G. 执行校验清单，输出 extractionReport.md。

当前目标 JSON schema 见 schemas/lessonData.schema.json。
```

---

## 19. 最容易出错的地方

### 19.1 把 PPT 歌曲词误当成 Review Book 句型

错误：把 `Where is he? Look and see!` 放进 sentences。

正确：这些属于课堂歌曲，不进入 Review Book Sentences。

### 19.2 把扩展 phonics 词误当成目标词

错误：把 apple/alligator/boy/bee/cat/cow/dog/door 全放入 Review Book。

正确：本册 Review Book 只使用 ant/balloon/cup/desk。

### 19.3 把中文制作备注放进 lessonData

错误：抽取 `课件模板：normal + 动效`、`答题时间：5s`。

正确：这些进入 `sourceMap` 或 `teachingMeta`，不进入 Review Book 内容层。

### 19.4 Sentences 页只从 PPT 抽，导致漏掉 PDF 气泡

正确做法：Sentences 必须用 PDF page 16-17 校准。

### 19.5 四线三格从图片里截

正确做法：HTML 模板画四线三格，笔顺字母作为单独素材。

---

## 20. 这套规则的一句话总结

```text
PPT 负责提供知识点和素材，PDF 负责校准 Review Book 静态成稿，lessonData.json 只保存模板渲染所需的结构化内容。
```
