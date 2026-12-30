/*
	Finds what isn't described yet, and what is wrong: parameters that don't exist, links that lead nowhere, and live examples that can't run.
*/

import Lilact from "lilact";
import { headingsOf } from "./doc.js";
import { parseInline } from "./markdown.js";

const listOf = list => list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;

// Every text of a document, also in its lists, tables and notes
export function* textsOf(blocks) {
	for (const x of blocks) {
		if (typeof x.text === "string" && (x.t === "paragraph" || x.t === "heading")) yield x.text;
		if (x.blocks) yield* textsOf(x.blocks);
		for (const y of x.items ?? []) yield* textsOf(y.blocks);
		if (x.t === "table") yield* [...x.head, ...x.rows.flat()];
	}
}
export function* codesOf(blocks) {
	for (const x of blocks) {
		if (x.t === "code") yield x;
		if (x.blocks) yield* codesOf(x.blocks);
		for (const y of x.items ?? []) yield* codesOf(y.blocks);
	}
}
export function* partsOf(nodes) {
	for (const x of nodes) { yield x; if (x.children) yield* partsOf(x.children); }
}

/** What is given to a component, or to a function: the ones that have a name and can have a description. */
export const givenTo = entry => {
	const [signature] = entry.signatures ?? [];
	const list = entry.kind === "component" ? signature?.params[0]?.members : entry.kind === "type" ? entry.members : signature?.params;
	return (list ?? []).filter(x => x.name && !/^(?:children|key|ref|className|style)$/.test(x.name));
};

/**
 * Checks a documentation.
 *
 * @param {object} doc - From `readDoc`.
 * @param {object} [options]
 * @param {(path: string) => boolean} [options.hasFile] - Whether there is a file or a folder with this path. Without it, the links to files aren't checked.
 * @returns {{ problems: Array, described: number, count: number }} A problem has a `message`, and is wrong if it has `is_wrong`. Otherwise something is missing.
 * The numbers are for the components, the hooks, the functions and the classes.
 */
export function checkDoc(doc, { hasFile } = {}) {
	const problems = [];
	let described = 0, count = 0;

	const checkText = (document, at) => {
		const ids = new Set(headingsOf(document).map(x => x.id));
		const parts = [...textsOf(document.blocks), ...[...document.notes.values()].flatMap(x => [...textsOf(x.blocks)])].flatMap(x => [...partsOf(parseInline(x, document))]);
		for (const x of [...document.blocks, ...parts]) if (x.t === "html") for (const [, , id] of x.text.matchAll(/\b(?:id|name)=(["'])(.+?)\1/g)) ids.add(id.toLowerCase());
		const report = message => { if (!problems.some(x => x.message === message && x.href === at.href)) problems.push({ ...at, message, is_wrong: true }); };

		for (const x of parts) {
			if (x.t === "image" && hasFile && !/^(?:[a-z][\w+.-]*:|\/\/|#)/i.test(x.src)) {
				const { path } = doc.linkFor(x.src, document.path);
				if (path && !hasFile(path)) report(`The picture ${x.src} isn't there.`);
			}
			if (x.t !== "link") continue;
			const { href, path, is_external } = doc.linkFor(x.href, document.path);
			if (is_external && path === undefined) continue;
			if (x.href.startsWith("name:")) { if (!href) report(`${x.href.slice(5)} isn't a public name of the code.`); }
			else if (path !== undefined) { if (hasFile && path && !hasFile(path)) report(`The link to ${x.href} leads nowhere.`); }
			else if (x.href.startsWith("#") && x.href.length > 1 && !at.name && !ids.has(decode(x.href.slice(1)).toLowerCase())) report(`There is no section ${x.href}.`);
		}
		for (const { info, text } of codesOf(document.blocks)) {
			// the types can come from another file, so only the others are checked
			if (doc.package_name && doc.modules.length && !doc.warnings?.length && !doc.exported.has("*")) for (const [, names, from] of text.matchAll(/\bimport\s+(?!type\b)(?:\w+\s*,\s*)?\{([^{}]*)\}\s*from\s*["']([^"']+)["']/g)) {
				if (from !== doc.package_name) continue;
				for (const x of names.replace(/\/\/.*|\/\*[^]*?\*\//g, "").split(",").map(x => x.trim()).filter(x => !x.startsWith("type ")).map(x => x.split(/\s+as\s+/)[0])) if (/^[\w$]+$/.test(x) && !doc.exported.has(x)) report(`An example imports ${x}, that ${from} doesn't export.`);
			}
			if (!/\blive\b/.test(info)) continue;
			try { Lilact.transpileJSX(text, { path: "example.tsx", appendSourcemap: false }); }
			catch (error) { report(`An example can't run: ${String(error.message).split("\n")[0]}`); }
		}
	};

	const checkEntry = (entry, module, owner) => {
		const at = { name: owner ? `${owner.name}.${entry.name}` : entry.name, kind: entry.kind, path: entry.source?.path ?? module.path, line: entry.source?.line, href: owner ? `${module.href}#${owner.id}.${entry.name}` : entry.href };
		const is_counted = !owner && entry.kind !== "type" && entry.kind !== "constant";
		if (is_counted) { count++; if (entry.text) described++; }
		if (!entry.text && !entry.examples?.length) problems.push({ ...at, message: "It has no description.", is_missing: true, is_minor: !is_counted || undefined });
		const silent = givenTo(entry).filter(x => !x.description && !x.members?.some(y => y.description)); // an object can be described by its parts
		if (silent.length && entry.kind !== "constant") problems.push({ ...at, message: `${listOf(silent.slice(0, 6).map(x => x.name))}${silent.length > 6 ? " and others" : ""} ${silent.length > 1 ? "have" : "has"} no description.`, is_missing: true, is_minor: entry.kind === "type" || undefined, params: silent.map(x => x.name) });
		const unknown = entry.signatures?.length ? (entry.signatures.map(x => x.unknown ?? []).reduce((a, b) => a.filter(x => b.includes(x)))) : [];
		if (unknown.length) problems.push({ ...at, message: `The comment describes ${listOf(unknown)}, but ${entry.name} takes ${listOf(entry.signatures[0].params.map(x => x.name)) || "nothing"}.`, is_wrong: true });
		if (entry.document) checkText(entry.document, at);
	};

	for (const page of doc.pages) checkText(page.document, { path: page.path, href: page.href, title: page.title });
	for (const module of doc.modules) {
		if (module.document) checkText(module.document, { path: module.path, href: module.href, title: module.name });
		if (module.guide) checkText(module.guide, { path: module.guide.path, href: module.href, title: module.name });
		for (const x of module.entries) {
			checkEntry(x, module);
			if (x.kind === "class") for (const y of x.members ?? []) if (y.signatures) checkEntry(y, module, x);
		}
	}
	return { problems, described, count };
}
const decode = text => { try { return decodeURIComponent(text); } catch { return text; } };
