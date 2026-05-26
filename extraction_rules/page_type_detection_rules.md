# PageType Detection Rules

## Registry Fields

Every pageType should define:

- detection rules
- required lessonData fields
- optional lessonData fields
- asset slots
- render component
- validation checks

## Current Registry

| pageType | Detection | Required data | Render component |
|---|---|---|---|
| cover | cover title or first page | metadata, cover | `renderCover` |
| copyright | copyright text | copyright text | `renderCopyright` |
| introduction | introduction heading | introduction copy/icons | `renderIntroduction` |
| contents | contents heading or part list | contents items | `renderContents` |
| vocabulary_display | vocabulary module + display cards | vocabulary words | `renderVocabularyDisplay` |
| vocabulary_practice | match/cut/paste/listen exercise | vocabulary words, instruction | `renderVocabularyPractice` |
| phonics_intro | paired letters and target words | phonics items | `renderPhonicsIntro` |
| phonics_circle | circle instruction/options | phonics items/options | `renderPhonicsCircle` |
| copying_page | copy instruction + handwriting grid | copying item | `renderCopyingPage` |
| hfw_page | high-frequency word page | HFW word/examples | `renderHfwPage` |
| sentence_dialogue | speech bubbles with complete sentences | scenes and bubbles | `renderSentenceDialogue` |
| sentence_cloze | blanks/cloze bubbles | scenes and cloze bubbles | `renderSentenceCloze` |
| back_cover | final branded page | back cover metadata | `renderBackCover` |
| unknown_page_analysis | no reliable match | raw page evidence | `renderUnknownPage` |

## Unknown PageType Policy

Do not drop unknown pages. Emit an `unknown_page_analysis` page with source evidence and add a report item recommending a new pageType if it should enter the workbook.

## Render Modes

- `reference_background`: Use rendered PDF pages as full-page backgrounds. This is the default when a reference PDF exists and exact output is required.
- `editable_components`: Use structured lessonData and reusable components. This mode is validated by visual diff and improves over time.

When both modes are available, exact delivery uses `reference_background`/reference PDF copy while component QA uses `editable_components`.
