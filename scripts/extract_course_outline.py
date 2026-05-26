#!/usr/bin/env python3
import argparse
import json
import re
from datetime import datetime, timezone
from pathlib import Path

from openpyxl import load_workbook


def clean_text(value):
    if value is None:
        return ""
    return str(value).strip()


def split_lines(value):
    text = clean_text(value)
    if not text or text == "/":
        return []
    lines = []
    for raw in text.replace("\r", "\n").split("\n"):
        item = raw.strip()
        if not item or item == "/":
            continue
        item = re.sub(r"^review\s*&\s*assess\s*", "", item, flags=re.I).strip()
        item = re.sub(r"^review\s*:\s*", "", item, flags=re.I).strip()
        if item and item != "/":
            lines.append(item)
    return lines


def parse_letters(value):
    letters = []
    for item in split_lines(value):
        found = re.findall(r"letters?\s+sound\s+([a-z])\b", item, flags=re.I)
        if found:
            letters.extend(letter.lower() for letter in found)
        elif re.fullmatch(r"[a-z]", item, flags=re.I):
            letters.append(item.lower())
    return unique(letters)


def parse_words(value):
    words = []
    for item in split_lines(value):
        if re.search(r"\breview\b", item, flags=re.I):
            continue
        if re.search(r"letters?\s+sound", item, flags=re.I):
            continue
        if re.search(r"content\s+vocab", item, flags=re.I):
            continue
        words.append(item.strip().lower())
    return unique(words)


def unique(items):
    result = []
    seen = set()
    for item in items:
        key = str(item).strip().lower()
        if not key or key in seen:
            continue
        seen.add(key)
        result.append(item)
    return result


def parse_sheet_meta(title):
    text = clean_text(title)
    match = re.search(r"Level\s*(\d+)\s+Unit\s*(\d+)\s*(.*)", text, flags=re.I)
    if not match:
        return {"level": "", "unit": "", "unitTitle": text}
    return {
        "level": f"L{int(match.group(1))}",
        "unit": int(match.group(2)),
        "unitTitle": match.group(3).strip()
    }


def normalize_lc(value):
    text = clean_text(value)
    match = re.search(r"LC\s*(\d+)", text, flags=re.I)
    return int(match.group(1)) if match else ""


def normalize_lesson(value):
    text = clean_text(value)
    match = re.search(r"lesson\s*(\d+)", text, flags=re.I)
    return int(match.group(1)) if match else ""


def choose_phonics(letters, regular_words, review_words):
    phonics = []
    used = set()
    for letter in letters:
        candidates = [word for word in regular_words if word.startswith(letter) and word not in used]
        if not candidates:
            candidates = [word for word in review_words if word.startswith(letter) and word not in used]
        if candidates:
            word = candidates[0]
            used.add(word)
            phonics.append({"letter": letter, "word": word})
    return phonics


def extract_workbook(path):
    wb = load_workbook(path, data_only=True)
    lessons = []
    cycles = {}

    for ws in wb.worksheets:
        sheet_meta = parse_sheet_meta(ws.cell(row=1, column=1).value)
        current_lc = ""
        current_lesson = ""
        lesson_map = {}

        for row in ws.iter_rows(min_row=3, values_only=True):
            lc_value, lesson_value, vocab_value, sentence_value, letter_value, letter_word_value = (list(row) + [None] * 6)[:6]
            current_lc = normalize_lc(lc_value) or current_lc
            current_lesson = normalize_lesson(lesson_value) or current_lesson
            if not current_lc or not current_lesson:
                continue

            key = (current_lc, current_lesson)
            lesson = lesson_map.setdefault(key, {
                "sheet": ws.title,
                "level": sheet_meta["level"],
                "unit": sheet_meta["unit"],
                "unitTitle": sheet_meta["unitTitle"],
                "learningCycle": current_lc,
                "lesson": current_lesson,
                "vocabulary": [],
                "sentences": [],
                "letters": [],
                "letterWords": [],
                "reviewLetterWords": []
            })

            lesson["vocabulary"].extend(parse_words(vocab_value))
            lesson["sentences"].extend(split_lines(sentence_value))
            lesson["letters"].extend(parse_letters(letter_value))

            raw_letter_words = clean_text(letter_word_value)
            parsed_letter_words = parse_words(letter_word_value)
            if re.search(r"review", raw_letter_words, flags=re.I):
                lesson["reviewLetterWords"].extend(parsed_letter_words)
            else:
                lesson["letterWords"].extend(parsed_letter_words)

        for lesson in lesson_map.values():
            lesson["vocabulary"] = unique(lesson["vocabulary"])
            lesson["sentences"] = unique(lesson["sentences"])
            lesson["letters"] = unique(lesson["letters"])
            lesson["letterWords"] = unique(lesson["letterWords"])
            lesson["reviewLetterWords"] = unique(lesson["reviewLetterWords"])
            lessons.append(lesson)

            cycle_key = (lesson["level"], lesson["unit"], lesson["learningCycle"])
            cycle = cycles.setdefault(cycle_key, {
                "sheet": lesson["sheet"],
                "level": lesson["level"],
                "unit": lesson["unit"],
                "unitTitle": lesson["unitTitle"],
                "learningCycle": lesson["learningCycle"],
                "lessons": [],
                "vocabulary": [],
                "sentences": [],
                "letters": [],
                "letterWords": [],
                "reviewLetterWords": []
            })
            cycle["lessons"].append(lesson["lesson"])
            cycle["vocabulary"].extend(lesson["vocabulary"])
            cycle["sentences"].extend(lesson["sentences"])
            cycle["letters"].extend(lesson["letters"])
            cycle["letterWords"].extend(lesson["letterWords"])
            cycle["reviewLetterWords"].extend(lesson["reviewLetterWords"])

    learning_cycles = []
    for cycle in cycles.values():
        cycle["lessons"] = sorted(unique(cycle["lessons"]))
        cycle["vocabulary"] = unique(cycle["vocabulary"])
        cycle["sentences"] = unique(cycle["sentences"])
        cycle["letters"] = unique(cycle["letters"])
        cycle["letterWords"] = unique(cycle["letterWords"])
        cycle["reviewLetterWords"] = unique(cycle["reviewLetterWords"])
        cycle["phonics"] = choose_phonics(cycle["letters"], cycle["letterWords"], cycle["reviewLetterWords"])
        learning_cycles.append(cycle)

    learning_cycles.sort(key=lambda item: (str(item["level"]), item["unit"] or 0, item["learningCycle"] or 0))
    lessons.sort(key=lambda item: (str(item["level"]), item["unit"] or 0, item["learningCycle"] or 0, item["lesson"] or 0))
    return {
        "schemaVersion": "review-book.courseOutline.v1",
        "sourceFile": str(path),
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "learningCycles": learning_cycles,
        "lessons": lessons
    }


def main():
    parser = argparse.ArgumentParser(description="Extract Review Book course outline data from an Excel syllabus.")
    parser.add_argument("xlsx", help="Course outline workbook path")
    parser.add_argument("--out", default="input/course_outline.json", help="Output JSON path")
    args = parser.parse_args()

    source = Path(args.xlsx).expanduser().resolve()
    output = Path(args.out).expanduser().resolve()
    data = extract_workbook(source)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"ok": True, "out": str(output), "learningCycles": len(data["learningCycles"])}, ensure_ascii=False))


if __name__ == "__main__":
    main()
