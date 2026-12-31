/*
	Reads the comments of the code: their text, that is Markdown, and their tags, as in JSDoc and TSDoc.
*/

const LICENSE = /@license\b|\bcopyright\b|\bspdx-license|\ball rights reserved\b|^\W*(?:\w+\s+){0,3}licen[sc]ed?\b/i;

export const isLicense = text => LICENSE.test(text.slice(0, 600));

/** The text of a comment, without its stars. The indentation of the code in it is kept. */
export function textOf(comment) {
	const lines = comment.replace(/^\/\*\*?/, "").replace(/\*\/$/, "").split(/\r?\n/);
	const inner = lines.slice(1).filter(x => x.trim());
	const has_stars = inner.length > 0 && inner.filter(x => /^\s*\*(?:\s|$)/.test(x)).length > inner.length * 0.7;

	const text = lines.map((line, i) => i === 0 ? line.trim() : has_stars ? line.replace(/^\s*\* ?/, "") : line);
	if (!has_stars && inner.length) {
		const indent = Math.min(...inner.map(x => x.match(/^\s*/)[0].length));
		for (let i = 1; i < text.length; i++) text[i] = text[i].slice(indent);
	}
	return text.join("\n").trim();
}

/**
 * The comment that belongs to what begins at a place of the code.
 *
 * @returns {{ begin: number, end: number, text: string } | undefined} Its place in the file, for the editor, and its text.
 */
export function commentBefore(code, begin) {
	const before = code.slice(0, begin).replace(/(?:\b(?:export|default|declare|async|abstract|public|static|readonly|override|const|let|var|function|class|interface|type|enum|get|set)\s+)+$/, "").trimEnd();
	if (!before.endsWith("*/")) return;

	const start = before.lastIndexOf("/*");
	const comment = before.slice(start);
	if (!comment.startsWith("/**") || comment === "/**/") return;
	return { begin: start, end: before.length, text: textOf(comment) };
}

// {type} with other braces in it
function takeBraces(text) {
	if (text[0] !== "{") return ["", text];
	let depth = 0;
	for (let i = 0; i < text.length; i++) {
		if (text[i] === "{") depth++;
		else if (text[i] === "}" && !--depth) return [text.slice(1, i).trim(), text.slice(i + 1).trimStart()];
	}
	return ["", text];
}

function parseParam(text) {
	const [type, rest] = takeBraces(text);
	const [, bracket, name, value, plain, description = ""] = rest.match(/^(?:(\[)\s*([\w$.[\]]+?(?:-[\w$]+)*)\s*(?:=\s*([^]*?))?\](?=\s|$)|([\w$.[\]]+(?:-[\w$]+)*))\s*(?:-\s*)?([^]*)$/) ?? [];
	return { name: name ?? plain ?? "", type: type.replace(/=$/, ""), optional: Boolean(bracket) || type.endsWith("=") || undefined, default: value?.trim(), description: description.trim() };
}

const parseTyped = text => {
	const [type, rest] = takeBraces(text);
	return { type, description: rest.replace(/^-\s+/, "").trim() };
};

// The text that is after these belongs to the comment, and not to them
const ALONE = /^(?:class|constructor|function|func|method|component|hook|public|private|protected|static|readonly|async|abstract|virtual|override|global|inner|instance|export|interface|internal|ignore|hidden)$/;
const SHORT = new Set("class extends implements constructor constructs namespace name memberof kind function method abstract async public readonly static override module type access ignore deprecated since version author category enum interface event global instance inner mixin".split(" "));

const NAMES = { return: "returns", arg: "param", argument: "param", prop: "property", virtual: "abstract", exception: "throws", description: "remarks", desc: "remarks", fileoverview: "module", overview: "module", file: "module", packageDocumentation: "module", typeParam: "template", hidden: "ignore", internal: "ignore", private: "ignore", defaultValue: "default", group: "category" };

/**
 * Finds the parts of a comment.
 *
 * @param {string} text - From {@link textOf}.
 */
