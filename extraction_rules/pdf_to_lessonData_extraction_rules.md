# PDF to lessonData Extraction Rules

## What to Extract

PDF is treated as the final workbook reference when present. Extract:

- page count
- page size
- visible page text when available
- candidate pageType
- title or module label
- instruction text
- page number

## PageType Detection

Use page text and position-aware clues when available. The MVP uses text patterns first:

- `My Review Book` -> `cover`
- `Copyright` or copyright body text -> `copyright`
- `Introduction` -> `introduction`
- `Contents` or repeated part labels -> `contents`
- `Vocabulary` plus display words -> `vocabulary_display`
- `Listen and Match` or matching layout -> `vocabulary_practice`
- `Phonics` plus paired letter/word blocks -> `phonics_intro`
- `Circle` -> `phonics_circle`
- `Copy` plus four-line writing area -> `copying_page`
- `HFW` or high-frequency word copy area -> `hfw_page`
- `Act Out` or multiple speech bubbles -> `sentence_dialogue`
- blanks in speech bubbles -> `sentence_cloze`
- final branded page -> `back_cover`

## Image-Only PDFs

If `pdftotext` returns little or no text:

- keep `pageCount` and `pageSize`
- use filename and known course conventions for a low-confidence page order only when the file clearly matches a known sample
- add `pdf_text_unavailable` to uncertainties
- request visual/PPT confirmation in the report

## Output Expectations

PDF analysis writes `output/source_analysis/pdf_analysis.json`.
