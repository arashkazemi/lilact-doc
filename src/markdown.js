/*
	A parser for Markdown: CommonMark, with the tables, task lists, footnotes and notes of GitHub, and with formulas in $…$ and $$…$$.
	The blocks know their lines, so the editor can write only what is changed.
*/

import { escapeAttribute, escapeText } from "./dom.js";

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: "\u00a0", copy: "©", reg: "®", trade: "™", hellip: "…", mdash: "—", ndash: "–", laquo: "«", raquo: "»", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", bull: "•", middot: "·", times: "×", divide: "÷", deg: "°", plusmn: "±", larr: "←", uarr: "↑", rarr: "→", darr: "↓", harr: "↔", para: "¶", sect: "§", euro: "€", pound: "£", yen: "¥", cent: "¢", frac12: "½", frac14: "¼", frac34: "¾", infin: "∞", ne: "≠", le: "≤", ge: "≥", auml: "ä", ouml: "ö", uuml: "ü", Auml: "Ä", Ouml: "Ö", Uuml: "Ü", szlig: "ß", eacute: "é", egrave: "è", agrave: "à", ccedil: "ç", zwnj: "\u200c", zwj: "\u200d", shy: "\u00ad", check: "✓", hearts: "♥" };

export const decode = text => text.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|([a-z][a-z\d]*));/gi, (all, hex, number, name) =>
	name ? ENTITIES[name] ?? all : String.fromCodePoint(((x => x > 0 && x <= 0x10ffff && !(x >= 0xd800 && x < 0xe000) ? x : 0xfffd))(hex ? parseInt(hex, 16) : Number(number))));

