/*
	Draws the documentation as a site: a list of files, with their paths. It doesn't write them, so it also works in a page.
*/

import Lilact from "lilact";
import { createIndex, headingsOf, KINDS, readDoc, textOfBlocks, uniqueSlug } from "./doc.js";
import { escapeAttribute, escapeText } from "./dom.js";
import { highlight } from "./highlight.js";
import { drawMath as drawWithKaTeX } from "./math.js";
import { parseInline, plainText } from "./markdown.js";
import { searchItems } from "./search.js";
import { drawTexts, textHref } from "./text.js";

const Site = Lilact.createContext(null);

/** Gives the templates what they need: the documentation, this page, and the functions that make addresses. */
export const useSite = () => Lilact.useContext(Site);

/** HTML that is put into the page as it is. The parts of an element can be in several ones. */
export const Raw = ({ html, from }) => Lilact.createElement("lilact-raw", { "data-html": html, "data-from": from });

/**
 * Marks a text that can be edited, if the editor is turned on: `of` is an entry, a module, or a parsed Markdown file.
 */
export function Editable({ of: item, children }) {
	const { doc, options } = useSite();
	if (!options.editor) return children;
	const { path, begin, end } = item.blocks ? { path: item.path } : item.comment ?? item.position ?? (item.source ? { path: item.source.path, begin: item.source.begin } : { path: item.path, begin: -1 });
	const place = { path, begin, end, version: doc.versionOf(path), name: item.name, kind: item.kind ?? (item.entries ? "module" : undefined), params: item.signatures?.[0]?.params.map(x => x.name).filter(x => /^[\w$]+$/.test(x)) };
	return Lilact.createElement("div", { className: "editable-text", "data-place": JSON.stringify(place) }, children);
}

const unescapeAttribute = text => text.replace(/&quot;/g, "\"").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

function draw(element) {
	try { return Lilact.foreign.drawAsText(element); }
	catch (error) { throw templateError(error); }
}

// Tells the name of the template, also when it fails while it is drawn
function templateError(error) {
	if (error?.is_known) return error;
	const { fileName, lineNumber, message } = error?.fileName ? error : Lilact.traceError(error), file = String(fileName ?? "").match(/\/@lilact-doc\/\d+\/(.*)$/)?.[1].split("lilact-doc/theme/").at(-1), line = file && Number.isInteger(lineNumber) ? lineNumber : undefined;
	return Object.assign(new Error(`${file || "A template"}${line !== undefined ? `, line ${line + 1}` : ""}: ${message}`), { cause: error, is_known: true, template: file, line, reason: message });
}

let theme_count = 0;

/**
 * Loads the templates.
 *
 * @param {(path: string) => string | undefined} theme - Gives the source of a template of your own.
 * @param {(path: string) => string} base - Gives the source of an original one. It is used if there is no own one, and by
 * `import Sidebar from "lilact-doc/theme/Sidebar.jsx"`.
 */
function loadTheme(theme, base) {
	const folder = `/@lilact-doc/${++theme_count}/`;
	const outer = Lilact.resolver;
	Lilact.importObjectPaths["lilact-doc"] = { useSite, Raw, Editable, KINDS, highlight, parseInline, plainText, uniqueSlug };
	Lilact.resolver = path => {
		if (!path.startsWith(folder)) return outer?.(path);
		const name = path.slice(folder.length);
		return name.includes("lilact-doc/theme/") ? base(name.split("lilact-doc/theme/")[1]) : theme(name) ?? base(name);
	};
	try { return Object.fromEntries(["Page", "Markdown", "Module", "Index"].map(x => [x, Lilact.require(`${folder}${x}.jsx`).default])); }
	catch (error) {
		throw templateError(error);
	}
	finally { Lilact.resolver = outer; }
}

/**
 * Loads the templates, and gives the function that draws with them.
 *
 * @param {object} doc - From {@link readDoc}.
 * @param {object} files - Where the templates come from: `theme` and `base` give the source of a file by its name.
 * @param {object} [options] - The ones of the configuration.
 * @param {(path: string, root: string) => string} [assetOf] - Gives the address of a file of the project.
 */
