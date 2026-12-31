/*
	The search. It works in the page, without a server: on the names, the headings and the texts. It is also copied into the site, see site.js.
*/

/** Makes the list that is searched. The keys are short, as it is sent with the site. */
export function searchItems(doc, { headingsOf, textOfBlocks }) {
	const items = [];
	const plain = text => text && textOfBlocks(doc.parse(text)).replace(/\s+/g, " ");
	for (const page of doc.pages) {
		items.push({ n: page.label, k: "page", h: page.href, s: plain(page.summary) });
		const is_old = /\b(?:changes|changelog|history|releases)\b/.test(page.href) || undefined; // they have all the words, and are rarely looked for
		const sections = [];
		for (const x of page.document.blocks) {
			if (x.t === "heading") sections.push({ block: x, blocks: [] });
			else (sections.at(-1) ?? sections[sections.push({ blocks: [] }) - 1]).blocks.push(x);
		}
		headingsOf(page.document);
		for (const { block, blocks } of sections) {
			const text = textOfBlocks(page.document, blocks).replace(/\s+/g, " ");
			if (block && (block.level > 1 || text)) items.push({ n: headingText(block).trim() || page.label, k: "section", h: `${page.href}#${block.id}`, p: page.label, t: text.slice(0, 1200), o: is_old });
			else if (text) items[items.length - 1].t = text.slice(0, 1200);
		}
	}
	for (const module of doc.modules) {
		if (module.entries.length > 0 && doc.modules.length > 1) items.push({ n: module.name, k: "module", h: module.href, s: module.document.blocks.length ? textOfBlocks(module.document).slice(0, 160) : "" });
		for (const x of module.entries) {
			const summary = plain(x.summary);
			items.push({ n: x.name, k: x.kind, h: x.href, p: module.name, s: summary, t: textOfBlocks(x.document).replace(/\s+/g, " ").slice(summary?.length ?? 0, 600) });
			for (const y of x.members ?? []) if (y.kind && x.kind !== "type") items.push({ n: `${x.name}.${y.name}`, k: y.kind, h: `${module.href}#${x.id}.${y.name}`, p: module.name, s: plain(y.summary) });
		}
	}
	return items.map(x => Object.fromEntries(Object.entries(x).filter(([key, y]) => y || key === "n")));

	function headingText(block) { return block.text.replace(/[`*]|\[([^\]]*)\]\([^)]*\)/g, "$1"); }
}

const partsOf = name => name.match(/[A-Z]+(?![a-z])|[A-Z]?[a-z]+|\d+|[^\sA-Za-z\d._-]+/g) ?? [name];

// The number of the mistakes between two words, or a larger number than `most`
function distance(a, b, most) {
	if (Math.abs(a.length - b.length) > most) return most + 1;
	let before = [], row = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i++) {
		const next = [i];
		for (let j = 1; j <= b.length; j++) {
			next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
		}
		if (Math.min(...next) > most) return most + 1;
		[before, row] = [row, next];
	}
	return row[b.length];
}

// How well a word is found in a name, from 0 to 100
function scoreOf(word, name, parts) {
	const text = name.toLowerCase();
	const own = text.slice(text.lastIndexOf(".") + 1);
	if (text === word || own === word) return 100;
	if (own.startsWith(word) || text.startsWith(word)) return 88 - Math.min(12, own.length - word.length);
	if (parts.some(x => x === word)) return 74;
	if (parts.some(x => x.startsWith(word))) return 68;
	const at = text.indexOf(word);
	if (at > 0) return 56 - Math.min(10, at);
	if (word.length > 1 && word.length <= parts.length + 2) { // the first letters: uef is useEffect
		const letters = parts.map(x => x[0]).join("");
		if (letters.startsWith(word)) return 52;
		let i = 0;
		for (const x of parts) { let j = 0; while (i < word.length && x[j] === word[i]) { i++; j++; } if (!j) break; }
		if (i === word.length) return 50;
	}
	const most = word.length < 4 ? 0 : word.length < 8 ? 1 : 2;
	if (most) {
		if (distance(word, own, most) <= most) return 46;
		if (own.length > word.length && distance(word, own.slice(0, word.length), most) <= most) return 42;
		if (parts.some(x => x.length > 2 && distance(word, x, 1) <= 1)) return 36;
		if (parts.some(x => x.length > 3 && word.startsWith(x))) return 28;
	}
	return 0;
}

const WEIGHTS = { component: 6, hook: 6, function: 5, class: 6, type: 4, constant: 3, module: 5, page: 6, section: 2, method: 1, property: 0 };

/**
 * Finds the items for what is typed, the best ones first.
 *
 * @param {Array} items - From {@link searchItems}.
 * @param {string} query
 * @param {string} [kind] - Only of this kind. "guide" is for the pages and their sections.
 */
export function search(items, query, kind = "", limit = 40) {
	const words = query.toLowerCase().trim().split(/[\s/]+/).filter(Boolean);
	const isWanted = x => !kind || (kind === "guide" ? x.k === "page" || x.k === "section" : kind === "type" ? x.k === "type" || x.k === "class" : kind === "function" ? x.k === "function" || x.k === "hook" || x.k === "method" : x.k === kind);
	if (!words.length) return [];

	const found = [];
	for (const item of items) {
		if (!isWanted(item)) continue;
		item.parts ??= partsOf(item.n).map(x => x.toLowerCase());
		item.text ??= `${item.s ?? ""} ${item.t ?? ""}`.toLowerCase();

		let total = 0, in_text = 0;
		for (const word of words) {
			let score = scoreOf(word, item.n, item.parts);
			if (score < 40) {
				const at = item.text.search(new RegExp(`(?<![\\p{L}\\p{N}])${word.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")}`, "u"));
				if (at >= 0) { score = Math.max(score, item.s && at < item.s.length ? 34 : 24); in_text++; }
				else if (item.p?.toLowerCase().startsWith(word)) score = Math.max(score, 30);
			}
			if (!score) { total = 0; break; }
			total += score;
		}
		if (total) found.push({ item, score: total / words.length + (WEIGHTS[item.k] ?? 0) - (in_text ? 4 : 0) - (item.o ? 12 : 0) });
	}
	return found.sort((a, b) => b.score - a.score || a.item.n.length - b.item.n.length).slice(0, limit).map(x => x.item);
}
