# Feature Ratchet Checklist

Use this checklist after any non-trivial feature, bug fix, template change, pipeline change, or editor interaction change.

## Required

- [ ] The feature works in the target output.
- [ ] The change is scoped to the requested behavior.
- [ ] One ratchet was added:
  - [ ] test
  - [ ] sample input/output fixture
  - [ ] QA checklist
  - [ ] documentation note
  - [ ] eval rubric
- [ ] The ratchet covers the actual failure mode or future regression risk.
- [ ] Existing public commands or workflow docs were updated if behavior changed.
- [ ] The final response names the verification and the ratchet.

## Recommended By Change Type

Pipeline/data extraction:

- Run `node -c` for touched JS files.
- Run the relevant `npm run pipeline...` command on a small real book.
- Add or update a fixture when extraction/output structure changes.

Editable HTML editor:

- Verify selection still works after refresh and local edit restore.
- Verify key toolbar actions affected by the change.
- Add a browser smoke check when possible.
- Update `review_book_pipeline_sop.md` when teacher-facing behavior changes.

Page/template/design:

- Verify generated `teacher_editable.html` contains the intended page elements.
- Confirm new decorative elements are editable if teachers might need to move/delete them.
- Confirm the page still passes `standards_report.json`.
- Add a short SOP note or eval rubric for recurring visual-quality rules.

Batch/multi-book workflow:

- Run `npm run pipeline:batch -- --dry-run`.
- Run at least one small real batch when practical.
- Confirm `batch_report.json` checks required artifacts, not just exit codes.

## Minimal Final-Response Pattern

Mention:

- What changed.
- What was verified.
- Which ratchet was added.
- Any remaining risk or manual check.
