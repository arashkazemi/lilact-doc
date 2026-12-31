/*
	Changes the texts in the files, and only them: the code around a comment, and the lines that aren't changed, stay as they are.
*/

import { textOf } from "./comments.js";

/** A short name for the content of a file, to know whether it is still the same. */
export function versionOf(text) {
	let a = 0xdeadbeef, b = 0x41c6ce57;
	for (let i = 0; i < text.length; i++) {
		const x = text.charCodeAt(i);
		a = Math.imul(a ^ x, 2654435761);
		b = Math.imul(b ^ x, 1597334677);
	}
	a = Math.imul(a ^ a >>> 16, 2246822507) ^ Math.imul(b ^ b >>> 13, 3266489909);
	b = Math.imul(b ^ b >>> 16, 2246822507) ^ Math.imul(a ^ a >>> 13, 3266489909);
	return (b >>> 0).toString(36) + (a >>> 0).toString(36);
}

/** Writes a comment again with another text, in the style that it has. */
export function writeComment(comment, text, indent = "") {
	const end = comment.includes("\r\n") ? "\r\n" : "\n";
	const open = comment.startsWith("/**") ? "/**" : "/*";
	const lines = text.trim().replace(/\r\n?/g, "\n").replace(/\*\//g, "*\\/").split("\n");
	const old = comment.slice(open.length, -2).split(/\r?\n/);
	if (old.length === 1 && lines.length === 1) return `${open} ${lines[0]} */`;

	const inner = old.slice(1).filter(x => x.trim());
	const has_stars = old.length === 1 ? open === "/**" : inner.length > 0 && inner.filter(x => /^\s*\*(?:\s|$)/.test(x)).length > inner.length * 0.7;
	const shortest = inner.map(x => x.match(/^\s*/)[0]).sort((a, b) => a.length - b.length)[0];
	const front = has_stars ? inner.find(x => /^\s*\*/.test(x))?.match(/^\s*\*/)[0] ?? `${indent} *` : old.length === 1 ? `${indent}\t` : shortest ?? `${indent}\t`;
	const write = x => has_stars ? x ? `${front} ${x}` : front : x ? front + x : "";
	const read = x => has_stars ? x.replace(/^\s*\* ?/, "") : x.slice(shortest?.length ?? 0);

	const begins_at_once = old.length > 1 && Boolean(old[0].trim());
	const ends_at_once = old.length > 1 && Boolean(old.at(-1).trim());
	const first = old.findIndex((x, i) => (i ? read(x) : x).trim()), last = old.findLastIndex((x, i) => (i ? read(x) : x).trim());

	// The lines that aren't changed keep their spaces
	const kept = new Map(old.slice(1, last + 1).toReversed().map((x, i) => [read(x).trimEnd(), i || !ends_at_once ? x : x.trimEnd()]));
	const result = lines.map((x, i) => !i && begins_at_once ? ` ${x}` : kept.get(x.trimEnd()) ?? write(x));

	const before = first > 0 && old.length > 1 ? old.slice(0, first).join(end) + end : begins_at_once ? "" : end;
	const after = last >= 0 && last < old.length - 1 ? end + old.slice(last + 1).join(end) : ends_at_once ? "" : `${end}${has_stars ? front.slice(0, -1) : indent}`;
	return `${open}${before}${result.join(end).replace(ends_at_once ? /[ \t]*$/ : /$/, ends_at_once ? " " : "")}${after}*/`;
}

const indentAt = (code, at) => code.slice(code.lastIndexOf("\n", at - 1) + 1, at).match(/^[ \t]*/)[0];
const endOf = code => /\r\n/.test(code) ? "\r\n" : "\n";

/** Gives a comment of a file another text. If the text is empty, the comment is removed. */
export function changeComment(code, { begin, end }, text) {
	const comment = code.slice(begin, end);
	if (!/^\/\*[^]*\*\/$/.test(comment)) throw new Error("There is no comment at this place.");
	if (textOf(comment) === text.trim()) return code;
	if (text.trim()) return code.slice(0, begin) + writeComment(comment, text, indentAt(code, begin)) + code.slice(end);
	const line = code.lastIndexOf("\n", begin - 1) + 1, after = code.slice(end).match(/^[ \t]*(?:\r?\n)?/)[0].length;
	return code.slice(0, code.slice(line, begin).trim() ? begin : line) + code.slice(end + after);
}

const WORDS = /(?:\b(?:export|default|declare|async|abstract|public|static|readonly|override|const|let|var|function|class|interface|type|enum|get|set)\s+)+$/;

/** Where a new comment goes: before what begins at a place of a file. -1 is for the description of the file, that is after its license. */
export const placeOfComment = (code, begin) => begin < 0
	? code.match(/^\uFEFF?(?:#!.*(?:\r?\n)+)?(?:\/\*(?:(?!\*\/)[^])*?(?:licen[sc]e|copyright)(?:(?!\*\/)[^])*\*\/\s*)?/i)[0].length
	: code.slice(0, begin).replace(WORDS, "").length;

/** Adds a comment to what begins at a place of a file. */
export function addComment(code, begin, text) {
	const at = placeOfComment(code, begin);
	// What isn't at the beginning of its line, like in ({ size }: { size: number }), gets it before itself
	if (code.slice(code.lastIndexOf("\n", at - 1) + 1, at).trim()) return `${code.slice(0, at)}/** ${text.trim().replace(/\s+/g, " ").replace(/\*\//g, "*\\/")} */ ${code.slice(at)}`;
	const indent = indentAt(code, at), end = endOf(code);
	const lines = text.trim().split("\n");
	const comment = lines.length === 1 ? `/** ${lines[0].replace(/\*\//g, "*\\/")} */` : writeComment("/** */", text, indent).replace(/\r?\n/g, end);
	return `${code.slice(0, at)}${comment}${end}${indent}${code.slice(at)}`;
}

/** Adds the description of a file. */
export function addModuleComment(code, text) {
	const end = endOf(code), at = placeOfComment(code, -1);
	const own = /@(?:module|packageDocumentation|fileoverview)\b/.test(text) ? text : `${text.trim()}\n\n@module`;
	return `${code.slice(0, at)}${writeComment("/** */", own).replace(/\r?\n/g, end)}${end}${end}${code.slice(at)}`;
}

/**
 * Joins two changes of the same text, if they are at different places of it.
 *
 * @param {string} base - The text that both of them began from.
 * @returns {string | undefined} Nothing if they touch each other.
 */
export function joinChanges(base, mine, theirs) {
	if (mine === theirs || base === theirs) return mine;
	if (base === mine) return theirs;
	const from = base.split("\n");
	const partOf = text => {
		const lines = text.split("\n");
		let a = 0, b = 0;
		while (a < from.length && a < lines.length && from[a] === lines[a]) a++;
		while (b < from.length - a && b < lines.length - a && from.at(-1 - b) === lines.at(-1 - b)) b++;
		return { begin: a, end: from.length - b, lines: lines.slice(a, lines.length - b) };
	};
	const [first, second] = [partOf(mine), partOf(theirs)].sort((x, y) => x.begin - y.begin || x.end - y.end);
	if (first.end >= second.begin) return; // also beside each other
	return [...from.slice(0, first.begin), ...first.lines, ...from.slice(first.end, second.begin), ...second.lines, ...from.slice(second.end)].join("\n");
}

/**
 * Joins two texts of the same person, that were written at nearly the same time. Then two changes of one line don't oppose each other, unless
 * they are about the same letters.
 */
export function joinOwn(base, mine, theirs) {
	const joined = joinChanges(base, mine, theirs), [from, first, second] = [base, mine, theirs].map(x => x.split("\n"));
	if (joined !== undefined || from.length !== first.length || from.length !== second.length) return joined;
	const lines = from.map((x, i) => {
		const y = first[i], z = second[i];
		if (y === z || z === x) return y;
		if (y === x) return z;
		const [a, b] = [y, z].map(text => changeOf(x, text)).sort((a, b) => a.begin - b.begin || a.end - b.end);
		return a.end > b.begin ? undefined : x.slice(0, a.begin) + a.text + x.slice(a.end, b.begin) + b.text + x.slice(b.end);
	});
	return lines.includes(undefined) ? undefined : lines.join("\n");
}
// The one part of a text that is another one now
function changeOf(older, text) {
	const most = Math.min(older.length, text.length);
	let a = 0, b = 0;
	while (a < most && older[a] === text[a]) a++;
	while (b < most - a && older.at(-1 - b) === text.at(-1 - b)) b++;
	return { begin: a, end: older.length - b, text: text.slice(a, text.length - b) };
}

/** Where a place of a text is after it was changed somewhere else. */
export function placeIn(older, text) {
	const placeOf = (older, text) => {
		const { begin, end } = changeOf(older, text), more = text.length - older.length;
		return at => at <= begin ? at : at >= end ? at + more : Math.min(at, end + more);
	};
	const from = older.split("\n"), to = text.split("\n");
	if (from.length !== to.length) return placeOf(older, text);
	return at => { // the same lines, so there can be changes in several of them
		let line = 0, before = 0;
		for (; at > from[line].length; line++) { at -= from[line].length + 1; before += to[line].length + 1; }
		return before + placeOf(from[line], to[line])(at);
	};
}
