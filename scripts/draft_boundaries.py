"""Draft expected section boundaries for the Phase 2 test filings.

Every boundary written here is marked UNVERIFIED. A person checks each one in
tests/review.html before the section finder is written. This script is a drafting
aid, not the section finder: its guesses are the starting point for human review.

Run:  python3.13 scripts/draft_boundaries.py   (after: npm run fetch-filings)

Text extraction rules (the section finder must produce the same text):
  - script, style, head, ix:header and any element with display:none are skipped
  - block elements (p, div, br, tr, li, h1-h6, table, ...) end the current line
  - table cells (td, th) are separated by one space
  - inline elements (span, font, b, a, ...) add nothing, so "CY</span><span>BERSECURITY" stays one word
  - HTML entities are decoded, non-breaking and other Unicode spaces become spaces,
    runs of whitespace collapse to one space, empty lines are dropped
Sections:
  - a section starts at its item heading (the first one that is not a table-of-contents line)
  - it ends at the last content line before the next item heading, not counting
    trailing page numbers, "Table of Contents" links or running page headers
"""
from __future__ import annotations

import hashlib
import json
import re
from collections import Counter
import sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "tests" / "fixtures" / "phase2" / "filings.json"
OUT = ROOT / "tests" / "fixtures" / "phase2" / "boundaries.json"
VERDICTS = ROOT / "tests" / "fixtures" / "phase2" / "verdicts.json"
CACHE = ROOT / ".cache" / "filings"

SECTIONS = ["1A", "1C", "3", "7"]
SECTION_TITLES = {"1A": "Risk Factors", "1C": "Cybersecurity", "3": "Legal Proceedings", "7": "Management's Discussion and Analysis"}
ITEM_1C_REQUIRED_FROM = "2023-12-15"  # fiscal years ending on or after this date

BLOCK = {
    "p", "div", "br", "tr", "li", "h1", "h2", "h3", "h4", "h5", "h6", "table", "ul", "ol", "hr",
    "section", "article", "blockquote", "pre", "center", "dt", "dd", "dl", "thead", "tbody", "tfoot",
    "caption", "body", "html", "form", "header", "footer", "nav", "address", "figure", "page",
}
CELL = {"td", "th"}
SKIP = {"script", "style", "head", "title", "ix:header", "noscript"}
VOID = {"br", "hr", "img", "meta", "link", "input", "col", "area", "base", "wbr", "source"}
SPACES = re.compile(r"[\s  -​  　﻿]+")


class Extractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.lines: list[str] = []
        self.buf: list[str] = []
        self.skip_tag: str | None = None
        self.skip_depth = 0

    def flush(self) -> None:
        line = SPACES.sub(" ", "".join(self.buf)).strip()
        if line:
            self.lines.append(line)
        self.buf = []

    def handle_starttag(self, tag, attrs):
        if self.skip_tag is not None:
            if tag == self.skip_tag and tag not in VOID:
                self.skip_depth += 1
            return
        style = (dict(attrs).get("style") or "").replace(" ", "").lower()
        if tag in SKIP or ("display:none" in style and tag not in VOID):
            self.skip_tag, self.skip_depth = tag, 1
            return
        if tag in BLOCK:
            self.flush()
        elif tag in CELL:
            self.buf.append(" ")

    def handle_startendtag(self, tag, attrs):
        if self.skip_tag is None and tag in BLOCK:
            self.flush()

    def handle_endtag(self, tag):
        if self.skip_tag is not None:
            if tag == self.skip_tag:
                self.skip_depth -= 1
                if self.skip_depth == 0:
                    self.skip_tag = None
            return
        if tag in BLOCK:
            self.flush()
        elif tag in CELL:
            self.buf.append(" ")

    def handle_data(self, data):
        if self.skip_tag is None:
            self.buf.append(data)

    def close(self):
        super().close()
        self.flush()


def decode(data: bytes) -> str:
    head = data[:4096].decode("ascii", "ignore").lower()
    m = re.search(r"charset=[\"']?([a-z0-9_-]+)", head)
    declared = m.group(1) if m else None
    for enc in [declared, "utf-8", "cp1252", "latin-1"]:
        if not enc:
            continue
        try:
            return data.decode(enc)
        except (LookupError, UnicodeDecodeError):
            continue
    return data.decode("latin-1")


def extract_lines(data: bytes) -> list[str]:
    p = Extractor()
    p.feed(decode(data))
    p.close()
    return p.lines