const unescape = text => decode(text.replace(/\\([!-/:-@[-`{-~])/g, (_, x) => x === "&" ? "&amp;" : x));

const BLOCK_TAGS = /^<\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(?:\s|\/?>|$)/i;
const ATTRIBUTE = String.raw`\s+[a-zA-Z_:][\w:.-]*(?:\s*=\s*(?:[^\s"'=<>\`]+|'[^']*'|"[^"]*"))?`;
const TAG = String.raw`<(?:[a-zA-Z][a-zA-Z\d-]*(?:${ATTRIBUTE})*\s*\/?|\/[a-zA-Z][a-zA-Z\d-]*\s*)>`;
const HTML_INLINE = new RegExp(String.raw`${TAG}|<!-->|<!--->|<!--[^]*?-->|<\?[^]*?\?>|<![a-zA-Z][^>]*>|<!\[CDATA\[[^]*?\]\]>`, "y");
const HTML_LINE = new RegExp(`^${TAG}\\s*$`);
const RULE = /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const ITEM = /^( {0,3})([-+*]|(\d{1,9})([.)]))(?=[ \t]|$)/;
const FENCE = /^( {0,3})(`{3,}(?=[^`]*$)|~{3,})[ \t]*(.*?)[ \t]*$/;
const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))??(?:[ \t]+#+)?[ \t]*$/;
const TABLE_LINE = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;

const isBlank = line => /^[ \t]*$/.test(line);

// The spaces at the beginning, where a tab goes to the next place that is a multiple of 4
function indentOf(line, column = 0) {
	let width = 0;
	for (const x of line) {
		if (x === " ") width++;
		else if (x === "\t") width += 4 - (column + width) % 4;
		else break;
	}
	return width;
}

function dropIndent(line, count, column = 0) {
	let width = 0, i = 0;
	while (i < line.length && width < count) {
		if (line[i] === " ") width++;
		else if (line[i] === "\t") width += 4 - (column + width) % 4;
		else break;
		i++;
	}
	if (width <= count) return line.slice(i);

	// a part of a tab remains, so the ones after it are not at the same places anymore
	const rest = line.slice(i), inner = indentOf(rest, column + width);
	return " ".repeat(width - count + inner) + rest.trimStart();
}

/**
 * Parses a text.
 *
 * @param {string} text
 * @returns {{ blocks: Array, links: Map, notes: Map }} The blocks have a type (`t`), and the lines that they come from: `begin`, and `end`
 * that isn't included.
 */
export function parseMarkdown(text, { math = true } = {}) {
	const context = { links: new Map, notes: new Map, math };
	const lines = text.replace(/\r\n?/g, "\n").replace(/\0/g, "\ufffd").split("\n");
	if (lines.at(-1) === "") lines.pop();
	const blocks = parseBlocks(lines, 0, context);
	return { blocks, ...context };
}

function parseBlocks(lines, offset, context) {
	const blocks = [];
	let i = 0;
	const add = (begin, block) => blocks.push({ ...block, begin: offset + begin, end: offset + i });

	while (i < lines.length) {
		const line = lines[i];
		const begin = i;
		if (isBlank(line)) { i++; continue; }

		if (indentOf(line) >= 4) {
			while (i < lines.length && (isBlank(lines[i]) || indentOf(lines[i]) >= 4)) i++;
			while (isBlank(lines[i - 1])) i--;
			add(begin, { t: "code", info: "", text: `${lines.slice(begin, i).map(x => dropIndent(x, 4)).join("\n")}\n` });
			continue;
		}

		const fence = line.match(FENCE);
		if (fence) {
			const [, indent, mark, info] = fence;
			const closing = new RegExp(`^ {0,3}\\${mark[0]}{${mark.length},}[ \\t]*$`);
			i++;
			while (i < lines.length && !closing.test(lines[i])) i++;
			const code = lines.slice(begin + 1, i).map(x => dropIndent(x, Math.min(indent.length, indentOf(x))));
			if (i < lines.length) i++;
			add(begin, { t: "code", info: unescape(info), text: code.length ? `${code.join("\n")}\n` : "" });
			continue;
		}

		if (context.math && /^ {0,3}\$\$/.test(line)) {
			const rest = line.trim().slice(2);
			let end = -1;
			if (/\$\$$/.test(rest) && rest.length > 2) end = i;
			else if (!rest.includes("$$")) for (let j = i + 1; j < lines.length && end < 0; j++) if (/\$\$\s*$/.test(lines[j])) end = j;
			if (end >= 0) {
				i = end + 1;
				add(begin, { t: "math", text: lines.slice(begin, i).join("\n").trim().slice(2, -2).trim() });
				continue;
			}
		}

		const heading = line.match(HEADING);
		if (heading) {
			i++;
			add(begin, { t: "heading", level: heading[1].length, text: /^#+$/.test(heading[2] ?? "") ? "" : (heading[2] ?? "").trim() });
			continue;
		}
		if (RULE.test(line)) { i++; add(begin, { t: "rule" }); continue; }

		if (/^ {0,3}>/.test(line)) {
			const inner = [];
			let can_continue = false;
			for (; i < lines.length; i++) {
				const quote = lines[i].match(/^ {0,3}>/);
				if (quote) inner.push(dropIndent(lines[i].slice(quote[0].length), Math.min(1, indentOf(lines[i].slice(quote[0].length), quote[0].length)), quote[0].length));
				else if (can_continue && !isBlank(lines[i]) && !startsBlock(lines[i], context)) inner.push(`\u0001${lines[i]}`);
				else break;
				can_continue = endsWithParagraph(inner, context);
			}
			const note = inner[0]?.match(/^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i);
			if (note) add(begin, { t: "note", kind: note[1].toLowerCase(), blocks: parseBlocks(inner.slice(1), offset + begin + 1, context) });
			else add(begin, { t: "quote", blocks: parseBlocks(inner, offset + begin, context) });
			continue;
		}

		const item = line.match(ITEM);
		if (item) { blocks.push(parseList()); continue; }

		const html = htmlEnd(line);
		if (html) {
			if (html === true) while (i < lines.length && !isBlank(lines[i])) i++;
			else {
				while (i < lines.length && !html.test(lines[i])) i++;
				i = Math.min(i + 1, lines.length);
			}
			add(begin, { t: "html", text: lines.slice(begin, i).join("\n") });
			continue;
		}

		const footnote = line.match(/^ {0,3}\[\^([^\]\s]+)\]:[ \t]*(.*)$/);
		if (footnote) {
			i++;
			while (i < lines.length && (indentOf(lines[i]) >= 4 || !isBlank(lines[i]) && !startsBlock(lines[i], context) && !isBlank(lines[i - 1]) || isBlank(lines[i]) && indentOf(lines[i + 1] ?? "") >= 4)) i++;
			context.notes.set(footnote[1].toLowerCase(), { blocks: parseBlocks([footnote[2], ...lines.slice(begin + 1, i).map(x => dropIndent(x, 4))], offset + begin, context) });
			continue;
		}

		if (lines[i + 1] !== undefined && line.includes("|") && TABLE_LINE.test(lines[i + 1])) {
			const [head, marks] = [cellsOf(line), cellsOf(lines[i + 1])];
			if (head.length === marks.length) {
				i += 2;
				const rows = [];
				while (i < lines.length && !isBlank(lines[i]) && !startsBlock(lines[i], context)) rows.push(cellsOf(lines[i++]));
				add(begin, { t: "table", align: marks.map(x => /^:.*:$/.test(x) ? "center" : /:$/.test(x) ? "right" : /^:/.test(x) ? "left" : undefined), head, rows: rows.map(x => head.map((_, j) => x[j] ?? "")) });
				continue;
			}
		}

		// A paragraph
		const own = [line];
		i++;
		let level = 0;
		while (i < lines.length && !isBlank(lines[i])) {
			const next = lines[i];
			if (next[0] !== "\u0001" && /^ {0,3}(?:=+|-+)[ \t]*$/.test(next)) {
				if (!withoutLinks(own.join("\n"), context, false).trim()) break;
				level = next.trim()[0] === "=" ? 1 : 2;
				i++;
				break;
			}
			if (startsBlock(next, context, true)) break;
			own.push(next.replace(/^\u0001+/, ""));
			i++;
		}
		const rest = withoutLinks(own.map(x => x.replace(/^[ \t]+/, "").replace(/^\u0001+/, "")).join("\n"), context);
		if (rest.trim()) add(begin, level ? { t: "heading", level, text: rest.trim() } : { t: "paragraph", text: rest.replace(/[ \t]+$/, "") });
		else if (level) add(begin, { t: "paragraph", text: lines[i - 1].trim() });
	}
	return blocks;

	function parseList() {
		const [, , mark, number, dot] = lines[i].match(ITEM);
		const kind = dot ?? mark;
		const list = { t: "list", start: number === undefined ? undefined : Number(number), items: [], is_loose: false, begin: offset + i };

		while (i < lines.length) {
			const found = lines[i].match(ITEM);
			if (!found || (found[4] ?? found[2]) !== kind || RULE.test(lines[i])) break;

			const begin = i;
			const width = found[0].length;
			const after = lines[i].slice(width);
			const spaces = indentOf(after, width);
			const is_empty = isBlank(after);
			const indent = width + (is_empty || spaces > 4 ? 1 : spaces);
			const inner = [is_empty ? "" : dropIndent(after, indent - width, width)];
			i++;

			let had_blank = false, can_continue = !is_empty && endsWithParagraph(inner, context);
			while (i < lines.length) {
				const next = lines[i];
				if (isBlank(next)) {
					if (is_empty && inner.length === 1) break; // an empty item ends with an empty line
					had_blank = true;
					inner.push("");
				}
				else if (indentOf(next) >= indent) {
					inner.push(dropIndent(next, indent));
					had_blank = false;
				}
				else if (!had_blank && can_continue && !startsBlock(next, context) && !ITEM.test(next)) inner.push(`\u0001${next.trimStart()}`);
				else break;
				can_continue = !isBlank(next) && endsWithParagraph(inner, context);
				i++;
			}
			let trailing = 0;
			while (inner.length > 1 && isBlank(inner.at(-1))) { inner.pop(); trailing++; }

			const task = inner[0].match(/^\[([ xX])\][ \t]+(?=\S)/);
			if (task) inner[0] = inner[0].slice(task[0].length);
			const children = parseBlocks(inner, offset + begin, context);
			list.items.push({ blocks: children, is_checked: task ? task[1] !== " " : undefined, begin: offset + begin, end: offset + i - trailing });

			for (let j = 1; j < children.length; j++) if (children[j].begin > children[j - 1].end) list.is_loose = true;
			if (context.links.size && inner.some((x, j) => isBlank(x) && j < inner.length - 1 && /^ {0,3}\[/.test(inner[j + 1]))) list.is_loose = true;
			const continues = lines[i]?.match(ITEM);
			if (trailing && continues && (continues[4] ?? continues[2]) === kind && !RULE.test(lines[i])) list.is_loose = true;
			if (is_empty && inner.length === 1 && isBlank(lines[i] ?? "x")) {
				let j = i;
				while (j < lines.length && isBlank(lines[j])) j++;
				const again = lines[j]?.match(ITEM);
				if (again && (again[4] ?? again[2]) === kind && !RULE.test(lines[j])) { list.is_loose = true; i = j; }
			}
		}
		list.end = list.items.at(-1).end;
		return list;
	}
}

// What ends an html block that begins with this line: true is an empty line
function htmlEnd(line, is_in_paragraph = false) {
	const text = line.match(/^ {0,3}(<.*)$/)?.[1];
	if (!text) return;
	if (/^<(?:script|pre|style|textarea)(?:\s|>|$)/i.test(text)) return /<\/(?:script|pre|style|textarea)>/i;
	if (text.startsWith("<!--")) return /-->/;
	if (text.startsWith("<?")) return /\?>/;
	if (text.startsWith("<![CDATA[")) return /\]\]>/;
	if (/^<![a-zA-Z]/.test(text)) return />/;
	return BLOCK_TAGS.test(text) || !is_in_paragraph && HTML_LINE.test(text);
}

// Whether a line can't belong to the paragraph that is before it
function startsBlock(line, context, is_paragraph = true) {
	if (line[0] === "\u0001") return false;
	if (indentOf(line) >= 4) return !is_paragraph;
	const item = line.match(ITEM);
	return FENCE.test(line) || HEADING.test(line) || RULE.test(line) || /^ {0,3}>/.test(line) || Boolean(htmlEnd(line, true))
		|| Boolean(item && !isBlank(line.slice(item[0].length)) && (item[3] === undefined || Number(item[3]) === 1)) || context.math && /^ {0,3}\$\$/.test(line);
}

function endsWithParagraph(lines, context) {
	const last = lines.at(-1);
	if (last === undefined || isBlank(last)) return false;
	let block = parseBlocks(lines, 0, { links: new Map, notes: new Map, math: context.math }).at(-1);
	while (block?.blocks?.length || block?.items?.length) block = (block.blocks ?? block.items.at(-1).blocks).at(-1);
	return block?.t === "paragraph" || !block && /^ {0,3}\[/.test(last);
}

const cellsOf = line => line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "").split(/(?<!\\)\|/).map(x => x.trim().replace(/\\\|/g, "|"));

const labelOf = text => text.trim().replace(/\s+/g, " ").toLowerCase().toUpperCase();

// Takes the definitions like [name]: address "title" from the beginning of a paragraph
function withoutLinks(text, { links }, is_kept = true) {
	for (;;) {
		const label = text.match(/^\[((?:[^\\[\]]|\\[^])+)\]:/);
		if (!label || !label[1].trim() || label[1].length > 999) return text;
		let at = label[0].length;
		at += text.slice(at).match(/^[ \t]*\n?[ \t]*/)[0].length;
		const address = readAddress(text, at);
		if (!address || !address.is_angled && !address.text) return text;
		at = address.end;

		const space = text.slice(at).match(/^[ \t]*\n?[ \t]*/)[0];
		const title = space && readTitle(text, at + space.length);
		if (title && /^[ \t]*(?:\n|$)/.test(text.slice(title.end))) at = title.end;
		const end = text.slice(at).match(/^[ \t]*(?:\n|$)/);
		if (!end) return text;

		const name = labelOf(label[1]);
		if (is_kept && !links.has(name)) links.set(name, { href: unescape(address.text), title: title && at === title.end ? unescape(title.text) : undefined });
		text = text.slice(at + end[0].length);
	}
}

function readAddress(text, at) {
	if (text[at] === "<") {
		const [all, inner] = text.slice(at).match(/^<((?:[^\\<>\n]|\\.)*)>/) ?? [];
		return all && { text: inner, end: at + all.length, is_angled: true };
	}
	let depth = 0, i = at;
	for (; i < text.length; i++) {
		if (text[i] === "\\" && /[!-/:-@[-`{-~]/.test(text[i + 1] ?? "")) i++;
		else if (/[\x00-\x20\x7f]/.test(text[i])) break;
		else if (text[i] === "(") depth++;
		else if (text[i] === ")" && !depth--) break;
	}
	return depth > 0 ? undefined : { text: text.slice(at, i), end: i };
}

function readTitle(text, at) {
	const [all] = text.slice(at).match(/^(?:"(?:[^\\"]|\\[^])*"|'(?:[^\\']|\\[^])*'|\((?:[^\\()]|\\[^])*\))/) ?? [];
	return all && !/\n[ \t]*\n/.test(all) ? { text: all.slice(1, -1), end: at + all.length } : undefined;
}

const isSpace = x => x === undefined || /\s/u.test(x);
const isPunctuation = x => x !== undefined && /[\p{P}\p{S}]/u.test(x);

/** Parses what is in a line of text: links, code, emphasis, formulas. */
export function parseInline(text, context, is_in_link = false) {
	const nodes = [], marks = [], brackets = [];
	let plain = "";
	const flush = () => { if (plain) nodes.push({ t: "text", text: plain }); plain = ""; };
	const push = node => { flush(); nodes.push(node); return node; };

	for (let i = 0; i < text.length; ) {
		const x = text[i];

		if (x === "\\") {
			if (text[i + 1] === "\n") { push({ t: "break" }); i += 2; while (text[i] === " ") i++; }
			else if (/[!-/:-@[-`{-~]/.test(text[i + 1] ?? "")) { plain += text[i + 1]; i += 2; }
			else { plain += x; i++; }
			continue;
		}
		if (x === "`") {
			const [run] = text.slice(i).match(/^`+/);
			const close = text.slice(i + run.length).match(new RegExp(`(?<!\`)${run}(?!\`)`));
			if (close) {
				let code = text.slice(i + run.length, i + run.length + close.index).replace(/\n/g, " ");
				if (/^ .*[^ ].* $/.test(code) || /^ [^ ]+ $/.test(code)) code = code.slice(1, -1);
				push({ t: "code", text: code });
				i += run.length * 2 + close.index;
			}
			else { plain += run; i += run.length; }
			continue;
		}
		if (x === "$" && context.math) {
			const formula = text.slice(i).match(/^\$\$([^$]+?)\$\$|^\$(?![\s$])((?:[^$\\]|\\[^])+?)(?<!\s)\$(?!\d)/);
			if (formula) { push({ t: "math", text: formula[1] ?? formula[2], is_block: formula[1] !== undefined }); i += formula[0].length; continue; }
		}
		if (x === "<") {
			const [all, address] = text.slice(i).match(/^<([a-zA-Z][a-zA-Z\d+.-]{1,31}:[^\s<>\x00-\x1f]*|[\w.!#$%&'*+/=?^`{|}~-]+@[a-zA-Z\d](?:[a-zA-Z\d-]*[a-zA-Z\d])?(?:\.[a-zA-Z\d](?:[a-zA-Z\d-]*[a-zA-Z\d])?)*)>/) ?? [];
			if (all) { push({ t: "link", href: /^[a-zA-Z][\w+.-]*:/.test(address) ? address : `mailto:${address}`, children: [{ t: "text", text: address }] }); i += all.length; continue; }
			HTML_INLINE.lastIndex = i;
			const html = HTML_INLINE.exec(text)?.[0];
			if (html) { push({ t: "html", text: html }); i += html.length; continue; }
		}
		if (x === "&") {
			const [entity] = text.slice(i).match(/^&(?:#x[\da-f]{1,6}|#\d{1,7}|[a-z][a-z\d]*);/i) ?? [];
			if (entity) { plain += decode(entity); i += entity.length; continue; }
		}
		if (x === "\n") {
			const is_hard = / {2,}$/.test(plain);
			plain = plain.replace(/ +$/, "");
			if (is_hard) push({ t: "break" }); else plain += "\n";
			i++;
			while (text[i] === " " || text[i] === "\t") i++;
			continue;
		}
		if (x === "*" || x === "_" || x === "~") {
			const [run] = text.slice(i).match(x === "*" ? /^\*+/ : x === "_" ? /^_+/ : /^~+/);
			const before = i ? String.fromCodePoint(text.codePointAt(i - 1 - (/[\udc00-\udfff]/.test(text[i - 1]) ? 1 : 0))) : undefined;
			const after = text[i + run.length] === undefined ? undefined : String.fromCodePoint(text.codePointAt(i + run.length));
			const is_left = !isSpace(after) && (!isPunctuation(after) || isSpace(before) || isPunctuation(before));
			const is_right = !isSpace(before) && (!isPunctuation(before) || isSpace(after) || isPunctuation(after));
			if (x === "~" && run.length > 2) { plain += run; i += run.length; continue; }
			const node = push({ t: "text", text: run });
			marks.push({ node, mark: x, count: run.length, length: run.length, opens: x === "_" ? is_left && (!is_right || isPunctuation(before)) : is_left, closes: x === "_" ? is_right && (!is_left || isPunctuation(after)) : is_right });
			i += run.length;
			continue;
		}
		if (x === "[" || x === "!" && text[i + 1] === "[") {
			const footnote = x === "[" && text.slice(i).match(/^\[\^([^\]\s]+)\]/);
			if (footnote && context.notes.has(footnote[1].toLowerCase())) { push({ t: "footnote", name: footnote[1].toLowerCase() }); i += footnote[0].length; continue; }
			const mark = x === "!" ? "![" : "[";
			brackets.push({ node: push({ t: "text", text: mark }), is_image: x === "!", at: i + mark.length, marks: marks.length, is_active: true });
			i += mark.length;
			continue;
		}
		if (x === "]") {
			const open = brackets.pop();
			if (!open) { plain += x; i++; continue; }
			const target = open.is_active && linkAfter(text, i + 1, text.slice(open.at, i), context);
			if (!target) { plain += x; i++; continue; }

			flush();
			joinMarks(nodes, marks, open.marks);
			const index = nodes.indexOf(open.node);
			const children = nodes.splice(index).slice(1);
			nodes.push(open.is_image ? { t: "image", src: target.href, title: target.title, alt: plainText(children) } : { t: "link", href: target.href, title: target.title, children });
			if (!open.is_image) for (const y of brackets) if (!y.is_image) y.is_active = false;
			i = target.end;
			continue;
		}
		if ((x === "h" || x === "w") && !is_in_link && !brackets.some(y => !y.is_image) && (i === 0 || /[\s*_~(]/.test(text[i - 1]))) { // an address that is only written
			let [address] = text.slice(i).match(/^(?:https?:\/\/|www\.)[^\s<]+/) ?? [];
			if (address) {
				address = address.replace(/(?:[?!.,:*_~'"]|&[a-z\d]+;)+$/i, "");
				while (address.endsWith(")") && address.split(")").length > address.split("(").length) address = address.slice(0, -1);
				if (/^(?:https?:\/\/)?[\w-]+(?:\.[\w-]+)*/.test(address) && address.length > 8) {
					push({ t: "link", href: /^www/.test(address) ? `http://${address}` : address, children: [{ t: "text", text: address }], is_plain: true });
					i += address.length;
					continue;
				}
			}
		}
		const [run] = text.slice(i).match(/^[^\\`$<&\n*_~[\]!hw]+/) ?? [x];
		plain += run;
		i += run.length;
	}
	plain = plain.replace(/[ \t]+$/, "");
	flush();
	joinMarks(nodes, marks, 0);
	return nodes;
}

function linkAfter(text, at, label, { links }) {
	if (text[at] === "(") {
		let i = at + 1;
		const skip = () => { i += text.slice(i).match(/^[ \t]*\n?[ \t]*/)[0].length; };
		skip();
		const address = readAddress(text, i);
		if (address) {
			i = address.end;
			const before = i;
			skip();
			const title = i > before ? readTitle(text, i) : undefined;
			if (title) { i = title.end; skip(); }
			if (text[i] === ")") return { href: unescape(address.text), title: title && unescape(title.text), end: i + 1 };
		}
	}
	const [all, name] = text.slice(at).match(/^\[((?:[^\\[\]]|\\[^])*)\]/) ?? [];
	if (all && name.trim()) return links.has(labelOf(name)) ? { ...links.get(labelOf(name)), end: at + all.length } : undefined;
	if (/(?<!\\)(?:\\\\)*[[\]]/.test(label.replace(/\\[^]/g, ""))) return;
	return links.has(labelOf(label)) ? { ...links.get(labelOf(label)), end: at + (all?.length ?? 0) } : undefined;
}

// Finds the emphasis between the marks
function joinMarks(nodes, marks, from) {
	for (let i = from; i < marks.length; i++) {
		const close = marks[i];
		if (!close.closes || !close.count) continue;

		for (let j = i - 1; j >= from && close.count; j--) {
			const open = marks[j];
			if (open.mark !== close.mark || !open.opens || !open.count) continue;
			if (close.mark === "~" && open.count !== close.count) continue;
			if (close.mark !== "~" && (open.closes || close.opens) && (open.length + close.length) % 3 === 0 && (open.length % 3 || close.length % 3)) continue;

			const count = close.mark === "~" ? close.count : open.count > 1 && close.count > 1 ? 2 : 1;
			const [begin, end] = [nodes.indexOf(open.node), nodes.indexOf(close.node)];
			const children = nodes.splice(begin + 1, end - begin - 1);
			nodes.splice(begin + 1, 0, { t: close.mark === "~" ? "deleted" : count === 2 ? "strong" : "emphasis", children });
			for (const x of [open, close]) { x.count -= count; x.node.text = x.mark.repeat(x.count); }
			for (let k = j + 1; k < i; k++) marks[k].count = 0; // what is between them can't be used anymore
			j++;
		}
	}
	marks.length = from;
	for (let i = nodes.length; i--; ) if (nodes[i].t === "text" && !nodes[i].text) nodes.splice(i, 1);
}

/** The text of the nodes, without what is around it. */
export const plainText = nodes => nodes.map(x => x.t === "break" ? "\n" : x.t === "image" ? x.alt : x.children ? plainText(x.children) : x.t === "html" || x.t === "footnote" ? "" : x.text).join("");

/** The name of a heading in the addresses, as GitHub makes it. */
export const slugOf = text => text.toLowerCase().trim().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");

const encodeAddress = href => href.replace(/[^\w\-.~:/?#@!$&'()*+,;=%]/gu, x => encodeURIComponent(x)).replace(/%(?![\da-f]{2})/gi, "%25");

/** The HTML of a parsed text, as in the specification. The templates draw the blocks by themselves, see Markdown.jsx. It is for the tests. */
export function toPlainHTML({ blocks, ...context }) {
	const inline = text => draw(parseInline(text, context));
	const draw = nodes => nodes.map(x => ({
		text: () => escapeText(x.text).replace(/"/g, "&quot;"), code: () => `<code>${escapeText(x.text).replace(/"/g, "&quot;")}</code>`, html: () => x.text, break: () => "<br />\n",
		emphasis: () => `<em>${draw(x.children)}</em>`, strong: () => `<strong>${draw(x.children)}</strong>`, deleted: () => `<del>${draw(x.children)}</del>`,
		link: () => `<a href="${escapeAttribute(encodeAddress(x.href))}"${x.title !== undefined ? ` title="${escapeAttribute(x.title).replace(/</g, "&lt;").replace(/>/g, "&gt;")}"` : ""}>${draw(x.children)}</a>`,
		image: () => `<img src="${escapeAttribute(encodeAddress(x.src))}" alt="${escapeAttribute(x.alt)}"${x.title !== undefined ? ` title="${escapeAttribute(x.title)}"` : ""} />`,
	})[x.t]?.() ?? "").join("");

	const all = (list, is_tight) => list.map(x => block(x, is_tight)).join("");
	const block = (x, is_tight) => ({
		paragraph: () => is_tight ? inline(x.text) : `<p>${inline(x.text)}</p>\n`, heading: () => `<h${x.level}>${inline(x.text)}</h${x.level}>\n`, rule: () => "<hr />\n", html: () => `${x.text}\n`,
		code: () => `<pre><code${x.info ? ` class="language-${escapeAttribute(x.info.split(/\s/)[0])}"` : ""}>${escapeText(x.text).replace(/"/g, "&quot;")}</code></pre>\n`, quote: () => `<blockquote>\n${all(x.blocks)}</blockquote>\n`,
		list: () => { const tag = x.start === undefined ? "ul" : "ol"; return `<${tag}${x.start > 1 || x.start === 0 ? ` start="${x.start}"` : ""}>\n${x.items.map(y => { const inner = y.blocks.map((z, i) => { const text = block(z, !x.is_loose); return z.t === "paragraph" && !x.is_loose ? text + (i < y.blocks.length - 1 ? "\n" : "") : (i === 0 ? "\n" : "") + text; }).join(""); return `<li>${inner}</li>\n`; }).join("")}</${tag}>\n`; },
	})[x.t]?.() ?? "";
	return all(blocks);
}
