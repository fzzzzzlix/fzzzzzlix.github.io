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
const stepTitle = (step: string, title: string) => `<p class="step">${esc(step)}</p><h2>${md(title)}</h2>`;

/* ------------------------------------------------------------------ */
/* Chapters                                                            */
/* ------------------------------------------------------------------ */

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
/* 2. About, 3. Core skills                                            */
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

/* Capability tiers from app/content/about.ts, "Build the story" first for a writing reader. */
const TIER_ORDER = ["Build the story", "Shape the strategy", "Lead the delivery"];
const TIER_SEE: Record<string, [string, string][]> = {
  "Build the story": [["starx", "StarX"], ["muaha", "Mùa Hạ Của Chúng Tôi"], ["pnj", "PNJ Mùa Cưới"], ["maggi", "MAGGI"], ["buv", "BUV"]],
  "Shape the strategy": [["maggi", "MAGGI"], ["tresemme", "TRESemmé Vietnam"], ["starx", "StarX"]],
  "Lead the delivery": [["littleme", "Little Me"], ["empacts", "EMPACTS"], ["belocal", "Be Local"]],
};
page("skills", "About", "bone", () => `
<h1 class="h1-small">Core skills</h1>
<div class="three-col skills">
  ${TIER_ORDER.map((tier, i) => `<div class="${i === 0 ? "lead-tier" : ""}">
    <p class="tier">${esc(tier)}</p>
    ${about.capability.items.filter((it: string[]) => it[0] === tier).map((it: string[]) => `<h2>${esc(it[1])}</h2><p>${md(it[2])}</p>`).join("")}
    <p class="see">See it in ${TIER_SEE[tier].map(([to, t]) => a(to, `${esc(t)} <span>p.%%PAGE:${to}%%</span>`)).join(", ")}</p>
  </div>`).join("")}
</div>`, 2, "Core skills");

/* 4. Contents: filled after all pages exist (placeholder) */
page("contents", "Featured", "bone", () => "%%CONTENTS%%", 1, "Contents");

/* ================================================================== */
/* Chapter opener and the seam hero that opens every project          */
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

/**
 * First page of every project: a wine panel on the left (chapter, title,
 * role, image crossing the seam) and the logline and facts on bone at right.
 * The panel is the "new project starts here" signal.
 */
function seamHero(o: {
  id: string; section: string; chapter: string; title: string; role: string;
  image: string; imageFit?: "cover" | "contain"; imageH?: number;
  logline: string; rows: [string, string][];
  stripItems?: { value: string; unit?: string; label: string }[]; extra?: string;
}) {
  page(o.id, o.section, "seam", () => `
<div class="seam-hero">
  <div class="seam-left">
    <p class="seam-chapter">${esc(o.chapter)}</p>
    <h1>${md(o.title)}</h1>
    <p class="seam-role">${md(o.role)}</p>
  </div>
  <div class="seam-media">${img(o.image, "hero", 600, o.imageH ?? 330, o.imageFit ?? "contain", o.title.replace(/\*/g, ""))}</div>
  <div class="seam-right">
    <p class="step">Logline</p>
    <p class="logline">${md(o.logline)}</p>
    ${meta(o.rows)}
    ${o.stripItems ? stats(o.stripItems, "four") : ""}
    ${o.extra ?? ""}
  </div>
</div>`, 2, o.title.replace(/\*/g, ""));
}

/* ================================================================== */
/* Ch.1 Format & Show Development                                      */
/* ================================================================== */
const p35 = byId.P35, p01 = byId.P01;
chapterOpener("ch1", "Ch.1", "Format & Show Development", "Game and show formats: concept, segments, rules, and run-of-show.", [
  ["starx", "StarX", p35.role],
  ["qnh", "Bếp Nhà Haha Gặp Bếp Cung Đình", "Script writer, self-initiated episode treatment"],
]);

