# Portfolio PDF export

Builds a 44-page, 16:9 screen PDF of the portfolio from the site's own content
modules (`app/data.ts`, `app/content/**`) plus script excerpts retyped from the
source documents.

```bash
npm install
npm run build
```

`build` runs `generate.mts` (writes `print.html` and resizes every image to its
slot at 200 dpi into `canva-assets/`), `build.mjs` (Chromium render plus an
overflow and broken-image check, `layout-report.txt`) and `postprocess.py`
(bookmarks, link check, `link-report.txt`, page previews). Then run
`python3 report.py` for `REPORT.md`: TODO gaps, lines written for the PDF, and
the internal-link map to re-create in Canva.

Needs Python with `pymupdf` and `Pillow`. Fonts in `fonts/` are static EB
Garamond instances (OFL) so the PDF names the font, which Canva matches to its
own EB Garamond. Keyframes in `sources/` were taken from the films with ffmpeg.
