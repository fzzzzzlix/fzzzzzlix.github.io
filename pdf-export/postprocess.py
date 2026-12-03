"""Adds bookmarks, checks links, and renders page previews.

1. Writes the PDF outline (bookmarks) from build-data.json.
2. Removes any external (URI) link annotation; there should be none.
3. Checks that every internal link lands on the page its anchor names.
4. Renders every page to previews/page-NN.png for visual review.
Output: Felix_Phan_Portfolio_final.pdf and link-report.txt.
"""
import json
import os
import sys

import pymupdf

HERE = os.path.dirname(os.path.abspath(__file__))
data = json.load(open(os.path.join(HERE, "build-data.json")))
doc = pymupdf.open(os.path.join(HERE, "Felix_Phan_Portfolio.pdf"))
expected_pages = len(data["pages"])
if doc.page_count != expected_pages:
    sys.exit(f"page count {doc.page_count} != generated sheets {expected_pages}")

# 1. Bookmarks
doc.set_toc([[o["level"], o["title"], o["page"]] for o in data["outline"]])

# 2 + 3. Links
lines, external, bad = [], 0, 0
anchors = data["anchors"]
expected = {}  # (from_page, label) -> target page
for l in data["links"]:
    expected.setdefault(l["from"], []).append(anchors[l["to"]])
for pno in range(doc.page_count):
    page = doc[pno]
    targets = []
    for link in page.get_links():
        if link["kind"] == pymupdf.LINK_URI:
            page.delete_link(link)
            external += 1
        elif link["kind"] in (pymupdf.LINK_GOTO, pymupdf.LINK_NAMED):
            dest = link.get("page", -1) + 1
            if link["kind"] == pymupdf.LINK_NAMED:
                dest = doc.resolve_names().get(link.get("nameddest") or link.get("name"), {}).get("page", -2) + 1
            targets.append(dest)
    want = sorted(expected.get(pno + 1, []))
    got = sorted(targets)
    if want != got:
        bad += 1
        lines.append(f"page {pno + 1}: expected targets {want}, found {got}")
lines.insert(0, f"external link annotations removed: {external}; pages with link mismatches: {bad}")
open(os.path.join(HERE, "link-report.txt"), "w").write("\n".join(lines) + "\n")
print(lines[0])

out = os.path.join(HERE, "Felix_Phan_Portfolio_final.pdf")
doc.save(out, garbage=4, deflate=True, clean=True)
print(f"wrote {out}: {doc.page_count} pages, {os.path.getsize(out) / 1048576:.1f} MB")

# 4. Previews
prev = os.path.join(HERE, "previews")
import shutil
shutil.rmtree(prev, ignore_errors=True)
os.makedirs(prev, exist_ok=True)
for pno in range(doc.page_count):
    doc[pno].get_pixmap(dpi=72).save(os.path.join(prev, f"page-{pno + 1:02d}.png"))
