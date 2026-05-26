# System Changelog

## 2026-05-20

### Changed

- Adjusted the vocabulary picnic scene so the grass starts higher and the blanket sits on the ground plane instead of reading as floating in the sky.
- Changed section headers so the left unit tab visually overlaps the module tab.
- Tightened the vocabulary practice word bank so lesson words stay on one row.
- Reduced handwriting stroke-order guide size, stroke width, number size, and arrow marker size.
- Changed copying-page blank practice placeholder text from `Write` to `Coping`.
- Normalized HFW module labels to uppercase `HFW`.
- Normalized sentence question marks to standard `?` rendering.

## 2026-05-19

### Changed

- Added `teacher_editable.html` as a second HTML output for teaching-research review.
- Added browser-side edit tooling: click-to-edit text, PPT-like move/resize mode, local image replacement through a file picker, save a still-editable HTML copy, export a clean delivery HTML, preview/edit toggle, print/export PDF, and local reset.
- Expanded teacher edit mode from curated editable elements to almost all page elements, including CSS backgrounds, blankets, decorative shapes, and scene containers.
- Added selected-element deletion, local image insertion, multi-select editing, live color changes, top/bottom layer controls, hide/show controls, image crop/framing controls, text-size scaling during resize, and background-image replacement for non-image elements.
- Added edit history with toolbar undo/redo and `Command/Ctrl + Z` shortcuts, including one-step rollback for live color previews.
- Kept `final.html` as the stable production render so editable tooling does not affect automated PDF export.
- Added `teacher_editable.html` to standards reporting and generated artifact checks.

### SOP Decisions Captured

- Teachers can make light content corrections in `teacher_editable.html`.
- Teachers can drag or resize individual or multiple page elements, delete items, insert local images, replace images or element backgrounds from local files, crop image framing, adjust colors and layers, and hide elements without typing asset paths.
- Teachers can use undo/redo to recover from experiments such as color previews, deletes, moves, and resizing.
- Structural layout, shared styles, extraction logic, and batch image processing should still be fixed in the pipeline.

## 2026-05-17

### Why

The editable Review Book output had become more complete, but several pages still felt visually thin, and some lesson images looked pasted on rather than integrated into the workbook scene.

### Changed

- Reworked vocabulary display image treatment so picnic words sit more naturally on the blanket instead of using large white circular stickers.
- Added template-level handling for white/light-background raw word images, especially the `water` JPEG, using crop, clip, and blend styling so the full source rectangle is not visible.
- Replaced problematic vocabulary-display `water` and `bread` renderings with template-native CSS illustrations to avoid distorted crops and white source-image blocks.
- Added a cover review-path strip based on the richer reference-page layout pattern: compact teaching-related chips instead of empty space.
- Refined the cover again using the product-manual cover structure: top brand/meta area, strong title block, subtitle/tagline, compact review-route card, and lower hero illustration.
- Removed non-teaching white sky light spots from vocabulary scene backgrounds.
- Reduced sentence object badges and moved them away from avatars so target objects no longer cover student faces.
- Enriched the copyright page with a review badge, teaching-related action chips, and a new two-student illustration from the expanded `图片素材/` set.
- Made instruction bars more substantial with module-colored task styling instead of floating text only.
- Bumped design-asset cutout processing to `cutout-v11` so all existing and newly added design assets are reprocessed consistently.

### SOP Decisions Captured

- Do not place raw white-background JPEGs directly into scene pages.
- If a target image is not transparent, crop, clip, blend, or replace it before rendering.
- New design assets should be used when they clarify a classroom/review action, not as unrelated decoration.
- Sentence practice target-object images must support the prompt without covering character faces.

## 2026-05-15

### Why

Editable Review Book generation needed to preserve the visual fixes from the U14 LC1 iteration as repeatable pipeline standards, not one-off manual corrections.

### Changed