export function parseComment(text = "") {
	const result = { text: "", params: [], properties: [], examples: [], throws: [], see: [], tags: {} };
	const parts = [];
	let is_code = false, is_short = false;

	for (const line of text.split("\n")) {
		if (/^\s*(```|~~~)/.test(line)) is_code = !is_code;
		const [, tag, rest] = !is_code && line.match(/^\s*@([a-zA-Z]\w*)\b ?(.*)$/) || [];
		if (tag) {
			parts.push([NAMES[tag] ?? tag, [rest]]);
			is_short = SHORT.has(NAMES[tag] ?? tag);
			if (!rest.trim() && ALONE.test(tag)) parts.push(["text", []]); // what comes after it is the description
		}
		else if (is_short && !line.trim()) { // its text ends with an empty line
			parts.push(["text", []]);
			is_short = false;
		}
		else if (parts.length) parts.at(-1)[1].push(line);
		else result.text += `${line}\n`;
	}
	result.text = result.text.trim();

	for (const [tag, lines] of parts) {
		const body = lines.join("\n").trim();
		if (tag === "text") result.text = `${result.text}\n\n${lines.join("\n").trim()}`.trim();
		else if (tag === "param") result.params.push(parseParam(body));
		else if (tag === "property") result.properties.push(parseParam(body));
		else if (tag === "returns") result.returns = parseTyped(body);
		else if (tag === "throws") result.throws.push(parseTyped(body));
		else if (tag === "example") result.examples.push(parseExample(lines));
		else if (tag === "see") result.see.push(body);
		else if (tag === "remarks" || tag === "module" && body && !/^[\w./@-]+$/.test(body)) {
			result.text = `${result.text}\n\n${body}`.trim();
			if (tag === "module") result.tags.module = true;
		}
		else if (tag === "typedef" || tag === "callback") {
			const { type, description } = parseTyped(body);
			const [, name = "", rest = ""] = description.match(/^([\w$.]+)\s*(?:-\s*)?([^]*)$/) ?? [];
			result[tag] = { type, name };
			result.text = `${result.text}\n\n${rest}`.trim();
		}
		else result.tags[tag] = body || true;
	}
	return result;
}

// The first line can be a title, or <caption>. The code can also be in ```, with an explanation around it.
function parseExample(lines) {
	const text = lines.join("\n").replace(/^\n+|\s+$/g, "");
	const [, caption, rest] = text.match(/^\s*<caption>([^]*?)<\/caption>\s*([^]*)$/) ?? [];
	if (caption) return { title: caption.trim(), ...parseExample(rest.split("\n")) };
	if (/^\s*(```|~~~)/m.test(text)) return { text: text.trim() };

	const [first, ...others] = lines;
	const has_title = first.trim() && others.some(x => x.trim()) && !/[;{}()=<>]/.test(first);
	return { title: has_title ? first.trim() : undefined, code: (has_title ? others.join("\n") : text).replace(/^\n+|\s+$/g, "") };
}

/** The first sentence, for the lists and the search. */
export function summaryOf(text = "") {
	const first = text.split(/\n\s*\n/).find(x => !/^\s*(#|```|<|\||!\[|\[!\[)/.test(x)) ?? "";
	const sentence = first.replace(/\s+/g, " ").match(/^.*?[.!?:](?=\s[A-Z`{[(]|\s*$)/)?.[0] ?? first.replace(/\s+/g, " ");
	return sentence.replace(/:$/, ".").trim();
}

const LONG = { param: ["arg", "argument"], returns: ["return"], example: [] };

/**
 * Changes parts of a comment. The other tags stay as they are, and in their order.
 *
 * @param {string} text - The text of the comment, or nothing if there is none.
 * @param {object} parts - `text`, `params` by their names, `returns` and `examples`. What isn't given stays.
 * @param {string[]} [names] - The order of the parameters.
 */
export function changeParts(text = "", { text: description, params = {}, returns, examples }, names = []) {
	const lines = text.split("\n"), blocks = [];
	let is_code = false, own = [];
	for (const line of lines) {
		if (/^\s*(```|~~~)/.test(line)) is_code = !is_code;
		const tag = !is_code && line.match(/^\s*@([a-zA-Z]\w*)\b/)?.[1];
		if (tag) blocks.push({ tag: Object.keys(LONG).find(x => LONG[x].includes(tag)) ?? tag, lines: [line] });
		else (blocks.at(-1)?.lines ?? own).push(line);
	}
	own = description === undefined ? own.join("\n").trim() : description.trim();
	for (const x of blocks) { const whole = x.lines.join("\n"); x.text = whole.trimEnd(); x.space = whole.slice(x.text.length).replace(/[^\n]/g, ""); } // the empty lines stay too

	const put = (tag, isSame, text, isAfter) => { // in the place of the older one, or after the ones that belong before it
		const index = blocks.findIndex(x => x.tag === tag && isSame(x));
		if (index >= 0) return blocks.splice(index, 1, { tag, text, space: blocks[index].space });
		blocks.splice(blocks.findLastIndex(isAfter) + 1, 0, { tag, text });
	};
	const nameOf = x => x.tag === "param" ? parseParam(x.text.replace(/^\s*@\w+\s*/, "")).name : undefined;
	for (const [name, value] of Object.entries(params)) {
		const old = blocks.find(x => nameOf(x) === name), oneLine = value.trim().replace(/\n/g, "\n  ");
		const [, front = `@param ${name}`] = old?.text.match(/^\s*(@\w+\s+(?:\{(?:[^{}]|\{[^{}]*\})*\}\s*)?(?:\[[^\]]*\]|[\w$.[\]]+(?:-[\w$]+)*))/) ?? [];
		const index = names.indexOf(name);
		put("param", x => x === old, `${front} - ${oneLine}`, x => x.tag === "param" && (index < 0 || names.indexOf(nameOf(x)?.split(".")[0]) < index && nameOf(x) !== undefined));
	}
	if (returns !== undefined) {
		const old = blocks.find(x => x.tag === "returns"), [, front = "@returns"] = old?.text.match(/^\s*(@\w+(?:\s+\{(?:[^{}]|\{[^{}]*\})*\})?)/) ?? [];
		put("returns", () => true, `${front} ${returns.trim()}`, x => x.tag === "param" || x.tag === "template");
	}
	if (examples) {
		const index = blocks.findIndex(x => x.tag === "example"), rest = blocks.filter(x => x.tag !== "example");
		const list = examples.map(x => ({ tag: "example", text: `@example\n${x.trim()}` }));
		rest.splice(index < 0 ? rest.findLastIndex(x => ["param", "returns", "throws", "template"].includes(x.tag)) + 1 : Math.min(index, rest.length), 0, ...list);
		blocks.splice(0, blocks.length, ...rest);
	}
	const tags = blocks.map((x, i) => {
		const next = blocks[i + 1];
		return next ? `${x.text}\n${x.space || (x.space === undefined || next.space === undefined) && (x.tag === "example" || next.tag === "example") ? x.space || "\n" : ""}` : x.text;
	}).join("");
	return [own, tags].filter(Boolean).join("\n\n");
}
