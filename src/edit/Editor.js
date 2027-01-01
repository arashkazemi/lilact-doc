/*
	What the editor does with a text, without knowing how it is shown. The text stays as it is, except in the block that is being changed.

	The text is cut into blocks, by the lines that the parser gives. Only one of them is open. While it is open, its source is edited as it
	is, and the other blocks aren't parsed again. When it is closed, the whole text is cut again.
*/

import { parseMarkdown } from "../markdown.js";
import { inlineParts } from "./decorate.js";
import { joinChanges, placeIn } from "../write.js";

const FRONT = /^\uFEFF?---[ \t]*\n[^]*?\n---[ \t]*(?:\n|$)/;
const ITEM = /^(\s*)([-+*]|(\d{1,9})([.)]))([ \t]+)(\[[ xX]\][ \t]+)?/;

// Where the tags of a comment begin, like @param
function tagsOf(text) {
	let fence, offset = 0;
	for (const line of text.split("\n")) {
		const mark = line.match(/^\s*(`{3,}|~{3,})/)?.[1];
		if (mark && (!fence || line.trim().startsWith(fence))) fence = fence ? undefined : mark;
		if (!fence && /^\s*@[a-zA-Z]/.test(line)) return offset;
		offset += line.length + 1;
	}
	return text.length;
}

/**
 * Cuts a text into its blocks. What is between them, like empty lines, belongs to none of them.
 *
 * @param {object} [options] - `math`, and `tags`: if it is the text of a comment, where all of its tags are one block.
 */
export function cut(text, options = {}) {
	if (options.tags) {
		const at = tagsOf(text), result = cut(text.slice(0, at), { ...options, tags: false }), source = text.slice(at).trimEnd();
		if (source) result.chunks.push({ kind: "tags", begin: at, end: at + source.length, source });
		return result;
	}
	const front = text.match(FRONT)?.[0].length ?? 0;
	const starts = [front];
	for (let i = text.indexOf("\n", front); i >= 0; i = text.indexOf("\n", i + 1)) starts.push(i + 1);
	if (starts.at(-1) < text.length || starts.length === 1) starts.push(text.length + 1);

	const parsed = parseMarkdown(text.slice(front), options);
	const chunks = [];
	const add = (kind, begin, end, block) => { // by lines
		const source = text.slice(starts[begin], starts[end] - 1);
		chunks.push({ kind, begin: starts[begin], end: starts[begin] + source.length, source, block });
	};
	// The definitions of the links and the footnotes are no blocks, but they should be seen and changed too
	const addBetween = (begin, end) => {
		while (begin < end && !text.slice(starts[begin], starts[begin + 1] - 1).trim()) begin++;
		while (end > begin && !text.slice(starts[end - 1], starts[end] - 1).trim()) end--;
		if (begin < end) add("definition", begin, end);
	};
	let line = 0;
	for (const x of parsed.blocks) {
		addBetween(line, x.begin);
		add(x.t, x.begin, x.end, x);
		line = x.end;
	}
	addBetween(line, starts.length - 1);
	return { front: text.slice(0, front), chunks, parsed };
}

/** The kind of a source that is being written. */
export function kindOf(source, options = {}) {
	if (options.tags && /^\s*@[a-zA-Z]/.test(source)) return { kind: "tags" };
	const [first] = parseMarkdown(source, options).blocks;
	return first ? { kind: first.t, block: first } : { kind: source.trim() ? "definition" : "paragraph" };
}

// If a bold text is divided, both of its parts are bold
function divideMarks(head, tail, value, at, { math }) {
	const open = [];
	let offset = 0;
	for (const { text, kinds } of inlineParts(value, [], math)) {
		if (offset >= at) break;
		offset += text.length;
		if (kinds.at(-1) === "mark" && /^(?:\*\*?|__?|~~)$/.test(text)) open.at(-1) === text ? open.pop() : open.push(text);
	}
	for (const mark of open.toReversed()) {
		head = head.endsWith(mark) ? head.slice(0, -mark.length).trimEnd() : head + mark;
		tail = tail.startsWith(mark) ? tail.slice(mark.length).trimStart() : mark + tail;
	}
	return [head, tail];
}

// If a line of `---` comes to the beginning of the text, it isn't the beginning of the properties. An empty line before it is enough for that.
const keepFront = (text, front) => !front && FRONT.test(text) ? `\n${text}` : text;

const areApart = (a, b, options) => a === undefined || b === undefined || cut(`\n${a}\n\n${b}`, { ...options, tags: false }).chunks.length === 2;

/**
 * Two lists become one if nothing is between them, and so do two codes that are only indented. This gives the source of a list, a code or a
 * formula with other marks, so that it stays apart from its neighbours. If there is no way, it is `undefined`.
 */
function apartFrom(before, source, after, options) {
	const withMark = mark => {
		const { length } = source.match(/^ *(?:[-+*]|\d+[.)])/)?.[0] ?? "";
		return source.replace(/^( {0,3})(?:[-+*]|(\d{1,9})[.)])(?=[ \t]|$)/gm, (all, x, number) => x.length <= length ? `${x}${number ?? ""}${mark}` : all);
	};
	const { kind } = kindOf(source, options), [fence] = source.match(/(?<=^ {0,3})(?:`{3,}|~{3,}|\$\$)/) ?? [];
	const others = kind === "list" ? (/^\s*\d/.test(source) ? [".", ")"] : ["-", "*", "+"]).map(withMark)
		: fence ? [`${source}\n${fence}`] // it had no end until now, as it was the last block
		: [`\`\`\`\n${source.replace(/^(?: {4}|\t)/gm, "")}\n\`\`\``];
	return [source, ...others].find(x => areApart(before, x, options) && areApart(x, after, options));
}

let count = 0;

const FENCE = /^( {0,3}(?:`{3,}|~{3,}))([^\n]*)/;
const withoutWords = (info, words) => info.replace(new RegExp(`"[^"]*"|\\s+(?:${words})(?!\\S)`, "g"), x => x[0] === "\"" ? x : ""); // a title can have them

export class Editor {
	#listeners = new Set;
	#past = [];
	#future = [];
	#typed_at = 0;

	/**
	 * @param {string} text - The Markdown source.
	 * @param {object} [options]
	 * @param {boolean} [options.math] - Whether `$` begins a formula.
	 * @param {boolean} [options.tags] - Whether it is the text of a comment, that can end with tags.
	 * @param {(text: string) => void} [options.onChange]
	 */
	constructor(text = "", { math = true, tags = false, onChange } = {}) {
		this.options = { math, tags };
		this.onChange = onChange;
		this.active = null; // { id, begin, value, selection }
		this.version = 0;
		this.#take(text);
	}

	/** The text as it should be in the file. A new block that is still empty isn't in it. */
	get text() {
		const { source, active } = this;
		const text = active && !active.value.trim() ? this.#without(active.begin, active.begin + active.value.length) : source;
		return this.has_returns ? keepFront(text, this.front).replace(/\n/g, "\r\n") : keepFront(text, this.front);
	}

	// The source without one block, and with one empty line at its place
	#without(begin, end) {
		const before = this.source.slice(0, begin).match(/\n*$/)[0].length, after = this.source.slice(end).match(/^\n*/)[0].length;
		const from = Math.max(this.front.length, begin - before), to = end + after;
		return this.source.slice(0, from) + (from <= this.front.length ? "" : to >= this.source.length ? "\n" : "\n\n") + this.source.slice(to);
	}

	subscribe = listener => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	#take(text) {
		this.has_returns = /\r\n/.test(text);
		this.source = text.replace(/\r\n?/g, "\n");
		this.chunks = [];
		this.#cut(true);
	}

	// The blocks that are as before keep their ids, so what is drawn for them stays
	#cut(front_now = this.front) {
		const old = this.chunks;
		this.source = keepFront(this.source, front_now);
		const { front, chunks, parsed } = cut(this.source, this.options);
		let i = 0, j = 0;
		while (i < old.length && i < chunks.length && old[i].source === chunks[i].source) chunks[i].id = old[i++].id;
		while (j < old.length - i && j < chunks.length - i && old.at(-1 - j).source === chunks.at(-1 - j).source) { chunks.at(-1 - j).id = old.at(-1 - j).id; j++; }
		for (const x of chunks) x.id ??= ++count;
		Object.assign(this, { front, chunks, parsed });
	}

	#tell(is_changed) {
		this.version++;
		for (const x of this.#listeners) x();
		if (is_changed) this.onChange?.(this.text);
	}

	#state() { return { source: this.source, front: this.front, active: this.active && { ...this.active } }; }

	// Keeps the state before a change. What is typed without a pause is one step.
	#keep(is_typing = false) {
		const now = Date.now();
		const is_same = is_typing && now - this.#typed_at < 700 && this.#past.length;
		this.#typed_at = is_typing ? now : 0;
		if (is_same) return;
		this.#past.push(this.#state());
		if (this.#past.length > 300) this.#past.shift();
		this.#future = [];
	}

	#go(from, to) {
		if (!from.length) return false;
		to.push(this.#state());
		const { source, front, active } = from.pop();
		this.source = source;
		this.#typed_at = 0;
		this.active = null;
		this.#cut(front);
		if (active) this.#adopt({ ...active, begin: active.begin + this.source.length - source.length });
		this.#tell(true);
		return true;
	}

	// The open block is one block, also when its source would be cut into more
	#adopt(active) {
		const { begin, value } = active, end = begin + value.length;
		const index = this.chunks.findIndex(x => x.end >= begin && x.begin >= begin || x.end > begin);
		const inside = this.chunks.filter(x => x.begin < end && x.end > begin || x.begin === begin);
		this.chunks = this.chunks.filter(x => !inside.includes(x) && x.id !== active.id);
		this.chunks.splice(index < 0 ? this.chunks.length : index, 0, { id: active.id, kind: kindOf(value, this.options).kind, begin, end, source: value });
		this.active = active;
	}

	undo() { return this.#go(this.#past, this.#future); }
	redo() { return this.#go(this.#future, this.#past); }
	get can_undo() { return this.#past.length > 0; }
	get can_redo() { return this.#future.length > 0; }

	/**
	 * Takes a text that comes from somewhere else, like the file. It can be undone. If what somebody else changed is given too, as the text
	 * before and after it, it stays when the own changes are undone.
	 */
	replace(text, before, after) {
		if (before !== undefined) for (const x of [this.#past, this.#future]) this.#rebase(x, before.replace(/\r\n?/g, "\n"), after.replace(/\r\n?/g, "\n"));
		if (text === this.text) return;
		if (before === undefined) this.#keep();
		const { chunks, active, source: older } = this;
		this.active = null;
		this.has_returns = /\r\n/.test(text);
		this.source = text.replace(/\r\n?/g, "\n");
		this.chunks = chunks;
		this.#cut(true);
		// the open block stays open, if it is still there
		const same = active && this.chunks.filter(x => x.source === active.value).sort((a, b) => Math.abs(a.begin - active.begin) - Math.abs(b.begin - active.begin))[0];
		if (same) this.active = { ...active, id: same.id, begin: same.begin };
		else if (active?.value.trim()) { // it is another one now, and the caret stays at its place in it
			const place = placeIn(older, this.source), [from, to] = active.selection.map(x => place(active.begin + x)), next = this.chunks.find(x => x.begin <= from && to <= x.end);
			if (next) this.active = { ...active, id: next.id, begin: next.begin, value: next.source, source: next.source, selection: [from - next.begin, to - next.begin] };
		}
		this.#tell(false);
	}

	// The ones before the first that can't be joined are gone
	#rebase(states, before, after) {
		for (let i = states.length - 1; i >= 0; i--) {
			const { source, front, active } = states[i], joined = joinChanges(before, source, after);
			if (joined === undefined || !joined.startsWith(front)) return void states.splice(0, i + 1);
			const begin = active && [active.begin, active.begin + joined.length - source.length].find(x => joined.slice(x, x + active.value.length) === active.value);
			states[i] = { source: joined, front, active: begin === undefined || begin === null ? null : { ...active, begin } };
		}
	}

	#put(begin, end, text) { this.source = this.source.slice(0, begin) + text + this.source.slice(end); }

	chunk(id) { return this.chunks.find(x => x.id === id); }
	indexOf(id) { return this.chunks.findIndex(x => x.id === id); }

	/** Opens a block. The selection is in its source, and a negative number counts from the end. */
	open(id, begin = 0, end = begin) {
		if (this.active?.id === id) return this.select(begin, end);
		if (this.active) {
			const at = this.chunk(id)?.begin;
			const before = this.source.length, is_after = at > this.active.begin;
			this.#close();
			if (!this.chunk(id)) id = this.#at(is_after ? at + this.source.length - before : at)?.id;
		}
		const x = this.chunk(id);
		if (!x) return this.#tell();
		const at = y => Math.max(0, Math.min(x.source.length, y < 0 ? x.source.length + 1 + y : y));
		this.active = { id, begin: x.begin, value: x.source, source: x.source, selection: [at(begin), at(end)] };
		this.#tell();
	}

	#at(offset) { return this.chunks.find(x => offset <= x.end) ?? this.chunks.at(-1); }

	// Opens the block that is at a place of the text
	#openAt(offset, end = offset) {
		const x = this.chunks.find(y => offset >= y.begin && offset <= y.end);
		this.active = x ? { id: x.id, begin: x.begin, value: x.source, source: x.source, selection: [offset - x.begin, Math.min(x.source.length, end - x.begin)] } : this.active;
		return Boolean(x);
	}

	select(begin, end = begin) {
		if (!this.active) return;
		this.active.selection = [begin, end];
		this.#tell();
	}

	/** Remembers where the caret is, without drawing anything. */
	caret(begin, end) {
		if (!this.active) return;
		if (begin !== this.active.selection[0]) this.#typed_at = 0; // what is typed at another place is another step to undo
		this.active.selection = [begin, end];
	}

	/** What is typed into the open block. */
	input(value, begin = value.length, end = begin) {
		const { active } = this;
		if (!active) return;
		value = value.replace(/\r\n?/g, "\n");
		if (value === active.value) return this.caret(begin, end);
		const is_one = Math.abs(value.length - active.value.length) === 1;
		this.#keep(is_one);
		this.#put(active.begin, active.begin + active.value.length, value);
		const more = value.length - active.value.length;
		for (const x of this.chunks) if (x.id !== active.id && x.begin > active.begin) { x.begin += more; x.end += more; }
		Object.assign(active, { value, selection: [begin, end] });
		this.#tell(true);
	}

	// Puts the open block back into the text: what isn't closed gets its end, and what is empty goes away
	#close() {
		const { active } = this;
		if (!active) return;
		this.active = null;
		const { begin } = active;
		let { value } = active, end = begin + value.length;

		const fence = value.match(/^ {0,3}(`{3,}|~{3,})[^\n]*/);
		if (fence && !new RegExp(`\\n {0,3}${fence[1]}[${fence[1][0]}]*[ \\t]*$`).test(value)) {
			value += `${value.includes("\n") && !value.endsWith("\n") || !value.includes("\n") ? "\n" : ""}${fence[1]}`;
			this.#put(begin, end, value);
			end = begin + value.length;
		}
		if (!value.trim()) this.source = this.#without(begin, end);
		else if (value !== active.source) this.#separate(begin, end);
		this.#cut();
	}

	// Another block can't begin without an empty line in some cases, like a paragraph after another one. It is added only if it is needed.
	#separate(begin, end) {
		const isInside = at => cut(this.source, this.options).chunks.some(x => x.begin < at && x.end > at);
		if (isInside(end)) this.#put(end, end, this.source[end] === "\n" ? "\n" : "\n\n");
		if (isInside(begin)) this.#put(begin, begin, this.source[begin - 1] === "\n" ? "\n" : "\n\n");
	}

	/** Puts a text in the place of the selection. If it has several blocks, they become blocks at once. */
	paste(text) {
		if (!this.active) return;
		text = text.replace(/\r\n?/g, "\n");
		const { value, selection: [a, b], begin } = this.active;
		const is_block = /^(?:paragraph|heading)$/.test(kindOf(value, this.options).kind) && /\n[ \t]*\n|^(?:#{1,6} |[-+*] |\d+[.)] |>|```|~~~|\||\$\$\n)/m.test(text);
		if (is_block && value.slice(0, a).trim()) text = text.replace(/^\n*(?=(?:#{1,6} |[-+*] |\d+[.)] |>|```|~~~|\||\$\$\n))/, "\n\n");
		if (is_block) text = text.trimEnd();
		this.input(value.slice(0, a) + text + (is_block && value.slice(b).trim() ? "\n\n" : "") + value.slice(b), a + text.length);
		if (is_block) this.#settle(begin + a + text.length);
	}

	// Cuts the text again and goes on in the block that is at a place of it
	#settle(offset) {
		this.active = null;
		this.#cut();
		this.#openAt(offset);
		this.#tell();
	}

	/** Closes the open block. */
	close() {
		if (!this.active) return;
		const before = this.source;
		this.#close();
		this.#tell(this.source !== before);
	}

	// A new block at a place, with empty lines around it
	#insert(at, source, begin = source.length, end = begin) {
		const before = this.source.slice(this.front.length, at), after = this.source.slice(at);
		const lead = !before.trim() ? "" : "\n".repeat(Math.max(0, 2 - before.match(/\n*$/)[0].length));
		const tail = !after.trim() ? after.startsWith("\n") ? "" : "\n" : "\n".repeat(Math.max(0, 2 - after.match(/^\n*/)[0].length));
		this.#put(at, at, lead + source + tail);
		const start = at + lead.length;
		this.chunks = this.chunks.flatMap(x => { // a list that is divided was one block until now
			if (x.begin >= at || x.end <= at) return x;
			const [head, rest] = [x.source.slice(0, at - x.begin), x.source.slice(at - x.begin)], next = rest.replace(/^\n+/, "");
			return [{ ...x, source: head.trimEnd(), end: x.begin + head.trimEnd().length }, ...next.trim() ? [{ ...x, id: ++count, source: next, begin: x.end - next.length }] : []];
		});
		this.chunks = this.chunks.map(x => x.begin >= at ? { ...x, begin: x.begin + lead.length + source.length + tail.length, end: x.end + lead.length + source.length + tail.length } : x);
		const x = { id: ++count, kind: kindOf(source, this.options).kind, begin: start, end: start + source.length, source };
		const index = this.chunks.findIndex(y => y.begin > start);
		this.chunks.splice(index < 0 ? this.chunks.length : index, 0, x);
		this.active = { id: x.id, begin: start, value: source, selection: [begin, end] };
	}

	/** Adds a block after another one, or at the beginning, and opens it. */
	insertAfter(id, source = "", begin, end) {
		this.#keep();
		const at = id !== undefined ? this.#after(id) : this.front.length;
		this.#insert(at, source, begin, end);
		this.#tell(true);
	}

	#after(id) {
		if (this.active) {
			const { id: active_id, begin, value } = this.active;
			this.#close();
			if (active_id === id) return value.trim() ? this.#at(begin)?.end ?? this.source.length : Math.min(begin, this.source.length);
		}
		return this.chunk(id)?.end ?? this.source.length;
	}

	/** The key Enter. `is_soft` is with Shift: a new line in the same block. */
	enter(is_soft = false) {
		const { active } = this;
		if (!active) return;
		const { value, selection: [a, b] } = active;
		const { kind, block } = kindOf(value, this.options);
		const begin = value.lastIndexOf("\n", a - 1) + 1, line = value.slice(begin, a);
		const type = (text, at = a) => this.input(value.slice(0, at) + text + value.slice(b), at + text.length);

		if (kind === "list") {
			const item = line.match(ITEM);
			const rest = value.slice(b).match(/^[^\n]*/)[0];
			if (is_soft || !item) return type(`\n${" ".repeat(this.#indentAt(value, a))}`);
			const [all, indent, mark, number, dot, space, task] = item;
			if (line.length === all.length && !rest.trim()) { // an empty item is the end of the list
				if (indent) return this.indent(true);
				const [head, tail] = [value.slice(0, Math.max(0, begin - 1)), value.slice(a).replace(/^[^\n]*\n?/, "")];
				return this.#divide(head, "", tail);
			}
			return type(`\n${indent}${number === undefined ? mark : `${Number(number) + 1}${dot}`}${space}${task ? "[ ] " : ""}`);
		}
		if (kind === "quote" || kind === "note") {
			const mark = line.match(/^ {0,3}>[ \t]?/)?.[0] ?? "";
			if (mark && !line.slice(mark.length).trim() && !value.slice(b).match(/^[^\n]*/)[0].trim() && begin) return this.#divide(value.slice(0, begin - 1), "", value.slice(a).replace(/^\n/, ""));
			return type(`\n${mark || "> "}`);
		}
		const opens = /^ {0,3}(`{3,}|~{3,})[^\n]*$/.exec(value);
		if (opens && a === value.length) return this.input(`${value}\n\n${opens[1]}`, value.length + 1);
		if (/^\s*\$\$\s*$/.test(value)) return this.input("$$\n\n$$", 3);
		if (kind === "code" || kind === "math" || kind === "html" || kind === "table" || kind === "definition" || kind === "tags") {
			const last = value.match(/\n[^\n]*$/)?.index ?? value.length;
			if (a === value.length && a > last && (kind === "code" || kind === "math")) return this.#divide(value, "", ""); // after the closing line
			return type(`\n${line.match(/^\s*/)[0]}${/[({[]$/.test(line) ? "\t".repeat(/^\t/m.test(value)) || "  " : ""}`);
		}
		if (is_soft) return kind === "heading" ? this.#divide(value.slice(0, a), value.slice(b), "") : type("\\\n");
		if (kind === "heading" && block.level && a === 0) { this.#keep(); this.#close(); this.#insert(active.begin, "", 0); return this.#tell(true); }
		this.#divide(...divideMarks(value.slice(0, a).replace(/[ \t]+$/, ""), value.slice(b).replace(/^[ \t]+/, ""), value, a, this.options), "");
	}

	// Makes two blocks from the open one, and opens the second. What is in `tail` comes after it.
	#divide(head, next, tail) {
		this.#keep();
		const { active } = this;
		this.#put(active.begin, active.begin + active.value.length, head + (tail ? `${head ? "\n\n" : ""}${tail}` : ""));
		this.active = null;
		this.#cut();
		this.#insert(active.begin + head.length, next, 0);
		if (next) { // it can have more than one block
			const { begin } = this.active;
			this.active = null;
			this.#cut();
			this.#openAt(begin);
		}
		this.#tell(true);
	}

	#indentAt(value, at) {
		const lines = value.slice(0, at).split("\n");
		const item = lines.findLast(x => ITEM.test(x));
		return item ? item.match(ITEM)[0].replace(/\[[ xX]\][ \t]+$/, "").length : 0;
	}

	/** The keys Tab and Shift+Tab in a list. Returns false if they have nothing to do there. */
	indent(is_back = false) {
		const { active } = this;
		if (!active || !/^(?:list|code)$/.test(kindOf(active.value, this.options).kind)) return false;
		const { value, selection: [a, b] } = active;
		const lines = value.split("\n");
		let offset = 0, [begin, end] = [a, b], is_done = false;
		const is_code = kindOf(value, this.options).kind === "code";
		const changed = lines.map((line, i) => {
			const from = offset, to = offset + line.length;
			offset = to + 1;
			if (to < a || from > b) return line;
			if (is_code && a === b) return line;
			const above = lines.slice(0, i).findLast(x => ITEM.test(x));
			const width = is_code ? /^\t/m.test(value) ? 1 : 2 : above?.match(/^\s*(?:[-+*]|\d+[.)])[ \t]+/)?.[0].trimStart().length ?? 0;
			const own = line.match(/^\s*/)[0].length;
			const drop = Math.min(own, is_code ? width : own - Math.max(0, ...lines.slice(0, i).map(x => ITEM.test(x) ? x.match(/^\s*/)[0].length : 0).filter(x => x < own)));
			if (is_back ? !drop : !width || !is_code && own > above.match(/^\s*/)[0].length) return line;
			const next = is_back ? line.slice(drop) : (is_code && /^\t/m.test(value) ? "\t" : " ".repeat(width)) + line;
			const more = next.length - line.length;
			if (from <= a) begin = Math.max(from, begin + more);
			end += more;
			is_done = true;
			return next;
		}).join("\n");
		if (is_code && a === b && !is_back) { this.input(value.slice(0, a) + "\t".repeat(/^\t/m.test(value)) + (/^\t/m.test(value) ? "" : "  ") + value.slice(b), a + (/^\t/m.test(value) ? 1 : 2)); return true; }
		if (is_done) this.input(changed, begin, Math.max(begin, end));
		return true;
	}

	/** The key Backspace at the beginning of a block, or after the mark of a heading. Returns false if it should do what it always does. */
	backspace() {
		const { active } = this;
		if (!active || active.selection[0] !== active.selection[1]) return false;
		const { value, id, selection: [a] } = active;
		const mark = value.match(/^(?:#{1,6}[ \t]+|>[ \t]|[-+*][ \t]+(?:\[[ xX]\][ \t]+)?|\d+[.)][ \t]+)/)?.[0];
		if (mark && a === mark.length) { this.input(value.slice(a), 0); return true; }
		if (a > 0) return false;

		const previous = this.chunks[this.indexOf(id) - 1];
		if (!previous) { if (!value) this.remove(id); return true; }
		if (!value.trim() || !["paragraph", "heading", "list", "quote", "note"].includes(previous.kind) || !/^(?:paragraph|heading)$/.test(kindOf(value, this.options).kind)) {
			this.#keep();
			this.#close();
			const x = this.chunk(previous.id);
			if (x) this.#openAt(x.end);
			this.#tell(true);
			return true;
		}
		this.#join(previous, { ...this.chunk(id), begin: active.begin, end: active.begin + value.length, source: value.replace(/^#{1,6}[ \t]+/, "") });
		return true;
	}

	/** The key Delete at the end of a block. */
	deleteForward() {
		const { active } = this;
		if (!active || active.selection[0] !== active.value.length) return false;
		const next = this.chunks[this.indexOf(active.id) + 1];
		if (!next) return true;
		if (!active.value.trim()) { this.#keep(); this.#close(); const x = this.chunk(next.id); if (x) this.#openAt(x.begin); this.#tell(true); return true; }
		if (!/^(?:paragraph|heading)$/.test(next.kind) || !["paragraph", "heading", "list", "quote", "note"].includes(kindOf(active.value, this.options).kind)) return true;
		this.#join({ begin: active.begin, end: active.begin + active.value.length, source: active.value }, { ...next, source: next.source.replace(/^#{1,6}[ \t]+/, "") });
		return true;
	}

	#join(first, second) {
		this.#keep();
		this.active = null;
		this.#put(first.begin, second.end, first.source + second.source);
		this.#cut();
		this.#openAt(first.begin + first.source.length);
		this.#tell(true);
	}

	/** Removes blocks. */
	remove(...ids) {
		this.#keep();
		if (this.active && !ids.includes(this.active.id)) this.#close();
		const list = this.chunks.filter(x => ids.includes(x.id));
		for (const x of list.reverse()) {
			const [begin, end] = this.active?.id === x.id ? [this.active.begin, this.active.begin + this.active.value.length] : [x.begin, x.end];
			this.source = this.#without(begin, end);
			const index = this.chunks.indexOf(x), [before, after] = [this.chunks[index - 1], this.chunks[index + 1]];
			this.chunks.splice(index, 1);
			if (!before || !after || areApart(before.source, after.source, this.options)) continue;
			const { source } = after, at = this.source.indexOf(source, begin - 2); // two lists that were apart stay apart
			this.#part(after);
			this.#put(at, at + source.length, `${after.source === source ? "<!-- -->\n\n" : ""}${after.source}`);
		}
		this.active = null;
		this.#cut();
		this.#tell(true);
	}

	/** Moves a block before another one, or to the end. */
	move(id, before) {
		const selection = this.active?.id === id ? this.active.selection : undefined;
		if (id === before) return;
		this.#keep();
		if (this.active) {
			const at = this.active.begin;
			this.#close();
			if (!this.chunk(id)) id = this.#at(at)?.id;
		}
		const index = this.indexOf(id), x = this.chunks[index];
		if (!x) return;
		const order = this.chunks.filter(y => y !== x);
		const target = before === undefined ? order.length : order.findIndex(y => y.id === before);
		if (target < 0 || target === index) { if (selection) this.open(id, ...selection); return; }
		order.splice(target, 0, x);

		const end = this.source.slice(this.chunks.at(-1).end) || "\n";
		const between = order.map((y, i) => i === order.length - 1 ? "" : this.chunks[this.chunks.indexOf(y) + 1] === order[i + 1] ? this.source.slice(y.end, order[i + 1].begin) : undefined);
		const beside = [x, order[target + 1], order[target - 1], this.chunks[index + 1], this.chunks[index - 1]]; // where it is now, and where it was
		this.source = this.source.slice(0, this.chunks[0].begin);
		this.chunks = order;
		for (const y of beside) this.#part(y);
		this.source += order.map((y, i) => y.source + (between[i] ?? (areApart(y.source, order[i + 1].source, this.options) ? "\n\n" : "\n\n<!-- -->\n\n"))).join("") + end;
		this.#cut();
		if (selection) this.open(id, ...selection);
		else this.#tell();
		this.onChange?.(this.text);
	}

	// Gives a block other marks, if it would be one with what is beside it now
	#part(x) {
		const index = this.chunks.indexOf(x), [before, after] = [this.chunks[index - 1], this.chunks[index + 1]].map(y => y?.source);
		if (/^(?:list|code|math)$/.test(x?.kind)) x.source = apartFrom(before, x.source, after, this.options) ?? x.source;
	}

	/** Moves a block one place up or down. */
	shift(id, step) {
		const index = this.indexOf(id);
		if (index + step < 0 || index + step >= this.chunks.length) return;
		this.move(id, step < 0 ? this.chunks[index - 1].id : this.chunks[index + 2]?.id);
	}

	duplicate(id) {
		const source = this.active?.id === id ? this.active.value : this.chunk(id)?.source;
		if (source) this.insertAfter(id, apartFrom(source, source, this.chunks[this.indexOf(id) + 1]?.source, this.options) ?? source);
	}

	/** Changes the source of a block that isn't open, like a check mark in a list. */
	change(id, source) {
		const x = this.chunk(id);
		if (!x || this.active?.id === id || x.source === source) return;
		this.#keep();
		if (this.active) this.#close();
		const now = this.chunk(id);
		if (!now) return;
		this.#put(now.begin, now.end, source);
		const index = this.chunks.indexOf(now), { id: own } = now;
		this.#cut();
		if (this.chunks[index]?.source === source) this.chunks[index].id = own;
		this.#tell(true);
	}

	/** Checks a task of a list, or takes the mark away. */
	toggleTask(id, index) {
		let i = 0;
		const x = this.chunk(id);
		if (x) this.change(id, x.source.replace(/^([ \t>]*(?:[-+*]|\d+[.)])[ \t]+\[)([ xX])(?=\])/gm, (all, before, mark) => i++ === index ? before + (mark === " " ? "x" : " ") : all));
	}

	/** Puts marks around the selection, like `**`, or takes them away. */
	wrap(before, after = before, empty = "") {
		if (!this.active) return;
		const { value, selection } = this.active;
		let [a, b] = selection;
		while (a < b && /\s/.test(value[a])) a++;
		while (b > a && /\s/.test(value[b - 1])) b--;
		const isMark = (from, to) => value.slice(from, to);
		// `*` inside `**` isn't the same mark
		const is_other = before === "*" && value.slice(0, a).match(/\*+$/)?.[0].length === 2;
		if (!is_other && isMark(a - before.length, a) === before && isMark(b, b + after.length) === after) return this.input(value.slice(0, a - before.length) + value.slice(a, b) + value.slice(b + after.length), a - before.length, b - before.length);
		if (b - a > before.length + after.length && value.slice(a, b).startsWith(before) && value.slice(a, b).endsWith(after) && !(before === "*" && value[a + 1] === "*")) return this.input(value.slice(0, a) + value.slice(a + before.length, b - after.length) + value.slice(b), a, b - before.length - after.length);
		const text = value.slice(a, b) || empty;
		this.input(value.slice(0, a) + before + text + after + value.slice(b), a + before.length, a + before.length + text.length);
	}

	/** Makes another kind of block from the open one: "paragraph", "heading 2", "list", "numbers", "tasks", "quote", "code"… */
	turnInto(kind) {
		if (!this.active) return;
		const { is_live } = this;
		if (is_live !== undefined && ["code", "live"].includes(kind)) { if (is_live === (kind === "code")) this.setLive(!is_live); return; }
		const { value, selection: [a] } = this.active;
		const plain = value.replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n([^]*?)\n?(?:\1[ \t]*)?$/, "$2").split("\n").map(x => x.replace(/^\s*(?:#{1,6}[ \t]+|>[ \t]?(?:\[!\w+\][ \t]*)?|(?:[-+*]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)/, "")).filter((x, i, list) => x || i && i < list.length - 1);
		const [name, level] = kind.split(" ");
		const next = name === "heading" ? `${"#".repeat(level)} ${plain.join(" ")}`
			: name === "list" ? plain.map(x => `- ${x}`).join("\n")
			: name === "numbers" ? plain.map((x, i) => `${i + 1}. ${x}`).join("\n")
			: name === "tasks" ? plain.map(x => `- [ ] ${x}`).join("\n")
			: name === "quote" ? plain.map(x => `> ${x}`).join("\n")
			: name === "note" ? `> [!${(level ?? "note").toUpperCase()}]\n${(plain.length ? plain : [""]).map(x => `> ${x}`).join("\n")}`
			: name === "live" ? `\`\`\`${this.liveLanguage} live\n${plain.join("\n")}\n\`\`\``
			: name === "code" ? `\`\`\`${level ?? ""}\n${plain.join("\n")}\n\`\`\`` : plain.join("\n");
		const from_end = name === "code" || name === "live" ? 4 : 0;
		this.input(next || (name === "list" ? "- " : name === "numbers" ? "1. " : name === "tasks" ? "- [ ] " : name === "quote" ? "> " : ""), Math.max(0, (next || "1. ").length - (from_end || Math.max(0, value.length - a))));
	}

	/** Whether the open code runs in the page. It is undefined if it isn't a code, or is in a language that can't. */
	get is_live() {
		const [, , info] = this.active?.value.match(FENCE) ?? [];
		if (info === undefined || !/^(?:[jt]sx?|javascript|typescript)?(?:\s|$)/.test(info)) return;
		return /\slive\b/.test(info);
	}

	/** Makes the open code a live example, or a usual code again. */
	setLive(is_live) { this.#setInfo(info => is_live ? `${info.trim() || this.liveLanguage} live` : withoutWords(info, "live|fixed|hide|console")); }
	/** Whether the open live example has a word like `hide` or `console`. */
	hasLiveOption(name) { return this.active.value.match(FENCE)[2].replace(/"[^"]*"/g, "").split(/\s+/).includes(name); }
	setLiveOption(name, is_on) { this.#setInfo(info => is_on ? `${info.trimEnd()} ${name}` : withoutWords(info, name)); }
	#setInfo(change) {
		const { value, selection } = this.active;
		const next = value.replace(FENCE, (_, fence, info) => fence + change(info));
		const first = value.search(/\n|$/), moved = next.length - value.length;
		this.input(next, ...selection.map(x => x > first ? x + moved : Math.min(x, next.search(/\n|$/))));
	}

	// The one of the other examples in the text
	get liveLanguage() { return this.source.match(/^ {0,3}(?:`{3,}|~{3,})[jt]sx\b/gm)?.at(-1).slice(-3) ?? "jsx"; }

	/** The lines between `---` at the beginning, as an object. */
	get properties() {
		const result = {};
		for (const x of this.front.split("\n").slice(1, -1)) {
			const [, name, value] = x.match(/^([\w-]+)\s*:\s*(.*?)\s*$/) ?? [];
			if (name) result[name] = /^(true|false)$/.test(value) ? value === "true" : value.replace(/^(["'])(.*)\1$/, "$2");
		}
		return result;
	}

	/** Changes one of them. An empty value removes it. The other lines stay as they are. */
	setProperty(name, value) {
		const is_empty = value === undefined || value === "" || value === false;
		const line = `${name}: ${/^[\s"'#&*!|>%@`[{]|:\s|\s#|^(?:true|false|null)$/.test(value) && typeof value === "string" ? JSON.stringify(value) : value}`;
		const lines = this.front ? this.front.replace(/\n---[ \t]*\n?$/, "").split("\n").slice(1) : [];
		const index = lines.findIndex(x => new RegExp(`^${name}\\s*:`).test(x));
		if (index < 0 && is_empty) return;
		this.#keep();
		if (this.active) this.#close();
		if (index < 0) lines.push(line);
		else if (is_empty) lines.splice(index, 1);
		else lines[index] = line;
		const rest = this.source.slice(this.front.length);
		this.source = (lines.some(x => x.trim()) ? `---\n${lines.join("\n")}\n---\n${this.front ? "" : "\n"}` : "") + (lines.some(x => x.trim()) ? rest : rest.replace(/^\n+/, ""));
		this.#cut(true);
		this.#tell(true);
	}
}
