/*
 * Builds pdf-export/print.html from the site's own content modules.
 *
 * Every word comes from app/data.ts, app/content/** or the archived source
 * pages in source-materials/, except the short framing lines in FRAMING below
 * (chapter descriptors, skill sentences), which are listed in the report for
 * review. Missing material renders as a visible [TODO] block.
 *
 * Each page is a fixed 1280 x 720 CSS px sheet (338.7 x 190.5 mm). Images are
 * cropped and resized to their slot at <= 200 dpi by prep_image.py and written
 * to canva-assets/ as p<page>-<slot>.<ext>.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const PUB = join(ROOT, "public");
const SRC = join(HERE, "sources");
const ASSETS = join(HERE, "canva-assets");

const { projects } = await import(join(ROOT, "app/data.ts"));
const { REAL_IMAGES } = await import(join(ROOT, "app/project-images.ts"));
const { SUPPORTING_CASES } = await import(join(ROOT, "app/work/[slug]/supporting-case-data.ts"));
const { about } = await import(join(ROOT, "app/content/about.ts"));
const { contact } = await import(join(ROOT, "app/content/contact.ts"));
const { home } = await import(join(ROOT, "app/content/home.ts"));
const { starx } = await import(join(ROOT, "app/content/cases/starx.ts"));
const { muaHa } = await import(join(ROOT, "app/content/cases/mua-ha.ts"));
const { maggi } = await import(join(ROOT, "app/content/cases/maggi.ts"));
const { littleMe } = await import(join(ROOT, "app/content/cases/little-me.ts"));
const { tresemme } = await import(join(ROOT, "app/content/cases/tresemme.ts"));
const { beLocal } = await import(join(ROOT, "app/content/cases/be-local.ts"));
const { empacts } = await import(join(ROOT, "app/content/cases/empacts.ts"));

type P = (typeof projects)[number];
const byId: Record<string, P> = Object.fromEntries(projects.map((p: P) => [p.id, p]));

/* ------------------------------------------------------------------ */
/* Text helpers                                                        */
/* ------------------------------------------------------------------ */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** **bold** and *italic*, as app/content/render-inline.tsx does. */
const md = (s: string) =>
  esc(s)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>");
const paras = (list: string[], cls = "") => list.map((t) => `<p${cls ? ` class="${cls}"` : ""}>${md(t)}</p>`).join("");
const todo = (what: string) => `<div class="todo"><span>[TODO]</span> ${md(what)}</div>`;
const TODOS: { page: number; what: string }[] = [];
const FRAMING: { page: number; text: string }[] = [];

/* Short framing lines written for this PDF (not in the repo). Listed in the report. */
const frame = (text: string) => {
  FRAMING.push({ page: current, text });
  return md(text);
};

/* Text taken from the owner's written challenge and interview answers (Dec 2026). Listed in the report. */
const INTERVIEW: { page: number; text: string }[] = [];
const said = (text: string) => { INTERVIEW.push({ page: current, text }); return md(text); };

/* QNH treatment (source-materials) */
const QNH_MD = readFileSync(join(ROOT, "source-materials/felix-portfolio-github-baseline-2026-08-07/content/qnh-case-study.md"), "utf8");
const qnhBeat = (id: string) => {
  const m = QNH_MD.match(new RegExp(`^${id.replace(".", "\\.")}\\s+([\\s\\S]*?)(?=\\n\\n\\d\\.\\d|\\n\`\`\`)`, "m"));
  if (!m) throw new Error(`QNH beat ${id} not found`);
  return m[1].trim();
};

/* ------------------------------------------------------------------ */
/* Pages, anchors and images                                           */
/* ------------------------------------------------------------------ */
type Surface = "bone" | "wine" | "plum" | "seam";
type Page = { n: number; id: string; section: string; surface: Surface; html: string };
const pages: Page[] = [];
let current = 0;
const anchors: Record<string, number> = {};
const outline: { level: number; title: string; page: number }[] = [];
const links: { from: number; label: string; to: string }[] = [];

rmSync(ASSETS, { recursive: true, force: true });
mkdirSync(ASSETS, { recursive: true });
const manifest: { file: string; page: number; slot: string; source: string }[] = [];

function srcPath(src: string) {
  if (src.startsWith("sources/")) return join(HERE, src);
  return join(PUB, decodeURI(src));
}

