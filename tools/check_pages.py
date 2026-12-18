"""Check the staged GitHub Pages artifact offline, including its project URL prefix."""

import argparse
import csv
import json
from html import escape
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit
from xml.etree import ElementTree
from zipfile import ZipFile

SITE = "https://soorathep.github.io/course-2182209/"
BASE = SITE + "classic/"          # the earlier lesson site, kept under classic/
DRAFT = "teaching/2182209/2027-draft"
PORTAL = "https://semiconductor-chemistry-2182209.soorathep-k.chatgpt.site"
CLASSES = range(1, 15)
DOCS = ("downloads/Course_Syllabus.docx", "downloads/Student_Workbook_Classes_01_14.docx")


def workbook(number):
    return f"downloads/worksheet-{number:02}.pdf"


def dataset(number):
    return f"datasets/class_{number:02}_teaching_data.csv"


def require(condition, message):
    if not condition:
        raise ValueError(message)


class Page(HTMLParser):
    """Collect destinations, fragment targets and displayed column labels."""
    def __init__(self, filename, address):
        super().__init__()
        self.links = set()
        self.targets = set()
        self.headers = []
        self.cell = None
        self.address = address
        self.feed(filename.read_text(encoding="utf-8"))
        self.close()

    def handle_starttag(self, tag, attrs):
        fields = dict(attrs)
        if tag == "th":
            self.cell = []
        for key in ("id", "name") if tag == "a" else ("id",):
            if fields.get(key):
                self.targets.add(fields[key])
        for key in ("href", "src", "poster", "action"):
            if key in fields and fields[key] is not None:
                self.links.add((tag, key, urljoin(self.address, fields[key])))

    def handle_data(self, text):
        if self.cell is not None:
            self.cell.append(text)

    def handle_endtag(self, tag):
        if tag == "th" and self.cell is not None:
            self.headers.append("".join(self.cell).strip())
            self.cell = None


def public_files(root):
    classic = {"index.html", "course.css", "catalog.js", "favicon.svg", "demo.html", "downloads/2182209-exit-ticket-slides.pdf", "downloads/2182209-exit-ticket-slides.pptx", *DOCS}
    for n in CLASSES:
        classic.update((f"lessons/{n}/index.html", workbook(n), dataset(n), f"qr/exit-ticket-{n:02d}.png"))
    draft = Path(__file__).resolve().parents[1] / DRAFT
    expected = {".nojekyll", "index.html", *("classic/" + name for name in classic),
                *(p.relative_to(draft.parents[2]).as_posix() for p in draft.rglob("*") if p.is_file())}
    require(root.is_dir() and not root.is_symlink(), f"Invalid output directory: {root}")
    actual = set()
    for path in root.rglob("*"):
        require(not path.is_symlink(), f"Output contains symlink: {path}")
        if path.is_file():
            actual.add(path.relative_to(root).as_posix())
    require(expected == actual,
            f"Public inventory mismatch. Missing: {sorted(expected-actual)}; unexpected: {sorted(actual-expected)}")
    return actual


def resolve_links(pages, files):
    origin = urlsplit(SITE)
    for filename, page in pages.items():
        for tag, _, url in page.links:
            parts = urlsplit(url)
            if parts.scheme == "data" and tag in ("img", "source"):
                continue
            if parts.scheme in ("mailto", "tel") and tag == "a":
                continue
            require(parts.scheme in ("http", "https") and parts.netloc, f"{filename}: invalid link {url[:160]}")
            if parts.hostname != origin.hostname:
                continue
            require(parts.netloc == origin.netloc and parts.scheme == origin.scheme and parts.path.startswith(origin.path),
                    f"{filename}: link escapes course Pages prefix: {url}")
            relative = unquote(parts.path[len(origin.path):])
            if not relative or relative.endswith("/"):
                relative += "index.html"
            require(relative in files, f"{filename}: missing file for {url}")
            fragment = unquote(parts.fragment)
            if fragment and relative in pages:
                require(fragment in pages[relative].targets, f"{filename}: missing #{fragment} in {relative}")


