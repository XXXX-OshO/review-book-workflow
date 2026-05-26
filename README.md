# Review Book / Lesson Workbook Workflow

This project is an evolving automation system for producing Review Book / Workbook outputs from PPT, PDF, or PPT + PDF sources.

## Current Workflow

The default workflow is editable-first:

1. Analyzes PPT text and raw media.
2. Analyzes PDF page count, page size, text, and candidate pageTypes.
3. Extracts the course outline Excel into `input/course_outline.json` when available.
4. Builds `output/lessonData.json`.
5. Builds `output/assetManifest.json`.
6. Builds `output/sourceMap.json`.
7. Validates the generated lessonData structure.
8. Renders `output/teacher_editable.html` as the primary production artifact.
9. Writes extraction and standards reports against the current Review Book SOP.

Teachers edit `teacher_editable.html` first, then export HTML or original-color PDF from the editor toolbar.

## Run

```bash
npm run pipeline -- --ppt "CAI-L1-U13-LC1-2.pptx" --pdf "CAI-L1-U13-LC1.pdf"
```

For only PDF:

```bash
npm run pipeline -- --pdf "CAI-L1-U13-LC1.pdf"
```

For only PPT:

```bash
npm run pipeline -- --ppt "CAI-L1-U13-LC1-2.pptx"
```

For a folder of PPT lesson parts:

```bash
npm run pipeline -- --ppt-dir "CAI-L1-U14-LC1" --out output_U14_LC1_analysis
```

For batch production:

```bash
npm run pipeline:batch -- --input-root . --out-root batch_output --jobs 2 --mode editable
```

Preview the batch plan without generating:

```bash
npm run pipeline:batch -- --input-root . --out-root batch_output --dry-run
```

Extract the course outline Excel into the structured source-of-truth file:

```bash
npm run outline:extract -- "Level1 U13-U15课程大纲.xlsx" --out input/course_outline.json
```

## Output

Generated files are written to `output/`:

- `lessonData.json`
- `assetManifest.json`
- `sourceMap.json`
- `teacher_editable.html`
- `extraction_report.md`
- `validation_report.json`
- `standards_report.md`
- `standards_report.json`

`teacher_editable.html` is for teaching-research edits. Open it in a browser, use `文字编辑` to revise text, use `移动/缩放` to select almost any page element, then drag, resize, multi-select, delete, duplicate, insert images, replace images/backgrounds, crop image framing, adjust live color, rotate, nudge with arrow keys, move one layer up/down, or hide items. Text grows or shrinks with resize handles. Use `撤回` / `重做` or `Command/Ctrl + Z` to recover earlier states. The toolbar can save a still-editable HTML copy, export a clean HTML file, or export an original-color PDF through browser print.

The latest page design and QA rules are documented in `review_book_pipeline_sop.md`.
Agent behavior and automation standards are documented in `agent.md`. Every non-trivial change should also use `feature_ratchet_checklist.md` so future sessions preserve the behavior. Current automation gaps and priorities are summarized in `automation_readiness_report.md`.

## Design Boundary

The HTML renderer must not hardcode lesson content. Course-specific content belongs in `lessonData.json`; visual structure belongs in `templates/`; extraction behavior belongs in `extraction_rules/` and `scripts/`.

## Editable Mode

Editable mode is the default. It renders from structured lessonData components and uses the PPT object inventory to auto-bind lesson assets by slide, relationship id, media file, object position, and nearby text.