HEAD = re.compile(r"^(?:part\s+[iv]+\s*[,.:\-–—]?\s*)?items?\s*(\d{1,2})(?:\s?([a-c]))?(?![a-z0-9])", re.I)
PAGE_NOISE = re.compile(
    r"^(\(?\d{1,3}\)?|\d{1,3}\s*[-–]\s*\d{1,3}|[ivxlc]{1,6}|-\s*\d{1,3}\s*-|page \d+|f-\d+|table of contents|index|back to contents|return to table of contents|\d{1,3}\s*\|.*|.*\|\s*\d{1,3}|parts? [iv]+( (and|&) [iv]+)?( item \d{1,2}[a-c]?)?)$",
    re.I,
)
NOT_REQUIRED = re.compile(r"not required|not applicable", re.I)
POINTER = re.compile(
    r"\b(refer to|see|reference is made to|appears? on pages?|incorporated (herein )?by reference|(is|are) (included|set forth|contained|presented) (in|under)|appears? (in|under))\b",
    re.I,
)


TITLES = {
    "1": r"business", "1A": r"risk\s*factors", "1B": r"unresolved", "1C": r"cyber\s*security",
    "2": r"propert", "3": r"legal\s*proceedings", "4": r"(mine\s*safety|submission|\(?removed|\[?reserved)",
    "5": r"market", "6": r"(selected|\[?reserved)", "7": r"management", "7A": r"quantitative", "8": r"financial\s*statements",
}
ANSWER = re.compile(r"^(none|not applicable|n/a|inapplicable)\.?$", re.I)


def heading_item(line: str) -> str | None:
    m = HEAD.match(line)
    if not m:
        return None
    item = (m.group(1) + (m.group(2) or "")).upper()
    if len(line) > 160:
        # A long line is a heading only when the item's own title follows the number
        # ("Item 1A. Risk Factors. The Company qualifies ..."), not a sentence that starts with "Item 7".
        title = TITLES.get(item)
        if not title or not re.match(r"[\s.:\-–—]*" + title, line[m.end():m.end() + 60], re.I):
            return None
    return item


def is_toc(lines: list[str], i: int, item: str) -> bool:
    """A table-of-contents entry ends with a page number, or is followed by another item heading
    with nothing but short title-like lines in between (real sections have content, even just "None")."""
    if re.search(r"\s\d{1,3}(\s*[-–]\s*\d{1,3})?$", lines[i]) and len(lines[i]) < 140:
        return True
    for j in range(i + 1, min(i + 5, len(lines))):
        line = lines[j]
        if heading_item(line):
            return True
        if PAGE_NOISE.match(line):
            continue
        title = TITLES.get(item)
        if j == i + 1 and title and len(line) < 200 and re.match(title, line, re.I):
            continue  # the heading's title on its own line ("Item 7." / "Management's Discussion ...")
        if ANSWER.match(line) or len(line) >= 60 or line.rstrip().endswith((".", ":")):
            return False
    return False


# Section end rule (PLAN.md "Exact definitions", Section end): a section ends at its last content line,
# excluding trailing page numbers, "Table of Contents" lines, running headers and separator lines.
PAGE_MARK = re.compile(
    r"^(\d{1,3}\.|[a-z]{1,2}-\d{1,3}"  # "44."  "K-29"  "F-3"
    r"|.{0,60}\bform 10-k\b.{0,20}?\s\d{1,3}"  # "2024 FORM 10-K 33", "Goldman Sachs 2020 Form 10-K 111"
    r"|\d{1,3}\s.{0,60}\bform 10-k\b.{0,30})$",  # "24 2024 FORM 10-K"
    re.I,
)
SEPARATOR = re.compile(r"^[\s_\-–—=*.·•~]{3,}$")


def header_like(line: str) -> bool:
    """Short, title-like line (no closing punctuation): what a running header usually looks like."""
    return (len(line) <= 80 and len(re.findall(r"[a-z]", line, re.I)) >= 3
            and not re.search(r"[.:;,!?)]$", line) and not ANSWER.match(line))


def running_header(line: str, repeated: Counter) -> bool:
    """A short line printed on many pages, such as "Alphabet Inc." or the company name."""
    return (len(line) <= 80 and len(re.findall(r"[a-z]", line, re.I)) >= 3
            and not ANSWER.match(line) and repeated[line] >= 10)


def is_page_break_line(line: str, repeated: Counter) -> bool:
    return bool(PAGE_NOISE.match(line) or PAGE_MARK.match(line) or SEPARATOR.match(line) or running_header(line, repeated))