- Added automatic full-book visual QA output: every pipeline run now renders `visual_check/rendered_pages/page-*.png` and `visual_check/contact_sheet_all.jpg`.
- Added `standards_report.md` and `standards_report.json` generation after export, covering file completeness, page counts, design asset processing version, page-type SOP, and manual QA checklist.
- Added `scripts/render_contact_sheet.py` for full PDF contact-sheet rendering.
- Added `scripts/write_standards_report.js` for reusable standards reporting.
- Added npm commands `visual:contact` and `standards` for running QA artifacts independently.
- Added `review_book_pipeline_sop.md` with the updated design and QA rules for cutouts, vocabulary scenes, sentence practice, copying pages, phonics scaling, and pronoun consistency.
- Updated the main pipeline so visual QA and standards reporting run automatically after `final.pdf` export.

### SOP Decisions Captured

- Use curated `图片素材/` assets when they improve the page, but keep images tied to the teaching target.
- Clean only external cutout backgrounds by default; protect character eyes, clothing, skin, and hair from internal color removal.
- Vocabulary scenes need one coherent carrier, such as a picnic blanket containing all target objects.
- Sentence practice images must include the target object, not only characters.
- Girl characters use `she`; boy characters use `he`.
- Copying pages require example image, caption, consistent handwriting lines, and compact stroke-order diagrams instead of English stroke prose.

## 2026-05-14

### Why

The project had useful prototype files, but the schema, sample lessonData, and HTML template were not aligned. There was also no repeatable pipeline for source analysis, lessonData generation, validation, rendering, export, or reporting.

### Changed

- Added standard project directories: `extraction_rules/`, `schemas/`, `templates/`, `scripts/`, `output/`, `examples/`, and `archive/`.
- Added `review-book.lessonData.v2` schema with `metadata`, `bookStructure`, `sections`, `assets`, `renderHints`, and `uncertainties`.
- Added `assetManifest` and `sourceMap` schemas.
- Added PDF extraction rules, source priority rules, and pageType registry rules.
- Added a data-driven HTML template and renderer for lessonData v2.
- Added MVP scripts for PPT analysis, PDF analysis, lessonData building, validation, HTML rendering, PDF export, visual comparison, and full pipeline orchestration.
- Preserved the original v1 sample and legacy HTML template under `examples/` and `archive/`.
- Added deterministic generated-output cleanup at the start of each pipeline run, while preserving curated asset folders outside `output/assets/raw`.
- Added `reference_background` exact mode: when a PDF is provided, each PDF page is rendered into `output/assets/reference/` and used as the full-page HTML/PDF background while structured lessonData continues to be generated.
- Changed exact PDF export behavior: when a reference PDF is present, `output/final.pdf` is an exact copy of that reference PDF, while the browser-rendered HTML check is retained as `output/final_from_html.pdf`.
- Upgraded PPT analysis to index object-level pictures/shapes, slide relationships, media targets, coordinates, hidden state, inferred module, and nearby text.
- Added automatic lesson asset binding from PPT object inventory for editable component rendering.
- Added `--mode editable` pipeline option for component-render QA against a reference PDF.
- Added first-page pixel diff metrics using PIL, including JSON artifacts in `output/visual_check/`.
- Added workbook-PPT visual source path: when a single PPT has the same page count as the reference PDF, the pipeline exports the PPT to `visual_source.pdf` and uses it for exact final rendering instead of relying on the reference PDF copy.

### Page Types Affected

- `cover`
- `copyright`
- `introduction`
- `contents`
- `vocabulary_display`
- `vocabulary_practice`
- `phonics_intro`
- `phonics_circle`
- `copying_page`
- `hfw_page`
- `sentence_dialogue`
- `sentence_cloze`
- `back_cover`
- `unknown_page_analysis`

### Backward Compatibility

The legacy v1 files are preserved. The MVP builder can convert the existing U13 LC1 v1 example into lessonData v2 for the first stable sample. Generic PPT/PDF extraction writes v2 directly.
