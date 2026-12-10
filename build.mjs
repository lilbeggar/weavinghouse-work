// build.mjs — weaves writing/*.md into the writing page.
// Template: writing.html (built output + structural skeleton)
// Styles:   loom.css (exiled stylesheet, untouched by the build)
// Output:   overwrites writing.html in place.
// Run:  node build.mjs
import { readFileSync, writeFileSync, readdirSync } from "fs";
import { join } from "path";

const ROOT = new URL(".", import.meta.url).pathname.replace(/^\//, "");
const WRITING_DIR = join(ROOT, "writing");
const TEMPLATE = join(ROOT, "writing.html");

// ---- minimal frontmatter parser (--- ... --- block) ----
function parseFrontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { meta: {}, body: text };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_-]+)\s*:\s*(.*)$/);
    if (kv) meta[kv[1].trim().toLowerCase()] = kv[2].trim();
  }
  return { meta, body: text.slice(m[0].length) };
}

// ---- tiny inline markdown: *em*, **strong**, `code` ----
function inline(md) {
  return md
    .replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
}

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
function formatDate(iso, withYear) {
  const d = new Date(iso + (iso.length === 10 ? "T12:00:00" : ""));
  if (isNaN(d)) return "";
  return `${MONTHS[d.getMonth()]}${withYear ? " " + d.getFullYear() : ""}`;
}

// ---- gather essays ----
const slugs = readdirSync(WRITING_DIR).filter(f => f.endsWith(".md"));
const articles = [];

for (const file of slugs) {
  const slug = file.replace(/\.md$/, "");
  const { meta, body } = parseFrontmatter(readFileSync(join(WRITING_DIR, file), "utf8"));

  // Title: frontmatter, else first "# heading", else prettified filename
  let title = meta.title;
  if (!title) {
    const h = body.match(/^#\s+(.+)$/m);
    title = h ? h[1].trim() : slug.replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase());
  }

  const paragraphs = body.split(/\r?\n\s*\r?\n/).map(p => p.trim()).filter(Boolean);

  // minutes: use frontmatter if given, else estimate at 200 wpm
  const words = body.split(/\s+/).length;
  const minutes = parseInt(meta.minutes, 10) || Math.max(1, Math.round(words / 200));

  const date = meta.date || "";
  const type = meta.type || "Essay";
  const byline = meta.byline || "";

  articles.push({
    slug, title, date, byline,
    metaShort: `${type} · ${minutes} min${date ? " · " + formatDate(date, false) : ""}`,
    metaFull: `${type} · ${minutes} min${date ? " · " + formatDate(date, true) : ""}`,
    byline,
    body: paragraphs.map(inline),
  });
}

// newest first; undated sink to bottom
articles.sort((a, b) => (b.date || "").localeCompare(a.date || ""));

// ---- inject into template ----
let html = readFileSync(TEMPLATE, "utf8");

// 1. Regenerate the index article cards between the INDEX markers.
const indexStart = html.indexOf("<!-- INDEX:BUILD -->");
const indexEnd = html.indexOf("<!-- /INDEX:BUILD -->");
if (indexStart === -1 || indexEnd === -1) throw new Error("INDEX:BUILD markers not found in template");
const indexMarkup = articles.map(a => `
      <article>
        <div class="cloth-header">
          <a href="#/article/${a.slug}">
            <h2>${a.title}</h2>
            <div class="tuck"><span><span class="shuttle">⟡</span>${a.metaShort}</span><span>${a.byline || "&nbsp;"}</span></div>
          </a>
        </div>
        <div class="preview">
          <p>${a.body[0].replace(/<[^>]+>/g, "").slice(0, 160).trim()}…</p>
          <a class="continue" href="#/article/${a.slug}">Advance the warp →</a>
        </div>
      </article>`)
    .join("\n\n");
html = html.slice(0, indexStart) + "<!-- INDEX:BUILD -->" + indexMarkup + "\n    " + html.slice(indexEnd);

// 2. Replace the ARTICLES map.
const dataLiteral = "  const ARTICLES = " + JSON.stringify(
  Object.fromEntries(articles.map(a => [a.slug, { title: a.title, meta: a.metaFull, byline: a.byline, body: a.body }])),
  null, 2).split("\n").join("\n  ") + ";";

if (!/\bconst ARTICLES = /.test(html)) throw new Error("ARTICLES marker not found in template");
html = html.replace(/\bconst ARTICLES = [\s\S]*?;\n/, dataLiteral + "\n");

// 3. Stamp the footer with the build time.
const stamp = new Date().toLocaleString("en-GB", {
  day: "numeric", month: "short", year: "numeric",
  hour: "2-digit", minute: "2-digit", hour12: false
});
html = html.replace(/<!-- BUILD:STAMP -->[\s\S]*?<!-- \/BUILD:STAMP -->/,
  `<!-- BUILD:STAMP -->${stamp}<!-- /BUILD:STAMP -->`);

writeFileSync(TEMPLATE, html);
console.log(`Wove ${articles.length} essay(s):`);
for (const a of articles) console.log(`  - ${a.title}  (${a.metaFull})`);
console.log(`Output: ${TEMPLATE}`);