def check_downloads(root, page, n):
    root = root / "classic"
    pdf = (root / workbook(n)).read_bytes()
    require(pdf.startswith(b"%PDF-") and pdf.rstrip().endswith(b"%%EOF"), f"Class {n}: damaged PDF")
    with (root / dataset(n)).open(encoding="utf-8-sig", newline="") as stream:
        rows = list(csv.reader(stream, strict=True))
    require(len(rows) >= 2 and rows[0] == page.headers and bool(page.headers),
            f"Class {n}: CSV does not match displayed column headers or has no data")
    require(all(len(row) == len(rows[0]) for row in rows), f"Class {n}: uneven CSV columns")


def check_docs(root):
    root = root / "classic"
    for name in DOCS:
        with ZipFile(root / name) as doc:
            require(doc.testzip() is None, f"{name}: corrupt ZIP entry")
            types = ElementTree.fromstring(doc.read("[Content_Types].xml"))
            require(any(item.get("PartName") == "/word/document.xml" and
                        item.get("ContentType") == "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"
                        for item in types), f"{name}: not a Word document")
            document = ElementTree.fromstring(doc.read("word/document.xml"))
            require(document.tag == "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}document",
                    f"{name}: invalid Word document")


def check_semester(root, pages):
    source = Path(__file__).resolve().parents[1]
    edition = (source / "portal/lib/exit-ticket-edition.ts").read_text(encoding="utf-8")
    questions, _ = json.JSONDecoder().raw_decode(edition.split("const questions = ", 1)[1])
    directory = root / DRAFT
    form = (directory / "exit.html").read_text(encoding="utf-8")
    prompts, _ = json.JSONDecoder().raw_decode(form.split("const questions = ", 1)[1])
    require(questions == prompts and len(set(prompts)) == len(prompts) == 14, "Check the 14 portal and Pages prompts")
    cues, _ = json.JSONDecoder().raw_decode(form.split("const ticketCues = ", 1)[1])
    require(len(cues) == len(prompts), "Each class needs a ticket instruction")
    syllabus = (directory / "start.html").read_text(encoding="utf-8")
    targets = pages[f"{DRAFT}/start.html"].targets
    require({f"clo-{i}" for i in range(1, 6)} <= targets, "Check the five course outcomes")
    with ZipFile(directory / "2182209-Syllabus-S2-2026.docx") as doc:
        require(doc.testzip() is None, "Damaged pre-midterm syllabus")
        syllabus_word = "".join(ElementTree.fromstring(doc.read("word/document.xml")).itertext())
    course_map = (directory / "2182209-CLO-map-S2-2026.pdf").read_bytes()
    require(course_map.startswith(b"%PDF-") and course_map.rstrip().endswith(b"%%EOF"), "Damaged CLO map")
    require({"ticket-form", "f", "feedback"} <= pages[f"{DRAFT}/exit.html"].targets, "Missing ticket or feedback form")
    home = pages[f"{DRAFT}/index.html"]
    base = SITE + DRAFT + "/"
    for n, question in enumerate(questions, 1):
        folders = list(directory.glob(f"{n:02d}-*/"))
        require(len(folders) == 1, f"Class {n}: expected one class folder")
        folder = folders[0]
        key = f"{DRAFT}/{folder.name}/"
        exit_url = f"{base}exit.html?s={n}"
        for url in (exit_url, exit_url + "#feedback", base + folder.name + "/before.html#essentials"):
            require(("a", "href", url) in home.links, f"Class {n}: missing schedule link {url}")
        cue = cues[n - 1]
        require(cue["cue"].strip() and cue["clo"] and set(cue["clo"]) <= {1, 2, 3}, f"Class {n}: invalid ticket cue")
        full_question = question + " " + cue["cue"]
        require(full_question in syllabus_word, f"Class {n}: check the Word syllabus question")
        numbers = ", ".join(map(str, cue["clo"]))
        label = ("CLOs " if len(cue["clo"]) > 1 else "CLO ") + numbers
        require(f"map-{n}" in targets and f'aria-label="Class {n} Exit Ticket, {label}">{numbers}</a>' in syllabus,
                f"Class {n}: check the syllabus mapping")
        for name in ("index.html", "slides.html", "lab.html"):
            content = (folder / name).read_text(encoding="utf-8")
            link = f"../exit.html?s={n}" if name == "index.html" else exit_url
            require(escape(full_question, quote=False) in content and link + '"' in content and
                    (f"Class {n} · {label}" if name == "slides.html" else f"Exit Ticket · {label}") in content,
                    f"Class {n}: inconsistent ticket wording, CLOs or URL in {name}")
        require("essentials" in pages[key + "before.html"].targets, f"Class {n}: missing Essentials")
        recording = json.loads((folder / "narration.json").read_text(encoding="utf-8"))
        for slide in recording["slides"]:
            require((folder / slide["file"]).is_file(), f"Class {n}: missing audio for slide {slide['n']}")


