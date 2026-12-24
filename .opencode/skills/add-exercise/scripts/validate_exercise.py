#!/usr/bin/env python3
"""Kiểm tra schema bài tập theo đúng cách frontend đọc dữ liệu.

Chạy từ thư mục project:
    python .opencode/skills/add-exercise/scripts/validate_exercise.py <id> [<id> ...]
    python .opencode/skills/add-exercise/scripts/validate_exercise.py --all

Không có ID và không có --all = kiểm tra tất cả.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path

REQUIRED_ENTRY = ("id", "hidden", "subject", "title", "short_description", "sections", "total_questions")
TF_Q_KEYS = {"title", "items", "img", "audio", "code", "codeLang"}
TF_ITEM_KEYS = {"t", "a"}
MCQ_KEYS = {"q", "options", "a", "img", "audio"}
QA_KEYS = {"q", "a", "img", "audio"}
SQL_KEYS = {"type", "q", "setupSql", "answer", "answerSql", "img", "audio", "code", "codeLang"}


def find_root() -> Path:
    starts = [Path.cwd().resolve(), Path(__file__).resolve().parent]
    seen: set[Path] = set()
    for start in starts:
        for p in [start, *start.parents]:
            if p in seen:
                continue
            seen.add(p)
            if (p / "exercises" / "index.json").is_file():
                return p
    raise SystemExit("Không tìm thấy exercises/index.json (chạy từ thư mục project).")


class Report:
    def __init__(self, label: str):
        self.label = label
        self.errors: list[str] = []
        self.warnings: list[str] = []
        self.counts: Counter[str] = Counter()

    def error(self, msg: str) -> None:
        self.errors.append(msg)

    def warn(self, msg: str) -> None:
        self.warnings.append(msg)

    def ok(self) -> bool:
        return not self.errors

    def render(self) -> str:
        state = "OK" if self.ok() else "FAILED"
        summary = ", ".join(f"{v} {k}" for k, v in sorted(self.counts.items())) or "0 câu"
        out = [f"{self.label}: {state} — {summary} ({len(self.errors)} lỗi, {len(self.warnings)} cảnh báo)"]
        for e in self.errors:
            out.append(f"  ERROR: {e}")
        for w in self.warnings:
            out.append(f"  WARN:  {w}")
        return "\n".join(out)


def check_image(ref: str, root: Path, rep: Report, ctx: str, referenced: set[str]) -> None:
    if not isinstance(ref, str) or not ref.strip():
        rep.error(f"{ctx}: đường dẫn ảnh rỗng/không phải chuỗi")
        return
    ref = ref.strip()
    if ref.startswith(("http://", "https://", "data:", "//")):
        return
    p = (root / ref).resolve()
    try:
        rel = p.relative_to(root).as_posix()
    except ValueError:
        rep.error(f"{ctx}: ảnh nằm ngoài project: {ref}")
        return
    if not p.is_file():
        rep.error(f"{ctx}: không tìm thấy file ảnh {ref}")
        return
    referenced.add(rel)


def check_img_prefix(value: str, root: Path, rep: Report, ctx: str, referenced: set[str]) -> None:
    if isinstance(value, str) and value.startswith("img:"):
        check_image(value[4:], root, rep, ctx, referenced)


def is_true_bool(v) -> bool:
    return isinstance(v, bool)


def check_audio(value, root: Path, rep: Report, ctx: str) -> None:
    refs = [value] if isinstance(value, str) else value
    if not isinstance(refs, list) or not refs:
        rep.error(f"{ctx}: 'audio' phải là chuỗi hoặc mảng chuỗi khác rỗng")
        return
    for ref in refs:
        if not isinstance(ref, str) or not ref.strip():
            rep.error(f"{ctx}: đường dẫn audio rỗng/không phải chuỗi")
            continue
        ref = ref.strip()
        if ref.startswith(("http://", "https://", "data:", "//")):
            continue
        p = (root / ref).resolve()
        try:
            p.relative_to(root)
        except ValueError:
            rep.error(f"{ctx}: audio nằm ngoài project: {ref}")
            continue
        if not p.is_file():
            rep.error(f"{ctx}: không tìm thấy file audio {ref}")


def validate_mcq(item: dict, root: Path, rep: Report, where: str, referenced: set[str]) -> None:
    extra = set(item) - MCQ_KEYS
    if extra:
        rep.error(f"{where}: key không hỗ trợ {sorted(extra)}")
    if not isinstance(item.get("q"), str) or not item["q"].strip():
        rep.error(f"{where}: 'q' phải là chuỗi khác rỗng")
    opts = item.get("options")
    if not isinstance(opts, list) or len(opts) < 2 or not all(isinstance(o, str) and o.strip() for o in opts):
        rep.error(f"{where}: 'options' phải là mảng >= 2 chuỗi khác rỗng")
        return
    if len(opts) != 4:
        rep.warn(f"{where}: có {len(opts)} phương án (thường là 4)")
    if len(set(opts)) != len(opts):
        rep.error(f"{where}: 'options' bị trùng chuỗi — frontend dùng indexOf(a) sẽ lỗi")
    a = item.get("a")
    if not isinstance(a, str) or a not in opts:
        rep.error(f"{where}: 'a' không khớp chính xác (ký tự, dấu câu, khoảng trắng) phương án nào")
    elif not a.strip():
        rep.error(f"{where}: 'a' rỗng")
    if "img" in item:
        check_image(item["img"], root, rep, where + ".img", referenced)
    if "audio" in item:
        check_audio(item["audio"], root, rep, where + ".audio")
    for idx, opt in enumerate(opts):
        check_img_prefix(opt, root, rep, f"{where}.options[{idx}]", referenced)


def validate_tf(item: dict, root: Path, rep: Report, where: str, referenced: set[str]) -> None:
    extra = set(item) - TF_Q_KEYS
    if extra:
        rep.error(f"{where}: key không hỗ trợ {sorted(extra)}")
    if not isinstance(item.get("title"), str) or not item["title"].strip():
        rep.error(f"{where}: 'title' phải là chuỗi khác rỗng")
    if "img" in item:
        check_image(item["img"], root, rep, where + ".img", referenced)
    if "audio" in item:
        check_audio(item["audio"], root, rep, where + ".audio")
    if "code" in item and (not isinstance(item["code"], str) or not item["code"].strip()):
        rep.error(f"{where}: 'code' phải là chuỗi khác rỗng")
    if "codeLang" in item and not isinstance(item["codeLang"], str):
        rep.error(f"{where}: 'codeLang' phải là chuỗi")
    items = item.get("items")
    if not isinstance(items, list) or len(items) < 2:
        rep.error(f"{where}: 'items' phải là mảng >= 2 ý")
        return
    if len(items) != 4:
        rep.warn(f"{where}: có {len(items)} ý (thường là 4)")
    for j, it in enumerate(items):
        iw = f"{where}.items[{j}]"
        if not isinstance(it, dict):
            rep.error(f"{iw}: phải là object")
            continue
        extra_it = set(it) - TF_ITEM_KEYS
        if extra_it:
            rep.error(f"{iw}: key không hỗ trợ {sorted(extra_it)}")
        if not isinstance(it.get("t"), str) or not it["t"].strip():
            rep.error(f"{iw}: 't' phải là chuỗi khác rỗng")
        else:
            check_img_prefix(it["t"], root, rep, iw + ".t", referenced)
        if not is_true_bool(it.get("a")):
            rep.error(f"{iw}: 'a' phải là boolean true/false (không phải chuỗi)")


def validate_qa(item: dict, root: Path, rep: Report, where: str, referenced: set[str]) -> None:
    extra = set(item) - QA_KEYS
    if extra:
        rep.error(f"{where}: key không hỗ trợ {sorted(extra)}")
    q = item.get("q")
    a = item.get("a")
    if not isinstance(q, str) or not q.strip():
        rep.error(f"{where}: 'q' phải là chuỗi khác rỗng")
    if not isinstance(a, str) or not a.strip():
        rep.error(f"{where}: 'a' phải là chuỗi khác rỗng")
    else:
        if a != a.strip():
            rep.error(f"{where}: 'a' có khoảng trắng đầu/cuối; UI trim() input rồi so khớp chính xác")
        if "\n" in a:
            rep.warn(f"{where}: 'a' chứa xuống dòng — người dùng khó nhập chính xác")
    if "img" in item:
        check_image(item["img"], root, rep, where + ".img", referenced)
    if "audio" in item:
        check_audio(item["audio"], root, rep, where + ".audio")


def validate_sql(item: dict, root: Path, rep: Report, where: str, referenced: set[str]) -> None:
    extra = set(item) - SQL_KEYS
    if extra:
        rep.error(f"{where}: key không hỗ trợ {sorted(extra)}")
    if not isinstance(item.get("q"), str) or not item["q"].strip():
        rep.error(f"{where}: 'q' phải là chuỗi khác rỗng")
    if not isinstance(item.get("setupSql"), str) or not item["setupSql"].strip():
        rep.error(f"{where}: 'setupSql' phải là chuỗi khác rỗng")
    if not (isinstance(item.get("answer"), str) and item["answer"].strip()) and not (
        isinstance(item.get("answerSql"), str) and item["answerSql"].strip()
    ):
        rep.error(f"{where}: cần 'answer' (hoặc 'answerSql') khác rỗng")
    if "img" in item:
        check_image(item["img"], root, rep, where + ".img", referenced)
    if "audio" in item:
        check_audio(item["audio"], root, rep, where + ".audio")
    if "code" in item and (not isinstance(item["code"], str) or not item["code"].strip()):
        rep.error(f"{where}: 'code' phải là chuỗi khác rỗng")


def validate_entry(entry: dict, root: Path, rep: Report) -> None:
    for key in REQUIRED_ENTRY:
        if key not in entry:
            rep.error(f"index: thiếu key '{key}'")
    ex_id = entry.get("id")
    if not isinstance(ex_id, str) or not re.fullmatch(r"\d{2,}", ex_id):
        rep.error("index: 'id' phải là chuỗi số (ví dụ '014')")
        return
    if not is_true_bool(entry.get("hidden")):
        rep.error("index: 'hidden' phải là boolean")
    for key in ("subject", "title", "short_description"):
        if not isinstance(entry.get(key), str) or not entry[key].strip():
            rep.error(f"index: '{key}' phải là chuỗi khác rỗng")
    if "note" in entry and not isinstance(entry["note"], str):
        rep.error("index: 'note' nếu có phải là chuỗi")

    sections = entry.get("sections")
    if not isinstance(sections, list) or not sections:
        rep.error("index: 'sections' phải là mảng khác rỗng")
        return

    referenced: set[str] = set()
    declared_total = 0
    listed_files: set[str] = set()
    for k, sec in enumerate(sections, 1):
        sw = f"section {k}"
        if not isinstance(sec, dict):
            rep.error(f"{sw}: phải là object")
            continue
        for key in ("title", "number_of_questions", "file_path"):
            if key not in sec:
                rep.error(f"{sw}: thiếu key '{key}'")
        if not isinstance(sec.get("title"), str) or not sec["title"].strip():
            rep.error(f"{sw}: 'title' phải là chuỗi khác rỗng")
        n_declared = sec.get("number_of_questions")
        if not isinstance(n_declared, int) or isinstance(n_declared, bool) or n_declared <= 0:
            rep.error(f"{sw}: 'number_of_questions' phải là số nguyên dương")
            n_declared = 0
        declared_total += n_declared
        fp = sec.get("file_path")
        if not isinstance(fp, str) or not fp.endswith(".json") or "\\" in fp:
            rep.error(f"{sw}: 'file_path' phải là đường dẫn .json dùng dấu '/'")
            continue
        norm_fp = fp
        expected_prefix = f"exercises/{ex_id}/"
        if not norm_fp.startswith(expected_prefix):
            rep.error(f"{sw}: 'file_path' phải bắt đầu bằng '{expected_prefix}'")
        if norm_fp != f"exercises/{ex_id}/section-{k}.json":
            rep.warn(f"{sw}: quy ước nên đặt là 'exercises/{ex_id}/section-{k}.json' (đang là {norm_fp})")
        p = (root / norm_fp).resolve()
        try:
            p.relative_to(root)
        except ValueError:
            rep.error(f"{sw}: file_path nằm ngoài project: {fp}")
            continue
        listed_files.add(p.relative_to(root).as_posix())
        if not p.is_file():
            rep.error(f"{sw}: không tìm thấy file {fp}")
            continue
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
        except Exception as exc:
            rep.error(f"{sw}: JSON lỗi trong {fp}: {exc}")
            continue
        if not isinstance(data, list):
            rep.error(f"{sw}: file {fp} phải là mảng JSON các câu hỏi")
            continue
        if len(data) != n_declared:
            rep.error(f"{sw}: number_of_questions={n_declared} nhưng file có {len(data)} câu")
        for idx, item in enumerate(data, 1):
            where = f"exercises/{ex_id}/section-{k}.json#{idx}"
            if not isinstance(item, dict):
                rep.error(f"{where}: phải là object")
                continue
            if item.get("type") == "sql":
                kind = "sql"
                validate_sql(item, root, rep, where, referenced)
            elif "items" in item:
                kind = "tf"
                validate_tf(item, root, rep, where, referenced)
            elif "options" in item:
                kind = "mcq"
                validate_mcq(item, root, rep, where, referenced)
            elif "q" in item and "a" in item:
                kind = "qa"
                validate_qa(item, root, rep, where, referenced)
            else:
                rep.error(f"{where}: không nhận dạng được dạng câu (cần options/items/type sql/q+a)")
                kind = "unknown"
            rep.counts[kind] += 1

    if declared_total != entry.get("total_questions"):
        rep.error(
            f"index: total_questions={entry.get('total_questions')} != tổng number_of_questions={declared_total}"
        )
    if isinstance(entry.get("total_questions"), int) and isinstance(sections, list):
        if declared_total:
            rep.counts["total"] = declared_total

    exercise_dir = root / "exercises" / ex_id
    if exercise_dir.is_dir():
        actual_sections = {
            p.relative_to(root).as_posix() for p in exercise_dir.glob("section-*.json") if p.is_file()
        }
        for extra in sorted(actual_sections - listed_files):
            rep.error(f"file section không có trong index: {extra}")
        images_dir = exercise_dir / "images"
        if images_dir.is_dir():
            for img in sorted(images_dir.rglob("*")):
                if img.is_file():
                    rel = img.relative_to(root).as_posix()
                    if rel not in referenced:
                        rep.warn(f"ảnh không được câu hỏi nào tham chiếu: {rel}")


def main() -> None:
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("ids", nargs="*", help="ID bài tập cần kiểm tra")
    ap.add_argument("--all", action="store_true", help="Kiểm tra toàn bộ index")
    args = ap.parse_args()

    root = find_root()
    idx_path = root / "exercises" / "index.json"
    try:
        index = json.loads(idx_path.read_text(encoding="utf-8"))
    except Exception as exc:
        raise SystemExit(f"Không đọc được {idx_path}: {exc}")
    entries = index.get("exercises")
    if not isinstance(entries, list):
        raise SystemExit("exercises/index.json: thiếu mảng 'exercises'")

    seen: dict[str, int] = {}
    for e in entries:
        if isinstance(e, dict) and isinstance(e.get("id"), str):
            seen[e["id"]] = seen.get(e["id"], 0) + 1
    duplicate_ids = {k for k, v in seen.items() if v > 1}

    selected = [e for e in entries if isinstance(e, dict)]
    if not args.all and args.ids:
        want = set(args.ids)
        selected = [e for e in selected if e.get("id") in want]
        found = {e.get("id") for e in selected}
        missing = want - found
        if missing:
            raise SystemExit(f"Không có ID trong index: {sorted(missing)}")

    reports: list[Report] = []
    for entry in selected:
        ex_id = str(entry.get("id", "?"))
        rep = Report(f"exercise {ex_id}")
        if ex_id in duplicate_ids:
            rep.error("ID bị trùng trong exercises/index.json")
        validate_entry(entry, root, rep)
        reports.append(rep)

    for rep in reports:
        print(rep.render())

    total_err = sum(len(r.errors) for r in reports)
    total_warn = sum(len(r.warnings) for r in reports)
    print(f"\nTổng: {len(reports)} bài, {total_err} lỗi, {total_warn} cảnh báo")
    raise SystemExit(1 if total_err else 0)


if __name__ == "__main__":
    main()
