/*
	Joins what is read from the code and from the Markdown files into one object, that the templates draw.
*/

import Lilact from "lilact";
import { readCode } from "./code.js";
import { summaryOf } from "./comments.js";
import { parseInline, parseMarkdown, plainText, slugOf } from "./markdown.js";
import { versionOf } from "./write.js";

export const KINDS = { component: "Components", hook: "Hooks", function: "Functions", class: "Classes", constant: "Constants", type: "Types" };

/**
 * Reads the documentation of a project.
 *
 * @param {object} options
 * @param {(path: string) => string | undefined} options.resolver - Gives the source of a file. It is the only way in which files are read, so
 * the documentation can come from a disk, a server or an editor.
 * @param {string[]} [options.entries] - The files that others import. What they export is documented.
 * @param {string[]} [options.pages] - The Markdown files, in their order. A resolver can't tell which files there are.
 * @param {string} [options.readme] - The Markdown file of the first page.
 * @param {string} [options.name] - The name of the project.
 * @param {"kind" | "name" | "source"} [options.sort] - The order of what is in a module.
 * @param {boolean} [options.math] - Whether `$` begins a formula.
 * @returns {object} The pages, the modules with their entries, and `find(name)`, `parse(markdown, path)` and `linkFor(href, path)`.
 */
export function readDoc({ resolver, entries = [], pages = [], readme, name = "Documentation", version, description, repository, math = true, sort = "kind", warn = () => {}, exported, ...options }) {
	const doc = { name, package_name: options.package_name, version, description, repository, options, warnings: [], exported: new Set(exported) };
	const parse = makeParser(math);
	const report = message => { doc.warnings.push(message); warn(message); };

	doc.modules = entries.length ? readCode({ entries, resolver, name: options.package_name ?? name, warn: report, ...options, exported: doc.exported }) : [];
	for (const x of doc.modules) x.href = `api/${x.id}.html`;

	// The Markdown file beside a module belongs to it
	const beside = path => path.replace(/\.(?:d\.)?[mc]?[jt]sx?$/, ".md");
	for (const x of doc.modules) {
		const path = beside(x.path);
		const text = !/(?:^|\/)index\.md$/.test(path) || x.path.includes("/") ? resolver(path) : undefined;
		x.document = parse(x.text ?? "", x.position?.path ?? x.path, x.position);
		if (text != null && path !== readme) x.guide = Object.assign(parse(withoutFront(text).text, path), { text: withoutFront(text).text });
	}
	const taken = new Set(doc.modules.filter(x => x.guide).map(x => beside(x.path)));

	doc.pages = [];
	for (const path of new Set([readme, ...pages])) {
		if (!path || taken.has(path)) continue;
		const source = resolver(path);
		if (source == null) { report(`${path} is not found.`); continue; }
		doc.pages.push(pageOf(path, String(source), path === readme));
	}
	const folders = new Map(doc.pages.map(x => [x.folder, x.path.split("/").slice(0, -1).at(-1) ?? ""]));
	doc.pages.sort((a, b) => Number(b.is_home) - Number(a.is_home) || order(folders.get(a.folder), folders.get(b.folder)) || a.order - b.order || order(a.path, b.path));

	doc.names = new Map; // where each name is documented
	const ranks = Object.keys(KINDS), way = [sort].flat()[0];
	for (const module of doc.modules) {
		if (/^(?:name|alphabetical)/.test(way)) module.entries.sort((a, b) => order(a.name, b.name));
		else if (!/^source/.test(way)) module.entries.sort((a, b) => ranks.indexOf(a.kind) - ranks.indexOf(b.kind));
		if (!doc.names.has(module.name)) doc.names.set(module.name, { href: module.href, kind: "module", name: module.name });
		const used = new Set;
		for (const x of module.entries) {
			for (x.id = x.name; used.has(x.id.toLowerCase()); ) x.id += "-1"; // Error and error are the same in some file systems and browsers
			used.add(x.id.toLowerCase());
			x.module = module;
			x.href = `${module.href}#${x.id}`;
			for (const name of [x.name, ...x.also ?? []]) if (!["component", "hook", "function", "class", "type", "constant"].includes(doc.names.get(name)?.kind)) doc.names.set(name, x);
			for (const y of x.members ?? []) {
				if (y.kind && x.kind !== "type") doc.names.set(`${x.name}.${y.name}`, { href: `${module.href}#${x.id}.${y.name}`, kind: y.kind, name: `${x.name}.${y.name}` });
			}
			x.document = parse(x.text, x.source.path, x.comment);
		}
	}
	doc.parse = parse;
	const versions = new Map;
	doc.versionOf = path => { if (!versions.has(path)) versions.set(path, versionOf(resolver(path) ?? "")); return versions.get(path); };
	return withFinders(doc);

	function pageOf(path, source, is_home) {
		const { text, front, lines } = withoutFront(source);
		const document = parse(text, path);
		document.offset = lines;
		const [first] = document.blocks;
		const title = front.title ?? (first?.t === "heading" ? plainText(parseInline(first.text, document)) : undefined) ?? titleOf(path);
		const file = path.split("/").at(-1);
		const parts = path.split("/").slice(0, -1).filter(x => x !== ".").map(withoutNumber);
		const clean = [...parts.length > 0 && /^(?:docs?|pages?|documentation|guides?)$/i.test(parts[0]) ? parts.slice(1) : parts, withoutNumber(file).replace(/\.(?:md|markdown)$/i, "")];
		if (/^(?:readme|index)$/i.test(clean.at(-1)) && clean.length > 1) clean[clean.length - 1] = "index";
		return {
			path, title, document, text, is_home, front,
			label: front.label ?? (is_home && !front.title ? "Overview" : title),
			href: is_home ? "index.html" : `${clean.map(x => slugOf(x) || "page").join("/").replace(/^index$/, "overview").replace(/^(api|assets)(?=\/|$)/, "$1-guide")}.html`,
			folder: is_home ? "" : clean.slice(0, -1).join("/"),
			order: Number(front.order ?? file.match(/^(\d+)[-_. ]/)?.[1] ?? (/^(?:index|readme)\./i.test(file) ? -1 : /^(?:changes|changelog|history|releases?)\./i.test(file) ? 1e6 : /^(?:contributing|code_of_conduct|security)\./i.test(file) ? 1e5 : 1000)),
			summary: front.description ?? summaryOf(textOfBlocks(document)),
		};
	}
}