seamHero({
  id: "starx", section: "Ch.1 StarX", chapter: "Chapter 1, Format & Show Development", title: "StarX", role: p35.role,
  image: starx.hero.image, imageH: 360,
  logline: starx.tension,
  rows: [
    ["Team", "Three-person founding team; live delivery shared across the three founders"],
    ["Timeframe", `${p35.year}; Map 01 ran ${starx.map01.chips[1]}`],
    ["Outcome", "One delivered two-day live event (15 players, 4 teams, 13 games) with recap video, player survey and post-event report."],
  ],
  stripItems: starx.hero.strip,
  extra: `<p class="step">Brief and constraints</p>${paras(starx.map01.plan.body.slice(0, 1), "small-body")}`,
});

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
<div class="split swv-merge">
  <div class="col-text swv">
    ${stepTitle("Structure: segment map", "Sunday We Vibe EP01")}
    <p class="frame-line"><b>Every episode</b> ${SWV_FRAME.join(" → ")}</p>
    <table class="data">${SWV_ACTS.map(([h, t, c]) => `<tr><th>${h}<span>${t}</span></th><td>${c}</td></tr>`).join("")}</table>
    <h3>What each round does for the story</h3>
    <table class="data">${SWV_ROUNDS.map(([h, c]) => `<tr><th>${h}</th><td>${c}</td></tr>`).join("")}</table>
  </div>
  <div class="script-sheet two-up">
    <div>
      <p class="step">Script excerpt</p>
      <h2>Đọc vị đối thủ</h2>
      <p class="action">Hai đội mạnh nhất đấu 5 ván. Mỗi đội xếp chiến thuật ra quân cho đối thủ theo, nhưng đối thủ mới là người quyết định ai mang số nào.</p>
      <ol class="rules">
        <li>Đội A viết ra: “Số 1 ra sân ván nào, số 2 ra sân ván nào...”. Đây là chiến thuật Đội A soạn cho Đội B đánh theo.</li>
        <li>Đội B mới là người quyết định: trong đội mình, ai là số 1, số 2, số 3.</li>
        <li>Khán giả chơi song song trò đoán này: số mấy là ai</li>
        <li>Danh tính thật chỉ lộ ra ở cuối tập, ngay trước khi công bố đội thắng</li>
      </ol>
    </div>
    <div>
      <p class="slug">HỒI 1: MỞ MÀN, COLD OPEN</p>
      <p class="char">HOST JEREMY (V.O.)</p>
      <p class="dia">Sẽ thế nào nếu bạn trở thành người giỏi nhất của một trò chưa ai từng chơi? Chúng tôi làm điều đó tại STARX: chinh phục những thử thách chưa từng có.</p>
      <p class="slug">HỒI 3: LỘ DIỆN VÀ KẾT QUẢ</p>
      <p class="char">NGƯỜI CHƠI</p>
      <p class="dia">Xin chào, mình là [Tên], và mình là số [X] của Đội [màu].</p>
      <p class="action">Khoảnh khắc “à, hóa ra số 1 là người này!” và khoảnh khắc “đội nào thắng” dồn vào cùng một lúc.</p>
      <p class="source">Source: Sunday We Vibe EP01 Production Pack, Ver 1.0, author Felix Phan.</p>
    </div>
  </div>
</div>`, 3, "Structure and script excerpt");

page("starx-result", "Ch.1 StarX", "bone", () => `
<div class="split">
  <div class="col-text">
    ${stepTitle("Production result", starx.map01.outcome.title)}
    <p>${md(starx.map01.intro)}</p>
    ${stats(starx.map01.outcome.stats, "four")}
    ${paras(starx.map01.outcome.body)}
    <p class="step">Reflection</p>
    <ul class="lessons">${starx.close.lessons.map((l: string) => `<li>${md(l)}</li>`).join("")}</ul>
  </div>
  <div class="col-media">
    <div class="pair-row top">
      ${figure(starx.map01.event.gamePhotos[0].src, "map", 170, 226, starx.map01.event.gamePhotos[0].caption, "cover")}
      ${figure(starx.map01.event.gamePhotos[1].src, "scoring", 226, 226, starx.map01.event.gamePhotos[1].caption, "contain")}
      ${figure(starx.map01.event.photos[1].src, "drone", 150, 226, starx.map01.event.photos[1].caption, "cover")}
    </div>
    ${figure("sources/p35-recap-title.jpg", "recap", 300, 169, "Title frame of the Map 01 recap video, “Khởi đầu hành trình tương lai”.", "cover")}
    <p class="url">Recap video: youtube.com/watch?v=wB1Dcjcae8s</p>
  </div>
