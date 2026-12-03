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
out += [f"- Page {t['page']}: {t['what']}" for t in data["todos"]]
out += ["", "## Lines written for this PDF (not in the repo), for review", ""]
out += [f"- Page {f['page']}: {f['text']}" for f in data["framing"]]
out += ["", "## Lines taken from your written challenge and interview answers", ""]
out += [f"- Page {f['page']}: {f['text']}" for f in data.get("interview", [])]
out += ["", "## Internal links to re-create in Canva", "",
        "Nav bar on every page: Home → p" + str(A["cover"]) + ", Featured → p" + str(A["contents"]) +
        ", All Work → p" + str(A["archive"]) + ", About → p" + str(A["about"]) + ", Contact → p" + str(A["contact"]) + ".", "",
        "| From page | Link text | To page |", "|---|---|---|"]
for l in data["links"]:
    if l["label"] in NAV:
        continue
    out.append(f"| {l['from']} ({sec[l['from']]}) | {l['label'][:70]} | {A[l['to']]} |")
open(os.path.join(HERE, "REPORT.md"), "w").write("\n".join(out) + "\n")
print("\n".join(out[:40]))