def trim_end(lines: list[str], start: int, end: int, repeated: Counter) -> int:
    """Drop the page-break block at the end of a section: page numbers, footers, "Table of Contents",
    separators, and running headers (title-like lines that repeat, or that come after a page number)."""
    run = end
    while run > start and (is_page_break_line(lines[run], repeated) or header_like(lines[run])):
        run -= 1
    # lines run+1..end are all page-break or title-like lines; cut at the first real page-break line among them
    for i in range(run + 1, end + 1):
        if is_page_break_line(lines[i], repeated):
            return i - 1
    return end


def find_section(lines: list[str], heads: list[tuple[int, str]], item: str, repeated: Counter):
    starts = [i for i, it in heads if it == item and not is_toc(lines, i, item)]
    if not starts:
        return None
    start = starts[0]
    # The table of contents is always before the real heading, so the next heading of another item ends the section.
    nxt = next((i for i, it in heads if i > start and it != item), len(lines))
    end = nxt - 1
    return start, trim_end(lines, start, end, repeated)


LEAD = re.compile(
    r"^(?:part\s+[iv]+\W*)?(?:items?\s*\d{1,2}\s?[a-c]?\W*)?"
    r"(?:risk\s*factors|cyber\s*security|legal\s*proceedings|management.{0,100}?operations(?:\s*\(MD&A\))?)?[\s.:\-–—]*",
    re.I,
)


def section_body(lines: list[str], start: int, end: int) -> str:
    """Section text without its heading words, including any text that shares the heading's line."""
    return LEAD.sub("", " ".join(lines[start : end + 1]), count=1)


def classify(item: str, body: str) -> str:
    if item in ("1A", "1C") and NOT_REQUIRED.search(body[:400]) and len(body) < 1500:
        return "not-required"
    if len(body) < 700 and POINTER.search(body):
        return "pointer"
    return "present"


# Hand-drafted entries for cross-reference-index layouts, where items have no "Item N" headings.
# start/endBefore are regular expressions matched against whole lines; "occurrence" picks the nth match;
# "lines" takes that many lines instead of ending before a heading.
XREF = "Cross-reference layout: drafted by hand from the filing's Form 10-K cross-reference index. "
MANUAL: dict[str, dict[str, dict]] = {
    "GE-2024-12-31": {
        "1A": {"start": r"^RISK FACTORS\. ", "endBefore": r"^LEGAL PROCEEDINGS\. ", "note": XREF + "Index: pages 26-33."},
        "1C": {"start": r"^CYBERSECURITY\. ", "endBefore": r"^RISK FACTORS\. ", "note": XREF + "Index: page 25."},
        "3": {"start": r"^LEGAL PROCEEDINGS\. ", "endBefore": r"^MANAGEMENT AND AUDITOR", "note": XREF + "Index: pages 73-74 (a note to the financial statements)."},
        "7": {"start": r"^MANAGEMENT.S DISCUSSION AND ANALYSIS OF FINANCIAL CONDITION AND RESULTS OF OPERATIONS \(MD&A\)\. ",
              "endBefore": r"^OTHER FINANCIAL DATA\.$",
              "note": XREF + "Index: pages 8-24. Ends before 'Other financial data' (Item 5 material, page 24); check the end."},
    },
    "C-2023-12-31": {
        "1A": {"start": r"^RISK FACTORS$", "occurrence": 2, "endBefore": r"^CLIMATE CHANGE AND NET ZERO$",
               "note": XREF + "Index: pages 48-62. The 'Climate change and net zero' section also starts on page 62; check whether it belongs to Item 1A (drafted as not included)."},
        "1C": {"start": r"^1C\. Cybersecurity", "lines": 1, "status": "pointer",
               "note": XREF + "Item 1C has no heading of its own: the index points to pages 55-56 (inside Risk Factors) and 119-121. Drafted as pointer-only under the PLAN.md rule. Mark Wrong if it should be treated another way."},
        "3": {"start": r"^3\. Legal Proceedings", "lines": 1, "status": "pointer", "note": XREF + "The index entry itself says 'See Note 30'."},
        "7": {"start": r"^7\. Management", "lines": 1, "status": "pointer",
              "note": XREF + "MD&A has no item heading and is split across pages 6-30 and 68-129. Drafted as pointer-only under the PLAN.md rule, so Citi's MD&A would get no change score. Mark Wrong if it should be treated another way."},
    },
}


