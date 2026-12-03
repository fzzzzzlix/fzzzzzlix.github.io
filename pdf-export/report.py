"""Writes REPORT.md: page count, size, TODOs, framing lines, and the internal-link map for Canva."""
import json, os
import pymupdf
HERE = os.path.dirname(os.path.abspath(__file__))
data = json.load(open(os.path.join(HERE, "build-data.json")))
pdf = os.path.join(HERE, "Felix_Phan_Portfolio_final.pdf")
doc = pymupdf.open(pdf)
A = data["anchors"]
sec = {p["n"]: p["section"] for p in data["pages"]}
NAV = {"Home", "Featured", "All Work", "About", "Contact"}
out = [
    "# Portfolio PDF report", "",
    f"- Pages: {doc.page_count}",
    f"- File: Felix_Phan_Portfolio_final.pdf, {os.path.getsize(pdf) / 1048576:.1f} MB",
    f"- Bookmarks: {len(doc.get_toc())}",
    f"- External link annotations: {sum(1 for p in doc for l in p.get_links() if l['kind'] == pymupdf.LINK_URI)}",
    f"- Internal links: {sum(1 for p in doc for l in p.get_links() if l['kind'] != pymupdf.LINK_URI)}",
    f"- Images placed: {len(data['manifest'])} (canva-assets/, named p<page>-<slot>)", "",
    "## [TODO] gaps", "",
]
WORDS_BEFORE = 5851  # 35-page edition, counted with wordcount.py before revision 3
import re
html = open(os.path.join(HERE, "print.html")).read()
import html as H
words_after = sum(len(re.findall(r"\w+", H.unescape(re.sub(r"<[^>]+>", " ", b)))) for b in re.findall(r'<main class="sheet-body">(.*?)</main>', html, re.S))
head_extra = [f"- Words on the page: {WORDS_BEFORE} in the 35-page edition, {words_after} now", "", "## Page map", ""]
for pg in data["pages"]:
    head_extra.append(f"- {pg['n']}: {pg['id']} ({pg['section']})")
head_extra += ["", "## Margin annotations on script and storyboard pages, for review", ""]
head_extra += [f"- Page {n['page']}: {n['text']}" for n in data.get("notes", [])]
head_extra += ["", "## [IMAGE] placeholders for Canva", ""]
head_extra += [f"- Page {x['page']}: [IMAGE: {x['desc']}]" for x in data.get("placeholders", [])]
head_extra += ["", "## Story-strip hero panels (my picks, swap in Canva if you prefer)", ""]
head_extra += [f"- Page {x['page']}: {x['src']}" for x in data.get("heroes", [])]
head_extra += ["", "## Content not placed in this edition", "",
  "- Bếp Nhà Haha beat-by-beat lists beyond those named on pages 10 to 13",
  "- Core skills page, Overview page (stats and differentiator), chapter divider descriptor lines",
  "- Mùa Hạ cameo note; BUV creative-idea slide; Little Me team photo and leadership text",
  "- Map 01 photo set (except the scoring sheet and drone shot); MAGGI research stats (74, 82, 15)",
  "- Supporting-case artefacts and long text for TRESemmé, Be Local, and EMPACTS (now one line each)",
  "- Note: the StarX “rule card” image is page 7 of the Sunday We Vibe production pack (Game of the Week, Luật chơi), cropped",
  ""]
out[out.index("## [TODO] gaps"):out.index("## [TODO] gaps")] = head_extra
out += [f"- Page {t['page']}: {t['what']}" for t in data["todos"]]
out += ["", "## Lines written for this PDF (not in the repo), for review", ""]
out += [f"- Page {f['page']}: {f['text']}" for f in data["framing"]]
out += ["", "## Lines taken from your written challenge and interview answers", ""]
out += [f"- Page {f['page']}: {f['text']}" for f in data.get("interview", [])]
out += ["", "## Internal links to re-create in Canva", "",
        "Nav bar on every page: Home → p" + str(A["cover"]) + ", Featured → p" + str(A["write"]) +
        ", All Work → p" + str(A["archive"]) + ", About → p" + str(A["about"]) + ", Contact → p" + str(A["contact"]) + ".", "",
        "| From page | Link text | To page |", "|---|---|---|"]
for l in data["links"]:
    if l["label"] in NAV:
        continue
    out.append(f"| {l['from']} ({sec[l['from']]}) | {l['label'][:70]} | {A[l['to']]} |")
open(os.path.join(HERE, "REPORT.md"), "w").write("\n".join(out) + "\n")
print("\n".join(out[:40]))