</div>`, 3, "Production result and reflection");

/* --- QNH --- */
const qnhSup = SUPPORTING_CASES.P01;
seamHero({
  id: "qnh", section: "Ch.1 Bếp Nhà Haha", chapter: "Chapter 1, Format & Show Development", title: "Bếp Nhà Haha Gặp Bếp Cung Đình",
  role: `${p01.role}; ${p01.publicType.toLowerCase()}`, image: REAL_IMAGES.P01.src,
  logline: "“Khi sự cảm ơn trở thành một cú scan, làm sao giữ được cử chỉ của con người?”",
  rows: [
    ["Format", "Ăn uống + talkshow + travel, unscripted (Quán Nhà Haha, chặng Huế giả định)"],
    ["Timeframe", p01.year],
    ["Output", p01.output],
  ],
  extra: `<p class="note">${md(qnhSup.evidenceStatus)}</p>`,
});

const acts = [
  { t: "Hồi 1: Nhịp sai", en: "The Wrong Rhythm", when: "Sáng đến trưa, bến thuyền", beat: "1.5" },
  { t: "Hồi 2: Học cách tiếp đãi, không phải trình diễn", en: "Learning to Host, Not Perform", when: "Chiều, bếp trên thuyền và khoang nhạc", beat: "2.6" },
  { t: "Hồi 3: Một cử chỉ mới, không phải chiêu thức mới", en: "A New Gesture, Not a Gimmick", when: "Hoàng hôn đến đêm, thuyền Rồng giữa sông Hương", beat: "3.7" },
];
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
    <p class="step">Structure: beat sheet</p>
    <div class="acts">${acts.map((ac) => `<div><h3>${esc(ac.t)}</h3><p class="tag">${esc(ac.en)}, ${esc(ac.when)}</p><p class="beat"><span>${ac.beat}</span>${md(qnhBeat(ac.beat))}</p></div>`).join("")}</div>
    <p class="step">Sponsor arc: VCB DigiBank as an arc, not an end tag</p>
    <ol class="arc compact">
      <li><b>Problem</b> Cast muốn giúp khách thể hiện sự cảm ơn nghệ nhân.</li>
      <li><b>Bad solution</b> QR standee ở cửa thuyền: “Nó giống thanh toán hóa đơn.”</li>
      <li><b>Better solution</b> Bông hoa vật lý có gắn QR tag nhỏ phía sau.</li>
      <li><b>Brand role</b> Logo chỉ xuất hiện ở khoảnh khắc scan, không trước.</li>
    </ol>
  </div>
</div>`, 3, "Beat sheet and script excerpt");

/* ================================================================== */
/* Ch.2 Narrative & Screen                                             */
/* ================================================================== */
const p02 = byId.P02, p03 = byId.P03, p03s = SUPPORTING_CASES.P03;
chapterOpener("ch2", "Ch.2", "Narrative & Screen", "Short fiction for the screen: structure, scene, and dialogue.", [
  ["muaha", p02.title, "Director, writer, and co-editor; sole script writer"],
  ["pnj", p03.title, p03.role],
]);

seamHero({
  id: "muaha", section: "Ch.2 Mùa Hạ Của Chúng Tôi", chapter: "Chapter 2, Narrative & Screen", title: p02.title,
  role: `${p02.role}; sole credited script writer`, image: muaHa.hero.image,
  logline: "A graduation short film built around shared memory, conflict and the things classmates leave unsaid.",
  rows: [
    ["Team", "Class collective D5 K60, Yên Hòa; direction and editing shared"],
    ["Timeframe", `${p02.year}, graduation season`],
    ["Outcome", "First Prize for audience engagement (Giải Nhất lượt tương tác), awarded to the class collective"],
  ],
  stripItems: muaHa.hero.strip,
  extra: `<p class="step">Brief</p>${paras(muaHa.authorship.body.slice(0, 1), "small-body")}`,
});

