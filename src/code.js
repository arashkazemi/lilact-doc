/*
	Reads the modules of a project, and tells what they export: the components with their props, the functions, the classes and the types.
	The files are given by a resolver, the same kind of function that Lilact uses, so it works in a page as well as in Node.
*/

import Lilact from "lilact";
import { commentBefore, isLicense, parseComment, summaryOf, textOf } from "./comments.js";

// Where the file of an import can be. The name of a script can stand for the TypeScript file that it is made from.
export function placesOf(from, path, package_name) {
	const is_own = package_name && (from === package_name || from.startsWith(`${package_name}/`)); // the package by its own name
	if (!is_own && !/^[./]/.test(from) && !/^\w+:\/\//.test(from)) return [];
	const base = is_own ? from.slice(package_name.length + 1) || "index" : Lilact.joinPaths(path, from);
	const types = /\.d\.[mc]?ts$/.test(path) ? [".d.ts", ".d.mts", "/index.d.ts"].map(x => base + x).concat(base.replace(/\.([mc]?)jsx?$/, ".d.$1ts")) : []; // types are described by other types
	return [...types, ...EXTENSIONS.map(x => base + x), base.replace(/\.([mc]?)jsx?$/, ".$1ts"), base.replace(/\.jsx?$/, ".tsx"), base.replace(/\.d\.ts$/, ".ts")];
}
const EXTENSIONS = ["", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".mts", ".d.ts", "/index.ts", "/index.tsx", "/index.js", "/index.jsx", "/index.d.ts"];

const parseTree = code => {
	const meta = {};
	Lilact.transpileJSX(code, { path: "module.tsx", meta, appendSourcemap: false });
	return meta.tree.body;
};

/**
 * Reads the files that can be reached from the entries.
 *
 * @param {object} options
 * @param {string[]} options.entries - The paths of the files that others import.
 * @param {(path: string) => string | undefined} options.resolver - Gives the source of a file, or `undefined` if there is none.
 * @param {(message: string) => void} [options.warn]
 * @param {Set<string>} [options.exported] - Gets all the names that are exported, also without an entry. `*` stands for the ones of a package that can't be read.
 * @returns {Array} The modules, with their entries.
 */
export function readCode({ entries, resolver, warn = () => {}, isExcluded = () => false, name: package_name = "", excludeNotDocumented = false, exported = new Set }) {
	const files = new Map;

	function readFile(path) {
		if (files.has(path)) return files.get(path);
		const code = resolver(path);
		if (code == null) return;

		const file = { path, code: String(code), declarations: new Map, imports: new Map, exports: [] };
		files.set(path, file);
		try { file.body = parseTree(file.code); }
		catch (error) {
			file.body = [];
			warn(`${path}${error.lineNumber !== undefined ? `, line ${error.lineNumber + 1}` : ""}: ${error.message}`);
		}
		scan(file);
		return file;
	}

	function fileFrom(from, path) {
		for (const x of placesOf(from, path, package_name)) {
			const file = /\.(?:[mc]?[jt]sx?)$/.test(x) && readFile(x);
			if (file) return file;
		}
	}

	// What a name means in a file, also if it is imported from another one
	function find(file, name, seen = new Set) {
		const id = `${file.path}#${name}`;
		if (seen.has(id)) return;
		seen.add(id);

		if (file.declarations.has(name)) return { file, ...file.declarations.get(name) };
		const imported = file.imports.get(name);
		const from = imported && fileFrom(imported.from, file.path);
		return from && findExport(from, imported.name, seen);
	}

	function findExport(file, name, seen = new Set) {
		for (const x of file.exports) {
			if (x.as === name) {
				if (!x.from) return x.node ? { file, ...x } : find(file, x.name, seen);
				const from = fileFrom(x.from, file.path);
				return from && (x.name === "*" ? { file: from, is_namespace: true } : findExport(from, x.name, seen));
			}
			if (x.as === undefined && x.name === "*" && name !== "default") {
				const from = fileFrom(x.from, file.path);
				const id = `${from?.path}*${name}`;
				if (!from || seen.has(id)) continue;
				seen.add(id);
				const found = findExport(from, name, seen);
				if (found) return found;
			}
		}
	}

	function* exportsOf(file, seen = new Set) {
		if (seen.has(file.path)) return;
		seen.add(file.path);
		for (const x of file.exports) {
			if (x.as !== undefined) yield x.as;
			else if (x.from) {
				const from = fileFrom(x.from, file.path);
				if (from) for (const name of exportsOf(from, seen)) if (name !== "default") yield name;
				if (!from) exported.add("*");
			}
		}
	}

	// export default memo(forwardRef(Button))
	function nameInside(value) {
		while (value?.t === "call" && value.args?.length) value = value.args[0];
		return /^[A-Z]/.test(value?.name) ? value.name : undefined;
	}

	const makers = makeEntry({ find, warn });
	const modules = new Map, entry_of = new Map;

	for (const path of entries) {
		const file = readFile(path);
		if (!file) { warn(`${path} is not found.`); continue; }
		moduleOf(file).is_entry = true;

		for (const name of new Set(exportsOf(file))) {
			exported.add(name);
			const found = findExport(file, name);
			if (!found?.node || isExcluded(found.file.path)) continue;

			const id = `${found.file.path}:${found.node.begin}:${found.name ?? ""}`;
			if (entry_of.has(id)) { // it has two names, and a real one is better than default
				const other = entry_of.get(id);
				if (other.name !== name && name !== "default") other.also = [...other.also ?? [], name];
				continue;
			}
			const entry = makers.make(found, name === "default" ? found.name || nameInside(found.node.value) || nameOfFile(found.file.path, package_name) : name);
			if (!entry || excludeNotDocumented && !entry.comment) continue;
			entry.is_default = name === "default" || undefined;
			entry_of.set(id, entry);
			moduleOf(found.file).entries.push(entry);
		}
	}

	function moduleOf(file) {
		if (!modules.has(file.path)) modules.set(file.path, { path: file.path, ...descriptionOf(file), entries: [] });
		return modules.get(file.path);
	}

	const list = [...modules.values()].filter(x => x.entries.length || x.text);
	for (const x of list) x.entries.sort((a, b) => a.source.begin - b.source.begin);
	nameModules(list, package_name);
	return list;
}

// The declarations, the imports and the exports of a file
function scan(file) {
	const { body, code } = file;
	const declare = (name, node, statement = node) => {
		const older = file.declarations.get(name);
		if (older && older.node.t === "function" && node.t === "function") older.overloads = [...older.overloads ?? [older.node], node];
		if (older && older.node.t !== "interface") return;
		file.declarations.set(name, { name, node, statement });
	};
	const named = (name, node, statement) => file.exports.push({ name, as: name, node, statement });

	for (const x of body) {
		if (x.t === "import") for (const y of x.names) file.imports.set(y.as, { name: y.name, from: x.from });
		else if (x.t === "export") for (const y of x.names) file.exports.push({ name: y.name, as: y.as, from: x.from });
		else if (x.t === "variables") {
			for (const y of x.items) for (const name of namesOf(y.target)) {
				declare(name, y, x);
				if (x.is_exported) file.exports.push({ name, as: name });
			}
		}
		else if (x.t === "default") {
			if (x.value.t === "name") file.exports.push({ name: x.value.name, as: "default" });
			else named("default", x, x), file.exports.at(-1).name = "";
		}
		else if (x.t === "assignment") {
			const target = code.slice(x.left.begin, x.left.end).replace(/\s/g, "");
			if (target === "module.exports" && x.right.t === "object") {
				for (const y of x.right.items) if (y.t === "property") y.value.t === "name" && file.declarations.has(y.value.name) ? file.exports.push({ name: y.value.name, as: y.name }) : named(y.name, { ...y, t: "variable" }, y);
			}
			else if (target === "module.exports") x.right.t === "name" ? file.exports.push({ name: x.right.name, as: "default" }) : file.exports.push({ name: x.right.name ?? "", as: "default", node: { ...x, t: "default", value: x.right }, statement: x });
			else if (/^(?:module\.)?exports\.[\w$]+$/.test(target)) x.right.t === "name" && file.declarations.has(x.right.name) ? file.exports.push({ name: x.right.name, as: x.left.name }) : named(x.left.name, { ...x, t: "variable", value: x.right, target: { t: "name", name: x.left.name } }, x);
		}
		else if (["function", "class", "interface", "alias", "enum"].includes(x.t)) {
			if (x.name) declare(x.name, x);
			if (x.is_default) x.name ? file.exports.push({ name: x.name, as: "default" }) : file.exports.push({ name: "", as: "default", node: x, statement: x });
			else if (x.is_exported && !file.exports.some(y => y.as === x.name)) file.exports.push({ name: x.name, as: x.name });
		}
	}

	// The types that are written in the comments
	for (const [comment] of code.matchAll(/\/\*\*[^]*?\*\//g)) {
		if (!/@(?:typedef|callback)\b/.test(comment)) continue;
		const parsed = parseComment(textOf(comment));
		const { name, type } = parsed.typedef ?? parsed.callback ?? {};
		if (!name || file.declarations.has(name)) continue;
		const begin = code.indexOf(comment);
		const node = { t: "typedef", begin, end: begin + comment.length, name, type, parsed };
		declare(name, node);
		file.exports.push({ name, as: name });
	}
}

const namesOf = target => target.t === "name" ? [target.name] : (target.items ?? []).flatMap(x => x?.target ? namesOf(x.target) : []);

// The comment that describes the file: one with @module, or the ones at the top that don't belong to what is after them.
function descriptionOf({ code, path }) {
	const [marked] = [...code.matchAll(/\/\*\*[^]*?\*\//g)].filter(([x]) => /@(?:module|packageDocumentation|fileoverview|file|overview)\b/.test(x));
	if (marked) return { ...describe(code, marked.index, marked[0]) };

	const texts = [];
	let at = code.match(/^\uFEFF?(?:#!.*\n)?/)[0].length;
	for (let x; x = code.slice(at).match(/^(?:\s|;|"use \w+"|'use \w+'|\/\/.*)*(\/\*[^]*?\*\/)/); ) {
		const begin = at + x[0].length - x[1].length;
		at += x[0].length;
		const rest = code.slice(at);
		const is_alone = /^[ \t]*\r?\n[ \t]*\r?\n|^\s*(?:\/\*|import\b|$)|^\s*(?:export\s*[*{])/.test(rest);
		if (x[1].startsWith("/**") && is_alone && !isLicense(textOf(x[1])) && !/@(?:typedef|callback)\b/.test(x[1])) texts.push(describe(code, begin, x[1]));
	}
	if (!texts.length) return { text: "" };
	return { ...texts[0], text: texts.map(x => x.text).join("\n\n") };

	function describe(code, begin, comment) {
		const parsed = parseComment(textOf(comment));
		return { text: parsed.text, examples: parsed.examples, tags: parsed.tags, position: { path, begin, end: begin + comment.length } };
	}
}

const nameOfFile = (path, package_name) => {
	const [name, parent] = path.replace(/\.(?:d\.)?[mc]?[jt]sx?$/, "").split("/").reverse();
	return name === "index" ? parent && !/^(?:src|lib|source|\.)$/.test(parent) ? parent : package_name || "index" : name;
};

// The shortest names that are different. The file that is named like the package, or is alone, has the name of the package.
function nameModules(list, package_name) {
	const used = new Set;
	for (const x of list) {
		const parts = x.path.replace(/\.(?:d\.)?[mc]?[jt]sx?$/, "").split("/").filter(y => y && y !== ".");
		if (parts.at(-1) === "index" && parts.length > 1) parts.pop();
		let name = list.length === 1 && package_name || (/^(?:src|lib|source|index)$/.test(parts.at(-1)) ? package_name : "") || parts.at(-1);
		for (let i = 2; used.has(name) && i <= parts.length; i++) name = parts.slice(-i).join("/");
		used.add(x.name = typeof x.tags?.module === "string" ? x.tags.module : name);
		x.id = x.name.replace(/^@/, "").replace(/[^\w.-]+/g, "-");
	}
}


// Makes what is shown of a declaration.
function makeEntry({ find }) {
	const textIn = ({ code }, { begin, end }) => code.slice(begin, end);
	const clean = text => text.replace(/\/\*[^]*?\*\/|\/\/.*/g, "").replace(/\s+/g, " ").replace(/^\s*\|\s*/, "").trim();
	const typeIn = (file, node) => node ? clean(textIn(file, node)).replace(/;$/, "") : undefined;
	const lineOf = (code, index) => code.slice(0, index).split("\n").length;

	const commentOf = (file, ...places) => {
		for (const x of places) {
			const comment = x !== undefined && commentBefore(file.code, x);
			if (comment && !isLicense(comment.text) && !/@(?:typedef|callback|module|packageDocumentation)\b/.test(comment.text)) return comment;
		}
	};

	// Unwraps what is around a function: memo(forwardRef(function …)), and the assertions
	function innerValue(value, file, depth = 0) {
		if (!value || depth > 6) return value;
		if (value.t === "as" || value.t === "satisfies" || value.t === "parenthesis") return innerValue(value.value, file, depth + 1);
		if (value.t === "call" && value.args?.length && /(?:^|\.)(?:memo|forwardRef|observer|lazy|styled|assign|factory|withDefaults)$/.test(clean(textIn(file, value.callee)))) {
			const [first] = value.args;
			const inner = innerValue(first?.value ?? first, file, depth + 1);
			const found = inner?.t === "name" ? find(file, inner.name)?.node : undefined;
			const result = found ? found.t === "variable" ? innerValue(found.value, file, depth + 1) : found : inner;
			return result && { ...result, wrapper: value };
		}
		return value;
	}

	const typeOfLiteral = value => value?.t === "literal" ? value.value === null ? undefined : typeof value.value : value?.t === "array" ? "array" : value?.t === "object" ? "object" : value?.t === "function" ? "function" : value?.t === "template" ? "string" : undefined;

	// The members of a type, also if it is only a name, or is made of several ones
	function membersOf(file, type, seen = new Set) {
		const result = { members: [], others: [] };
		const add = x => { result.members.push(...x.members.filter(y => !result.members.some(z => z.name === y.name))); result.others.push(...x.others); };
		if (!type) return result;

		if (type.t === "object type") {
			result.members = type.members.map(x => memberOf(file, x));
			if (type.is_open && !type.members.length) result.others.push(typeIn(file, type));
		}
		else if (type.t === "intersection type") type.types.forEach(x => add(membersOf(file, x, seen)));
		else if (type.t === "name type") {
			const wrapped = /^(?:React\.|Lilact\.)?(?:PropsWithChildren|Readonly|Partial|Required|PropsWithRef|WithChildren)$/.test(type.name) && type.args?.[0];
			if (wrapped) {
				add(membersOf(file, wrapped, seen));
				if (/Partial$/.test(type.name)) result.members = result.members.map(x => ({ ...x, optional: true }));
				if (/Children$/.test(type.name) && !result.members.some(x => x.name === "children")) result.members.push({ name: "children", type: "ReactNode", optional: true, description: "" });
				return result;
			}
			const found = find(file, type.name);
			const id = found && `${found.file.path}:${found.node.begin}`;
			if (!found || seen.has(id) || !["interface", "alias", "typedef"].includes(found.node.t)) result.others.push(typeIn(file, type));
			else {
				seen.add(id);
				if (found.node.t === "typedef") result.members = found.node.parsed.properties;
				else {
					add(membersOf(found.file, found.node.type, seen));
					for (const x of found.node.parents ?? []) add(membersOf(found.file, x, seen));
				}
			}
		}
		else result.others.push(typeIn(file, type));
		return result;
	}

	function memberOf(file, x) {
		const comment = commentOf(file, x.begin);
		const parsed = parseComment(comment?.text);
		const text = textIn(file, x);
		const is_method = x.type?.t === "function type" && !text.slice(0, text.indexOf("(")).includes(":");
		return {
			name: x.name, optional: x.optional || undefined, description: parsed.text, default: typeof parsed.tags.default === "string" ? parsed.tags.default.replace(/^`(.*)`$/, "$1") : undefined, deprecated: parsed.tags.deprecated,
			is_ignored: Boolean(parsed.tags.ignore) || undefined, examples: parsed.examples,
			type: is_method ? clean(text).replace(/^(?:readonly\s+)?["']?[\w$-]+["']?\??\s*/, "").replace(/;$/, "") : typeIn(file, x.type),
			position: comment && { path: file.path, begin: comment.begin, end: comment.end }, source: { path: file.path, line: lineOf(file.code, x.begin), begin: x.begin, end: x.end },
		};
	}

	const defaultIn = (file, x) => x ? clean(textIn(file, x)) : undefined;

	// The parameters of a function, with what the comment says about them
	function paramsOf(file, fn, parsed) {
		const roots = parsed.params.filter(x => !/[.[]/.test(x.name));
		const inside = name => parsed.params.filter(x => x.name.startsWith(`${name}.`)).map(x => ({ ...x, name: x.name.slice(name.length + 1) }));

		const params = (fn.params ?? []).filter(x => x.target.name !== "this").map((x, i) => {
			const { target } = x;
			const documented = target.t === "object pattern" && roots[i] && target.items.some(y => y.name === roots[i].name) ? undefined : target.t === "name" ? roots.find(y => y.name.replace(/^\.\.\./, "") === target.name) ?? (roots[i] && !fn.params.some(y => y.target.name === roots[i].name) ? roots[i] : undefined) : roots[i];
			const name = target.t === "name" ? target.name : documented?.name ?? (target.t === "object pattern" ? i === 0 && fn.is_component ? "props" : "options" : "list");
			const from_type = x.type ? membersOf(file, x.type) : { members: [], others: [] };
			const picked = target.t === "object pattern" ? target.items : [];
			const members = [...from_type.members];
			// the props can also be documented by their own names, when they are destructured
			const own = target.t === "object pattern" ? parsed.params.filter(y => target.items.some(z => z.name === y.name)) : [];
			for (const y of own.length ? own : inside(documented?.name ?? name)) {
				const known = members.find(z => z.name === y.name);
				if (known) Object.assign(known, { description: known.description || y.description, default: known.default ?? y.default, type: known.type ?? y.type });
				else members.push(y);
			}
			for (const y of picked) {
				if (y.rest) continue;
				let known = members.find(z => z.name === y.name);
				if (!known && (from_type.members.length || x.type)) continue;
				if (!known) members.push(known = { name: y.name, description: "" });
				if (y.default) {
					known.default ??= defaultIn(file, y.default);
					known.type ||= typeOfLiteral(y.default);
				}
				if (!x.type && known.optional === undefined) known.optional = Boolean(y.default) || undefined;
			}
			const type = documented?.type || typeIn(file, x.type) || (from_type.members.length ? "object" : undefined) || typeOfLiteral(x.default);
			return {
				name, rest: x.rest || undefined, optional: x.optional || Boolean(x.default) || documented?.optional || undefined, type,
				default: defaultIn(file, target.t === "name" && x.default) ?? documented?.default, description: documented?.description ?? "",
				members: members.filter(y => !y.is_ignored && (y.description || !y.name.startsWith("_"))), others: from_type.others.filter(y => y !== type || members.length), is_pattern: target.t !== "name" || undefined,
			};
		});
		// the ones that are only in the comment, like the ones that are read from arguments
		if (!fn.params?.length) params.push(...roots.map(x => ({ ...x, members: inside(x.name), others: [] })));
		return params;
	}

	const typeParams = (file, fn) => fn.type_params?.map(x => `${x.name}${x.extends ? ` extends ${typeIn(file, x.extends)}` : ""}${x.default ? ` = ${typeIn(file, x.default)}` : ""}`);

	function signatureOf(file, fn, parsed) {
		const returns = parsed.returns;
		// The names that are only in the comment. It is only sure if all of the parameters have a name.
		const names = fn.params?.length && fn.params.every(x => x.target.t === "name") ? fn.params.map(x => x.target.name.replace(/^_/, "")) : undefined;
		const unknown = names && !fn.is_component ? [...new Set(parsed.params.map(x => x.name.replace(/^\.\.\./, "").split(/[.[]/)[0]))].filter(x => x && x !== "this" && x !== "arguments" && !names.includes(x.replace(/^_/, ""))) : [];
		return {
			unknown: unknown.length ? unknown : undefined, type_params: typeParams(file, fn), params: paramsOf(file, fn, parsed), is_async: fn.is_async || undefined,
			returns: returns?.type || typeIn(file, fn.returns) || (fn.is_async ? "Promise" : undefined), returns_description: returns?.description,
		};
	}

	// The properties of an object or a class
	function classMembers(file, items) {
		const members = [];
		for (const x of items) {
			if (!x.name || x.name === "constructor" || /^[#_]/.test(x.name) || /\b(?:private|protected)\b/.test(file.code.slice(x.begin, x.begin + 40).split(/[\s(]*[\w$]+\s*[(=:;]/)[0])) continue;
			const comment = commentOf(file, x.begin);
			const parsed = parseComment(comment?.text);
			if (parsed.tags.ignore) continue;

			const value = innerValue(x.value, file);
			const is_method = x.t === "method" && !x.accessor || value?.t === "function" && x.accessor === undefined;
			const older = members.find(y => y.name === x.name && Boolean(y.is_static) === Boolean(x.is_static));
			if (older) { if (!older.text) Object.assign(older, partsOf(parsed)); continue; }
			members.push({
				name: x.name, is_static: x.is_static || undefined, optional: x.optional || undefined, kind: is_method ? "method" : "property", ...partsOf(parsed),
				...is_method ? { signatures: [signatureOf(file, value, parsed)] } : { type: typeIn(file, x.type) ?? (x.accessor ? typeIn(file, value?.returns) : typeOfLiteral(value)) ?? (typeof parsed.tags.type === "string" ? parsed.tags.type.replace(/^\{(.*)\}$/, "$1") : undefined), default: value?.t === "literal" ? defaultIn(file, x.value) : undefined },
				comment: comment && { path: file.path, begin: comment.begin, end: comment.end }, source: { path: file.path, line: lineOf(file.code, x.begin), begin: x.begin, end: x.end },
			});
		}
		return members;
	}

	const partsOf = parsed => ({ text: parsed.text, summary: summaryOf(parsed.text), examples: parsed.examples, throws: parsed.throws, see: parsed.see, deprecated: parsed.tags.deprecated, since: parsed.tags.since, category: parsed.tags.category });

	const looksDrawn = (file, fn) => /(?:return|=>|\(|\?|&&|:|=)\s*<[\w>]|createElement\(|createComponent\(|\bjsxs?\(/.test(textIn(file, fn));

	function make({ file, node, statement = node, overloads }, name) {
		const comment = commentOf(file, statement.begin, node.begin, ...overloads?.map(x => x.begin) ?? []);
		const parsed = node.parsed ?? parseComment(comment?.text);
		if (parsed.tags.ignore) return;

		let value = innerValue(node.t === "variable" || node.t === "default" ? node.value : node, file);
		if (value?.t === "name") { // another name of the same function
			const other = find(file, value.name);
			const same = other?.file === file && innerValue(other.node.t === "variable" ? other.node.value : other.node, file);
			if (same?.t === "function") { // what its own comment doesn't tell about the parameters is there
				const theirs = parseComment(commentOf(file, (other.statement ?? other.node).begin, other.node.begin)?.text);
				value = same;
				if (!parsed.params.length) parsed.params = theirs.params;
				parsed.returns ??= theirs.returns;
			}
		}
		const entry = {
			name, ...partsOf(parsed), comment: (comment ?? (node.t === "typedef" ? node : undefined)) && { path: file.path, begin: (comment ?? node).begin, end: (comment ?? node).end },
			source: { path: file.path, line: lineOf(file.code, node.begin), begin: node.begin, end: (node.value ?? node).end ?? node.end },
		};

		if (node.t === "typedef") {
			const is_callback = Boolean(parsed.callback);
			return Object.assign(entry, { kind: "type", type: is_callback ? undefined : node.type && node.type !== "object" && node.type !== "Object" ? node.type : undefined, members: parsed.properties, signatures: is_callback ? [{ params: parsed.params.map(x => ({ ...x, members: [], others: [] })), returns: parsed.returns?.type, returns_description: parsed.returns?.description }] : undefined });
		}
		if (node.t === "enum") return Object.assign(entry, { kind: "type", form: "enum", members: node.items.map((x, i) => ({ name: x.name, type: x.value ? defaultIn(file, x.value) : String(i), description: parseComment(commentOf(file, x.begin)?.text).text })) });
		if (node.t === "interface" || node.t === "alias") {
			const { members, others } = membersOf(file, node.type);
			const is_shape = node.t === "interface" || members.length > 0 && !others.length;
			const parents = node.parents?.map(x => typeIn(file, x));
			if (node.t === "interface") for (const x of node.parents ?? []) members.push(...membersOf(file, x).members.filter(y => !members.some(z => z.name === y.name)));
			return Object.assign(entry, { kind: "type", form: node.t, type_params: typeParams(file, node), parents, type: is_shape ? undefined : textIn(file, node.type).trim(), members: members.filter(x => !x.is_ignored) });
		}
		if (value?.t === "class") {
			const parent = value.parent && clean(textIn(file, value.parent));
			const is_component = /(?:^|\.)(?:Pure)?Component$/.test(parent ?? "");
			const made = value.items.find(x => x.name === "constructor");
			const props = is_component && value.parent_args?.[0] ? membersOf(file, value.parent_args[0]) : { members: [], others: [] };
			const documented = parsed.params.filter(x => /^props\./.test(x.name)).map(x => ({ ...x, name: x.name.slice(6) }));
			for (const x of [...documented, ...parsed.properties]) if (!props.members.some(y => y.name === x.name)) props.members.push(x);
			return Object.assign(entry, {
				kind: is_component ? "component" : "class", parent, type_params: typeParams(file, value),
				signatures: is_component ? [{ params: [{ name: "props", members: props.members, others: props.others }] }] : [{ ...signatureOf(file, made?.value ?? { params: [] }, made ? { ...parsed, params: parsed.params.length ? parsed.params : parseComment(commentOf(file, made.begin)?.text).params, returns: undefined } : parsed), returns: undefined, is_new: true }],
				members: classMembers(file, value.items).filter(x => !is_component || !/^(?:render|component(?:Did|Will)\w+|shouldComponentUpdate|getSnapshotBeforeUpdate|getDerived\w+|state|defaultProps|displayName|propTypes)$/.test(x.name)),
			});
		}

		const type_text = typeIn(file, node.type);
		const props_type = node.type?.t === "name type" && /(?:^|\.)(?:FC|VFC|FunctionComponent|ComponentClass|ComponentType|(?:Named|ForwardRef)?ExoticComponent)$/.test(node.type.name) && node.type.args?.[0];
		if (value?.t === "function" || overloads) {
			const fn = value?.t === "function" ? value : node;
			const is_component = /^[A-Z]/.test(name) && !/^[A-Z_\d]+$/.test(name) && (Boolean(props_type) || Boolean(fn.wrapper) || looksDrawn(file, fn) || /\bprops\b/.test(parsed.params[0]?.name ?? "") || /^(?:JSX\.Element|React\w*\.\w+|Node|ReactNode)$/.test(typeIn(file, fn.returns) ?? ""));
			const typed = { ...fn, is_component, params: fn.params?.map((x, i) => i === 0 && !x.type ? { ...x, type: props_type || fn.wrapper?.type_args?.[/forwardRef$/.test(clean(textIn(file, fn.wrapper.callee))) ? 1 : 0] || x.type } : x) };
			if (is_component && !typed.params?.length && props_type) typed.params = [{ target: { t: "name", name: "props" }, type: props_type }];
			const list = overloads?.length > 1 ? overloads.filter(x => !x.body) : [];
			const signatures = (list.length ? list : [typed]).map(x => signatureOf(file, x, list.length ? { ...parsed, ...parseComment(commentOf(file, x.begin)?.text ?? comment?.text) } : parsed));
			if (is_component) signatures[0].params = signatures[0].params.slice(0, 1);
			return Object.assign(entry, { kind: is_component ? "component" : /^use[A-Z]/.test(name) ? "hook" : "function", signatures });
		}

		const is_component = /^[A-Z]/.test(name) && Boolean(props_type || value?.wrapper);
		if (is_component) return Object.assign(entry, { kind: "component", signatures: [{ params: [{ name: "props", ...membersOf(file, props_type || undefined) }] }] });

		const members = value?.t === "object" ? classMembers(file, value.items.filter(x => x.t === "property" || x.t === "method").map(x => ({ ...x, begin: x.begin ?? x.value?.begin }))) : undefined;
		const documented_type = typeof parsed.tags.type === "string" ? parsed.tags.type.replace(/^\{([^]*)\}$/, "$1") : undefined;
		return Object.assign(entry, {
			kind: "constant", type: type_text ?? documented_type ?? (members?.length ? undefined : typeOfLiteral(value)),
			default: value && ["literal", "template"].includes(value.t) && textIn(file, value).length < 80 ? defaultIn(file, value) : undefined,
			members: members?.length ? members : undefined,
			signatures: parsed.params.length || parsed.returns ? [signatureOf(file, { params: [] }, parsed)] : undefined,
		});
	}
	return { make };
}
