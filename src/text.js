/*
	The documentation as plain Markdown, for the AI tools and for everyone who wants only the text: each page beside its HTML, a list of them
	in llms.txt, and all of them together in llms-full.txt. See https://llmstxt.org.
*/

import { KINDS } from "./doc.js";

/** The address of the text of a page. */
export const textHref = href => href.replace(/\.html(?=#|$)/, ".html.md");

/** Whether it only tells what was changed. It has all the words, and is rarely looked for. */
export const isHistory = page => /\b(?:changes|changelog|history|releases)\b/.test(page.href);

// What isn't a code, as the code stays as it is
const CODE = /((?<=^|\n)[ \t>]*(?:`{3,}|~{3,})[^]*?(?:\n[ \t>]*(?:`{3,}|~{3,})[ \t]*(?=\n|$)|$)|(?<!`)(`+)(?!`)(?:[^`]|(?!\2(?!`))`)+?\2(?!`))/;
function outsideCode(text, change) {
	let result = "";
	for (let rest = text; rest;) {
		const found = rest.match(CODE);
		result += change(found ? rest.slice(0, found.index) : rest) + (found?.[0] ?? "");
		rest = found ? rest.slice(found.index + found[0].length) : "";
	}
	return result;
}

const LINK = /(\]\(\s*)(<[^<>\n]*>|[^\s()<>]+(?:\([^\s()]*\)[^\s()]*)*)|(^ {0,3}\[[^\]\n]+\]:\s*)(\S+)|(<[a-z][^<>]*?\s(?:src|href)\s*=\s*")([^"]*)/gim;

/**
 * Draws the documentation as Markdown.
 *
 * @param {object} doc - From `readDoc`.
 * @param {object} options
 * @param {string} [options.url] - The address of the site. With it, the lists have whole addresses.
 * @param {(path: string) => boolean} [options.isAsset] - Whether a file of the project is copied into the site.
 * @returns {Map<string, string>} The files, by their paths.
 */
export function drawTexts(doc, { url, isAsset = () => false } = {}) {
	const files = new Map, pages = doc.pages.filter(x => !x.front.hidden), modules = doc.modules.filter(x => x.entries.length || x.document.blocks.length || x.guide);
	for (const x of doc.pages) files.set(textHref(x.href), textOfPage(x, rootOf(x.href)));
	for (const x of modules) files.set(textHref(x.href), textOfModule(x, rootOf(x.href)));

	const root = url ?? "", intro = `# ${doc.name}\n${doc.description ? `\n> ${doc.description.replace(/\s+/g, " ")}\n` : ""}`;
	const line = (x, title, summary) => `- [${title}](${root}${encodeURI(textHref(x.href))})${summary ? `: ${summary}` : ""}`;
	const list = (title, lines) => lines.length ? `\n## ${title}\n\n${lines.join("\n")}\n` : "";
	const pageLine = x => line(x, x.label, !x.is_home && x.summary && plain(x.summary));
	files.set("llms.txt", intro + list("Pages", pages.filter(x => !isHistory(x)).map(pageLine)) + list("API", modules.map(x => line(x, x.name, x.entries.map(y => y.name).join(", ")))) + list("Optional", pages.filter(isHistory).map(pageLine)));
	files.set("llms-full.txt", `${[intro, ...pages.filter(x => !isHistory(x)).map(x => textOfPage(x, root)), ...modules.map(x => textOfModule(x, root))].map(x => x.trim()).join("\n\n---\n\n")}\n`);
	return files;

	function plain(text) {
		const short = text.replace(/\{@link(?:code|plain)?\s+([^\s|}]+)[^}]*\}/g, "$1").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\s+/g, " ").trim();
		return short.length > 200 ? `${short.slice(0, 200).replace(/\s\S*$/, "")} …` : short;
	}

	// A text of a file, with the addresses that its links have from this place
	function write(text, from, root, shift = 0) {
		const addressOf = written => {
			const href = written.replace(/^<(.*)>$/, "$1"), { href: to, path, is_external } = doc.linkFor(href, from);
			if (to === undefined) return "#"; // a name that isn't documented
			if (path !== undefined && isAsset(path)) return `${root}assets/files/${encodeURI(path)}`;
			return is_external || to.startsWith("#") ? to : root + encodeURI(textHref(to));
		};
		return outsideCode(doc.withLinks(text).replace(/\r\n/g, "\n"), part => {
			const next = part.replace(LINK, (_, a, x, b, y, c, z) => `${a ?? b ?? c}${addressOf(x ?? y ?? z)}`);
			return shift ? next.replace(/^(#{1,5})(?=\s)/gm, x => "#".repeat(Math.min(6, x.length + shift))) : next;
		}).trim();
	}

	function textOfPage(page, root) {
		const has_title = page.document.blocks.some(x => x.t === "heading" && x.level === 1 || x.t === "html" && /<h1\b/i.test(x.text));
		return `${has_title ? "" : `# ${page.title}\n\n`}${write(page.text, page.path, root)}\n`;
	}

	function textOfModule(module, root) {
		const title = `# ${module.name}`, parts = [title];
		const add = text => { if (text) parts.push(text.replace(/^#\s+.*\n*/, x => x.trim() === title ? "" : x)); };
		add(write(module.text ?? "", module.path, root));
		for (const x of module.examples ?? []) parts.push(exampleOf(x, module.path, root));
		if (module.guide) add(write(module.guide.text, module.guide.path, root));
		for (const x of module.entries) parts.push(...textOfEntry(x, root));
		return `${parts.filter(Boolean).join("\n\n")}\n`;
	}

	function textOfEntry(entry, root, owner) {
		const { kind, source: { path }, signatures = [], members = [] } = entry, level = owner ? 3 : 2, is_component = kind === "component";
		const parts = [`${"#".repeat(level)} ${owner ? `${owner}.` : ""}${entry.name}`, [KINDS[kind] ? kind : undefined, entry.is_default && "default export", entry.is_static && "static", typeof entry.since === "string" && `since ${entry.since}`].filter(Boolean).join(", ")];
		const text = (x, shift = level) => write(x, path, root, shift), section = (title, content) => content && parts.push(`**${title}**\n\n${content}`);

		if (entry.deprecated) parts.push(`**Deprecated.**${entry.deprecated === true ? "" : ` ${text(entry.deprecated)}`}`);
		const code = codeOf(entry, owner);
		if (code) parts.push(`\`\`\`ts\n${code}\n\`\`\``);
		parts.push(text(entry.text ?? ""));
		for (const x of signatures) {
			const given = is_component ? x.params[0]?.members ?? [] : x.params;
			if (given.some(y => y.description || y.default || is_component && y.type || y.members?.some(z => z.description || z.default))) section(is_component ? "Props" : "Parameters", membersOf(given, text));
			if (!is_component && x.returns_description) section("Returns", text(x.returns_description));
		}
		if (kind === "type") section(entry.form === "enum" ? "Values" : "Members", membersOf(members, text));
		section("Throws", entry.throws?.map(x => `- ${x.type ? `\`${x.type}\` ` : ""}${inner(text(x.description))}`).join("\n"));
		if (entry.examples?.length) section(entry.examples.length > 1 ? "Examples" : "Example", entry.examples.map(x => exampleOf(x, path, root)).join("\n\n"));
		section("See also", entry.see?.map(x => `- ${inner(text(/^[\w$.]+$/.test(x) ? `{@link ${x}}` : x))}`).join("\n"));
		if (kind !== "type") for (const x of members) if (x.kind) parts.push(...textOfEntry({ ...x, source: x.source ?? entry.source }, root, entry.name));
		return parts;
	}

	function exampleOf(example, path, root) {
		if (example.text) return write(example.text, path, root, 2);
		const ticks = "`".repeat(Math.max(3, ...[...example.code.matchAll(/`{3,}/g)].map(x => x[0].length + 1)));
		return `${example.title ? `${example.title}\n\n` : ""}${ticks}jsx\n${example.code}\n${ticks}`;
	}
}

const rootOf = href => "../".repeat(href.split("/").length - 1);
const inner = (text, space = "  ") => text.replace(/\n(?=.)/g, `\n${space}`);

function membersOf(members, text, level = 0) {
	return members.map(x => {
		const about = [x.deprecated && `Deprecated.${x.deprecated === true ? "" : ` ${x.deprecated}`}`, x.description && text(x.description)].filter(Boolean).join(" ");
		const value = x.default !== undefined && x.default !== "undefined" && !about.includes(String(x.default).replace(/^["'`]|["'`]$/g, "")) ? ` Default: \`${x.default}\`.` : "";
		const own = `- \`${x.rest ? "..." : ""}${x.name}${x.optional && !x.rest ? "?" : ""}${x.type ? `: ${x.type.replace(/\s+/g, " ")}` : ""}\`${about || value ? ` - ${inner(about)}${value}` : ""}`;
		const more = x.members?.length && level < 2 ? `\n${membersOf(x.members, text, level + 1).replace(/^(?=.)/gm, "  ")}` : "";
		return own + more;
	}).join("\n");
}

// How it is written in the code
function codeOf({ name, kind, type, form, signatures = [], type_params = [], parents = [], default: value, is_static }, owner) {
	const types = list => list?.length ? `<${list.join(", ")}>` : "";
	if (kind === "component") return;
	if (signatures.length) return signatures.map(x => `${x.is_new ? "new " : ""}${owner && is_static ? `${owner}.` : ""}${name}${types(x.type_params)}(${x.params.map(y => `${y.rest ? "..." : ""}${y.name}${y.optional && !y.rest ? "?" : ""}${y.type ? `: ${y.type}` : ""}`).join(", ")})${x.returns ? `: ${x.returns}` : ""}`).join("\n");
	if (type) return kind === "type" ? `type ${name}${types(type_params)} = ${type}` : `${name}: ${type}${value !== undefined && value !== type ? ` = ${value}` : ""}`;
	if (kind === "type" && form === "interface") return `interface ${name}${types(type_params)}${parents.length ? ` extends ${parents.join(", ")}` : ""}`;
}
