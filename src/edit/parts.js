/*
	The parts of a formula, so that they can be filled in without knowing LaTeX: what is above and below in a fraction, from where to where a sum
	goes, and the cells of a matrix.
*/

// For each command: its name, and the names of what is in its brackets. The first one of `\sqrt[n]{x}` is `optional`.
const COMMANDS = {
	"frac dfrac tfrac cfrac": ["Fraction", "Top", "Bottom"], "binom dbinom tbinom": ["Binomial", "Out of", "Choose"], sqrt: ["Root", "Inside"],
	"overset stackrel": ["Above", "Above", "Below"], underset: ["Below", "Below", "Above"], "xrightarrow xleftarrow": ["Arrow", "Text above"],
	"overline underline boxed cancel bcancel xcancel phantom": ["Marked part", "Inside"], "overbrace underbrace": ["Brace", "Inside"],
	"vec hat bar tilde dot ddot widehat widetilde overrightarrow": ["Letter with a sign", "Letter"], pmod: ["Modulo", "Number"],
	"text textbf textit textrm": ["Text", "Words"], "mathbb mathcal mathfrak mathbf mathrm mathsf mathit mathscr boldsymbol": ["Letter", "Letter"],
	operatorname: ["Function", "Name"], tag: ["Number of the equation", "Number"], ce: ["Chemistry", "Formula"], pu: ["Quantity", "Number and unit"],
};
const OF_COMMAND = new Map(Object.entries(COMMANDS).flatMap(([names, value]) => names.split(" ").map(x => [x, value])));
const PLAIN = /^(?:text\w*|math\w+|boldsymbol|operatorname|tag|ce|pu)$/; // what is inside isn't drawn as a formula of its own

// What has something below and above it, and how these are called
const LIMITS = {
	"sum prod coprod bigcup bigcap bigoplus bigotimes bigvee bigwedge": ["", "From", "To"], "int iint iiint oint": ["Integral", "From", "To"],
	"lim limsup liminf": ["Limit", "When", "Above"], "max min sup inf argmax argmin det gcd Pr": ["", "Over", "Above"], "log ln": ["Logarithm", "Base", "Power"],
	"overbrace underbrace": ["Brace", "Text", "Text"], Big: ["Border", "From", "To"],
};
const OF_LIMITS = new Map(Object.entries(LIMITS).flatMap(([names, value]) => names.split(" ").map(x => [x, value])));
const NAMES = { sum: "Sum", prod: "Product", coprod: "Coproduct", bigcup: "Union", bigcap: "Intersection", max: "Maximum", min: "Minimum", sup: "Supremum", inf: "Infimum" };

const TABLES = /^(?:[pbBvV]?matrix|smallmatrix|cases|rcases|aligned|align\*?|split|gathered|gather\*?|array|alignedat)$/;
/** The brackets that a matrix can have, with the name of the environment. */
export const BRACKETS = { pmatrix: "( )", bmatrix: "[ ]", vmatrix: "| |", Vmatrix: "‖ ‖", Bmatrix: "{ }", matrix: "None" };
const nameOfTable = name => /matrix$/.test(name) ? "Matrix" : /cases$/.test(name) ? "Cases" : /^(?:align|split|gather)/.test(name) ? "Lines" : "Table";
const COLUMNS = { Cases: ["Value", "If"], Lines: ["Left", "Right"] };

const blank = /\s/;
// The place of a text without the spaces around it. If it is empty, it is after the first space.
function trimmed(text, begin, end) {
	if (!text.slice(begin, end).trim()) return { begin: Math.min(end, begin + 1), end: Math.min(end, begin + 1) };
	while (blank.test(text[begin])) begin++;
	while (blank.test(text[end - 1]) && text[end - 2] !== "\\") end--;
	return { begin, end };
}

/**
 * What a formula is made of. Each one is `{ name, command, begin, end, parts, rows }`, and each of the `parts` is `{ label, begin, end }`. If a part is
 * without brackets, like in `x^2`, it has `is_bare`, and if it isn't there yet, `sign` is what has to be written before it. The `rows` of a
 * table have the same parts again.
 *
 * @param {string} text - The formula.
 */