/** Place an image in a slot of w x h CSS px (h = 0 for auto height). */
function img(src: string, slot: string, w: number, h: number, fit: "cover" | "contain" | "pad" = "cover", alt = "", cls = "") {
  const abs = srcPath(src);
  if (!existsSync(abs)) throw new Error(`missing image ${abs}`);
  const ext = extname(abs).toLowerCase() === ".png" ? ".png" : ".jpg";
  const file = `p${String(current).padStart(2, "0")}-${slot}${ext}`;
  const r = spawnSync("python3", [join(HERE, "prep_image.py"), abs, join(ASSETS, file), String(w), String(h), fit], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr);
  const [fw, fh] = r.stdout.trim().split(" ").map(Number);
  manifest.push({ file, page: current, slot, source: src });
  return `<img class="${cls}" src="canva-assets/${file}" width="${fw}" height="${fh}" style="width:${fw}px;height:${fh}px" alt="${esc(alt)}">`;
}
function figure(src: string, slot: string, w: number, h: number, caption: string, fit: "cover" | "contain" = "contain", cls = "") {
  return `<figure class="${cls}">${img(src, slot, w, h, fit, caption)}<figcaption>${md(caption)}</figcaption></figure>`;
}
const a = (to: string, label: string, cls = "") => {
  links.push({ from: current, label: label.replace(/<\/span>\s*<span[^>]*>/g, ", ").replace(/<img[^>]*>/g, "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim(), to });
  return `<a class="${cls}" href="#${to}">${label}</a>`;
};

const NAV = [
  ["Home", "cover"],
  ["Featured", "write"],
  ["All Work", "archive"],
  ["About", "about"],
  ["Contact", "contact"],
] as const;

function page(id: string, section: string, surface: Surface, body: (n: number) => string, level?: number, title?: string) {
  current = pages.length + 1;
  anchors[id] = current;
  if (level) outline.push({ level, title: title ?? section, page: current });
  const html = body(current);
  pages.push({ n: current, id, section, surface, html });
}

/* Placeholders for nav links resolve after all pages exist. */
function renderPage(p: Page) {
  current = p.n;
  const nav = NAV.map(([label, to]) => a(to, label, to === p.id || (to === "archive" && p.id.startsWith("archive")) ? "on" : "")).join("");
  const star = p.surface === "bone" || p.surface === "seam" ? "star-wine" : "star-bone";
  return `<section class="page surface-${p.surface}" id="${p.id}">
  <header class="nav"><span class="brand"><img src="canva-assets/${star}.png" width="14" height="14" alt="">Felix Phan</span><span class="running">${esc(p.section)}</span><nav>${nav}</nav></header>
  <main class="sheet-body">${p.html}</main>
  <footer class="folio"><span>Portfolio 2026</span><span>${p.n}</span></footer>
</section>`;
}

/* Reusable blocks */
const meta = (rows: [string, string][]) =>
  `<dl class="meta">${rows.map(([t, d]) => `<div><dt>${esc(t)}</dt><dd>${md(d)}</dd></div>`).join("")}</dl>`;
const stats = (items: { value: string; unit?: string; label: string }[], cls = "") =>
  `<div class="stats ${cls}">${items.map((s) => `<div><b>${esc(s.value)}${s.unit ? `<sup>${esc(s.unit.trim())}</sup>` : ""}</b><span>${esc(s.label)}</span></div>`).join("")}</div>`;
const quote = (text: string, cls = "") => `<blockquote class="pull ${cls}">${md(text)}</blockquote>`;

/* Annotations in script margins: written for this PDF, listed in the report for review. */
const NOTES: { page: number; text: string }[] = [];
const note = (text: string) => { NOTES.push({ page: current, text }); return md(text); };

/* ------------------------------------------------------------------ */
/* Forms (chapters), status tags                                       */
/* ------------------------------------------------------------------ */
type Status = "Produced" | "Aired" | "Filmed, unreleased" | "Spec script" | "Pitch" | "Academic brief" | "Award";
const tag = (s: Status, cls = "") => `<span class="status ${cls}">${esc(s)}</span>`;
const FORMS = [
  { id: "ch1", name: "Unscripted TV & Formats", line: "Rules, segments, and run-of-show that make real people worth watching." },
  { id: "ch2", name: "Short Film", line: "Small scenes that carry what characters cannot say." },
  { id: "ch3", name: "TVC", line: "One insight, thirty seconds, and a storyboard that is also the script." },
  { id: "ch4", name: "Experience", line: "A physical space written as a visitor’s story." },
];
const CASES: { id: string; form: string; title: string; status: Status }[] = [
  { id: "qnh", form: "ch1", title: "Bếp Nhà Haha Gặp Bếp Cung Đình", status: "Spec script" },
  { id: "starx", form: "ch1", title: "StarX", status: "Produced" },
  { id: "muaha", form: "ch2", title: "Mùa Hạ Của Chúng Tôi", status: "Award" },
  { id: "pnj", form: "ch2", title: "PNJ Mùa Cưới 2024", status: "Pitch" },
  { id: "maggi", form: "ch3", title: "MAGGI Recipe Solution", status: "Academic brief" },
  { id: "cleaning", form: "ch3", title: "Cleaning Frenzy Tết Campaign", status: "Filmed, unreleased" },
  { id: "buv", form: "ch3", title: "BUV Data Science & AI Programme TVC", status: "Pitch" },
  { id: "littleme", form: "ch4", title: "Little Me", status: "Produced" },
];
const caseOf = (id: string) => CASES.find((c) => c.id === id)!;
const formOf = (id: string) => FORMS.find((f) => f.id === caseOf(id).form)!;
const sectionOf = (id: string) => { const f = formOf(id); return `Ch.${f.id.slice(2)} ${f.name}`; };

/* ================================================================== */
/* 1. Cover                                                            */
/* ================================================================== */
page("cover", "Home", "wine", () => `
<div class="cover">
  <div class="cover-text">
    <h1 class="display">FELIX PHAN</h1>
    <p class="cover-role">Scriptwriter &amp; Format Developer</p>
    <p class="cover-year">Portfolio 2026</p>
  </div>
  <img class="cover-star" src="canva-assets/star-silver.png" width="520" height="520" alt="">
</div>`, 1, "Cover");

/* ================================================================== */
/* 2. Hook (About)                                                     */
/* ================================================================== */
page("about", "About", "bone", () => `
<div class="hook">
  <div class="hook-text">
    <blockquote class="hook-quote">“Nhạc của bác không đi đâu cả. Nhạc của bác đợi.”</blockquote>
    <p class="hook-cite">Bếp Nhà Haha Gặp Bếp Cung Đình, Hồi 2.2</p>
    <p class="hook-line">I write formats, scripts, and the rules that make real people worth watching.</p>
    <ul class="credits">
      <li>${a("muaha", `<span class="c-role">Sole script writer, co-director</span><span class="c-title">Mùa Hạ Của Chúng Tôi</span>${tag("Award")}`)}</li>
      <li>${a("starx", `<span class="c-role">Creative Lead and Format Developer</span><span class="c-title">StarX</span>${tag("Produced")}`)}</li>
      <li>${a("qnh", `<span class="c-role">Script writer</span><span class="c-title">Bếp Nhà Haha Gặp Bếp Cung Đình</span>${tag("Spec script")}`)}</li>
    </ul>
    <p class="hook-id">Felix Phan (Nguyễn Phan Thục Hương), Scriptwriter &amp; Format Developer. They/them. Ho Chi Minh City &amp; Hanoi.</p>
  </div>
  <div class="hook-media">${img(about.images[0].src, "portrait", 420, 560, "cover", "Portrait")}</div>
</div>`, 1, "About");

/* 3. What I write: the one contents list (filled after all pages exist) */
page("write", "What I write", "bone", () => "%%WRITE%%", 1, "What I write");

/* ================================================================== */
/* Case opener: wine text panel left, image bleeding the right half    */
/* ================================================================== */
function opener(o: {
  id: string; title: string; role: string; logline: string; rows: [string, string][];
  image: string; fit?: "cover" | "pad"; extra?: string;
}) {
  const c = caseOf(o.id), f = formOf(o.id);
  const firstOfForm = CASES.find((x) => x.form === c.form)!.id === o.id;
  if (firstOfForm) outline.push({ level: 1, title: sectionOf(o.id), page: pages.length + 1 });
  page(o.id, sectionOf(o.id), "seam", () => `
<div class="opener-v2">
  <div class="op-text">
    <p class="op-head"><span class="op-chapter">Chapter ${f.id.slice(2)}, ${esc(f.name)}</span>${tag(c.status, "on-wine")}</p>
    <h1>${md(o.title)}</h1>
    <p class="op-role">${md(o.role)}</p>
    <p class="op-logline">${md(o.logline)}</p>
    ${meta(o.rows)}
    ${o.extra ?? ""}
  </div>
  ${img(o.image, "hero", 640, 672, o.fit ?? "cover", o.title.replace(/\*/g, ""), "bleed")}
</div>`, 2, o.title.replace(/\*/g, ""));
}

/**
 * Script page: screenplay blocks in a left column and craft notes in the
 * margin, each note on the row of the line it names.
 */
type Row = { html: string; n?: string };
function scriptPage(id: string, caseId: string, head: string, rows: Row[], foot = "", title = "Script") {
  page(id, sectionOf(caseId), "bone", () => `
<div class="script-page">
  <p class="step sp-head">${md(head)}</p>
  <div class="sp-grid">
    ${rows.map((r) => `<div class="sp-line">${r.html}</div><div class="sp-note">${r.n ? `<p>${note(r.n)}</p>` : ""}</div>`).join("")}
  </div>
  ${foot}
</div>`, 3, title);
}
const SL = (t: string) => `<p class="slug">${esc(t)}</p>`;
const AC = (t: string) => `<p class="action">${md(t)}</p>`;
const CH = (t: string) => `<p class="char">${esc(t)}</p>`;
const PA = (t: string) => `<p class="paren">${esc(t)}</p>`;
const DI = (t: string) => `<p class="dia">${md(t)}</p>`;
const TR = (t: string) => `<p class="trans">${esc(t)}</p>`;
const CARD = (t: string) => `<p class="card">${esc(t)}</p>`;

/** Storyboard as script: six panels in a 3 x 2 grid, each with its retyped scene text. */
type Panel = { src: string; slug: string; action: string; vo?: string; who?: string };
function boardPage(id: string, caseId: string, head: string, panels: Panel[], notes: string[], w: number, h: number, foot = "") {
  page(id, sectionOf(caseId), "bone", () => `
<div class="board-page">
  <div class="bp-grid">
    ${panels.map((p, i) => `<div class="bp-cell">${img(p.src, `panel-${i + 1}`, w, h, "contain", p.slug)}
      <p class="slug">${esc(p.slug)}</p><p class="action">${md(p.action)}</p>${p.vo ? `<p class="vo"><b>${esc(p.who ?? "V.O.")}</b> ${esc(p.vo)}</p>` : ""}</div>`).join("")}
  </div>
  <div class="bp-notes">
    <p class="step">${md(head)}</p>
    ${notes.map((n) => `<p>${note(n)}</p>`).join("")}
    ${foot}
  </div>
</div>`, 3, "Storyboard script");
}

/* ================================================================== */
/* Ch.1 Unscripted TV & Formats                                        */
/* ================================================================== */
const p35 = byId.P35, p01 = byId.P01;

/* --- Bếp Nhà Haha (QNH) --- */
opener({
  id: "qnh", title: "Bếp Nhà Haha Gặp Bếp Cung Đình", role: p01.role,
  logline: "“Khi sự cảm ơn trở thành một cú scan, làm sao giữ được cử chỉ của con người?”",
  rows: [["Format", "Ăn uống, talkshow, travel; unscripted episode for Quán Nhà Haha"], ["Setting", "Một ngày trên sông Hương, Huế"], ["Year", p01.year]],
  image: REAL_IMAGES.P01.src,
});

scriptPage("qnh-script", "qnh", "Script: Hồi 2.2 and 3.5, from the episode treatment", [
  { html: SL("HỒI 2.2, KHOANG NHẠC, CHIỀU") + AC("Rhymastic được giao nhịp Nhã nhạc. Anh thử map nó như một beat hiện đại, fail."), n: "A modern ear meets a court rhythm: the conflict is tempo, not personality." },
  { html: CH("RHYMASTIC") + DI("Nhạc của em luôn có drop, có hook. Nhạc của bác đi đâu?") },
  { html: CH("NGHỆ NHÂN") + DI("Nhạc của bác không đi đâu cả. Nhạc của bác đợi."), n: "The episode’s theme lands in one line, given to the elder, not the host." },
  { html: AC("Rhymastic im một lúc."), n: "The scene ends on a silence: the cast member learns rather than wins." },
  { html: SL("HỒI 3.5, THUYỀN RỒNG GIỮA SÔNG HƯƠNG, ĐÊM") + AC("Duy Khánh giới thiệu khoảnh khắc bông hoa. Anh KHÔNG nói “scan QR tip cho nghệ nhân”.") },
  { html: CH("DUY KHÁNH") + DI("Đêm nay, nếu tiếng nhạc làm bạn muốn nói điều gì đó, hãy cài bông hoa này, và quét cái mã nhỏ sau cánh hoa. Bông hoa là cho bác. Mã là cho ngân hàng. Cảm ơn ai cần được cảm ơn."), n: "The sponsor beat is written as a gesture: two short sentences split the thanks from the transaction." },
  { html: AC("Khách đầu tiên đứng dậy, cầm bông hoa, trao tận tay nghệ nhân. Camera bắt: gesture vật lý trao tay (long beat). Sau đó scan QR."), n: "Hold on the hand-over; the scan comes after, never before." },
], "", "Script");

const acts = [
  { t: "Hồi 1: Nhịp sai", when: "Sáng đến trưa, bến thuyền", beat: "Cast nhận ra hôm nay là test, không phải tour." },
  { t: "Hồi 2: Học cách tiếp đãi, không phải trình diễn", when: "Chiều, bếp trên thuyền và khoang nhạc", beat: "Cast quyết định không dùng QR standee. Họ sẽ giữ bông hoa vật lý." },
  { t: "Hồi 3: Một cử chỉ mới, không phải chiêu thức mới", when: "Hoàng hôn đến đêm, thuyền Rồng", beat: "BCN hát bốn câu thank-you ngắn, dựa trên câu nhạc nghệ nhân dạy. Không thuyết giáo. Cut to black." },
];
const ARC = [
  { k: "Problem", t: "Cast muốn giúp khách thể hiện sự cảm ơn nghệ nhân." },
  { k: "Bad solution", t: "QR standee ở cửa thuyền. Nghệ nhân: “Nó giống thanh toán hóa đơn.”" },
  { k: "Better solution", t: "Bông hoa vật lý, mã QR nhỏ gắn phía sau cánh hoa." },
  { k: "Brand role", t: "Logo VCB chỉ hiện ở góc khi mã được quét, không trước." },
];
page("qnh-structure", sectionOf("qnh"), "bone", () => `
<h2 class="page-title">Three acts, one day on the river</h2>
<div class="acts-row">${acts.map((ac) => `<div><h3>${esc(ac.t)}</h3><p class="tag">${esc(ac.when)}</p><p class="act-break">${esc(ac.beat)}</p></div>`).join("")}</div>
<h2 class="page-title second">The sponsor as an arc, not an end tag</h2>
<div class="arc-steps">${ARC.map((s, i) => `<div class="arc-step${i === ARC.length - 1 ? " last" : ""}"><p class="k">${esc(s.k)}</p><p>${esc(s.t)}</p></div>${i < ARC.length - 1 ? `<span class="arc-arrow">→</span>` : ""}`).join("")}</div>`, 3, "Structure and sponsor arc");

/* --- StarX --- */
opener({
  id: "starx", title: "StarX", role: p35.role,
  logline: "Ordinary people, no scripted emotion: the rules do all the work.",
  rows: [["Team", "Three-person founding team"], ["Format", "Sunday We Vibe, a weekly sports show; League Map 01, a two-day live event"], ["Year", p35.year]],
  image: starx.map01.event.photos[1].src,
});

scriptPage("starx-script", "starx", "Script: Sunday We Vibe EP01, from the production pack", [
  { html: SL("HỒI 1: MỞ MÀN, COLD OPEN") + AC("Highlight nóng nhất của chính trận này: cắt dồn dập, không lộ ai thắng."), n: "Cold open cut from this episode’s own climax, with the winner hidden." },
  { html: CH("HOST JEREMY (V.O.)") + DI("Sẽ thế nào nếu bạn trở thành người giỏi nhất của một trò chưa ai từng chơi? Không có người chơi mẫu nào để học theo? Chúng tôi làm điều đó tại STARX: chinh phục những thử thách chưa từng có."), n: "The opening question is the brand promise: anyone can be best at a game nobody has played." },
  { html: AC("Host Jeremy phổ biến luật.") + CH("HOST JEREMY") + DI("Vậy nên trận này không chỉ đấu kỹ năng thể thao. Nó đấu cái đầu. Ai cao tay hơn ai."), n: "The rules briefing ends on one line the audience can repeat." },
  { html: SL("HỒI 3: LỘ DIỆN VÀ KẾT QUẢ") + AC("Trước khi công bố đội thắng, từng người chơi bước ra.") + CH("NGƯỜI CHƠI") + DI("Xin chào, mình là [Tên], và mình là số [X] của Đội [màu]."), n: "Two payoffs in one beat: who each number was, then who won, so the emotion does not cool." },
  { html: SL("HỒI PHỤC VÀ KẾT") + CH("V.O.") + DI("Xem đến đây rồi thì bạn không phải là khán giả nữa. Ở STARX không có ranh giới giữa người chơi và người xem, chỉ có người chơi và người chưa chơi. Sunday tới, bạn ở đâu?"), n: "The call to action recasts viewers as players who have not played yet, instead of “follow, subscribe”." },
], "", "Script");

const EP_BAR: [string, string, number][] = [["Hồi 1: Mở màn", "3 phút", 3], ["Hồi 2: Năm ván đấu", "~20 phút", 20], ["Hồi 3: Lộ diện", "5 phút", 5], ["Hồi phục", "3–4 phút", 3.5]];
page("starx-result", sectionOf("starx"), "bone", () => `
<div class="split result sxr">
  <div class="col-text">
    <h2 class="page-title">What Map 01 gave us</h2>
    <p>48 hours in Hồ Tràm: fifteen players, four teams, three locked roles per team (Leader, Operator, Media Creator), and thirteen games.</p>
    ${stats([{ value: "10/10", label: "players would come back" }], "one")}
    <p>The one weak score was mine: explaining the rules. So the next map got a one-page rule card per game, locked before play.</p>
    ${quote("Write rules to be heard, not read.")}
    <p class="step">Sunday We Vibe EP01, episode structure</p>
    <div class="ep-bar">${EP_BAR.map(([h, t, w]) => `<div style="flex:${w}"><b>${esc(h)}</b><span>${esc(t)}</span></div>`).join("")}</div>
  </div>
  <div class="col-media result-media sx">
    ${img("sources/p35-rule-card-crop.png", "rule-card", 384, 420, "contain", "Rule card: Đọc vị đối thủ", "doc-img")}
    <div class="sx-side">
      ${img(starx.map01.event.gamePhotos[1].src, "scoring", 214, 180, "contain", "Map 01 scoring sheet", "doc-img")}
      ${img("sources/p35-recap-title.jpg", "recap", 214, 120, "cover", "Map 01 recap video, title frame")}
      <p class="caption">The rule card for Đọc vị đối thủ, the Map 01 scoring sheet, and the recap video.</p>
      <p class="url">youtube.com/watch?v=wB1Dcjcae8s</p>
    </div>
  </div>
</div>`, 3, "Result");

/* ================================================================== */
/* Ch.2 Short Film                                                     */
/* ================================================================== */
const p02 = byId.P02, p03 = byId.P03, p03s = SUPPORTING_CASES.P03;
opener({
  id: "muaha", title: p02.title, role: "Sole script writer; co-director and co-editor",
  logline: "Two best friends stop speaking over something trivial, with one last summer of school left to say what they never said.",
  rows: [["Team", "Class D5 K60, Yên Hòa"], ["Runtime", "3 min 47 s"], ["Year", p02.year]],
  image: "sources/p02-frame-21.jpg",
});

scriptPage("muaha-script", "muaha", "Script: scenes 3.1, 4.2, and 5, from the shooting script", [
  { html: SL("CẢNH 3.1: HOẠT CẢNH") + AC("02 đi vào nhìn thấy bạn thân của mình (03) đang đứng quay tiktok với vài bạn khác."), n: "The fight is trivial on purpose: the smaller the cause, the bigger what goes unsaid." },
  { html: CH("02") + PA("(bực)") + DI("03! Sao m đi vệ sinh không rủ t!?") },
  { html: AC("Quay focus mặt 03 lặng thinh. Quay focus mặt 02 bực tức. 4 mắt nhìn nhau, không khí gượng ép.") + CARD("Chữ hiện lên màn hình: Mùa hạ của chúng tôi là những khờ dại"), n: "One title card, completed differently in every act, is the film’s spine." },
  { html: SL("CẢNH 4.2: HOẠT CẢNH LÀM HÒA") + AC("03 mở cửa nhà ra, giật mình. 02 đứng trước cửa, mặt chân thành.") + CH("02") + DI("Xin lỗi m nhiều, vì thời gian qua t đã quá trẻ con."), n: "The apology comes at a doorstep: the threshold does the work a speech would." },
  { html: CH("02") + DI("Đáng ra t không nên giận dỗi vô lí như vậy, t-t nhớ m lắm, m tha thứ cho t được không...") + AC("03 mỉm cười."), n: "A stutter in the dialogue, “t-t”, carries the nerves the actor needs." },
  { html: SL("CẢNH 5: OUTRO") + AC("Lớp học trống. 01 kéo khóa balo, đi gần đến cửa lớp, khựng lại, quay lại phía sau nhìn, mỉm cười.") + CARD("Chữ hiện lên màn hình: Mùa hạ của chúng tôi"), n: "The film closes on a look back, not a line." },
], "", "Script");

const muFrames = ["01", "08", "14", "11", "21", "24"];
page("muaha-result", sectionOf("muaha"), "bone", () => `
<div class="split result mu">
  <div class="col-text">
    <h2 class="page-title">Screened at the Yên Hòa graduation showcase</h2>
    ${stats([{ value: "1st", label: "prize for audience engagement" }], "one")}
    <div class="strip six">${muFrames.map((f, i) => img(`sources/p02-frame-${f}.jpg`, `frame-${i + 1}`, 168, 94.5, "cover", `Film frame ${i + 1}`)).join("")}</div>
    <p class="caption">Six frames from the film, in running order.</p>
    <p class="url">Film: facebook.com/toi18k60.thamonghoanien/videos/1063462567710867</p>
    ${quote("A script only half exists on the page: the rest is decided in performance, coverage, and the edit.")}
  </div>
  <div class="col-media pair">
    ${img(muaHa.script.awardFigure.src, "award", 280, 420, "cover", "Award ceremony")}
    ${img(muaHa.script.creditsFigure.src, "credits", 230, 420, "contain", "Production credits", "doc-img")}
  </div>
</div>`, 3, "Result");

opener({
  id: "pnj", title: p03.title, role: p03.role,
  logline: "A grandfather who never proposed tries to give his wife the proposal she never had. The rain ruins everything except the question.",
  rows: [["Team", "Four-person pitch team"], ["Brief", "Wedding season for a jewellery brand, without becoming sentimental or product-led"], ["Year", p03.year]],
  image: REAL_IMAGES.P03.src, fit: "pad",
});

scriptPage("pnj-script", "pnj", "Script: the rain proposal, screenplay pages 4 and 5", [
  { html: SL("NGOẠI. NHÀ ÔNG BÀ, SÂN VƯỜN. ĐÊM") + AC("Ông Long chỉnh lại đầu tóc. Bỗng ông thấy một giọt nước trên vạt áo, ngẩng lên: trời đổ mưa to. Chùm bóng bay rơi khỏi cổng hoa. Bánh ga-tô chảy ra nhão nhoét."), n: "The plan fails on screen, so the proposal has to stand on its own." },
  { html: CH("BÀ NGA") + DI("Ba ông cháu làm gì ngoài trời mưa thế này?") + AC("Bà để ý ông Long đứng dưới cổng hoa, lờ mờ đoán ra ý định. Bà mặc kệ trời mưa, tiến lại.") },
  { html: CH("ÔNG LONG") + DI("Xin lỗi bà. Tôi định làm bà bất ngờ, nhưng lại thành ra thế này."), n: "He apologises before he asks: he owns the failure first." },
  { html: CH("ÔNG LONG") + DI("Dù hơi muộn nhưng tôi vẫn muốn dành cho bà một buổi lễ cầu hôn đúng nghĩa.") + PA("(hắng giọng, lấy ra chiếc nhẫn)") + DI("Lấy anh nhé?"), n: "He switches from “tôi” to “anh”: the voice of a young suitor, fifty years late." },
  { html: TR("BẮT ĐẦU HỒI TƯỞNG.") + CH("BÀ NGA") + PA("(bật cười, mắt rưng rưng)") + DI("Em đồng ý.") + TR("FADE OUT"), n: "She answers in kind, “em”, as the flashback opens on the grass ring of their youth." },
], quote("The product lands harder when a real human decision is allowed to breathe first.", "sp-quote"), "Script");

/* ================================================================== */
/* Ch.3 TVC                                                            */
/* ================================================================== */
const p13 = byId.P13, p07 = byId.P07, p05 = byId.P05;
const p07s = SUPPORTING_CASES.P07, p05s = SUPPORTING_CASES.P05;

current = pages.length + 1; /* so frame() records the opener's page */
opener({
  id: "maggi", title: "MAGGI Recipe Solution", role: p13.role,
  logline: frame("At year’s end, an office worker worn out by work runs into a friend just home from abroad, who shows her the small secret behind every braised dish."),
  rows: [["Format", "30-second ITVC for Tết 2026"], ["Year", p13.year]],
  image: REAL_IMAGES.P13.src, fit: "pad",
  extra: `<p class="op-step">The insight, from 755 coded comments</p>
  <div class="insight-strip">
    <div><p class="k">People on MAGGI</p><p>Price, delivery, product attributes.</p></div>
    <div><p class="k">People on Barona</p><p>Ease, recipes, what they could make.</p></div>
    <div><p class="k">So the script</p><p>Shows convenience cooked, not claimed.</p></div>
  </div>`,
});

boardPage("maggi-board", "maggi", "The script is the storyboard: 12 scenes, 30 seconds. Six shown, lines retyped.", [
  { src: "sources/p13-panel-01.png", slug: "SCENE 1 (3s), HCMC STREET, DUSK", action: "A rides home wearily. Distant office voices.", vo: "Deadline... Q4 target... KPI...", who: "SFX" },
  { src: "sources/p13-panel-02.png", slug: "SCENE 2 (2s), THE ALLEY, YEAR-END FEAST", action: "A slows down: B is helping neighbours season food with a MAGGI bottle." },
  { src: "sources/p13-panel-04.png", slug: "SCENE 4 (2s)", action: "A reaches for powdered seasoning. B stops her with a smile.", vo: "Đừng nêm tay, thử bí quyết của tớ xem!", who: "B (V.O.)" },
  { src: "sources/p13-panel-05.png", slug: "SCENE 5 (3s)", action: "B holds up the bottle. Pride, a sense of home.", vo: "Đây là bảo bối tớ luôn dùng, nhỏ nhưng có võ đó nha", who: "B (V.O.)" },
  { src: "sources/p13-panel-07.png", slug: "SCENE 7 (2s)", action: "B pours MAGGI in; the pot turns into caramelised pork stew with sugarcane." },
  { src: "sources/p13-panel-12.png", slug: "SCENE 12 (2s)", action: "Product and tagline on screen, the feast behind.", vo: "Maggi - Vạn món kho ngon, vạn điều như ý" },
], [
  "Year-end pressure arrives as sound before any face: office voices over a tired ride.",
  "The product enters as a correction between friends, not a claim.",
  "“Nhỏ nhưng có võ”: the benefit in a friend’s slang, the line people repeat.",
  "Two pots, mirrored shots: convenience shown as variety.",
  "The tagline pairs “kho” with a Tết wish, so the dish carries the greeting.",
], 268, 200, quote("Research should earn a creative decision, not sit in a deck no one reopens.", "sp-quote"));

opener({
  id: "cleaning", title: p07.title, role: p07.role,
  logline: "Three bored siblings drag through the pre-Tết clean until the board game’s Clock snaps them into a Đông Hồ-styled game, where every chore becomes a timed mission.",
  rows: [["Format", "30 to 45 second YouTube video, 24 panels"], ["Year", p07.year]],
  image: "/images/cases/p07/p07-onset.jpg",
});

boardPage("cleaning-board", "cleaning", "The script is the storyboard: 24 panels. Six shown, lines retyped.", [
  { src: "sources/p07-panel-02.jpg", slug: "PANEL 2, LIVING ROOM", action: "A dusty, vintage room. The siblings drag through Tết chores.", vo: "Buồn quá!" },
  { src: "sources/p07-panel-06.jpg", slug: "PANEL 6, MEDIUM CLOSE-UP", action: "D looks around, lips slightly parted.", vo: "Tết nhà mình chẳng vuiii" },
  { src: "sources/p07-panel-10.jpg", slug: "PANEL 10, MEDIUM SHOT", action: "The Clock wakes up happily and snaps its finger.", vo: "Cleaning Frenzy time!", who: "TEXT" },
  { src: "sources/p07-panel-11.jpg", slug: "PANEL 11, PAN UP", action: "The siblings turn into Đông Hồ characters, wide-eyed." },
  { src: "sources/p07-panel-14.jpg", slug: "PANEL 14, FOUR FRAMES", action: "Each sibling ready to enter the game.", vo: "Game on", who: "TEXT" },
  { src: "sources/p07-panel-24.jpg", slug: "PANEL 24, TOP DOWN", action: "The Clock nods, fading into the real board game box. Logo and CTA." },
], [
  "Open on the chore nobody films: the pre-Tết clean, not the reunion dinner.",
  "Four complaints in four shots build boredom as rhythm: “Buồn quá”, “Chán quá”, “Mệt quá”, “Tết nhà mình chẳng vuiii”.",
  "The product enters as a character: the Clock starts the game, not a pack shot.",
  "A switch to Đông Hồ art marks the turn from chore to play.",
  "The end card turns the character back into the real box.",
], 268, 175, quote("A written beat means nothing until it becomes a shot.", "sp-quote"));

opener({
  id: "buv", title: p05.title, role: p05.role,
  logline: "A sixteen-year-old freezes in front of a coming wave, until he realises it’s one he can ride.",
  rows: [["Script", "21 scenes in five clusters, 1:32"], ["Year", p05.year]],
  image: REAL_IMAGES.P05.src, fit: "pad",
});

boardPage("buv-board", "buv", "The script is the storyboard: 21 scenes. Six shown, lines retyped.", [
  { src: "sources/p05-panel-01.jpg", slug: "SCENE 1 (5s), CLASSROOM", action: "A sits in class, tense. VR news pops up around him. SFX: clock ticking.", vo: "The Industrial Revolution 5.0 are landing…" },
  { src: "sources/p05-panel-03.jpg", slug: "SCENE 3 (4s), EXTREME CLOSE-UP", action: "The tsunami wave reflected in A’s eyes splits in half.", vo: "… and offer more opportunities than ever before…" },
  { src: "sources/p05-panel-04.jpg", slug: "SCENE 4 (3s), PROFILE", action: "A, hesitating, touches the water wall. Match cut to scene 5.", vo: "It’s time for you to catch the futuristic wave…" },
  { src: "sources/p05-panel-11.jpg", slug: "SCENE 11 (1.5s), OVERHEAD", action: "A’s hand opens the lab door.", vo: "We open up for the new future." },
  { src: "sources/p05-panel-14.jpg", slug: "SCENE 14 (6s), SCREEN IN SCREEN", action: "A satellite signals data waves; a giant hand reaches to grab it.", vo: "And innovate both the systems and your own capabilities." },
  { src: "sources/p05-panel-16.jpg", slug: "SCENE 16 (6s), COWBOY SHOT", action: "On stage, A directs the VR waves with both hands.", vo: "The future of leading the futuristic wave." },
], [
  "A ticking clock under scene 1 sets pressure before any line is spoken.",
  "One V.O. sentence breaks across shots, so the line builds like the wave.",
  "The touch in scene 4 is the turn: fear becomes a choice.",
  "Hands carry the arc: touching the wave, opening the door, reaching for the satellite.",
  "The wave returns at the end as something he conducts.",
], 268, 152, quote("Written to survive a pitch room, not just look good on a page.", "sp-quote"));

/* ================================================================== */
/* Ch.4 Experience                                                     */
/* ================================================================== */
const p22 = byId.P22;
const ex = littleMe.experienceDesign;
opener({
  id: "littleme", title: "Little Me", role: p22.role,
  logline: "A self-paced exhibition where students could look at their own stress without ever having to say it out loud.",
  rows: [["Partners", "RMIT Diversity & Inclusion Office, Wellbeing, Student Life, Current Media Club, and RMIT artists"], ["Venue", "RMIT Hanoi Industry and Innovation Hub, 3 to 5 April 2024"], ["Build", "Six months of planning; 18 million VND raised"]],
  image: "/images/p22-draw.jpg",
});

/* Floor plan (legend cropped off) with the visitor's feeling per zone. Positions in % of the cropped plan. */
const FP_CROP = { x: 20, y: 40, w: 1740, h: 850 };
const ZONES: [string, number, number][] = [
  ["Welcomed", 964, 577], ["Accompanied", 632, 636], ["Nostalgic", 171, 737], ["Playful", 422, 487],
  ["Reflective", 878, 456], ["Seen", 1307, 139], ["Safe to pause", 155, 108], ["Calm", 1531, 451], ["Supported", 1260, 577],
];
page("littleme-journey", sectionOf("littleme"), "bone", () => `
<div class="lm">
  <div class="lm-plan">
    <h2 class="page-title">The visitor’s story, zone by zone</h2>
    <div class="fp">${img("sources/p22-floorplan-crop.png", "floor-plan", 740, 361, "contain", "Little Me floor plan", "doc-img")}
      ${ZONES.map(([t, x, y]) => `<span class="fp-tag" style="left:${(((x - FP_CROP.x) / FP_CROP.w) * 100).toFixed(1)}%;top:${(((y - FP_CROP.y) / FP_CROP.h) * 100).toFixed(1)}%">${frame(t)}</span>`).join("")}
    </div>
    <div class="strip six-tall">${["1", "7", "13"].map((t, i) => img(`sources/p22-jar-${t}.jpg`, `jar-${i + 1}`, 118, 140, "cover", "Calm Jar clip frame")).join("")}${["0.5", "2.8", "5.2"].map((t, i) => img(`sources/p22-setup-${t}.jpg`, `setup-${i + 1}`, 118, 140, "cover", "Set-up clip frame")).join("")}</div>
  </div>
  <div class="lm-side">
    <p class="step">Why an exhibition</p>
    <p>${said("A talk, a booth, a panel: all proven. But would a student having a hard month walk up to a booth and say so? So I chose the format with no template.")}</p>
    <p>${said("For the university, the risk was a painful memory. So we built a response procedure for distressed visitors and checked every contributed piece before display.")}</p>
    ${stats(littleMe.results.resultsStat.items, "two")}
    ${quote(said("People do not sneak friends into something that was just okay."))}
  </div>
</div>`, 3, "Journey and result");

/* ================================================================== */
/* Research behind the writing                                         */
/* ================================================================== */
const p20 = byId.P20, p31 = byId.P31, p25 = byId.P25;
current = pages.length + 1;
const RESEARCH: { id: string; p: P; title: string; status: Status; src: string; line: string }[] = [
  { id: "tresemme", p: p20, title: "TRESemmé Vietnam", status: "Academic brief", src: REAL_IMAGES.P20.thumb ?? REAL_IMAGES.P20.src, line: frame("Audience research that found the story angle: “Step up your hair game at home”.") },
  { id: "belocal", p: p31, title: "Be Local", status: "Academic brief", src: beLocal.images.workflow, line: frame("A seven-person venture held together by one workflow, the scaffolding a writers’ room runs on.") },
  { id: "empacts", p: p25, title: "EMPACTS", status: "Produced", src: "/images/cases/p25/p25-event.jpg", line: frame("A 54-member community for social enterprise that had to explain itself in public.") },
];
page("research", "Research behind the writing", "bone", () => `
<h2 class="page-title">Research behind the writing</h2>
<div class="research">${RESEARCH.map((r) => `<div id="${r.id}" class="r-card">${img(r.src, `r-${r.id}`, 352, 220, "cover", r.title)}
  <p class="r-head"><span class="r-title">${esc(r.title)}</span>${tag(r.status)}</p><p class="r-role">${esc(r.p.role)}, ${esc(r.p.year)}</p><p class="r-line">${r.line}</p></div>`).join("")}</div>`, 1, "Research behind the writing");
for (const r of RESEARCH) anchors[r.id] = anchors.research;

/* ================================================================== */
/* All work: two pages, grouped by the site's category filters         */
/* ================================================================== */
const CASE_ANCHOR: Record<string, string> = { P35: "starx", P01: "qnh", P02: "muaha", P03: "pnj", P13: "maggi", P07: "cleaning", P05: "buv", P22: "littleme", P20: "research", P31: "research", P25: "research" };
const CATEGORY_ORDER = ["Creative Content", "Culture & Editorial", "Event & Production", "Sustainability & Advocacy", "Strategy & Research", "Project Management"];
const yearNum = (y: string) => Number((y.match(/\d{4}/g) ?? ["0"]).slice(-1)[0]);
const groups = CATEGORY_ORDER.map((c) => ({
  cat: c,
  items: projects.filter((p: P) => CATEGORY_ORDER.find((k) => p.tags.includes(k)) === c)
    .sort((x: P, y: P) => Number(!!CASE_ANCHOR[y.id]) - Number(!!CASE_ANCHOR[x.id]) || yearNum(y.year) - yearNum(x.year)),
})).filter((g) => g.items.length);
const thumbOf = (p: P) => { const im = REAL_IMAGES[p.id]; return im ? im.poster ?? im.thumb : null; };
const card = (p: P, tw: number, th: number) => {
  const t = thumbOf(p);
  const linked = CASE_ANCHOR[p.id];
  const inner = `${t ? img(t, `card-${p.id.toLowerCase()}`, tw, th, "cover", p.title) : `<span class="plate" style="width:${tw}px;height:${th}px"><img src="canva-assets/star-bone.png" width="24" height="24" alt=""></span>`}
    <span class="card-text"><span class="card-title">${esc(p.title)}</span>${linked ? `<span class="card-go">See page %%PAGE:${linked}%% →</span>` : `<span class="card-role">${esc(p.role)}</span>`}<span class="card-meta">${esc(p.year)}</span></span>`;
  return `<div class="card">${linked ? a(linked, inner, "card-link") : `<div class="card-link">${inner}</div>`}</div>`;
};
const catBar = (on: string[]) => `<p class="cat-bar">${groups.map((g) => `<span class="${on.includes(g.cat) ? "on" : ""}">${esc(g.cat)} <sup>${g.items.length}</sup></span>`).join("")}</p>`;
page("archive", "All Work", "bone", () => `
<div class="archive-head"><h1 class="h1-small">All work</h1>${catBar([groups[0].cat])}</div>
<h2 class="cat">${esc(groups[0].cat)}</h2>
<div class="cards four">${groups[0].items.map((p: P) => card(p, 120, 90)).join("")}</div>`, 1, "All work");
page("archive-2", "All Work", "bone", () => `
<div class="archive-head"><h1 class="h1-small">All work</h1>${catBar(groups.slice(1).map((g) => g.cat))}</div>
<div class="cat-cols">${groups.slice(1).map((g) => `<div><h2 class="cat">${esc(g.cat)}</h2><div class="cards one">${g.items.map((p: P) => card(p, 64, 48)).join("")}</div></div>`).join("")}</div>`);

/* ================================================================== */
/* Contact                                                             */
/* ================================================================== */
const email = contact.channels.find((c: any) => c.kind === "Email").value;
const linkedin = contact.channels.find((c: any) => c.kind === "LinkedIn").value;
page("contact", "Contact", "wine", () => `
<div class="cover contact">
  <div class="cover-text">
    <h1>${esc(contact.hero.title)}</h1>
    <dl class="meta big">
      <div><dt>Email</dt><dd>${esc(email)}</dd></div>
      <div><dt>LinkedIn</dt><dd>${esc(linkedin)}</dd></div>
    </dl>
    <p class="muted">Felix Phan, Scriptwriter &amp; Format Developer. Legal name Nguyễn Phan Thục Hương. They/them.</p>
  </div>
  <img class="cover-star" src="canva-assets/star-silver.png" width="420" height="420" alt="">
</div>`, 1, "Contact");

/* ================================================================== */
/* What I write: forms, their cases, and the rest of the book          */
/* ================================================================== */
const writePage = pages.find((p) => p.id === "write")!;
current = writePage.n;
writePage.html = `
<h1 class="h1-small">What I write</h1>
<div class="forms">${FORMS.map((f) => `<div class="form">
  <p class="form-ch">Chapter ${f.id.slice(2)}</p>
  <h2>${esc(f.name)}</h2>
  <p class="form-line">${frame(f.line)}</p>
  <ul class="form-cases">${CASES.filter((c) => c.form === f.id).map((c) => `<li>${a(c.id, `<span class="fc-title">${esc(c.title)}</span><span class="fc-page">${anchors[c.id]}</span>`)}${tag(c.status)}</li>`).join("")}</ul>
</div>`).join("")}</div>
<ul class="write-more">
  <li>${a("research", `<span>Research behind the writing</span><span>${anchors.research}</span>`)}</li>
  <li>${a("archive", `<span>All work, ${projects.length} projects by category</span><span>${anchors.archive}</span>`)}</li>
  <li>${a("contact", `<span>Contact</span><span>${anchors.contact}</span>`)}</li>
</ul>`;

/* ================================================================== */
/* Write                                                               */
/* ================================================================== */
outline.sort((x, y) => x.page - y.page || x.level - y.level);
for (const s of ["star-silver.png", "star-wine.png", "star-bone.png"]) {
  writeFileSync(join(ASSETS, s), readFileSync(join(SRC, s)));
}
let body = pages.map(renderPage).join("\n");
body = body.replace(/%%PAGE:([a-z0-9-]+)%%/g, (_, id) => String(anchors[id]));
for (const l of links) l.label = l.label.replace(/%%PAGE:([a-z0-9-]+)%%/g, (_, id) => String(anchors[id]));
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>Felix Phan, Portfolio 2026</title>
<link rel="stylesheet" href="print.css">
</head><body>
${body}
</body></html>`;
writeFileSync(join(HERE, "print.html"), html);
writeFileSync(join(HERE, "build-data.json"), JSON.stringify({ anchors, outline, links, todos: TODOS, framing: FRAMING, interview: INTERVIEW, notes: NOTES, manifest, pages: pages.map((p) => ({ n: p.n, id: p.id, section: p.section })) }, null, 2));
console.log(`pages: ${pages.length}, images: ${manifest.length}, todos: ${TODOS.length}`);