def check(root):
    files = public_files(root)
    pages = {}
    for name in sorted(files):
        if name.endswith(".html"):
            address = SITE + name.removesuffix("index.html")
            pages[name] = Page(root / name, address)
    resolve_links(pages, files)
    check_semester(root, pages)
    home = pages["classic/index.html"]
    for name in DOCS:
        require(("a", "href", BASE + name) in home.links, f"Home: missing download {name}")
    for n in CLASSES:
        path = f"lessons/{n}/"
        require(("a", "href", BASE + path) in home.links, f"Class {n}: missing home link")
        page = pages["classic/" + path + "index.html"]
        demo = f"{BASE}demo.html?lesson={n}"
        required_links = {
            ("a", "href", BASE + workbook(n)),
            ("a", "href", BASE + dataset(n)),
            ("a", "href", demo),
            ("iframe", "src", demo + "&embed=1"),
            ("a", "href", f"{PORTAL}/lessons/{n}#exit-ticket"),
            ("a", "href", f"{PORTAL}/lessons/{n}#teaching-feedback"),
            ("img", "src", BASE + f"qr/exit-ticket-{n:02d}.png"),
            ("a", "href", f"{PORTAL}/instructor"),
        }
        require(required_links <= page.links, f"Class {n}: missing links {sorted(required_links-page.links)}")
        require("exit-ticket" in page.targets, f"Class {n}: missing exit-ticket section")
        check_downloads(root, page, n)
    require(("a", "href", f"{PORTAL}/instructor") in home.links, "Home: missing protected instructor link")
    demo_source = (root / "classic/demo.html").read_text(encoding="utf-8")
    require(f'{PORTAL}/lessons/${{n}}#exit-ticket' in demo_source, "Demo: missing live exit-ticket destination")
    check_docs(root)
    front = f"{DRAFT}/index.html"
    require(front in pages and (SITE + DRAFT + "/") in {u.split("#")[0] for _, _, u in pages["index.html"].links}, "Front page must lead to the Semester 2/2026 classes")
    for name in ("index.html", front, f"{DRAFT}/exit.html"):
        title = (root / name).read_text(encoding="utf-8").partition("<title>")[2].partition("</title>")[0]
        require("Semester 2/2026" in title, f"{name}: wrong academic term in the page title")
    drafts = [name for name in pages if name.startswith(DRAFT + "/") or name == "index.html"]
    for name in drafts:
        require('<meta name="robots" content="noindex">' in (root / name).read_text(encoding="utf-8"), f"{name}: missing noindex")
    linked = {u for _, _, u in pages[front].links}
    require(not any("/classic/lessons/" in u or "/classic/index.html" in u or u.endswith("/classic/") for u in linked), "Semester 2/2026 front page must not link the earlier lesson pages")
    print(f"Passed: {len(files)} approved public files; earlier site under classic/ with 14 lessons, demos, downloads, form links and anchors; front page leads to the Semester 2/2026 classes; {len(drafts)} noindex pages.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="Generated Pages directory, usually _site")
    check(parser.parse_args().output)