def manual_section(lines: list[str], spec: dict, repeated: Counter):
    hits = [i for i, l in enumerate(lines) if re.search(spec["start"], l)]
    start = hits[spec.get("occurrence", 1) - 1]
    if "lines" in spec:
        return start, start + spec["lines"] - 1
    end = next(i for i in range(start + 1, len(lines)) if re.search(spec["endBefore"], lines[i])) - 1
    return start, trim_end(lines, start, end, repeated)


def draft(f: dict, lines: list[str]) -> dict:
    heads = [(i, it) for i, line in enumerate(lines) if (it := heading_item(line))]
    repeated = Counter(lines)
    sections = {}
    for item in SECTIONS:
        spec = MANUAL.get(f["id"], {}).get(item)
        found = manual_section(lines, spec, repeated) if spec else find_section(lines, heads, item, repeated)
        if found is None:
            note = "No heading found."
            if item == "1C" and f["reportDate"] >= ITEM_1C_REQUIRED_FROM:
                note = "No Item 1C heading found, although Item 1C was required for this year. Check whether the content is under another heading."
            sections[item] = {"status": "absent", "note": note}
            continue
        start, end = found
        body = section_body(lines, start, end)
        status = spec.get("status") if spec and "status" in spec else classify(item, body)
        entry = {
            "status": status,
            "startLine": start,
            "endLine": end,
            "first": lines[start : min(start + 3, end + 1)],
            "last": lines[max(end - 2, start) : end + 1],
            "before": lines[start - 1] if start > 0 else "",
            "after": lines[end + 1] if end + 1 < len(lines) else "",
            "chars": len(body),
        }
        checks = []
        if status == "present" and len(body) < 300 and item != "3":
            checks.append("very short")
        if item in ("1C", "3") and len(body) > 40_000:
            checks.append("very long: may run past the real end")
        if item == "7" and status == "present" and len(body) < 3000:
            checks.append("short for an MD&A")
        if spec:
            entry["note"] = spec["note"]
        elif checks:
            entry["note"] = "Check: " + "; ".join(checks) + "."
        sections[item] = entry
    return {"lineCount": len(lines), "linesSha256": lines_sha256(lines), "sections": sections}


def lines_sha256(lines: list[str]) -> str:
    """Checksum of the extracted lines (joined with newlines, UTF-8). The extension's extractor must produce the same."""
    return hashlib.sha256("\n".join(lines).encode("utf-8")).hexdigest()


def draft_hash(entry: dict) -> str:
    """Same FNV-1a hash as tests/review.html: over JSON.stringify(entry), counted in UTF-16 code units."""
    s = json.dumps(entry, ensure_ascii=False, separators=(",", ":"))
    units = s.encode("utf-16-le")
    h = 0x811C9DC5
    for i in range(0, len(units), 2):
        h ^= units[i] | (units[i + 1] << 8)
        h = (h * 0x01000193) & 0xFFFFFFFF
    return f"{h:08x}"


def review_status(filings: dict) -> str:
    """REVIEWED only when every section has a Correct verdict given on exactly this draft."""
    if not VERDICTS.exists():
        return "UNVERIFIED"
    verdicts = json.loads(VERDICTS.read_text())["verdicts"]
    for fid, f in filings.items():
        for item, entry in f["sections"].items():
            v = verdicts.get(fid, {}).get(item)
            if not v or v["verdict"] != "correct" or v["draftHash"] != draft_hash(entry):
                return "UNVERIFIED"
    return "REVIEWED"


def main() -> int:
    manifest = json.loads(MANIFEST.read_text())
    out = {
        "status": "UNVERIFIED",
        "about": "Expected section boundaries for the Phase 2 test filings, drafted by scripts/draft_boundaries.py and reviewed in tests/review.html. "
        "status is REVIEWED only when every section has a Correct verdict in verdicts.json given on exactly this draft. "
        "Line numbers refer to the text extraction rules in scripts/draft_boundaries.py; linesSha256 is the checksum of each filing's lines. "
        "status: present | not-required (Item 1A or 1C says it is not required or not applicable) | pointer (only points elsewhere; see PLAN.md) | absent.",
        "filings": {},
    }
    for f in manifest["filings"]:
        path = CACHE / f"{f['accession']}_{f['primaryDocument']}"
        if not path.exists():
            print(f"missing {path}: run npm run fetch-filings first", file=sys.stderr)
            return 1
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != f["sha256"]:
            print(f"checksum mismatch for {f['id']}", file=sys.stderr)
            return 1
        out["filings"][f["id"]] = draft(f, extract_lines(data))
    out["status"] = review_status(out["filings"])
    OUT.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
    print(f"wrote {OUT.relative_to(ROOT)} (status {out['status']})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