export function partsOf(text) {
	const found = [];
	let i = 0;
	const skip = () => { while (blank.test(text[i] ?? "")) i++; };

	// The end of a command, or of a sign
	const wordEnd = at => Math.min(text.length, text[at] === "\\" ? at + (text.slice(at + 1).match(/^[a-zA-Z]+/)?.[0].length || 1) + 1 : at + 1);

	// What is in brackets after a command, or the next sign
	function group(label) {
		skip();
		if (text[i] === "{") {
			const begin = ++i;
			read("}");
			const end = i;
			if (text[i] === "}") i++;
			return { label, begin, end };
		}
		if (i >= text.length || /[}&\]^_]/.test(text[i]) || text.startsWith("\\\\", i) || text.startsWith("\\end", i) || text.startsWith("\\right", i)) return;
		const begin = i;
		if (text[i] === "\\" && OF_COMMAND.has(text.slice(i + 1, wordEnd(i)))) one(); else i = wordEnd(i);
		return { label, begin, end: i, is_bare: true };
	}

	function scripts(item, names) {
		const own = {};
		for (;;) {
			const back = i;
			skip();
			const sign = text[i];
			if (sign !== "^" && sign !== "_" || own[sign]) { i = back; break; }
			i++;
			own[sign] = group(sign === "_" ? names[1] : names[2]) ?? { label: sign === "_" ? names[1] : names[2], begin: i, end: i, is_bare: true };
		}
		return own;
	}

	function table(begin, name) {
		if (/^(?:array|alignedat)$/.test(name)) { skip(); if (text[i] === "{") i = text.indexOf("}", i) + 1 || text.length; }
		const kind = nameOfTable(name), item = { name: kind, command: name, begin, parts: [], rows: [[]], inside: i };
		let cell = i;
		const add = () => {
			const row = item.rows.at(-1), line = text.slice(cell, i).match(/^\s*(?:\\hline\s*)+/)?.[0].length ?? 0;
			row.push({ label: COLUMNS[kind]?.[row.length] ?? `Row ${item.rows.length}, column ${row.length + 1}`, ...trimmed(text, cell + line, i) });
		};
		found.push(item);
		for (;;) {
			read("&");
			add();
			item.inside_end = i;
			if (text[i] === "&") { cell = ++i; continue; }
			if (text.startsWith("\\\\", i)) { i += 2; const space = text.slice(i).match(/^\s*\[[\d.\w ]*\]/)?.[0].length ?? 0; cell = i += space; item.rows.push([]); continue; }
			break;
		}
		if (text.startsWith("\\end", i)) i = text.indexOf("}", i) + 1 || text.length;
		item.end = i;
		// \\ after the last row, or only a line there, isn't another row
		const last = item.rows.at(-1);
		if (item.rows.length > 1 && last.length === 1 && last[0].begin === last[0].end && (item.rows[0].length > 1 || kind !== "Matrix")) { item.rows.pop(); item.has_tail = true; }
		const width = Math.max(...item.rows.map(x => x.length));
		item.width = width;
		item.parts = item.rows.flat();
	}

	// One sign or command, with what belongs to it
	function one() {
		const begin = i, item = { begin };
		let command, names = ["Power and index", "Index", "Power"];
		if (text[i] === "{") { i++; read("}"); if (text[i] === "}") i++; }
		else {
			i = wordEnd(i);
			command = text[begin] === "\\" ? text.slice(begin + 1, i) : undefined;
			if (command === "begin" && text[i] === "{") {
				const close = text.indexOf("}", i), name = text.slice(i + 1, close);
				i = close < 0 ? text.length : close + 1;
				if (TABLES.test(name)) table(begin, name);
				else read("&\\"), text.startsWith("\\end", i) && (i = text.indexOf("}", i) + 1 || text.length);
			}
			else if (command === "left") {
				skip();
				i = wordEnd(i);
				const inside = i;
				read("\\right");
				const place = trimmed(text, inside, i);
				if (text.startsWith("\\right", i)) { i += 6; skip(); i = wordEnd(i); }
				found.push({ name: "Brackets", command, begin, end: i, parts: [{ label: "Inside", ...place }] });
			}
			else if (/^(?:big|Big|bigg|Bigg)[lrm]?$/.test(command ?? "")) { skip(); i = wordEnd(i); if (/^Big/.test(command)) names = LIMITS.Big; }
			else if (OF_COMMAND.has(command)) {
				const [name, ...labels] = OF_COMMAND.get(command);
				Object.assign(item, { name, command, parts: [] });
				if (command === "sqrt") {
					skip();
					if (text[i] === "[") { const from = i + 1, to = text.indexOf("]", i); i = to < 0 ? text.length : to + 1; item.parts.push({ label: "Which root", begin: from, end: to < 0 ? i : to }); }
				}
				for (const x of labels) { const part = group(x); if (!part) break; item.parts.push(part); }
				item.is_plain = PLAIN.test(command);
				item.end = i;
				if (item.parts.length) found.push(item);
			}
		}
		const limits = OF_LIMITS.get(command), end = i, own = scripts(item, limits ?? names);
		if (!own["^"] && !own._ && !limits) return;
		if (limits && !own["^"] && !own._ && !/^(?:sum|prod|int|i+nt|oint|lim|bigcup|bigcap)$/.test(command)) return;
		const [title] = limits ?? names, is_range = limits && limits[1] === "From";
		const parts = [own._ ?? (limits && (is_range || !own["^"]) ? { label: limits[1], begin: end, end, sign: "_" } : undefined), own["^"] ?? (is_range ? { label: limits[2], begin: own._ ? i : end, end: own._ ? i : end, sign: "^" } : undefined)].filter(Boolean);
		found.push({ name: title || NAMES[command] || "Limits", command, begin, end: i, base_end: end, parts });
	}

	function read(until) {
		while (i < text.length) {
			if (text[i] === "}" && until !== "") { if (until === "}") return; i++; continue; }
			if (until !== "}" && until !== "" && (text.startsWith("\\end", i) && !/[a-zA-Z]/.test(text[i + 4] ?? ""))) return;
			if (until === "&" && (text[i] === "&" || text.startsWith("\\\\", i))) return;
			if (until === "\\right" && text.startsWith("\\right", i) && !/[a-zA-Z]/.test(text[i + 6] ?? "")) return;
			if (blank.test(text[i]) || /[&\]]/.test(text[i])) { i++; continue; }
			if (/[\^_]/.test(text[i])) { const from = i; one.call(null); if (i === from) i++; continue; }
			one();
		}
	}
	read("");
	return found.sort((a, b) => a.begin - b.begin || b.end - a.end);
}

