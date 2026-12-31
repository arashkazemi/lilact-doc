/*
	The source of a block, as it is shown while it is edited: bold is bold, and the marks are pale. No character is added or left out, so a
	place in what is shown is the same place in the source.
*/

import { highlight } from "../highlight.js";

const INLINE = [ // the kind, and what is a mark in it
	["code", /(`+)(?!`)((?:[^`]|(?!\1(?!`))`+)+?)\1(?!`)/y],
	["math", /(\$\$)([^$]+)\$\$|(\$)(?!\s|\$)((?:\\.|[^\\$\n])+?)(?<!\s)\$(?!\d)/y],
	["note", /\[\^[^\]\s]+\]/y],
	["name", /\[\[[^\]\n]+\]\]|\{@link(?:code|plain)?\s[^{}]*\}/y],
	["picture", /(!\[)([^\]]*)(\]\((?:[^()\\\n]|\\.|\([^()]*\))*\)|\]\[[^\]]*\])/y],
	["link", /(\[)((?:\\.|`[^`]*`|!\[[^\]]*\]\([^)]*\)|\[[^[\]]*\]|[^[\]\\`])+)(\]\((?:[^()\\\n]|\\.|\([^()]*\))*\)|\]\[[^\]]*\])/y],
	["address", /<(?:https?:|mailto:)[^\s<>]+>/y],
	["tag", /<\/?[a-zA-Z][\w-]*(?:\s[^<>]*)?>|<!--[^]*?-->|&(?:#\d+|#x[\da-f]+|[a-z]\w*);/iy],
	["strong", /(\*\*|(?<![\p{L}\p{N}])__)(?=[^\s*_])([^]*?[^\s\\])\1(?!\*|(?<=_)[\p{L}\p{N}_])/uy],
	["emphasis", /(\*|(?<![\p{L}\p{N}_])_)(?=[^\s*_])([^]*?[^\s\\*_]|[^\s\\*_])\1(?!\1|(?<=_)[\p{L}\p{N}])/uy],
	["deleted", /(~~)(?=\S)([^]*?\S)~~/y],
];

const LINKS = INLINE.filter(([kind]) => /^(?:name|link|address)$/.test(kind)).map(([, x]) => new RegExp(x.source, "g"));
/** The link that a place of a source is in. */
export function linkAt(source, at) {
	for (const x of LINKS) for (const { index, 0: text } of source.matchAll(x)) if (at > index && at < index + text.length) return { text, begin: index, end: index + text.length };
}

/** @returns {Array<{ text: string, kinds: string[] }>} A text that isn't shown when the block is finished has the kind "mark". */
export function inlineParts(text, kinds = [], formulas = true) {
	const parts = [];
	let plain = "";
	const add = (text, ...more) => { if (text) parts.push({ text, kinds: [...kinds, ...more] }); };
	const flush = () => { add(plain); plain = ""; };

	outer: for (let i = 0; i < text.length; ) {
		if (text[i] === "\\" && /[!-/:-@[-`{-~\n]/.test(text[i + 1] ?? "")) {
			flush();
			add("\\", "mark");
			plain = text[i + 1];
			i += 2;
			continue;
		}
		if (/[`$[!<*_~&{]/.test(text[i])) for (const [kind, pattern] of INLINE) {
			if (kind === "math" && !formulas) continue;
			pattern.lastIndex = i;
			const found = pattern.exec(text);
			if (!found) continue;
			flush();
			const [all, open, inner] = found;
			if (kind === "code") { add(open, "mark"); add(inner, "code"); add(open, "mark"); }
			else if (kind === "math") { const mark = open ?? found[3]; add(mark, "math", "mark"); add(inner ?? found[4], "math"); add(mark, "math", "mark"); }
			else if (kind === "note" || kind === "name" || kind === "address") add(all, "link");
			else if (kind === "tag") add(all, "mark");
			else if (kind === "picture") { add(open, "mark"); add(inner, "link"); add(found[3], "mark", "target"); }
			else if (kind === "link") { add(open, "mark"); parts.push(...inlineParts(inner, [...kinds, "link"], formulas)); add(found[3], "mark", "target"); }
			else { add(open, "mark"); parts.push(...inlineParts(inner, [...kinds, kind], formulas)); add(open, "mark"); }
			i += all.length;
			continue outer;
		}
		plain += text[i++];
	}
	flush();
	return parts;
}

const TEX = /(\\(?:[a-zA-Z]+|.)|[{}^_&])|(%.*)|(\d+(?:\.\d+)?)/;

/** The lines of a source: `{ kind, parts }`. */
export function decorate(source, kind, { math = true } = {}) {
	const lines = source.split("\n");
	const mono = parts => linesOf(parts).map(parts => ({ parts }));

	switch (kind) {
	case "code": {
		const [, mark, language = ""] = lines[0].match(/^ {0,3}(`{3,}|~{3,})\s*([^\s,{]*)/) ?? [];
		if (!mark) return mono([{ text: source, kinds: [] }]);
		const is_closed = lines.length > 1 && lines.at(-1).trim().startsWith(mark);
		const inner = lines.slice(1, is_closed ? -1 : undefined);
		return [{ kind: "fence", parts: [{ text: lines[0], kinds: ["mark"] }] },
			...inner.length ? mono(highlight(inner.join("\n"), language).map(x => ({ text: x.text, kinds: x.kind ? [x.kind] : [] }))) : [],
			...is_closed ? [{ kind: "fence", parts: [{ text: lines.at(-1), kinds: ["mark"] }] }] : []];
	}
	case "math": return mono(source.split(TEX).map((text, i) => text && { text, kinds: [[], ["keyword"], ["comment"], ["number"]][i % 4] }).filter(Boolean)).map(x => /^\s*\$\$\s*$/.test(x.parts.map(y => y.text).join("")) ? { kind: "fence", parts: x.parts.map(y => ({ ...y, kinds: ["mark"] })) } : x);
	case "html": return mono(highlight(source, "html").map(x => ({ text: x.text, kinds: x.kind ? [x.kind] : [] })));
	case "table": return mono(source.split(/(\|)/).map(text => ({ text, kinds: text === "|" ? ["mark"] : [] })));
	case "tags": {
		const result = [];
		for (let i = 0; i < lines.length; i++) {
			const [, space, tag, rest] = lines[i].match(/^(\s*)(@[a-zA-Z]+)?([^]*)$/);
			const [name] = tag && /^@(?:param|property|prop|arg|template)$/.test(tag) ? rest.match(/^\s*(?:\{[^}]*\}\s*)?(?:\[[^\]]*\]|[\w$.]+)/) ?? [""] : tag ? rest.match(/^\s*\{[^}]*\}/) ?? [""] : [""];
			result.push({ kind: tag && "tag-line", parts: [{ text: space, kinds: [] }, { text: tag ?? "", kinds: ["keyword"] }, { text: name.match(/^\s*/)[0], kinds: [] }, { text: name.trimStart(), kinds: ["code"] }, ...inlineParts(rest.slice(name.length), [], math)].filter(x => x.text) });
			if (tag !== "@example") continue;
			let end = i + 1;
			while (end < lines.length && !/^\s*@[a-zA-Z]/.test(lines[end])) end++;
			if (end > i + 1) result.push(...mono(highlight(lines.slice(i + 1, end).join("\n"), "jsx").map(x => ({ text: x.text, kinds: x.kind ? [x.kind] : [] }))).map(x => ({ ...x, kind: "code-line" })));
			i = end - 1;
		}
		return result;
	}
	}

	// The marks at the beginning of the lines, and then the text that can go over several ones
	const fronts = lines.map((line, i) => {
		if (kind === "heading") return i ? "" : line.match(/^ {0,3}#{1,6}(?:[ \t]+|$)/)?.[0] ?? "";
		if (kind === "quote" || kind === "note") return line.match(/^(?: {0,3}>[ \t]?)+(?:\[!\w+\][ \t]*$)?/)?.[0] ?? "";
		if (kind === "list") return line.match(/^[ \t]*(?:(?:[-+*]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)?/)[0];
		if (kind === "definition") return line.match(/^\s*\[[^\]]+\]:[ \t]*/)?.[0] ?? "";
		return "";
	});
	if (kind === "rule") return lines.map(x => ({ parts: [{ text: x, kinds: ["mark"] }] }));
	const rows = linesOf(inlineParts(lines.map((x, i) => x.slice(fronts[i].length)).join("\n"), [], math));
	return lines.map((line, i) => {
		const front = fronts[i], row = { parts: rows[i] ?? [] };
		if (kind === "list") {
			const [, space, bullet] = front.match(/^([ \t]*)([^]*)$/);
			Object.assign(row, { kind: bullet ? "item" : undefined, depth: Math.round(space.replace(/\t/g, "    ").length / 2.6) });
			row.parts = [...space ? [{ text: space, kinds: ["space"] }] : [], ...bullet ? [{ text: bullet, kinds: ["mark", "bullet"] }] : [], ...row.parts];
		}
		else if (front) row.parts = [{ text: front, kinds: ["mark"] }, ...row.parts];
		return row;
	});
}

// Divides the parts at the ends of the lines
function linesOf(parts) {
	const lines = [[]];
	for (const { text, kinds } of parts) text.split("\n").forEach((x, i) => {
		if (i) lines.push([]);
		if (x) lines.at(-1).push({ text: x, kinds });
	});
	return lines;
}

const escape = text => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const htmlOf = lines => lines.map(({ kind, depth, parts }, i) => {
	const text = parts.map(x => x.kinds.length ? `<span class="${x.kinds.join(" ").replace(/\bcode\b/, "own-code")}">${escape(x.text)}</span>` : escape(x.text)).join("");
	return `<div class="line${kind ? ` ${kind}` : ""}" dir="auto"${depth ? ` style="--depth:${depth}"` : ""}>${text}${i < lines.length - 1 ? "\n" : text ? "" : "<br>"}</div>`;
}).join("");

/** The place in the source of what is shown after `shown` in the finished block. */
export function sourceOffset(source, kind, shown, options) {
	const letters = [];
	let at = 0;
	for (const [i, { parts }] of decorate(source, kind, options).entries()) {
		if (i) at++;
		for (const { text, kinds } of parts) {
			if (!kinds.includes("mark")) for (let j = 0; j < text.length; j++) letters.push([text[j], at + j]);
			at += text.length;
		}
	}
	let i = 0, last = letters[0]?.[1] ?? source.length;
	for (const x of shown.replace(/\s+/g, "")) {
		const next = letters.findIndex(([y], j) => j >= i && y === x);
		if (next < 0 || next - i > 400) continue; // it isn't in the source, like the title of a note
		last = letters[next][1] + 1;
		i = next + 1;
	}
	// what is after a space, if it is shown
	return /\s$/.test(shown) && /\s/.test(source[last] ?? "") ? last + 1 : last;
}