const muFrames = ["01", "08", "14", "11", "21", "24"];
const MU_SCENES: [string, string, string][] = [
  ["Cảnh 1", "Intro", "Tiết SHL cuối cùng; cô Nhung ra đề bài “Mùa hạ của các con”"],
  ["Cảnh 2", "Là những kỉ niệm khó phai", "Phỏng vấn kiểu vlog, polaroid, slideshow sự kiện"],
  ["Cảnh 3", "Là những khờ dại", "Giận dỗi vì chuyện cỏn con: “Sao m đi vệ sinh không rủ t!?”"],
  ["Cảnh 4", "Là những điều chưa kịp nói", "Làm hòa, lời xin lỗi, lời cảm ơn, lời tỏ tình"],
  ["Cảnh 5", "Outro", "Lớp học trống, chỉ còn một mình 01"],
];
page("muaha-excerpt", "Ch.2 Mùa Hạ Của Chúng Tôi", "bone", () => `
<div class="split mu-merge">
  <div class="col-text">
    ${stepTitle("Structure", "Five scenes, one title card")}
    <table class="data scenes">${MU_SCENES.map(([n, t, d]) => `<tr><th>${n}</th><td><b>${t}</b> ${d}</td></tr>`).join("")}</table>
    <p class="muted">Each act opens on the same title card, “Mùa hạ của chúng tôi là…”, completed differently every time.</p>
    <div class="strip six">${muFrames.map((f, i) => img(`sources/p02-frame-${f}.jpg`, `frame-${i + 1}`, 140, 79, "cover", `Frame ${i + 1} of the film`)).join("")}</div>
    <p class="caption">Six frames from the finished film, in running order (3 min 47 s).</p>
    <p class="url">Film: facebook.com/toi18k60.thamonghoanien/videos/1063462567710867</p>
  </div>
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
</div>`, 3, "Structure and script excerpt");

page("muaha-result", "Ch.2 Mùa Hạ Của Chúng Tôi", "bone", () => `
<div class="split mu-result">
  <div class="col-text">
    ${stepTitle("Production result", "Screened at the Yên Hòa graduation-season showcase")}
    <p>${md(p02.significance)}</p>
    <p class="step">Reflection</p>
    <h3>${esc(muaHa.demonstrates.title)}</h3>
    ${paras(muaHa.demonstrates.body)}
  </div>
  <div class="col-media pair">
    ${figure(muaHa.script.creditsFigure.src, "credits", 220, 400, muaHa.script.creditsFigure.caption, "contain")}
    ${figure(muaHa.script.awardFigure.src, "award", 220, 400, muaHa.script.awardFigure.caption, "cover")}
    ${figure(muaHa.script.cameoFigure!.src, "cameo", 180, 400, muaHa.script.cameoFigure!.caption, "cover")}
  </div>
</div>`, 3, "Production result and reflection");