/** The ones around a place, from the outer one to the inner one. */
export const around = (items, at) => items.filter(x => x.parts.some(y => at >= y.begin && at <= y.end) || at > x.begin && at < x.end);

/** Writes something else into a part. Returns the formula and where the part is in it. */
export function writePart(text, part, value) {
	const needs = part.sign !== undefined || part.is_bare && value.length !== 1;
	const before = `${part.sign ?? ""}${needs ? "{" : ""}`, after = needs ? "}" : "";
	if (part.sign && !value) return [text, part.begin];
	return [text.slice(0, part.begin) + before + value + after + text.slice(part.end), part.begin + before.length];
}

/**
 * Changes the size of a table: `row` and `column` tell where, and `step` is 1 for a new one after it and -1 for removing it. `near` is the column, or the row, of the caret. The cells stay as they are written.
 *
 * With 0 as the `step`, it only gets the cells that are missing.
 *
 * @returns {[string, number]} The formula, and the place of the cell that is there now.
 */
export function resize(text, table, { row, column, step, near = 0 }) {
	const rows = table.rows.map(cells => Array.from({ length: table.width }, (_, i) => cells[i] ? text.slice(cells[i].begin, cells[i].end) : ""));
	const lines = table.rows.map(cells => text.slice(0, cells[0].begin).match(/(?:\\hline\s*)+$/)?.[0].trim() ?? "");
	if (!step); // only the missing cells are added
	else if (row !== undefined) step > 0 ? (rows.splice(row + 1, 0, rows[0].map((_, i) => table.name === "Lines" && i === 1 ? "= " : "")), lines.splice(row + 1, 0, "")) : (rows.splice(row, 1), lines.splice(row, 1));
	else for (const x of rows) step > 0 ? x.splice(column + 1, 0, "") : x.splice(column, 1);
	const has_lines = /\n/.test(text.slice(table.inside, table.inside_end));
	const written = rows.map((x, i) => `${lines[i] ? `${lines[i]} ` : ""}${x.join(" & ")}`).join(has_lines ? " \\\\\n" : " \\\\ ") + (table.has_tail ? " \\\\" : "");
	let head = text.slice(0, table.inside);
	if (table.command === "array" && column !== undefined) head = head.replace(/\{([^{}]*)\}\s*$/, (all, x) => { // a letter for each column
		let count = -1;
		const next = step > 0 ? x.replace(/[lcr]/g, y => ++count === column ? y + y : y) : x.replace(/[lcr]/g, y => ++count === column ? "" : y);
		return `{${next}}`;
	});
	const gap = has_lines ? "\n" : " ", next = `${head}${gap}${written}${gap}${text.slice(table.inside_end)}`;
	const now = partsOf(next).find(x => x.begin === table.begin && x.rows);
	const cell = now?.rows[Math.min(now.rows.length - 1, row === undefined ? near : step > 0 ? row + 1 : row)]?.[Math.min(now.width - 1, column === undefined ? near : step > 0 ? column + 1 : column)];
	return [next, cell?.begin ?? next.length];
}