function withFinders(doc) {
	doc.find = written => {
		const name = written.replace(/^.*!/, "").replace(/#(?=\w)/, "."); // package!Name#member, as in TSDoc
		return doc.names.get(name) ?? doc.names.get(name.replace(/\(\)$/, "")) ?? doc.names.get(name.replace(/^[\w-]+\./, "")) ?? doc.names.get(name.replace(/\.\w+$/, "")); // or what it is a part of
	};
	doc.linkFor = (href, from) => linkFor(doc, href, from);
	doc.withLinks = withLinks;
	return doc;
}

/**
 * The index of a documentation as data: the pages with their sections, and the modules with their entries.
 *
 * @param {object} doc - From {@link readDoc}.
 */
export function createIndex(doc) {
	return {
		name: doc.name, repository: doc.repository,
		pages: doc.pages.map(({ path, title, label, href, folder, order, is_home, front, document }) => ({ path, title, label, href, folder, order, is_home, is_hidden: Boolean(front.hidden), headings: headingsOf(document).map(({ id, text, level }) => ({ id, text, level })) })),
		modules: doc.modules.map(x => ({ name: x.name, path: x.path, href: x.href, entries: x.entries.map(({ id, name, kind, href }) => ({ id, name, kind, href })) })),
		names: [...doc.names].map(([name, { href, kind }]) => [name, { href, kind }]),
	};
}

/** Makes from an index what the templates need for drawing a text. The entries themselves aren't in it. */
export const docOf = (index, { math = true } = {}) => withFinders({ ...index, names: new Map(index.names), parse: makeParser(math) });

const order = (a = "", b = "") => a.localeCompare(b, "en", { numeric: true });
const withoutNumber = name => name.replace(/^\d+[-_. ]+(?=\D)/, "");
const titleOf = path => { const x = withoutNumber(path.split("/").at(-1)).replace(/\.\w+$/, "").replace(/[-_]+/g, " "); return /^[A-Z\s]+$/.test(x) ? x[0] + x.slice(1).toLowerCase() : x[0].toUpperCase() + x.slice(1); };

// The lines between --- at the beginning
function withoutFront(text) {
	const [all, lines] = text.match(/^\uFEFF?---[ \t]*\r?\n([^]*?)\r?\n---[ \t]*(?:\r?\n|$)/) ?? [];
	if (!all) return { text, front: {}, lines: 0 };
	const front = {};
	for (const line of lines.split(/\r?\n/)) {
		const [, name, value] = line.match(/^([\w-]+)\s*:\s*(.*?)\s*$/) ?? [];
		if (name) front[name] = /^(true|false)$/.test(value) ? value === "true" : value.replace(/^(["'])(.*)\1$/, "$2");
	}
	return { text: text.slice(all.length), front, lines: all.split("\n").length - 1 };
}

/** The text of the paragraphs, for the search. */
export function textOfBlocks(document, blocks = document.blocks) {
	return blocks.map(x => x.t === "paragraph" ? plainText(parseInline(x.text, document)) : x.t === "list" ? x.items.map(y => textOfBlocks(document, y.blocks)).join("\n") : x.blocks ? textOfBlocks(document, x.blocks) : x.t === "table" ? [x.head, ...x.rows].flat().map(y => plainText(parseInline(y, document))).join(" ") : "").filter(Boolean).join("\n\n");
}

/** The headings of a text, with the names that they have in the address. */
export function headingsOf(document, used = new Map) {
	return document.blocks.filter(x => x.t === "heading").map(x => {
		const text = plainText(parseInline(x.text, document));
		return { level: x.level, text, id: x.id = uniqueSlug(text, used), block: x };
	});
}

export function uniqueSlug(text, used) {
	const slug = slugOf(text) || "section";
	const count = used.get(slug) ?? 0;
	used.set(slug, count + 1);
	return count ? `${slug}-${count}` : slug;
}

// The names of the code can be links: {@link Name} and [[Name]]
function withLinks(text) {
	return text.replace(/(?<=^|\n)[ \t>]*(`{3,}|~{3,})[^]*?(?:\n[ \t>]*\1[`~]*[ \t]*(?=\n|$)|$)|(?<!`)(`+)(?!`)(?:[^`]|(?!\2(?!`))`)+?\2(?!`)|\{@link(?:code|plain)?\s+([^\s|}]+)(?:\s*\|\s*|\s+)?([^{}]*)\}|\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g, (all, fence, ticks, target, label, target2, label2) => {
		if (fence || ticks) return all; // a code stays as it is
		const to = target ?? target2;
		if (!target && !/^[\w$.#]+$/.test(to)) return all;
		const shown = (label || label2)?.trim();
		return `[${shown || (/^\w+:/.test(to) ? to : `\`${to.replace(/^.*\.(?=\w+$)/, "")}\``)}](${/^\w+:/.test(to) ? to : `name:${to}`})`;
	});
}

const makeParser = math => function parse(text, path, position) { return { ...parseMarkdown(withLinks(text), { math }), path, position }; };

// Where a link of a Markdown file goes: another page, a name of the code, a file that is copied, or the repository.
function linkFor(doc, href, from) {
	if (href.startsWith("name:")) {
		const found = doc.find(href.slice(5));
		return found ? { href: found.href } : { href: undefined };
	}
	if (/^(?:[a-zA-Z][\w+.-]*:|\/\/)/.test(href)) {
		const base = doc.repository?.url && [`${doc.repository.url}/blob/`, `${doc.repository.url}/tree/`].find(x => href.startsWith(x));
		if (!base) return { href, is_external: true };
		const [, path, hash = ""] = href.slice(base.length).match(/^[^/]+\/([^#?]*)[^#]*(#.*)?$/) ?? [];
		const page = path && pageAt(doc, path);
		return page ? { href: page.href + hash } : { href, is_external: true };
	}
	if (href.startsWith("#")) return { href };

	const [, path, hash = ""] = href.match(/^([^#?]*)[^#]*(#.*)?$/);
	let target = path.startsWith("/") ? path.slice(1) : Lilact.joinPaths(from ?? "", path);
	try { target = decodeURI(target); } catch { /* it has a % that is only a % */ }
	const page = pageAt(doc, target);
	if (page) return { href: page.href + hash };
	const module = doc.modules.find(x => x.path === target);
	if (module) return { href: module.href + hash };
	return { path: target, hash, href: doc.repository ? `${doc.repository.url}/blob/${doc.repository.branch ?? "HEAD"}/${doc.repository.folder ? `${doc.repository.folder}/` : ""}${target}${hash}` : href, is_external: true };
}

const pageAt = (doc, path) => doc.pages.find(x => x.path.replace(/^\.\//, "") === path.replace(/\/$/, "") || x.path === `${path.replace(/\/$/, "")}/README.md` || x.path === `${path.replace(/\/$/, "")}/index.md`);
