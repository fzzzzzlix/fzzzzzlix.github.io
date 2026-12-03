"""Counts words of visible copy inside each sheet body of print.html."""
import re, sys, html as H
src = open(sys.argv[1] if len(sys.argv) > 1 else "print.html", encoding="utf8").read()
bodies = re.findall(r'<main class="sheet-body">(.*?)</main>', src, re.S)
tot = 0
for i, b in enumerate(bodies, 1):
    t = H.unescape(re.sub(r"<[^>]+>", " ", b))
    n = len(re.findall(r"\w+", t))
    tot += n
print(f"pages {len(bodies)}, words {tot}")