/** Gives a matrix other brackets. */
export const changeBrackets = (text, table, name) => [text.slice(0, table.begin) + text.slice(table.begin, table.end).replace(`\\begin{${table.command}}`, `\\begin{${name}}`).replace(/\\end\{[^}]*\}$/, `\\end{${name}}`) + text.slice(table.end), table.begin + `\\begin{${name}}`.length];

/** The formula with marks around its parts, so that what is clicked in the result can be found: `data-part` is the place of the part. An empty one is a box. */
export function withMarks(text) {
	const marks = [];
	for (const { parts, is_plain, begin, end } of partsOf(text)) {
		if (is_plain) { if (!/^\\tag/.test(text.slice(begin))) marks.push({ begin, end, at: parts[0].begin, is_outside: true, is_empty: parts[0].begin === parts[0].end }); continue; }
		for (const x of parts) if (!x.sign) marks.push({ ...x, at: x.begin, is_empty: x.begin === x.end });
	}
	const edits = marks.flatMap(({ begin, end, at, is_empty, is_bare, is_outside }) => {
		const open = `\\htmlData{part=${at}${is_empty ? ",empty=1" : ""}}{${is_empty ? "\\square" : ""}`;
		if (is_outside) return is_empty ? [{ at: begin, end, text: `${open}}` }] : [{ at: begin, text: open, is_open: true, size: end - begin }, { at: end, text: "}", size: end - begin }];
		if (is_empty) return [{ at: begin, end: begin, text: `${is_bare ? "{" : ""}${open}}${is_bare ? "}" : ""}` }];
		return [{ at: begin, text: `${is_bare ? "{" : ""}${open}`, is_open: true, size: end - begin }, { at: end, text: is_bare ? "}}" : "}", size: end - begin }];
	});
	// At the same place, what closes is before what opens, and the outer one opens first and closes last
	const rank = x => x.end !== undefined ? 1 : x.is_open ? 2 : 0;
	edits.sort((a, b) => a.at - b.at || rank(a) - rank(b) || (a.is_open ? b.size - a.size : a.size - b.size));
	let result = "", from = 0;
	for (const x of edits) {
		if (x.at < from) continue;
		result += text.slice(from, x.at) + x.text;
		from = x.end ?? x.at;
	}
	return result + text.slice(from);
}
