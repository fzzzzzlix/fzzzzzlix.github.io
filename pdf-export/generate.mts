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
type Surface = "bone" | "wine" | "plum";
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
function img(src: string, slot: string, w: number, h: number, fit: "cover" | "contain" = "cover", alt = "", cls = "") {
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
  ["Featured", "contents"],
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
  const nav = NAV.map(([label, to]) => a(to, label, p.section.startsWith(label) ? "on" : "")).join("");
  const star = p.surface === "bone" ? "star-wine" : "star-bone";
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
const stepTitle = (step: string, title: string) => `<p class="step">${esc(step)}</p><h2>${md(title)}</h2>`;

/* ------------------------------------------------------------------ */
/* Chapters                                                            */
/* ------------------------------------------------------------------ */
type CaseRef = { id: string; title: string; hero: string; excerpt: string };
const CHAPTERS: { id: string; num: string; title: string; line: string; cases: CaseRef[] }[] = [];
const FIFTEEN: { label: string; to: string }[] = [];

/* ================================================================== */
/* 1. Cover                                                            */
/* ================================================================== */
page("cover", "Home", "wine", () => `
<div class="cover">
  <div class="cover-text">
    <h1 class="display">FELIX PHAN</h1>
    <p class="cover-role">Story Architect</p>
    <p class="cover-sub">Scriptwriter - Format Developer</p>
    <p class="cover-year">Portfolio 2026</p>
  </div>
  <img class="cover-star" src="canva-assets/star-silver.png" width="520" height="520" alt="">
</div>`, 1, "Cover");

/* ================================================================== */
/* 2. Overview                                                         */
/* ================================================================== */
const writingCredits = projects.filter((p: P) => /script|writer/i.test(p.role));
page("overview", "Overview", "bone", () => `
<div class="grid-overview">
  <div>
    <h1>Story Architect</h1>
    <p class="lead">${md(about.intro.lead)}</p>
    <p class="lead differentiator">${frame("I am a writer who builds the scaffolding stories run on: beat sheets, segment maps, and run-of-show.")}</p>
    ${paras([about.approach[1]])}
    <div class="two-col small">
      ${about.capability.items.filter((i: string[]) => i[0] === "Build the story").map((i: string[]) => `<div><h3>${esc(i[1])}</h3><p>${md(i[2])}</p></div>`).join("")}
    </div>
  </div>
  <div class="overview-stats">
    ${stats([
      { value: String(writingCredits.length), label: "projects with a script or writing credit" },
      { value: "5", label: "StarX formats and maps developed, one delivered live" },
      { value: "1st", label: "prize for audience engagement, Mùa Hạ Của Chúng Tôi (class collective)" },
    ], "stack")}
    ${todo("Productions shipped: a count of scripts that were produced or aired is not in the repo.")}
  </div>
</div>`, 1, "Overview");
TODOS.push({ page: anchors.overview, what: "Overview: number of productions shipped (produced or aired scripts)" });

/* 3. Contents: filled after all pages exist (placeholder) */
page("contents", "Featured", "bone", () => "%%CONTENTS%%", 1, "Contents");

/* ================================================================== */
/* Chapter opener                                                      */
/* ================================================================== */
function chapterOpener(id: string, num: string, title: string, line: string, cases: [string, string, string][]) {
  page(id, num ? `${num} ${title}` : title, "wine", () => `
<div class="opener">
  ${num ? `<p class="chapter-num">${esc(num.replace("Ch.", "Chapter "))}</p>` : ""}
  <h1>${esc(title)}</h1>
  <p class="lead">${frame(line)}</p>
  <ul class="opener-list">${cases.map(([to, t, role]) => `<li>${a(to, `<span class="t">${esc(t)}</span><span class="r">${esc(role)}</span>`)}</li>`).join("")}</ul>
</div>`, 1, num ? `${num} ${title}` : title);
}

/* Case hero page */
function heroPage(o: {
  id: string; section: string; title: string; image?: string; imageFit?: "cover" | "contain";
  logline: string; rows: [string, string][]; stripItems?: { value: string; unit?: string; label: string }[]; note?: string;
}) {
  page(o.id, o.section, "bone", () => `
<div class="hero">
  <div class="hero-media">${o.image ? img(o.image, "hero", 600, 400, o.imageFit ?? "contain", o.title) : ""}
    ${o.stripItems ? stats(o.stripItems, "four") : ""}</div>
  <div class="hero-text">
    <p class="step">Logline</p>
    <h1>${md(o.title)}</h1>
    <p class="logline">${md(o.logline)}</p>
    ${meta(o.rows)}
    ${o.note ? `<p class="note">${md(o.note)}</p>` : ""}
  </div>
</div>`, 2, o.title.replace(/\*/g, ""));
}

/* Script / excerpt pages that still need the owner's exports */
function excerptTodo(source: string, extra = "") {
  TODOS.push({ page: current, what: `Script excerpt: ${source}` });
  return `<div class="script-sheet pending">
  <p class="step">Script excerpt</p>
  ${todo(`Script excerpt from ${source}. Awaiting the exported document (retyped here as live text).`)}
  ${extra}
</div>`;
}

/* ================================================================== */
/* Ch.1 Format & Show Development                                      */
/* ================================================================== */
const p35 = byId.P35, p01 = byId.P01;
chapterOpener("ch1", "Ch.1", "Format & Show Development", "Game and show formats: concept, segments, rules, and run-of-show.", [
  ["starx", "StarX", p35.role],
  ["qnh", "Bếp Nhà Haha Gặp Bếp Cung Đình", "Script writer, self-initiated episode treatment"],
]);

heroPage({
  id: "starx", section: "Ch.1 StarX", title: "StarX", image: starx.hero.image,
  logline: starx.tension,
  rows: [
    ["Role", p35.role],
    ["Team", "Three-person founding team; live delivery shared across the three founders"],
    ["Timeframe", `${p35.year}; Map 01 ran ${starx.map01.chips[1]}`],
    ["Outcome", "One delivered two-day live event (15 players, 4 teams, 13 games) with recap video, player survey and post-event report."],
  ],
  stripItems: starx.hero.strip,
});
FIFTEEN.push({ label: "StarX", to: "starx" });

page("starx-brief", "Ch.1 StarX", "bone", () => `
<div class="split">
  <div class="col-text">
    ${stepTitle("Brief and constraints", starx.intro.title)}
    ${paras(starx.intro.body.slice(0, 1))}
    ${paras(starx.map01.plan.body.slice(0, 1))}
    <p>${md(starx.map01.intro)}</p>
  </div>
  <div class="col-media pair">
    ${figure(starx.map01.event.gamePhotos[0].src, "map", 225, 300, starx.map01.event.gamePhotos[0].caption, "cover")}
    ${figure(starx.map01.event.gamePhotos[1].src, "scoring", 300, 300, starx.map01.event.gamePhotos[1].caption, "contain")}
  </div>
</div>`, 3, "Brief and constraints");

page("starx-formats", "Ch.1 StarX", "bone", () => `
${stepTitle("Structure: the format lab", "Three product lines, one question")}
<p class="lead narrow">${md(starx.formats.intro)}</p>
<div class="three-col formats">
  ${starx.formats.lines.map((l: any) => `<div>
    ${img(l.logo.src, `logo-${l.id}`, 150, 60, "contain", l.logo.alt, "logo")}
    <h3>${esc(l.name)}</h3><p class="muted">${esc(l.line)}</p>
    ${l.items.map((it: any) => `<p class="tag">${esc(it.tag)}</p><h4>${esc(it.title)}</h4><p>${md(it.text)}</p>`).join("")}
  </div>`).join("")}
</div>`, 3, "Structure: the format lab");

/* Sunday We Vibe EP01 production pack (sources repo), retyped as live text. */
const SWV_FRAME = ["Arrival", "Train", "Challenge", "Battle", "Celebrate", "Recover", "Reconnect", "See You Next Sunday"];
const SWV_ACTS: [string, string, string][] = [
  ["Hồi 1: Mở màn", "3 phút", "Cold open highlight + VO của Host Jeremy → logo STARX → khởi động cùng Coach Anthony → phổ biến luật → công bố hai đội chung cuộc → nộp bảng chiến thuật"],
  ["Hồi 2: Năm ván đấu", "~20 phút", "Năm ván. Xen interview ngắn giữa các ván"],
  ["Hồi 3: Lộ diện & kết quả", "5 phút", "Cao trào kép: lật danh tính từng người, rồi công bố đội vô địch"],
  ["Hồi phục & kết", "3–4 phút", "Sauna, chăm sóc cơ thể, bữa trưa. CTA tham gia StarX Community & bảng xếp hạng mùa giải"],
];
const SWV_ROUNDS: [string, string][] = [
  ["Ván 1", "Làm quen: khán giả học cách chơi trò đoán số"],
  ["Ván 2", "Mỗi đội được chọn đổi chiến thuật hay giữ nguyên (quyết định căng)"],
  ["Ván 3", "Hệ quả của quyết định vừa rồi lộ ra: ai thắng hay thiệt vì đã đổi hoặc giữ"],
  ["Ván 4", "Quyết định cuối cùng, áp lực cao nhất"],
  ["Ván 5", "Ván quyết định"],
];
page("starx-structure", "Ch.1 StarX", "bone", () => `
${stepTitle("Structure: segment map", "Sunday We Vibe EP01, from the production pack")}
<div class="three-col swv">
  <div>
    <h3>Framework, every episode</h3>
    <ol class="flow">${SWV_FRAME.map((f) => `<li>${f}</li>`).join("")}</ol>
    <p class="muted">Mỗi tuần chỉ cần thay chủ đề training, mini challenge, và câu chuyện của tập. Phần còn lại giữ nguyên để series có tính kế thừa.</p>
  </div>
  <div>
    <h3>Episode structure</h3>
    <table class="data">${SWV_ACTS.map(([h, t, c]) => `<tr><th>${h}<span>${t}</span></th><td>${c}</td></tr>`).join("")}</table>
  </div>
  <div>
    <h3>What each round does for the story</h3>
    <table class="data">${SWV_ROUNDS.map(([h, c]) => `<tr><th>${h}</th><td>${c}</td></tr>`).join("")}</table>
    <p class="muted">Ritual line, read word for word by Host Jeremy at the top of every episode: “Chưa ai từng chinh phục sàn đấu này, vậy nên hôm nay, ai cũng có thể là người đỉnh nhất”.</p>
  </div>
</div>`, 3, "Structure: segment map");

page("starx-excerpt", "Ch.1 StarX", "bone", () => `
<div class="split even">
  <div class="script-sheet">
    <p class="step">Script excerpt</p>
    <h2>Game of the week: Đọc vị đối thủ</h2>
    <p class="action">Hai đội mạnh nhất đấu 5 ván. Mỗi đội xếp chiến thuật ra quân cho đối thủ theo, nhưng đối thủ mới là người quyết định ai mang số nào. Ai đọc vị đối phương giỏi hơn, đội đó vô địch.</p>
    <ol class="rules">
      <li>Mỗi đội có 3 người</li>
      <li>Đội A viết ra: “Số 1 ra sân ván nào, số 2 ra sân ván nào...”. Đây là chiến thuật Đội A soạn cho Đội B đánh theo.</li>
      <li>Đội B mới là người quyết định: trong đội mình, ai là số 1, số 2, số 3.</li>
      <li>Vì vậy Đội A không biết mình vừa xếp lịch cho ai, cũng không biết ván này đội mình ai ra trận.</li>
      <li>Khán giả chơi song song trò đoán này: số mấy là ai</li>
      <li>Danh tính thật chỉ lộ ra ở cuối tập, ngay trước khi công bố đội thắng</li>
    </ol>
  </div>
  <div class="script-sheet">
    <p class="slug">HỒI 1: MỞ MÀN, COLD OPEN</p>
    <p class="action">Tập mở bằng đoạn highlight nóng nhất của chính trận này: cắt dồn dập, không lộ ai thắng.</p>
    <p class="char">HOST JEREMY (V.O.)</p>
    <p class="dia">Sẽ thế nào nếu bạn trở thành người giỏi nhất của một trò chưa ai từng chơi? Những trò chưa từng thấy ở bất kỳ sự kiện nào? Không có người chơi mẫu nào để học theo? Chúng tôi làm điều đó tại STARX: chinh phục những thử thách chưa từng có.</p>
    <p class="slug">HỒI 3: LỘ DIỆN VÀ KẾT QUẢ</p>
    <p class="action">Trước khi công bố đội thắng, từng người chơi bước ra:</p>
    <p class="char">NGƯỜI CHƠI</p>
    <p class="dia">Xin chào, mình là [Tên], và mình là số [X] của Đội [màu].</p>
    <p class="action">Khoảnh khắc “à, hóa ra số 1 là người này!” và khoảnh khắc “đội nào thắng” dồn vào cùng một lúc, thay vì tách rời làm nguội cảm xúc.</p>
    <p class="source">Source: Sunday We Vibe EP01 Production Pack, Ep 01 Ver 1.0, author Felix Phan. ${esc(starx.formats.lines[1].items[0].tag)}.</p>
  </div>
</div>`, 3, "Script excerpt");
FIFTEEN.push({ label: "StarX: script excerpt", to: "starx-excerpt" });

page("starx-result", "Ch.1 StarX", "bone", () => `
<div class="split">
  <div class="col-text">
    ${stepTitle("Production result", starx.map01.outcome.title)}
    ${stats(starx.map01.outcome.stats, "four")}
    ${paras(starx.map01.outcome.body)}
    <p class="step">Reflection</p>
    <ul class="lessons">${starx.close.lessons.map((l: string) => `<li>${md(l)}</li>`).join("")}</ul>
  </div>
  <div class="col-media">
    ${figure(starx.map01.event.photos[1].src, "drone", 500, 300, starx.map01.event.photos[1].caption, "cover")}
    ${todo("Recap video keyframes: YouTube blocked the download here. Add 4 to 6 frames from the Map 01 recap.")}
    <p class="url">Recap video: youtube.com/watch?v=wB1Dcjcae8s</p>
  </div>
</div>`, 3, "Production result and reflection");
TODOS.push({ page: anchors["starx-result"], what: "StarX: 4 to 6 keyframes from the Map 01 recap video (YouTube download blocked)" });

/* --- QNH --- */
const qnhSup = SUPPORTING_CASES.P01;
heroPage({
  id: "qnh", section: "Ch.1 Bếp Nhà Haha", title: "Bếp Nhà Haha Gặp Bếp Cung Đình", image: REAL_IMAGES.P01.src,
  logline: "“Khi sự cảm ơn trở thành một cú scan, làm sao giữ được cử chỉ của con người?”",
  rows: [
    ["Role", `${p01.role}; ${p01.publicType.toLowerCase()}`],
    ["Format", "Ăn uống + talkshow + travel, unscripted (Quán Nhà Haha, chặng Huế giả định)"],
    ["Timeframe", p01.year],
    ["Output", p01.output],
  ],
  note: qnhSup.evidenceStatus,
});
FIFTEEN.push({ label: "Bếp Nhà Haha Gặp Bếp Cung Đình", to: "qnh" });

const acts = [
  { t: "Hồi 1: Nhịp sai", en: "The Wrong Rhythm", when: "Sáng đến trưa, bến thuyền", beats: ["1.1", "1.3", "1.5"] },
  { t: "Hồi 2: Học cách tiếp đãi, không phải trình diễn", en: "Learning to Host, Not Perform", when: "Chiều, bếp trên thuyền và khoang nhạc", beats: ["2.4", "2.5", "2.6"] },
  { t: "Hồi 3: Một cử chỉ mới, không phải chiêu thức mới", en: "A New Gesture, Not a Gimmick", when: "Hoàng hôn đến đêm, thuyền Rồng giữa sông Hương", beats: ["3.1", "3.3", "3.7"] },
];
page("qnh-structure", "Ch.1 Bếp Nhà Haha", "bone", () => `
${stepTitle("Structure: beat sheet", "Ba hồi, một ngày trên sông")}
<p class="muted narrow">${md(qnhSup.deck.split(". ").slice(1, 2).join("") + ".")} Selected beats from the treatment, in the original Vietnamese.</p>
<div class="three-col beats">
  ${acts.map((ac) => `<div><h3>${esc(ac.t)}</h3><p class="tag">${esc(ac.en)}, ${esc(ac.when)}</p>
    ${ac.beats.map((b) => `<p class="beat"><span>${b}</span>${md(qnhBeat(b))}</p>`).join("")}</div>`).join("")}
</div>`, 3, "Structure: beat sheet");

page("qnh-excerpt", "Ch.1 Bếp Nhà Haha", "bone", () => `
<div class="split wide-left">
  <div class="script-sheet">
    <p class="step">Script excerpt</p>
    <h2>Hai cảnh từ Hồi 2 và Hồi 3</h2>
    <p class="slug">HỒI 2.2, KHOANG NHẠC, CHIỀU</p>
    <p class="action">Rhymastic được giao nhịp Nhã nhạc. Anh thử map nó như một beat hiện đại, fail.</p>
    <p class="char">RHYMASTIC</p><p class="dia">Nhạc của em luôn có drop, có hook. Nhạc của bác đi đâu?</p>
    <p class="char">NGHỆ NHÂN</p><p class="dia">Nhạc của bác không đi đâu cả. Nhạc của bác đợi.</p>
    <p class="action">Rhymastic im một lúc.</p>
    <p class="slug">HỒI 3.5, THUYỀN RỒNG GIỮA SÔNG HƯƠNG, ĐÊM</p>
    <p class="action">Duy Khánh giới thiệu khoảnh khắc bông hoa. Anh KHÔNG nói “scan QR tip cho nghệ nhân”.</p>
    <p class="char">DUY KHÁNH</p><p class="dia">Đêm nay, nếu tiếng nhạc làm bạn muốn nói điều gì đó, hãy cài bông hoa này, và quét cái mã nhỏ sau cánh hoa. Bông hoa là cho bác. Mã là cho ngân hàng. Cảm ơn ai cần được cảm ơn.</p>
    <p class="action">${md(qnhBeat("3.6"))}</p>
  </div>
  <div class="col-text segment">
    <p class="step">Structure: sponsor arc</p>
    <h3>Tích hợp VCB DigiBank như một arc, không phải tag cuối</h3>
    <ol class="arc">
      <li><b>Problem</b> Cast muốn giúp khách thể hiện sự cảm ơn nghệ nhân.</li>
      <li><b>Bad solution</b> QR standee ở cửa thuyền: “Nó giống thanh toán hóa đơn.”</li>
      <li><b>Pushback</b> “Bông hoa ngày xưa không phải tiền. Là một cái gật đầu được làm thành vật.”</li>
      <li><b>Better solution</b> Bông hoa vật lý có gắn QR tag nhỏ phía sau.</li>
      <li><b>Final gesture</b> Khách giữ lại tag như souvenir.</li>
      <li><b>Brand role</b> Logo chỉ xuất hiện ở khoảnh khắc scan, không trước.</li>
    </ol>
    <p class="muted">${md(qnhSup.ownership)}</p>
  </div>
</div>`, 3, "Script excerpt");
FIFTEEN.push({ label: "Bếp Nhà Haha: script excerpt", to: "qnh-excerpt" });

/* ================================================================== */
/* Ch.2 Narrative & Screen                                             */
/* ================================================================== */
const p02 = byId.P02, p03 = byId.P03, p03s = SUPPORTING_CASES.P03;
chapterOpener("ch2", "Ch.2", "Narrative & Screen", "Short fiction for the screen: structure, scene, and dialogue.", [
  ["muaha", p02.title, "Director, writer, and co-editor; sole script writer"],
  ["pnj", p03.title, p03.role],
]);

heroPage({
  id: "muaha", section: "Ch.2 Mùa Hạ Của Chúng Tôi", title: p02.title, image: muaHa.hero.image,
  logline: "A graduation short film built around shared memory, conflict and the things classmates leave unsaid.",
  rows: [
    ["Role", `${p02.role}; sole credited script writer`],
    ["Team", "Class collective D5 K60, Yên Hòa; direction and editing shared"],
    ["Timeframe", `${p02.year}, graduation season`],
    ["Outcome", "First Prize for audience engagement (Giải Nhất lượt tương tác), awarded to the class collective"],
  ],
  stripItems: muaHa.hero.strip,
});
FIFTEEN.push({ label: p02.title, to: "muaha" });

const muFrames = ["01", "08", "14", "11", "21", "24"];
const MU_SCENES: [string, string, string][] = [
  ["Cảnh 1", "Intro", "Tiết SHL cuối cùng; cô Nhung ra đề bài “Mùa hạ của các con”"],
  ["Cảnh 2", "Là những kỉ niệm khó phai", "Phỏng vấn kiểu vlog, polaroid, slideshow sự kiện"],
  ["Cảnh 3", "Là những khờ dại", "Giận dỗi vì chuyện cỏn con: “Sao m đi vệ sinh không rủ t!?”"],
  ["Cảnh 4", "Là những điều chưa kịp nói", "Làm hòa, lời xin lỗi, lời cảm ơn, lời tỏ tình"],
  ["Cảnh 5", "Outro", "Lớp học trống, chỉ còn một mình 01"],
];
page("muaha-structure", "Ch.2 Mùa Hạ Của Chúng Tôi", "bone", () => `
<div class="split">
  <div class="col-text">
    ${stepTitle("Brief and structure", muaHa.authorship.title)}
    ${paras(muaHa.authorship.body.slice(0, 1))}
    <table class="data scenes">${MU_SCENES.map(([n, t, d]) => `<tr><th>${n}</th><td><b>${t}</b> ${d}</td></tr>`).join("")}</table>
    <p class="muted">Each act opens on the same title card, “Mùa hạ của chúng tôi là…”, completed differently every time. Scene list from the original script.</p>
  </div>
  <div class="col-media">
    <div class="strip six">${muFrames.map((f, i) => img(`sources/p02-frame-${f}.jpg`, `frame-${i + 1}`, 168, 94.5, "cover", `Frame ${i + 1} of the film`)).join("")}</div>
    <p class="caption">Six frames from the finished film, in running order. They stand in for the embedded video; the film runs 3 min 47 s.</p>
    <p class="url">Film: facebook.com/toi18k60.thamonghoanien/videos/1063462567710867</p>
  </div>
</div>`, 3, "Brief and structure");

page("muaha-excerpt", "Ch.2 Mùa Hạ Của Chúng Tôi", "bone", () => `
<div class="split wide-left">
  <div class="script-sheet two-up">
    <div>
      <p class="step">Script excerpt</p>
      <p class="slug">CẢNH 3.1: HOẠT CẢNH</p>
      <p class="tone">căng thẳng, buồn lặng</p>
      <p class="action">Quay từ phía ngoài cửa NVS. 02 đi vào nhìn thấy các bạn thân của mình (03) đang đứng quay tiktok với (vài) bạn khác.</p>
      <p class="char">02</p><p class="paren">(bực)</p><p class="dia">03! Sao m đi vệ sinh không rủ t!?</p>
      <p class="action">Quay focus mặt 03 lặng thinh không biết nói gì. Quay focus mặt 02 bực tức không nói gì. 4 mắt nhìn nhau, không khí gượng ép.</p>
      <p class="card">Chữ hiện lên màn hình: Mùa hạ của chúng tôi là những khờ dại</p>
      <p class="slug">CẢNH 4.1: HOẠT CẢNH LỚP HỌC</p>
      <p class="action">02 ngồi một mình, từ từ nhìn sang bên phải nhưng không có ai ngồi đó.</p>
      <p class="char">GIÁO VIÊN</p><p class="dia">Chúng ta sẽ hối hận về những việc chúng ta chưa làm được hơn là những việc chúng ta đã làm.</p>
    </div>
    <div>
      <p class="slug">CẢNH 4.2: HOẠT CẢNH LÀM HÒA</p>
      <p class="action">03 mở cửa nhà ra, giật mình. 02 đứng trước cửa, mặt chân thành.</p>
      <p class="char">02</p><p class="dia">Xin lỗi m nhiều, vì thời gian qua t đã quá trẻ con.</p>
      <p class="action">03 lắng nghe.</p>
      <p class="char">02</p><p class="dia">Đáng ra t không nên giận dỗi vô lí như vậy, t-t nhớ m lắm, m tha thứ cho t được không...</p>
      <p class="action">03 mỉm cười.</p>
      <p class="slug">CẢNH 5: OUTRO</p>
      <p class="action">Lớp học trống không còn một mình 01. 01 kéo khóa balo, xách cặp lên đi về. Đi gần đến cửa lớp, 01 khựng lại, quay lại phía sau nhìn, mỉm cười.</p>
      <p class="card">Chữ hiện lên màn hình: Mùa hạ của chúng tôi</p>
      <p class="source">Source: Mùa Hạ Của Chúng Tôi, lớp 12D5, script dated 24 April 2022.</p>
    </div>
  </div>
  <div class="col-media">${figure(muaHa.script.creditsFigure.src, "credits", 330, 470, muaHa.script.creditsFigure.caption, "contain")}</div>
</div>`, 3, "Script excerpt");
FIFTEEN.push({ label: "Mùa Hạ: script excerpt", to: "muaha-excerpt" });

page("muaha-result", "Ch.2 Mùa Hạ Của Chúng Tôi", "bone", () => `
<div class="split">
  <div class="col-text">
    ${stepTitle("Production result", "Screened at the Yên Hòa graduation-season showcase")}
    <p>${md(p02.significance)}</p>
    <p class="step">Reflection</p>
    <h3>${esc(muaHa.demonstrates.title)}</h3>
    ${paras(muaHa.demonstrates.body)}
  </div>
  <div class="col-media pair">
    ${figure(muaHa.script.awardFigure.src, "award", 300, 380, muaHa.script.awardFigure.caption, "cover")}
    ${figure(muaHa.script.cameoFigure!.src, "cameo", 240, 380, muaHa.script.cameoFigure!.caption, "cover")}
  </div>
</div>`, 3, "Production result and reflection");

heroPage({
  id: "pnj", section: "Ch.2 PNJ Mùa Cưới", title: p03.title, image: REAL_IMAGES.P03.src,
  logline: p03.approach,
  rows: [
    ["Role", p03.role],
    ["Team", "Four-person academic pitch team"],
    ["Timeframe", p03.year],
    ["Brief", p03.tension],
  ],
  note: `${p03s.evidenceStatus} ${p03s.capability}`,
});
const PNJ_BEATS = ["Bà Nga kể chuyện tình ngày xưa; ông Long: “ngày xưa thì làm gì có cầu hôn!”", "Bà tìm thấy chiếc nhẫn cỏ vàng úa trong album cũ", "Hồi tưởng: chiếc nhẫn cỏ trước cửa hàng PNJ", "Ông Long nhờ hai cháu giúp cầu hôn bà", "Loạt cảnh chuẩn bị: bóng bay, bánh, chọn nhẫn PNJ", "Mưa to phá hỏng mọi thứ", "Cầu hôn dưới mưa: “Lấy anh nhé?”", "“Chỉ cần muốn, không bao giờ là muộn”, logo PNJ"];
page("pnj-excerpt", "Ch.2 PNJ Mùa Cưới", "bone", () => `
<div class="split wide-left">
  <div class="script-sheet screenplay">
    <p class="step">Script excerpt</p>
    <p class="slug">NGOẠI - NHÀ ÔNG BÀ, SÂN VƯỜN - ĐÊM</p>
    <p class="action">Ông Long vuốt vuốt áo, chỉnh lại đầu tóc. Bỗng nhiên, ông thấy một giọt nước ở trên vạt áo. Ông ngẩng đầu lên, thấy trời đột nhiên đổ mưa to.</p>
    <p class="action">Chùm bóng bay rơi khỏi cổng hoa. Bánh ga-tô bị dính mưa, chảy ra nhão nhoét.</p>
    <p class="char">BÀ NGA</p><p class="dia">Ba ông cháu làm gì ngoài trời mưa thế này?</p>
    <p class="action">Bà Nga để ý thấy ông Long ăn diện chỉnh tề đang đứng dưới cổng hoa, vẻ mặt lờ mờ đoán ra ý định của ông. Bà mặc kệ trời mưa, tiến lại phía ông.</p>
    <p class="char">ÔNG LONG</p><p class="dia">Xin lỗi bà. Tôi định làm bà bất ngờ, nhưng lại thành ra thế này.</p>
    <p class="action">Hai ông bà đứng dưới mưa nhìn nhau trìu mến.</p>
    <p class="char">ÔNG LONG</p><p class="dia">Dù hơi muộn nhưng tôi vẫn muốn dành cho bà một buổi lễ cầu hôn đúng nghĩa.</p><p class="paren">(hắng giọng, lấy ra chiếc nhẫn cầu hôn)</p><p class="dia">Lấy anh nhé?</p>
    <p class="trans">BẮT ĐẦU HỒI TƯỞNG.</p>
    <p class="char">BÀ NGA</p><p class="paren">(bật cười, mắt rưng rưng, biểu cảm hạnh phúc)</p><p class="dia">Em đồng ý.</p>
    <p class="trans">FADE OUT</p>
  </div>
  <div class="col-text">
    <p class="step">Structure: beat sheet</p>
    <ol class="flow tight">${PNJ_BEATS.map((b) => `<li>${b}</li>`).join("")}</ol>
    <p class="source">Beats summarised from the five-page screenplay; excerpt from pages 4 and 5, retyped. Celtx screenplay format.</p>
  </div>
</div>`, 3, "Script excerpt");
FIFTEEN.push({ label: "PNJ: script excerpt", to: "pnj-excerpt" });

/* ================================================================== */
/* Ch.3 Commercial Scripts                                             */
/* ================================================================== */
const p13 = byId.P13, p07 = byId.P07, p05 = byId.P05;
const p07s = SUPPORTING_CASES.P07, p05s = SUPPORTING_CASES.P05;
chapterOpener("ch3", "Ch.3", "Commercial Scripts", "TVC scripts and storyboards, each built on one insight.", [
  ["maggi", "MAGGI Recipe Solution", "Script writer and storyboard creator in the execution phase"],
  ["cleaning", p07.title, p07.role],
  ["buv", p05.title, p05.role],
]);

heroPage({
  id: "maggi", section: "Ch.3 MAGGI", title: "MAGGI Recipe Solution", image: maggi.hero.image,
  logline: "[TODO] One-line logline of the Tết 2026 TVC story.",
  rows: [
    ["Role", p13.role],
    ["Timeframe", p13.year],
    ["Direction", "Authentic Convenience: ease shown as recognisable cooking behaviour"],
    ["Status", maggi.creative.note.body],
  ],
});
TODOS.push({ page: anchors.maggi, what: "MAGGI: one-line logline of the Tết 2026 TVC" });
FIFTEEN.push({ label: "MAGGI Recipe Solution", to: "maggi" });

page("maggi-insight", "Ch.3 MAGGI", "bone", () => `
<div class="split">
  <div class="col-text">
    ${stepTitle("Brief: the insight the script is built on", maggi.insight.title)}
    ${paras(maggi.insight.body.slice(0, 1))}
    <p class="pull">${md("That shifted the problem from “make MAGGI more visible” to **make convenience feel credible, useful and culturally lived rather than merely claimed**.")}</p>
    ${stats(maggi.researchQuestion.stat.items, "four")}
  </div>
  <div class="col-media">${figure(maggi.insight.commentThemesFigure.src, "themes", 520, 440, maggi.insight.commentThemesFigure.caption, "contain", "doc")}</div>
</div>`, 3, "The insight the script is built on");

page("maggi-structure", "Ch.3 MAGGI", "bone", () => `
${stepTitle("Structure: storyboard", maggi.creative.title)}
<p class="narrow">${md(maggi.creative.body[0])}</p>
<div class="row-figs">
  ${figure(maggi.creative.bigIdeaFigure.src, "big-idea", 440, 370, maggi.creative.bigIdeaFigure.caption, "contain", "doc")}
  ${figure(maggi.creative.storyboardFigure.src, "storyboard", 650, 370, maggi.creative.storyboardFigure.caption, "contain", "doc")}
</div>`, 3, "Structure: storyboard");

page("maggi-excerpt", "Ch.3 MAGGI", "bone", () => `
<div class="split wide-left">
  <div>${excerptTodo("the MAGGI Tết 2026 TVC script (Canva proposal deck)")}</div>
  <div class="col-text">
    <p class="step">Reflection</p>
    <h3>${esc(maggi.demonstrates.title)}</h3>
    ${paras(maggi.demonstrates.body)}
    <p class="url">Proposal deck: canva.com/design/DAGunqNlgh8</p>
  </div>
</div>`, 3, "Script excerpt and reflection");
FIFTEEN.push({ label: "MAGGI: script excerpt", to: "maggi-excerpt" });

/* Cleaning Frenzy */
page("cleaning", "Ch.3 Cleaning Frenzy", "bone", () => `
<div class="split">
  <div class="col-text">
    <p class="step">Logline</p>
    <h1 class="h1-small">${esc(p07.title)}</h1>
    <p class="logline">${md(p07s.sections![0].body[0])}</p>
    ${meta([["Role", p07.role], ["Timeframe", p07.year], ["Brief", p07s.deck], ["Credit", p07s.ownership!]])}
  </div>
  <div class="col-media">${figure(p07s.sections![0].figure!.src, "storyboard", 540, 470, p07s.sections![0].figure!.caption, "contain", "doc")}</div>
</div>`, 2, p07.title);
page("cleaning-excerpt", "Ch.3 Cleaning Frenzy", "bone", () => `
<div class="split wide-left">
  <div>${excerptTodo("the Cleaning Frenzy Tết TVC script (Canva proposal)")}</div>
  <div class="col-text">
    <p class="step">Production result</p>
    ${figure(p07s.sections![0].figures![0].src, "onset", 440, 250, p07s.sections![0].figures![0].caption, "cover")}
    ${paras(p07s.sections![1].body)}
    <p class="muted">${md(p07s.capability)}</p>
  </div>
</div>`, 3, "Script excerpt");

/* BUV */
page("buv", "Ch.3 BUV", "bone", () => `
<div class="split">
  <div class="col-text">
    <p class="step">Logline</p>
    <h1 class="h1-small">${esc(p05.title)}</h1>
    <p class="logline">${md(p05s.deck)}</p>
    ${meta([["Role", p05.role], ["Timeframe", p05.year], ["Script", "21 planned scenes, 1:32 proposed duration"], ["Status", p05s.evidenceStatus.split(", with")[0] + ". Production status not verified."]])}
    <h3>${esc(p05s.sections![0].title)}</h3>
    ${paras(p05s.sections![0].body)}
  </div>
  <div class="col-media">${figure(p05s.sections![0].figure!.src, "idea", 540, 330, p05s.sections![0].figure!.caption, "contain", "doc")}</div>
</div>`, 2, p05.title);
const BUV_SCENES: [string, string, string, string][] = [
  ["1", "A sit in his high school classroom tensely. (5s)", "Medium shot. Central frame from the back zooming in. VFX: VR images of innovative news around the world pop-up around A. SFX: Tic-tac clock", "The Industrial Revolution 5.0 are landing…"],
  ["2", "A turns head back. Slightly terrified but amazed emotion. (3s)", "Close-up. SFX: Tic-tac clock, tsunami wave coming", "… faster… closer…"],
  ["3", "Reflection of tsunami wave in A’s eyeballs. The wave slowly splits in half, A admired the wave’s majestic. (4s)", "Extreme close-up. VFX: the wave’s reflection.", "… and offer more opportunities than ever before…"],
  ["4", "A hesitating reaches hand out, touches the water wall of tsunami. (3s)", "Medium shot. Profile technique. Match cut with scene 5.", "It’s time for you to catch the futuristic wave…"],
];
page("buv-structure", "Ch.3 BUV", "bone", () => `
${stepTitle("Script excerpt: scene cluster 1 of 5", p05s.sections![1].title)}
<p class="narrow">A high school student stressed out under the pressure of the ever-evolving innovative global landscape. The tension appears to him as a tsunami wave, faster and closer than ever. However, the wave doesn’t turn out to be a threat, but rather an opportunity for him to step outside of his comfort zone.</p>
<table class="data shooting"><thead><tr><th>Scene</th><th>Action</th><th>Camera, VFX, SFX</th><th>V.O.</th></tr></thead>
${BUV_SCENES.map(([n, act, cam, vo]) => `<tr><td>${n}</td><td>${act}</td><td>${cam}</td><td><em>${vo}</em></td></tr>`).join("")}</table>
<p class="source">Structure: five scene clusters, scenes 1 to 21, total 1:32. Excerpt retyped from the proposal’s storyline pages (pages 8 and 9).</p>`, 3, "Script excerpt");
FIFTEEN.push({ label: "BUV: script excerpt", to: "buv-structure" });

/* ================================================================== */
/* Ch.4 Experience Storytelling                                        */
/* ================================================================== */
const p22 = byId.P22;
chapterOpener("ch4", "Ch.4", "Experience Storytelling", "A physical space written as a visitor’s story.", [
  ["littleme", "Little Me", p22.role],
]);
const ex = littleMe.experienceDesign;
heroPage({
  id: "littleme", section: "Ch.4 Little Me", title: "Little Me", image: littleMe.hero.image,
  logline: "A self-paced interactive exhibition, more invitation than instruction, where students moved through small activities at their own pace.",
  rows: [
    ["Role", p22.role],
    ["Team", "27 people; RMIT Diversity & Inclusion Office, Wellbeing, Student Life, Current Media Club and independent RMIT artists"],
    ["Timeframe", `${p22.year}, RMIT Hanoi Industry and Innovation Hub`],
    ["Outcome", "316 visits and 34,588 organic reach; both KPIs exceeded"],
  ],
  stripItems: littleMe.hero.strip,
});
FIFTEEN.push({ label: "Little Me", to: "littleme" });

page("littleme-brief", "Ch.4 Little Me", "bone", () => `
<div class="split">
  <div class="col-text">
    ${stepTitle("Brief and constraints", littleMe.participation.title)}
    ${paras(littleMe.participation.body)}
  </div>
  <div class="col-media">${figure(ex.artworkFigure.src, "artwork", 520, 420, ex.artworkFigure.caption, "cover")}</div>
</div>`, 3, "Brief and constraints");

const journey = ["Childhood Core Memories", "Drawing Little Me", "Shower Thoughts", "Accept Your Differences", "Calm Jar Decoration", "Supportive Booklet", "Buddy Pick-up"];
page("littleme-structure", "Ch.4 Little Me", "bone", () => `
<div class="split">
  <div class="col-text">
    ${stepTitle("Structure: the visitor’s story arc", ex.title)}
    ${paras(ex.body)}
    <ol class="flow">${journey.map((j) => `<li>${j}</li>`).join("")}</ol>
    <p class="muted">Activities as listed in the event copy. Childhood Core Memories opened the journey and Buddy Pick-up closed it.</p>
  </div>
  <div class="col-media">${figure(ex.floorPlanFigure.src, "floor-plan", 540, 450, ex.floorPlanFigure.caption, "contain", "doc")}</div>
</div>`, 3, "Structure: the visitor's story arc");

page("littleme-excerpt", "Ch.4 Little Me", "bone", () => `
<div class="split">
  <div>${excerptTodo("the Little Me wall texts and the visitor-journey copy (and the “Little Special U” booklet text)")}
    <div class="pair-row">
      ${figure(ex.zoneFigure.src, "zone", 250, 188, ex.zoneFigure.caption, "cover")}
      ${figure(ex.bookletFigure.src, "booklet", 250, 188, ex.bookletFigure.caption, "cover")}
    </div>
  </div>
  <div class="col-media">
    <div class="strip three tall">${["1", "7", "13"].map((t, i) => img(`sources/p22-jar-${t}.jpg`, `jar-${i + 1}`, 130, 231, "cover")).join("")}</div>
    <p class="caption">${md(ex.jarVideo.caption)} Three frames from the 15-second clip.</p>
    <div class="strip three tall">${["0.5", "2.8", "5.2"].map((t, i) => img(`sources/p22-setup-${t}.jpg`, `setup-${i + 1}`, 130, 231, "cover")).join("")}</div>
    <p class="caption">${md(ex.setupVideo.caption)} Three frames from the 6-second clip.</p>
  </div>
</div>`, 3, "Script excerpt: wall texts");
FIFTEEN.push({ label: "Little Me: wall texts", to: "littleme-excerpt" });

page("littleme-result", "Ch.4 Little Me", "bone", () => `
<div class="split">
  <div class="col-text">
    ${stepTitle("Production result", littleMe.results.title)}
    ${paras(littleMe.results.body)}
    ${stats(littleMe.results.resultsStat.items, "four")}
    <p class="step">What held the story up</p>
    ${paras(littleMe.leadership.body.slice(0, 1))}
    ${todo("Reflection: a writer’s reflection on Little Me is not in the repo.")}
  </div>
  <div class="col-media">${figure(littleMe.leadership.teamFigure.src, "team", 520, 390, littleMe.leadership.teamFigure.caption, "cover")}</div>
</div>`, 3, "Production result and reflection");
TODOS.push({ page: anchors["littleme-result"], what: "Little Me: writer’s reflection paragraph" });

/* ================================================================== */
/* Supporting: Where my stories come from                              */
/* ================================================================== */
const p20 = byId.P20, p31 = byId.P31, p25 = byId.P25;
chapterOpener("support", "", "Where my stories come from", "Research, audiences, and communities that feed the writing.", [
  ["tresemme", "TRESemmé Vietnam", p20.role],
  ["belocal", "Be Local", p31.role],
  ["empacts", "EMPACTS", "Founder and Vice-President"],
]);
function supportPage(id: string, title: string, p: P, artSrc: string, artCaption: string, skill: string, fit: "cover" | "contain" = "contain") {
  page(id, "Where my stories come from", "bone", () => `
<div class="split">
  <div class="col-text">
    <p class="step">Logline</p>
    <h1 class="h1-small">${esc(title)}</h1>
    <p class="logline">${md(p.tension)}</p>
    ${meta([["Role", p.role], ["Timeframe", p.year], ["Type", p.publicType]])}
    <p class="step">The writing skill it shows</p>
    <p class="lead">${frame(skill)}</p>
    ${todo("Source documents for this project are linked on the website only.")}
  </div>
  <div class="col-media">${figure(artSrc, "artifact", 560, 470, artCaption, fit, "doc")}</div>
</div>`, 2, title);
}
supportPage("tresemme", "TRESemmé Vietnam", p20, tresemme.creatorSystem.figure.src, tresemme.creatorSystem.figure.caption,
  "Audience insight into a story angle: turning a gap between visibility and connection into the idea “Step up your hair game at home”.");
supportPage("belocal", "Be Local", p31, beLocal.images.workflow, "The Be Local workflow: Project Manager to deliverable PICs to team members, with double-review and weekly meetings.",
  "Structure before story: a seven-person venture plan held together by one workflow, the same scaffolding a writers’ room runs on.");
supportPage("empacts", "EMPACTS", p25, "/images/cases/p25/p25-event.jpg", "The webinar reached an external audience, evidence that the operating system supported public programming.",
  "Building a community and its narrative: an organisation of 54 members, six departments, and 21 roles that had to explain itself in public.", "cover");

/* ================================================================== */
/* Archive                                                             */
/* ================================================================== */
const CASE_ANCHOR: Record<string, string> = { P35: "starx", P01: "qnh", P02: "muaha", P03: "pnj", P13: "maggi", P07: "cleaning", P05: "buv", P22: "littleme", P20: "tresemme", P31: "belocal", P25: "empacts" };
const score = (p: P) =>
  (/script|writer|creative|director|art director/i.test(p.role) ? 4 : 0) +
  (p.tags.includes("Creative Content") ? 2 : 0) +
  (p.tags.includes("Culture & Editorial") ? 1 : 0);
const yearNum = (y: string) => Number((y.match(/\d{4}/g) ?? ["0"]).slice(-1)[0]);
const ordered = [...projects].sort((x: P, y: P) => score(y) - score(x) || yearNum(y.year) - yearNum(x.year));
const thumbOf = (p: P) => {
  const im = REAL_IMAGES[p.id];
  if (!im) return null;
  return im.poster ?? im.thumb;
};
for (let i = 0; i < ordered.length; i += 9) {
  const chunk = ordered.slice(i, i + 9);
  const first = i === 0;
  page(first ? "archive" : `archive-${i / 9 + 1}`, "All Work", "bone", () => `
${first ? `<h1 class="h1-small">All work</h1><p class="muted narrow">All 26 projects, ordered by how much writing they hold: scripts and creative work first. Featured projects link to their pages.</p>` : ""}
<div class="cards ${first ? "" : "full"}">
  ${chunk.map((p: P) => {
    const t = thumbOf(p);
    const inner = `${t ? img(t, `card-${p.id.toLowerCase()}`, 120, 90, "cover", p.title) : `<span class="plate"><img src="canva-assets/star-bone.png" width="28" height="28" alt=""></span>`}
      <span class="card-text"><span class="card-title">${esc(p.title)}</span><span class="card-role">${esc(p.role)}</span><span class="card-meta">${esc(p.year)}, ${esc(p.publicType)}</span><span class="card-tags">${esc(p.tags.join(", "))}</span>${CASE_ANCHOR[p.id] ? `<span class="card-go">See page ${"%%PAGE:" + CASE_ANCHOR[p.id] + "%%"} →</span>` : ""}</span>`;
    return `<div class="card">${CASE_ANCHOR[p.id] ? a(CASE_ANCHOR[p.id], inner, "card-link") : `<div class="card-link">${inner}</div>`}</div>`;
  }).join("")}
</div>`, first ? 1 : undefined, first ? "All work" : undefined);
}

/* ================================================================== */
/* About + Contact                                                     */
/* ================================================================== */
page("about", "About", "bone", () => `
<div class="split about">
  <div class="col-media">${figure(about.images[0].src, "portrait", 470, 560, about.images[0].caption, "cover")}</div>
  <div class="col-text">
    <h1 class="h1-small">${esc(about.identity.title)} <em>${esc(about.identity.heading)}</em></h1>
    ${meta(about.identity.facts.map((f: any) => [f.term, f.detail]) as [string, string][])}
    <p class="lead">${md(about.intro.lead)}</p>
    ${paras(about.approach)}
  </div>
</div>`, 1, "About");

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
    <p class="muted">Professional name Felix Phan. Legal name Nguyễn Phan Thục Hương. Pronouns they/them.</p>
  </div>
  <img class="cover-star" src="canva-assets/star-silver.png" width="420" height="420" alt="">
</div>`, 1, "Contact");

/* ================================================================== */
/* Contents (needs page numbers)                                       */
/* ================================================================== */
const FIFTEEN_PATH = [
  { label: "Ch.1 StarX", to: "starx" },
  { label: "Ch.1 excerpt: Sunday We Vibe EP01", to: "starx-excerpt" },
  { label: "Ch.2 Mùa Hạ Của Chúng Tôi", to: "muaha" },
  { label: "Ch.2 excerpt: Mùa Hạ script", to: "muaha-excerpt" },
  { label: "Ch.3 MAGGI Recipe Solution", to: "maggi" },
  { label: "Ch.3 excerpt: BUV TVC, scenes 1 to 4", to: "buv-structure" },
  { label: "Ch.4 Little Me", to: "littleme" },
  { label: "Ch.4 excerpt: Little Me wall texts", to: "littleme-excerpt" },
];
void FIFTEEN;
const contentsPage = pages.find((p) => p.id === "contents")!;
current = contentsPage.n;
const chapterRows = [
  ["ch1", "Ch.1 Format & Show Development", [["starx", "StarX"], ["qnh", "Bếp Nhà Haha Gặp Bếp Cung Đình"]]],
  ["ch2", "Ch.2 Narrative & Screen", [["muaha", "Mùa Hạ Của Chúng Tôi"], ["pnj", "PNJ Mùa Cưới 2024"]]],
  ["ch3", "Ch.3 Commercial Scripts", [["maggi", "MAGGI Recipe Solution"], ["cleaning", "Cleaning Frenzy Tết Campaign"], ["buv", "BUV Data Science & AI Programme TVC"]]],
  ["ch4", "Ch.4 Experience Storytelling", [["littleme", "Little Me"]]],
  ["support", "Where my stories come from", [["tresemme", "TRESemmé Vietnam"], ["belocal", "Be Local"], ["empacts", "EMPACTS"]]],
] as const;
contentsPage.html = `
<h1 class="h1-small">Contents</h1>
<div class="contents">
  <div>
    <p class="step">The 15-minute path</p>
    <p class="muted">The lead case of each chapter and one script excerpt per chapter.</p>
    <ul class="toc">${FIFTEEN_PATH.map((f) => `<li>${a(f.to, `<span>${esc(f.label)}</span><span>${anchors[f.to]}</span>`)}</li>`).join("")}</ul>
  </div>
  <div>
    <p class="step">The full path</p>
    <ul class="toc">${chapterRows.map(([id, t, cases]) => `<li class="chap">${a(id, `<span>${esc(t)}</span><span>${anchors[id]}</span>`)}</li>${cases.map(([cid, ct]) => `<li class="sub">${a(cid, `<span>${esc(ct)}</span><span>${anchors[cid]}</span>`)}</li>`).join("")}`).join("")}
    <li class="chap">${a("archive", `<span>All work, 26 projects</span><span>${anchors.archive}</span>`)}</li>
    <li class="chap">${a("about", `<span>About</span><span>${anchors.about}</span>`)}</li>
    <li class="chap">${a("contact", `<span>Contact</span><span>${anchors.contact}</span>`)}</li></ul>
  </div>
</div>`;

/* ================================================================== */
/* Write                                                               */
/* ================================================================== */
for (const s of ["star-silver.png", "star-wine.png", "star-bone.png"]) {
  writeFileSync(join(ASSETS, s), readFileSync(join(SRC, s)));
}
let body = pages.map(renderPage).join("\n");
body = body.replace(/%%PAGE:([a-z0-9-]+)%%/g, (_, id) => String(anchors[id]));
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>Felix Phan, Portfolio 2026</title>
<link rel="stylesheet" href="print.css">
</head><body>
${body}
</body></html>`;
writeFileSync(join(HERE, "print.html"), html);
writeFileSync(join(HERE, "build-data.json"), JSON.stringify({ anchors, outline, links, todos: TODOS, framing: FRAMING, manifest, pages: pages.map((p) => ({ n: p.n, id: p.id, section: p.section })) }, null, 2));
console.log(`pages: ${pages.length}, images: ${manifest.length}, todos: ${TODOS.length}`);
