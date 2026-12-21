#!/usr/bin/env python3
"""Trích nội dung file .docx theo đúng thứ tự đoạn văn / bảng / ảnh.

Chỉ dùng thư viện chuẩn (zipfile + ElementTree), không phụ thuộc python-docx.

Ví dụ:
    python extract_docx.py de.docx -o de.txt --images-dir de_media

- Văn bản ghi ra stdout nếu không có -o.
- Ảnh được đánh dấu ngay tại vị trí xuất hiện: [[IMAGE: word/media/image2.png]]
- --images-dir: giải nén toàn bộ word/media/* ra thư mục đó.
"""
from __future__ import annotations

import argparse
import posixpath
import re
import sys
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"


def local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def resolve_target(target: str) -> str:
    if target.startswith("/"):
        return target.lstrip("/")
    return posixpath.normpath(posixpath.join("word", target))


def load_rels(zf: zipfile.ZipFile) -> dict[str, str]:
    rels: dict[str, str] = {}
    name = "word/_rels/document.xml.rels"
    if name not in zf.namelist():
        return rels
    root = ET.fromstring(zf.read(name))
    for rel in root:
        rid = rel.get("Id")
        target = rel.get("Target")
        rtype = rel.get("Type", "")
        if rid and target and rtype.endswith("/image"):
            rels[rid] = resolve_target(target)
    return rels


def extract_paragraph(p: ET.Element, rels: dict[str, str]) -> str:
    out: list[str] = []

    def walk(el: ET.Element) -> None:
        ln = local(el.tag)
        if ln in ("del", "moveFrom", "pPr", "rPr", "instrText", "delText"):
            return
        if ln == "t":
            out.append(el.text or "")
            return
        if ln == "tab":
            out.append("\t")
            return
        if ln in ("br", "cr"):
            out.append("\n")
            return
        if ln == "noBreakHyphen":
            out.append("-")
            return
        if ln in ("drawing", "pict", "object"):
            seen: set[str] = set()
            for sub in el.iter():
                sl = local(sub.tag)
                rid = None
                if sl == "blip":
                    rid = sub.get(R + "embed") or sub.get(R + "link")
                elif sl == "imagedata":
                    rid = sub.get(R + "id")
                if rid and rid not in seen:
                    seen.add(rid)
                    label = rels.get(rid, f"rId:{rid}")
                    out.append(f"[[IMAGE: {label}]]")
            return
        for child in el:
            walk(child)

    walk(p)
    text = "".join(out)
    # Gộp marker ảnh trùng lặp liền nhau (do Choice/Fallback của Word).
    prev = None
    while prev != text:
        prev = text
        text = re.sub(r"(\[\[IMAGE: [^\]]+\]\])\s*\1", r"\1", text)
    return text.strip()


def iter_blocks(parent: ET.Element):
    """Duyệt các khối p/tbl theo thứ tự, kể cả trong content control."""
    for child in parent:
        ln = local(child.tag)
        if ln in ("p", "tbl"):
            yield child
        elif ln in ("sdt", "sdtContent", "customXml", "smartTag", "ins"):
            yield from iter_blocks(child)


def table_lines(tbl: ET.Element, rels: dict[str, str]) -> list[str]:
    lines: list[str] = []
    for tr in tbl:
        if local(tr.tag) != "tr":
            continue
        cells: list[str] = []
        for tc in tr:
            if local(tc.tag) != "tc":
                continue
            parts: list[str] = []
            for blk in iter_blocks(tc):
                if local(blk.tag) == "p":
                    t = extract_paragraph(blk, rels)
                    if t:
                        parts.append(t)
                else:
                    parts.append(" / ".join(table_lines(blk, rels)))
            cell = " / ".join(parts)
            cell = re.sub(r"\s*\n\s*", " / ", cell).strip()
            cells.append(cell)
        lines.append("| " + " | ".join(cells) + " |")
    return lines


def extract(path: Path, images_dir: Path | None) -> str:
    if not zipfile.is_zipfile(path):
        head = path.read_bytes()[:8]
        raise SystemExit(
            f"Không phải file .docx hợp lệ (ZIP): {path}\n"
            f"8 byte đầu: {head!r}. Nếu file tải từ Zalo/trình duyệt, hãy nhờ "
            "người dùng tải lại hoặc mở bằng Word rồi lưu thành .docx."
        )

    with zipfile.ZipFile(path) as zf:
        names = zf.namelist()
        if "word/document.xml" not in names:
            raise SystemExit(f"Thiếu word/document.xml trong {path}")
        rels = load_rels(zf)
        root = ET.fromstring(zf.read("word/document.xml"))
        body = root.find(W + "body")
        if body is None:
            raise SystemExit("Không tìm thấy w:body trong document.xml")

        lines: list[str] = []
        n_tables = 0
        for blk in iter_blocks(body):
            if local(blk.tag) == "p":
                t = extract_paragraph(blk, rels)
                if t:
                    lines.append(t)
            else:
                n_tables += 1
                lines.append("")
                lines.extend(table_lines(blk, rels))
                lines.append("")

        if images_dir is not None:
            images_dir.mkdir(parents=True, exist_ok=True)
            for name in names:
                if name.startswith("word/media/") and not name.endswith("/"):
                    data = zf.read(name)
                    (images_dir / posixpath.basename(name)).write_bytes(data)

        media = [n for n in names if n.startswith("word/media/") and not n.endswith("/")]
        text = "\n".join(lines)
        text = re.sub(r"\n{3,}", "\n\n", text).strip() + "\n"
        if images_dir is not None:
            print(
                f"Đã trích {path.name}: {len(lines)} dòng, {n_tables} bảng, "
                f"{len(media)} ảnh; media lưu tại {images_dir}",
                file=sys.stderr,
            )
        return text


def main() -> None:
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("docx", type=Path, help="Đường dẫn file .docx")
    ap.add_argument("-o", "--out", type=Path, help="Ghi văn bản ra file này")
    ap.add_argument("--images-dir", type=Path, help="Thư mục giải nén ảnh")
    args = ap.parse_args()

    text = extract(args.docx, args.images_dir)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(text, encoding="utf-8")
        print(f"Đã ghi {args.out}", file=sys.stderr)
    else:
        print(text, end="")


if __name__ == "__main__":
    main()