seamHero({
  id: "pnj", section: "Ch.2 PNJ Mùa Cưới", chapter: "Chapter 2, Narrative & Screen", title: p03.title, role: p03.role,
  image: REAL_IMAGES.P03.src,
  logline: p03.approach,
  rows: [
    ["Team", "Four-person academic pitch team"],
    ["Timeframe", p03.year],
    ["Brief", p03.tension],
  ],
  extra: `<p class="note">${md(`${p03s.evidenceStatus} ${p03s.capability}`)}</p>`,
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

current = pages.length + 1; /* so frame() records this page */
seamHero({
  id: "maggi", section: "Ch.3 MAGGI", chapter: "Chapter 3, Commercial Scripts", title: "MAGGI Recipe Solution", role: p13.role,
  image: maggi.creative.bigIdeaFigure.src, imageH: 338,
  logline: frame("At year’s end, an office worker worn out by work runs into a friend just home from abroad, who shows her the small MAGGI secret behind every braised dish: “Vạn món kho ngon, vạn điều như ý”."),
  rows: [
    ["Timeframe", p13.year],
    ["Direction", "Authentic Convenience: ease shown as recognisable cooking behaviour"],
    ["Status", maggi.creative.note.body],
  ],
  extra: `<p class="step">The insight the script is built on</p>
    <p class="small-body">${md(maggi.insight.body[0])}</p>
    <p class="pull small">${md("That shifted the problem from “make MAGGI more visible” to **make convenience feel credible, useful and culturally lived rather than merely claimed**.")}</p>
    ${stats(maggi.researchQuestion.stat.items, "four")}`,
});

/* Key lines from the storyboard (p13-storyboard.png), retyped as live text. */
const MAGGI_SCENES: [string, string, string?][] = [
  ["SCENE 1 (3s), HCMC STREET AT DUSK", "A rides her motorbike wearily through narrow streets at dusk. Distant, overlapping echoes of tense office meeting voices: “Deadline... Q4 target... KPI...”"],
  ["SCENE 2 (2s), THE ALLEY, YEAR-END FEAST", "A slows down and notices B helping others season food using a MAGGI sauce bottle. POV from A’s bike, cut to a wide shot of the joyful neighbourhood."],
  ["SCENE 4 (2s)", "A picks up a spoonful of powdered seasoning, about to add it to the pot. B gently stops her with a smile.", "Đừng nêm tay, thử bí quyết của tớ xem!"],
  ["SCENE 5 (3s)", "B proudly holds up a bottle of MAGGI sauce. Pride, a sense of home.", "Đây là bảo bối tớ luôn dùng, mỗi khi nhớ món Việt, nhỏ nhưng có võ đó nha"],
  ["SCENE 6 (2s)", "A and B side by side in front of the bubbling pot.", "Bên đấy NẤU MÓN KHO NÀO tớ cũng cho vào là xong!"],
  ["SCENES 7 TO 11", "Two pots, two transformations, then a shared year-end table."],
  ["SCENE 12 (2s)", "Product and tagline on screen as the feast fades behind MAGGI bottles.", "Maggi - Vạn món kho ngon, vạn điều như ý"],
];
page("maggi-storyboard", "Ch.3 MAGGI", "bone", () => `
<div class="split board-split">
  <div class="col-media">${figure(maggi.creative.storyboardFigure.src, "storyboard", 540, 560, "The script is the storyboard: 12 scenes, 30 seconds, from the proposed Tết 2026 ITVC.", "contain", "doc")}</div>
  <div class="col-text">
    <div class="script-sheet board">
      <p class="step">Script excerpt: the storyboard, retyped</p>
      ${MAGGI_SCENES.map(([slug, action, vo]) => `<p class="slug">${esc(slug)}</p><p class="action">${esc(action)}</p>${vo ? `<p class="vo"><b>${slug.startsWith("SCENE 12") ? "V.O." : "B (V.O.)"}</b> ${esc(vo)}</p>` : ""}`).join("")}
      <p class="source">Characters: (A) an office worker overwhelmed by year-end work; (B) a Vietnamese friend returning home from abroad.</p>
    </div>
    <p class="step">Reflection</p>
    ${paras(maggi.demonstrates.body, "small-body")}
    <p class="url">Proposal deck: canva.com/design/DAGunqNlgh8</p>
  </div>
</div>`, 3, "Storyboard script and reflection");

/* Cleaning Frenzy: one page. The storyboard is the script. */
const CF_LINES: [string, string, string][] = [
  ["2 to 6", "Three bored siblings drag through the pre-Tết clean.", "“Buồn quá!” “Chán quá!” “Mệt quá!” “Tết nhà mình chẳng vuiii”"],
  ["7 to 10", "A has an idea and pulls a board game box from a drawer. The Clock wakes up and snaps its finger.", "Text: “Cleaning Frenzy time!”"],
  ["11 to 20", "The siblings turn into Đông Hồ characters. Mission cards turn chores into timed missions.", "Text: “Game on”"],
  ["21 to 24", "Fireworks, grandparents at the door, the Clock nods. A real board game box and CTA.", ""],
];
seamHero({
  id: "cleaning", section: "Ch.3 Cleaning Frenzy", chapter: "Chapter 3, Commercial Scripts", title: p07.title, role: p07.role,
  image: p07s.sections![0].figure!.src, imageH: 338,
  logline: p07s.deck,
  rows: [["Timeframe", p07.year], ["Credit", p07s.ownership!]],
  extra: `<div class="script-sheet board compact">
    <p class="step">Script excerpt: the storyboard (24 panels, 30 to 45 s, YouTube), retyped</p>
    ${CF_LINES.map(([n, act, vo]) => `<p class="slug">PANELS ${n}</p><p class="action">${esc(act)}${vo ? ` <span class="vo-inline">${esc(vo)}</span>` : ""}</p>`).join("")}
  </div>
  <p class="note">${md(p07s.capability)}</p>`,
});

/* BUV */
seamHero({
  id: "buv", section: "Ch.3 BUV", chapter: "Chapter 3, Commercial Scripts", title: p05.title, role: p05.role,
  image: p05s.sections![0].figure!.src, imageH: 338,
  logline: p05s.deck,
  rows: [["Timeframe", p05.year], ["Script", "21 planned scenes, 1:32 proposed duration"], ["Status", p05s.evidenceStatus.split(", with")[0] + ". Production status not verified."]],
  extra: `<p class="step">${esc(p05s.sections![0].title)}</p>${paras(p05s.sections![0].body, "small-body")}`,
});
const BUV_SCENES: [string, string, string, string][] = [
  ["1", "A sit in his high school classroom tensely. (5s)", "Medium shot. Central frame from the back zooming in. VFX: VR images of innovative news around the world pop-up around A. SFX: Tic-tac clock", "The Industrial Revolution 5.0 are landing…"],
  ["2", "A turns head back. Slightly terrified but amazed emotion. (3s)", "Close-up. SFX: Tic-tac clock, tsunami wave coming", "… faster… closer…"],
  ["3", "Reflection of tsunami wave in A’s eyeballs. The wave slowly splits in half, A admired the wave’s majestic. (4s)", "Extreme close-up. VFX: the wave’s reflection.", "… and offer more opportunities than ever before…"],
  ["4", "A hesitating reaches hand out, touches the water wall of tsunami. (3s)", "Medium shot. Profile technique. Match cut with scene 5.", "It’s time for you to catch the futuristic wave…"],
];
page("buv-storyboard", "Ch.3 BUV", "bone", () => `
${stepTitle("Script excerpt: the storyboard", "Scenes 1 to 21, one wave")}
<div class="board-grid">
  ${["09", "10", "11", "12", "13", "14", "15"].map((n, i) => img(`sources/p05-storyboard-${n}.png`, `storyboard-${i + 1}`, 280, 157.5, "contain", `BUV proposal storyboard, page ${Number(n)}`, "doc-img")).join("")}
  <p class="board-note">Storyboard and storyline pages 9 to 15 of the proposal, in order. Five scene clusters, 21 scenes, 1:32 in total. The first four scenes, retyped below.</p>
</div>
<table class="data shooting">
${BUV_SCENES.map(([n, act, cam, vo]) => `<tr><td>${n}</td><td>${act}</td><td>${cam}</td><td><em>${vo}</em></td></tr>`).join("")}</table>`, 3, "Storyboard script");

/* ================================================================== */
/* Ch.4 Experience Storytelling                                        */
/* ================================================================== */
const p22 = byId.P22;
chapterOpener("ch4", "Ch.4", "Experience Storytelling", "A physical space written as a visitor’s story.", [
  ["littleme", "Little Me", p22.role],
]);
const ex = littleMe.experienceDesign;
seamHero({
  id: "littleme", section: "Ch.4 Little Me", chapter: "Chapter 4, Experience Storytelling", title: "Little Me", role: p22.role,
  image: littleMe.hero.image,
  logline: "A self-paced interactive exhibition, more invitation than instruction, where students moved through small activities at their own pace.",
  rows: [
    ["Team", "27 people; RMIT Diversity & Inclusion Office, Wellbeing, Student Life, Current Media Club and independent RMIT artists"],
    ["Timeframe", `${p22.year}, RMIT Hanoi Industry and Innovation Hub`],
    ["Outcome", "316 visits against a 300 target, nearly 7% return rate, 34,588 organic reach"],
    ["Build", "Six months of planning; 18 million VND raised; RMIT Wellbeing a key partner"],
  ],
  stripItems: littleMe.hero.strip,
  extra: `<p class="step">Brief and constraints</p><p class="small-body">${md(littleMe.participation.body[0].split(". ")[0] + ".")} ${said("Most students quietly avoided anything that looked like an intervention. The safe formats were safe for the organiser, not for the audience.")}</p>`,
});

/* Visitor journey in the order of the numbered floor-plan legend. */
const journey = ["Check-in and name tag", "Buddy pick-up", "Exhibition Zone I: Childhood’s Core Memories", "Drawing Little Me, table and pinboard", "Shower Thoughts", "Exhibition Zone II: Accept Your Differences", "Calm Jar Decoration", "Supportive Booklet"];
page("littleme-structure", "Ch.4 Little Me", "bone", () => `
<div class="split lm-merge">
  <div class="col-text">
    ${stepTitle("Structure: the visitor’s story arc", ex.title)}
    ${paras(ex.body, "small-body")}
    <ol class="flow tight two">${journey.map((j) => `<li>${j}</li>`).join("")}</ol>
    <p class="muted">Order follows the numbered legend of the floor plan.</p>
    <p class="step">Why an exhibition, not one of seven safe formats</p>
    <p class="small-body">${said("A talk show, a webinar, a workshop, a panel, a campus booth, a coffee chat, an online campaign: all proven, all with a template. But would a student having a hard month walk up to a booth and say so? So I chose the option with no template: a self-paced exhibition where nobody ever had to say their struggle out loud.")}</p>
    <p class="small-body">${said("The risk for the university was that an artwork might bring back a painful memory. So we built a response procedure for visitors who became emotionally affected, and checked every visitor-contributed piece before it went on display.")}</p>
  </div>
  <div class="col-media">
    ${figure(ex.floorPlanFigure.src, "floor-plan", 540, 290, ex.floorPlanFigure.caption, "contain", "doc")}
    <div class="strip six-tall">${["1", "7", "13"].map((t, i) => img(`sources/p22-jar-${t}.jpg`, `jar-${i + 1}`, 84, 149, "cover")).join("")}${["0.5", "2.8", "5.2"].map((t, i) => img(`sources/p22-setup-${t}.jpg`, `setup-${i + 1}`, 84, 149, "cover")).join("")}</div>
    <p class="caption">Left: ${md(ex.jarVideo.caption)} Right: ${md(ex.setupVideo.caption)} Three frames from each clip.</p>
  </div>
</div>`, 3, "Structure: the visitor's story arc");

page("littleme-result", "Ch.4 Little Me", "bone", () => `
<div class="split">
  <div class="col-text">
    ${stepTitle("Production result", littleMe.results.title)}
    ${paras(littleMe.results.body)}
    ${stats(littleMe.results.resultsStat.items, "four")}
    <p class="step">Reflection</p>
    <p class="small-body">${said("On day two, a student who had visited the day before came back with a friend from outside RMIT, who technically was not allowed in. She had loved the experience so much that she wanted her friend to have it too, and she was not the only one.")}</p>
    <p class="pull small">${said("When a space feels safe, people don’t just join. They bring others in. People do not sneak friends into something that was just okay.")}</p>
  </div>
  <div class="col-media">${figure(littleMe.leadership.teamFigure.src, "team", 520, 390, littleMe.leadership.teamFigure.caption, "cover")}</div>
</div>`, 3, "Production result and reflection");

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
  current = pages.length + 1; /* so frame() records this page */
  seamHero({
    id, section: "Where my stories come from", chapter: "Where my stories come from", title, role: p.role,
    image: artSrc, imageFit: fit, imageH: 338,
    logline: p.tension,
    rows: [["Timeframe", p.year], ["Type", p.publicType], ["Key artifact", artCaption]],
    extra: `<p class="step">The writing skill it shows</p><p class="lead">${frame(skill)}</p>
      ${todo("Source documents for this project are linked on the website only.")}`,
  });
}
supportPage("tresemme", "TRESemmé Vietnam", p20, tresemme.creatorSystem.figure.src, tresemme.creatorSystem.figure.caption,
  "Audience insight into a story angle: turning a gap between visibility and connection into the idea “Step up your hair game at home”.");
supportPage("belocal", "Be Local", p31, beLocal.images.workflow, "The Be Local workflow: Project Manager to deliverable PICs to team members, with double-review and weekly meetings.",
  "Structure before story: a seven-person venture plan held together by one workflow, the same scaffolding a writers’ room runs on.");
supportPage("empacts", "EMPACTS", p25, "/images/cases/p25/p25-event.jpg", "The webinar reached an external audience, evidence that the operating system supported public programming.",
  "Building a community and its narrative: an organisation of 54 members, six departments, and 21 roles that had to explain itself in public.", "cover");

/* ================================================================== */
/* All work: two pages, grouped by the site's category filters         */
/* ================================================================== */
const CASE_ANCHOR: Record<string, string> = { P35: "starx", P01: "qnh", P02: "muaha", P03: "pnj", P13: "maggi", P07: "cleaning", P05: "buv", P22: "littleme", P20: "tresemme", P31: "belocal", P25: "empacts" };
/* Each project sits once, under the first of its site tags in this order (writing first). */
const CATEGORY_ORDER = ["Creative Content", "Culture & Editorial", "Event & Production", "Sustainability & Advocacy", "Strategy & Research", "Project Management"];
const yearNum = (y: string) => Number((y.match(/\d{4}/g) ?? ["0"]).slice(-1)[0]);
const groups = CATEGORY_ORDER.map((c) => ({
  cat: c,
  items: projects.filter((p: P) => CATEGORY_ORDER.find((k) => p.tags.includes(k)) === c)
    .sort((x: P, y: P) => Number(!!CASE_ANCHOR[y.id]) - Number(!!CASE_ANCHOR[x.id]) || yearNum(y.year) - yearNum(x.year)),
})).filter((g) => g.items.length);
const thumbOf = (p: P) => {
  const im = REAL_IMAGES[p.id];
  if (!im) return null;
  return im.poster ?? im.thumb;
};
const card = (p: P, tw: number, th: number) => {
  const t = thumbOf(p);
  const others = p.tags.filter((t: string) => t !== groups.find((g) => g.items.includes(p))!.cat);
  const inner = `${t ? img(t, `card-${p.id.toLowerCase()}`, tw, th, "cover", p.title) : `<span class="plate" style="width:${tw}px;height:${th}px"><img src="canva-assets/star-bone.png" width="24" height="24" alt=""></span>`}
    <span class="card-text"><span class="card-title">${esc(p.title)}</span><span class="card-role">${esc(p.role)}</span><span class="card-meta">${esc(p.year)}${others.length ? `, also ${esc(others.join(", "))}` : ""}</span>${CASE_ANCHOR[p.id] ? `<span class="card-go">See page %%PAGE:${CASE_ANCHOR[p.id]}%% →</span>` : ""}</span>`;
  return `<div class="card">${CASE_ANCHOR[p.id] ? a(CASE_ANCHOR[p.id], inner, "card-link") : `<div class="card-link">${inner}</div>`}</div>`;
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
/* Overview + Contact                                                  */
/* ================================================================== */
const writingCredits = projects.filter((p: P) => /script|writer/i.test(p.role));
page("overview", "Overview", "bone", () => `
<div class="grid-overview">
  <div>
    <h1>Story Architect</h1>
    <p class="lead">${md(about.intro.lead)}</p>
    <p class="lead differentiator">${frame("I am a writer who builds the scaffolding stories run on: beat sheets, segment maps, and run-of-show.")}</p>
    ${paras([about.approach[1]])}
  </div>
  <div class="overview-stats">
    ${stats([
      { value: String(writingCredits.length), label: "projects with a script or writing credit" },
      { value: "5", label: "StarX formats and maps developed, one delivered live" },
      { value: "1st", label: "prize for audience engagement, Mùa Hạ Của Chúng Tôi (class collective)" },
    ], "stack")}
  </div>
</div>`, 1, "Overview");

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
  { label: "Ch.1 excerpt: Sunday We Vibe EP01", to: "starx-structure" },
  { label: "Ch.2 Mùa Hạ Của Chúng Tôi", to: "muaha" },
  { label: "Ch.2 excerpt: Mùa Hạ script", to: "muaha-excerpt" },
  { label: "Ch.3 MAGGI Recipe Solution", to: "maggi" },
  { label: "Ch.3 excerpt: MAGGI storyboard script", to: "maggi-storyboard" },
  { label: "Ch.4 Little Me", to: "littleme" },
  { label: "Ch.4 the visitor’s story arc", to: "littleme-structure" },
];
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
    <p class="step toc-gap">Before the work</p>
    <ul class="toc">
      <li>${a("about", `<span>About</span><span>${anchors.about}</span>`)}</li>
      <li>${a("skills", `<span>Core skills</span><span>${anchors.skills}</span>`)}</li>
    </ul>
  </div>
  <div>
    <p class="step">The full path</p>
    <ul class="toc">${chapterRows.map(([id, t, cases]) => `<li class="chap">${a(id, `<span>${esc(t)}</span><span>${anchors[id]}</span>`)}</li>${cases.map(([cid, ct]) => `<li class="sub">${a(cid, `<span>${esc(ct)}</span><span>${anchors[cid]}</span>`)}</li>`).join("")}`).join("")}
    <li class="chap">${a("archive", `<span>All work, ${projects.length} projects by category</span><span>${anchors.archive}</span>`)}</li>
    <li class="chap">${a("overview", `<span>Overview</span><span>${anchors.overview}</span>`)}</li>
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
for (const l of links) l.label = l.label.replace(/%%PAGE:([a-z0-9-]+)%%/g, (_, id) => String(anchors[id]));
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>Felix Phan, Portfolio 2026</title>
<link rel="stylesheet" href="print.css">
</head><body>
${body}
</body></html>`;
writeFileSync(join(HERE, "print.html"), html);
writeFileSync(join(HERE, "build-data.json"), JSON.stringify({ anchors, outline, links, todos: TODOS, framing: FRAMING, interview: INTERVIEW, manifest, pages: pages.map((p) => ({ n: p.n, id: p.id, section: p.section })) }, null, 2));
console.log(`pages: ${pages.length}, images: ${manifest.length}, todos: ${TODOS.length}`);