export function makeDrawer(doc, { theme = () => {}, base }, options = {}, assetOf = (path, root) => `${root}assets/files/${encodeURI(path)}`) {
	const templates = loadTheme(theme, base);
	const drawFormula = options.drawMath ?? drawWithKaTeX;

	doc.sourceLink = ({ path, line }) => {
		if (options.disableSources) return;
		if (options.sourceLinkTemplate) return options.sourceLinkTemplate.replace("{path}", path).replace("{line}", line).replace("{gitRevision}", options.gitRevision ?? "HEAD");
		return doc.repository && `${doc.repository.url}/blob/${options.gitRevision ?? doc.repository.branch ?? "HEAD"}/${doc.repository.folder ? `${doc.repository.folder}/` : ""}${path}#L${line}`;
	};

	/** What shows the source beside the page, if that is possible: the path and the line. */
	doc.sourcePlace = ({ path, line }) => options.has_sources && !options.disableSources ? `${path}:${line}` : undefined;

	/** Everything that the templates of a page can ask for. */
	function siteOf(page) {
		const root = "../".repeat(page.href.split("/").length - 1);
		return {
			doc, options, root, page: { options, slugs: new Map, headings: [], ...page },
			url: x => x.startsWith(`${page.href}#`) ? x.slice(page.href.length) : /^(?:[a-z][\w+.-]*:|\/\/|#)/i.test(x) ? x : root + x,
			asset: (x, from) => assetFor(x, from, root),
			drawMath: drawFormula,
		};
	}

	/** Draws an element in a site of {@link siteOf}. */
	const drawIn = (site, element) => finish(draw(Lilact.createElement(Site, { value: site }, element)), site);

	return { templates, siteOf, drawIn };

	function assetFor(src, from, root) {
		if (/^(?:[a-z][\w+.-]*:|\/\/|#)/i.test(src)) return src;
		let path = src.replace(/[?#].*$/, "");
		try { path = decodeURI(path); } catch { /* it has a % that is only a % */ }
		const target = path.startsWith("/") ? path.slice(1) : Lilact.joinPaths(from ?? "", path);
		if (target.startsWith("..")) return src;
		return assetOf(target, root);
	}

	// Puts the raw parts in their places, and gives them the addresses of the site
	function finish(html, site) {
		return html.replace(/<lilact-raw data-html="([^"]*)"(?: data-from="([^"]*)")?><\/lilact-raw>/g, (_, text, from) => {
			text = unescapeAttribute(text);
			if (from === undefined) return text;
			return text.replace(/(<[a-z][^<>]*?\s)(src|href|srcset|poster)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi, (all, before, name, value = "", value2) => {
				value ||= value2 ?? "";
				if (!value || name.toLowerCase() === "srcset" && /[\s,]/.test(value)) return all;
				if (name.toLowerCase() !== "href") return `${before}${name}="${escapeAttribute(assetFor(value, from, site.root))}"`;
				const { href, is_external } = doc.linkFor(value, from);
				return `${before}${name}="${escapeAttribute(href === undefined ? value : is_external || href.startsWith("#") ? href : site.url(href))}"`;
			});
		});
	}
}

/**
 * Draws all the pages.
 *
 * @param {object} doc - From {@link readDoc}.
 * @param {object} files - Where the templates and the scripts come from: `theme` and `base` give the source of a file by its name.
 * @param {object} [options] - The ones of the configuration.
 * @returns {{ files: Map<string, string>, assets: Set<string>, has_math: boolean, is_live: boolean }} The files of the site, and the paths of
 * the ones of the project that should be copied into `assets/files`.
 */
export function drawSite(doc, { theme = () => {}, base }, options = {}) {
	const files = new Map, assets = new Set;
	const drawer = makeDrawer(doc, { theme, base }, options, (path, root) => { assets.add(path); return `${root}assets/files/${encodeURI(path)}`; });
	const { templates, siteOf, drawIn } = drawer;
	const h = Lilact.createElement;
	const site_url = addressOf(options.url), has_texts = options.llms !== false;
	let has_math = false, is_live = false;

	const places = [...doc.pages.filter(x => !x.front.hidden), ...doc.modules.map(x => ({ href: x.href, label: x.name }))];

	function drawPage({ href, title, summary, label, content, editPath, ids = [], has_text = true }) {
		const site = siteOf({ href, slugs: new Map(ids.map(x => [x.toLowerCase(), 1])), label });
		const { page, root } = site;

		let inner, body;
		try {
			inner = drawIn(site, h(content[0], content[1]));
			const index = places.findIndex(x => x.href === href);
			body = drawIn(site, h(templates.Page, { headings: page.headings, previous: places[index - 1], next: index >= 0 ? places[index + 1] : undefined, editLink: options.editLinks !== false && editPath && doc.repository && options.editLinks ? `${doc.repository.url}/edit/${doc.repository.branch ?? "main"}/${editPath}` : undefined }, h(Raw, { html: inner })));
		}
		catch (error) { const { template, line, reason } = error; throw Object.assign(new Error(`${href} can't be drawn: ${error.message}`), { cause: error, template, line, reason }); }

		has_math ||= Boolean(page.has_math);
		is_live ||= Boolean(page.is_live);
		const full_title = title === doc.name ? title : `${title} - ${doc.name}`;
		const text = (summary ?? "").replace(/[`*_]|\[([^\]]*)\]\([^)]*\)/g, "$1").slice(0, 200) || doc.description;
		files.set(href, `<!doctype html>
<html lang="${escapeAttribute(options.lang ?? "en")}" data-root="${root}"${options.editor ? ` data-edit="site"${editPath ? ` data-path="${escapeAttribute(editPath)}"` : ""}` : ""}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
<title>${escapeText(full_title)}</title>
${text ? `<meta name="description" content="${escapeAttribute(text)}">\n` : ""}<meta property="og:title" content="${escapeAttribute(full_title)}">
${text ? `<meta property="og:description" content="${escapeAttribute(text)}">\n` : ""}<meta property="og:site_name" content="${escapeAttribute(doc.name)}">
${site_url ? `<meta property="og:type" content="website">
<meta property="og:url" content="${escapeAttribute(site_url + shortHref(href))}">
<link rel="canonical" href="${escapeAttribute(site_url + shortHref(href))}">
` : ""}${has_texts && has_text ? `<link rel="alternate" type="text/markdown" href="${root}${encodeURI(textHref(href))}">\n` : ""}<meta name="generator" content="lilact-doc">
<script>try{const t=localStorage.getItem("lilact-doc-theme");if(t)document.documentElement.dataset.theme=t}catch{}</script>
<link rel="icon" href="${root}assets/icon.svg">
${options.pwa !== false ? `<link rel="manifest" href="${root}manifest.webmanifest">\n` : ""}${page.has_math ? `<link rel="stylesheet" href="${root}assets/katex/katex.min.css">\n` : ""}<link rel="stylesheet" href="${root}assets/style.css">
<script defer src="${root}assets/site.js"></script>
${page.is_live ? `<script type="module" src="${root}assets/live.js"></script>\n` : ""}${options.head ? `${options.head}\n` : ""}</head>
<body>
${body}
</body>
</html>
`);
	}

	const hasTitle = ({ blocks }) => blocks.some(x => x.t === "heading" && x.level === 1 || x.t === "html" && /<h1\b/i.test(x.text));
	const MarkdownPage = ({ page }) => [
		(!page.is_home || page.front.title) && !hasTitle(page.document) && h("h1", { key: "title" }, page.title), // the first page is as it is written
		h(Editable, { key: "text", of: page.document }, h(templates.Markdown, { document: page.document })),
	];
	for (const x of doc.pages) drawPage({ href: x.href, title: x.is_home ? doc.name : x.title, summary: x.is_home && !x.front.description && doc.description || x.summary, label: x.label, content: [MarkdownPage, { page: x }], editPath: x.path });
	for (const x of doc.modules) drawPage({ href: x.href, title: x.name, summary: x.document.blocks.length ? textOfBlocks(x.document) : x.entries.map(y => y.name).join(", "), label: x.name, content: [templates.Module, { module: x }], ids: x.entries.map(y => y.id) });
	if (doc.modules.some(x => x.entries.length)) drawPage({ href: "api/index.html", title: "Index", label: "Index", content: [templates.Index, {}], has_text: false });

	if (!files.has("index.html")) { // there is no page to begin with
		const first = doc.modules[0]?.href ?? doc.pages[0]?.href;
		if (first) files.set("index.html", files.get(first).replaceAll(`="${"../".repeat(first.split("/").length - 1)}`, "=\"").replace(/data-root="[^"]*"/, "data-root=\"\"").replace(/(href=")#/g, `$1${first}#`));
	}

	if (options.search !== false) files.set("assets/search-items.js", `window.lilactDocItems=${JSON.stringify(searchItems(doc, { headingsOf, textOfBlocks })).replace(/</g, "\\u003c")}`);
	if (site_url) {
		const pages = [...files.keys()].filter(x => x.endsWith(".html") && !doc.pages.some(y => y.href === x && y.front.hidden) && (x !== "index.html" || doc.pages.some(y => y.is_home)));
		files.set("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map(x => `<url><loc>${escapeText(site_url + shortHref(x))}</loc></url>\n`).join("")}</urlset>\n`);
		if (new URL(site_url).pathname === "/") files.set("robots.txt", `User-agent: *\nAllow: /\nSitemap: ${site_url}sitemap.xml\n`); // it is only read at the beginning of a host
	}
	if (has_texts) for (const [name, x] of drawTexts(doc, { url: site_url, isAsset: x => assets.has(x) })) files.set(name, x);
	files.set("assets/style.css", [base("style.css"), theme("style.css")].filter(Boolean).join("\n\n"));
	return { files, assets, has_math, is_live };
}

// The address of the site, with a slash at its end
function addressOf(url) {
	if (!url) return;
	if (!URL.canParse(url) || !/^https?:$/.test(new URL(url).protocol)) throw new Error(`The option "url" should be the address of the site, like https://example.com/docs/. It is ${JSON.stringify(url)}.`);
	return new URL(url).href.replace(/[?#].*$/, "").replace(/(?:index\.html)?$/, "").replace(/\/*$/, "/");
}
const shortHref = href => encodeURI(href.replace(/(^|\/)index\.html$/, "$1"));

/** The files that make the site an app: it can be installed, and be read without a connection. */
export function drawApp(doc, paths, version, options = {}) {
	const manifest = {
		name: doc.name, short_name: doc.name.slice(0, 24), description: doc.description, start_url: "index.html", scope: "./", display: "standalone",
		background_color: "#08090a", theme_color: "#08090a", icons: [{ src: "assets/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
	};
	return new Map([
		["manifest.webmanifest", JSON.stringify(manifest, null, 2)],
		["sw.js", `// Keeps the site for reading it without a connection. It is made by lilact-doc.
const NAME = ${JSON.stringify(`lilact-doc:${doc.name}:`)}, VERSION = NAME + ${JSON.stringify(version)}, EDITS = "lilact-doc-edits:" + registration.scope;
const FILES = ${JSON.stringify(paths.filter(x => x !== "sw.js" && !/\.html\.md$|^(?:llms|llms-full|robots)\.txt$|^sitemap\.xml$/.test(x)).map(encodeURI))};

addEventListener("install", event => event.waitUntil(caches.open(VERSION).then(cache => Promise.all(FILES.map(x => cache.add(new Request(x, { cache: "reload" })).catch(() => {})))).then(() => skipWaiting())));
addEventListener("activate", event => event.waitUntil(caches.keys().then(names => Promise.all(names.filter(x => x.startsWith(NAME) && x !== VERSION).map(x => caches.delete(x)))).then(() => clients.claim())));

// The newest version, or the one that is kept if it doesn't come
addEventListener("fetch", event => {
	const { request } = event;
	if (request.method !== "GET" || !request.url.startsWith(registration.scope)${options.is_editing ? " || request.url.endsWith(\"/lilact-doc-changes\")" : ""}) return;
	event.respondWith((async () => {
		const cache = await caches.open(VERSION);
		const url = new URL(request.url);
		url.search = url.hash = "";
		if (url.href.endsWith("/")) url.href += "index.html";
		${options.editor ? `const edited = await caches.match(url.href, { cacheName: EDITS }); // the pages that are changed in this browser
		${options.is_editing ? "" : "if (edited) return edited;\n\t\t"}` : ""}const kept = ${options.editor ? "edited ?? " : ""}await cache.match(url.href);
		${options.is_editing ? "" : "if (kept && url.pathname.includes(\"/assets/\")) return kept;"}
		try {
			const response = await fetch(request);
			if (response.ok) cache.put(url.href, response.clone());
			return response;
		}
		catch (error) {
			if (kept) return kept;
			throw error;
		}
	})());
});
`],
	]);
}

export { createIndex, headingsOf, readDoc };
