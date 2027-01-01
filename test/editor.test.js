import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import "../src/dom.js";
import { cut, Editor } from "../src/edit/Editor.js";
import { decorate, sourceOffset } from "../src/edit/decorate.js";
import { changeTable, readTable, writeTable } from "../src/edit/table.js";

const { tests } = createRequire(import.meta.url)("commonmark-spec");
const TEXT = "# Title\nFirst *one*.\n\n- a\n- b\n\n\n```js\nlet a;\n```\n[x]: https://a.b\n\nLast.\n";

// `|` is the caret, and `[…]` around the selection isn't used
const open = (text, at = "|") => {
	const place = text.indexOf(at), editor = new Editor(text.replace(at, ""));
	const x = editor.chunks.find(y => place >= y.begin && place <= y.end);
	if (x) editor.open(x.id, place - x.begin);
	else editor.insertAfter(editor.chunks.findLast(y => y.end <= place)?.id, "");
	return editor;
};
const shown = editor => {
	const { source, active } = editor;
	return active ? `${source.slice(0, active.begin + active.selection[0])}|${source.slice(active.begin + active.selection[0])}` : source;
};
const after = (text, ...steps) => { const editor = open(text); for (const [name, ...x] of steps) editor[name](...x); return shown(editor); };

test("a text is cut into blocks, and what is between them stays", () => {
	const { chunks } = cut(TEXT);
	assert.deepEqual(chunks.map(x => [x.kind, x.source]), [["heading", "# Title"], ["paragraph", "First *one*."], ["list", "- a\n- b"], ["code", "```js\nlet a;\n```"], ["definition", "[x]: https://a.b"], ["paragraph", "Last."]]);

	for (const { markdown } of tests) {
		const text = markdown.replace(/→/g, "\t").replace(/\r\n?/g, "\n"), { chunks, front } = cut(text);
		let end = front.length;
		for (const x of chunks) {
			assert.ok(x.begin >= end && text.slice(x.begin, x.end) === x.source, JSON.stringify(text));
			assert.equal(text.slice(end, x.begin).trim(), "", JSON.stringify(text));
			end = x.end;
		}
		assert.equal(text.slice(end).trim(), "", JSON.stringify(text));
	}
});

test("opening and closing the blocks changes nothing", () => {
	for (const text of [TEXT, TEXT.replace(/\n/g, "\r\n"), `---\ntitle: a\n---\n${TEXT}`, ...tests.map(x => x.markdown.replace(/→/g, "\t"))]) {
		const editor = new Editor(text), before = editor.text;
		for (const { id } of [...editor.chunks]) { editor.open(id, 0); editor.close(); }
		if (/^ {0,3}(`{3,}|~{3,})/m.test(text)) continue; // the ones that aren't closed get an end
		assert.equal(editor.text, before, JSON.stringify(text));
	}
});

test("only the block that is changed is written again", () => {
	const editor = new Editor(TEXT.replace(/\n/g, "\r\n"));
	editor.open(editor.chunks[1].id, -1);
	editor.input("First *one*!", 12);
	assert.equal(editor.text, TEXT.replace("one*.", "one*!").replace(/\n/g, "\r\n"));
	const ids = editor.chunks.map(x => x.id);
	editor.close();
	assert.deepEqual(editor.chunks.map((x, i) => x.id === ids[i]), [true, false, true, true, true, true]);
});

test("Enter", () => {
	const enter = (...x) => after(...x, ["enter"]);
	assert.equal(enter("One| two.\n\nNext.\n"), "One\n\n|two.\n\nNext.\n");
	assert.equal(enter("One.|\n\nNext.\n"), "One.\n\n|\n\nNext.\n");
	assert.equal(enter("# One|\nNext.\n"), "# One\n\n|\n\nNext.\n");
	assert.equal(after("One|\n", ["enter", true]), "One\\\n|\n");
	assert.equal(enter("- a|\n- b\n"), "- a\n- |\n- b\n");
	assert.equal(enter("- [x] a|\n"), "- [x] a\n- [ ] |\n");
	assert.equal(enter("2. a|\n"), "2. a\n3. |\n");
	assert.equal(enter("- a\n- |\n\nNext.\n"), "- a\n\n|\n\nNext.\n");
	assert.equal(enter("- a\n  - |\n"), "- a\n- |\n");
	assert.equal(enter("> a|\n"), "> a\n> |\n");
	assert.equal(enter("> a\n> |\n"), "> a\n\n|\n");
	assert.equal(enter("```js|\n"), "```js\n|\n```\n");
	assert.equal(enter("```js\nf(() => {|\n```\n"), "```js\nf(() => {\n  |\n```\n");
	assert.equal(enter("```js\na\n```|\n"), "```js\na\n```\n\n|\n");
	assert.equal(enter("a **b *c| d*** e\n"), "a **b *c***\n\n|***d*** e\n");
	assert.equal(enter("a **b|** c\n"), "a **b**\n\n|c\n");
	assert.equal(enter("$$|\n"), "$$\n|\n$$\n");
});

test("Backspace and Delete join the blocks", () => {
	assert.equal(after("One.\n\n|Two.\n", ["backspace"]), "One.|Two.\n");
	assert.equal(after("# One\n\n# |Two\n", ["backspace"], ["backspace"]), "# One|Two\n");
	assert.equal(after("- a\n\n|b\n", ["backspace"]), "- a|b\n");
	assert.equal(after("```\na\n```\n\n|b\n", ["backspace"]), "```\na\n```|\n\nb\n");
	assert.equal(after("a|\n\nb\n", ["deleteForward"]), "a|b\n");
	assert.equal(after("a\n\nb|\n\nc\n", ["input", "", 0], ["backspace"]), "a|\n\nc\n");
});

test("lists", () => {
	assert.equal(after("- a\n- b|\n", ["indent"]), "- a\n  - b|\n");
	assert.equal(after("1. a\n2. b|\n", ["indent"]), "1. a\n   2. b|\n");
	assert.equal(after("- a\n  - b|\n", ["indent", true]), "- a\n- b|\n");
	assert.equal(after("- a|\n", ["indent"]), "- a|\n");
	const editor = new Editor("- [ ] a\n  - [x] b\n- [ ] c\n");
	editor.toggleTask(editor.chunks[0].id, 1);
	editor.toggleTask(editor.chunks[0].id, 2);
	assert.equal(editor.text, "- [ ] a\n  - [ ] b\n- [x] c\n");
});

test("marks and kinds", () => {
	const select = (text, a, b) => { const x = new Editor(text); x.open(x.chunks[0].id, a, b); return x; };
	const wrap = (text, a, b, mark) => { const x = select(text, a, b); x.wrap(mark); return x.source; };
	assert.equal(wrap("one two", 4, 7, "**"), "one **two**");
	assert.equal(wrap("one **two**", 6, 9, "**"), "one two");
	assert.equal(wrap("one **two**", 4, 11, "**"), "one two");
	assert.equal(wrap("one **two**", 6, 9, "*"), "one ***two***");
	assert.equal(wrap("one two ", 3, 8, "`"), "one `two` ");
	const turn = (text, kind) => { const x = select(text, 0, 0); x.turnInto(kind); return x.source; };
	assert.equal(turn("a\nb", "list"), "- a\n- b");
	assert.equal(turn("- a\n- b", "numbers"), "1. a\n2. b");
	assert.equal(turn("- [ ] a", "heading 2"), "## a");
	assert.equal(turn("## a", "note tip"), "> [!TIP]\n> a");
	assert.equal(turn("a", "code js"), "```js\na\n```");
	assert.equal(turn("```js\na\n```", "paragraph"), "a");
	assert.equal(turn("a", "live"), "```jsx live\na\n```");
	assert.equal(turn("```\n# a\n- b\n```", "live"), "```jsx live\n# a\n- b\n```");
	assert.equal(turn("```tsx title=x\na\n```", "live"), "```tsx title=x live\na\n```");
	assert.equal(turn("```jsx live hide\n# a\n```", "code"), "```jsx\n# a\n```");
	assert.equal(turn("```jsx live\na\n```", "live"), "```jsx live\na\n```");
	const live = select("```tsx\nab\n```", 8, 8);
	live.setLive(true);
	assert.deepEqual([live.active.value, live.active.selection], ["```tsx live\nab\n```", [13, 13]]);
	assert.equal(live.is_live, true);
	live.setLiveOption("hide", true);
	live.setLiveOption("console", true);
	assert.deepEqual([live.active.value, live.hasLiveOption("hide")], ["```tsx live hide console\nab\n```", true]);
	live.setLiveOption("hide", false);
	assert.deepEqual([live.active.value, live.hasLiveOption("hide"), live.active.selection], ["```tsx live console\nab\n```", false, [21, 21]]);
	assert.equal(select("```bash\na\n```", 0, 0).is_live, undefined);
	const other = new Editor("```tsx\na\n```\n\nb");
	other.open(other.chunks[1].id, 0);
	other.turnInto("live");
	assert.match(other.source, /```tsx live\nb\n```$/);
});

test("adding, moving and removing", () => {
	const make = () => new Editor("a\n\nb\n\n\nc\n");
	const ids = x => x.chunks.map(y => y.id);
	let x = make();
	x.insertAfter(ids(x)[0], "new");
	assert.equal(shown(x), "a\n\nnew|\n\nb\n\n\nc\n");
	x = make(); x.insertAfter(undefined, "# T"); x.close(); assert.equal(x.text, "# T\n\na\n\nb\n\n\nc\n");
	x = make(); x.shift(ids(x)[2], -1); assert.equal(x.text, "a\n\nc\n\nb\n");
	x = make(); x.shift(ids(x)[0], 1); assert.equal(x.text, "b\n\na\n\nc\n");
	x = make(); x.remove(ids(x)[1]); assert.equal(x.text, "a\n\nc\n");
	x = make(); x.remove(...ids(x)); assert.equal(x.text, "");
	x = make(); x.duplicate(ids(x)[1]); x.close(); assert.equal(x.text, "a\n\nb\n\nb\n\n\nc\n");
	x = new Editor(""); x.insertAfter(undefined, ""); x.input("One"); x.enter(); x.input("Two"); x.close(); assert.equal(x.text, "One\n\nTwo\n");
	x = make(); x.open(ids(x)[1], 0); x.input("", 0); x.close(); assert.equal(x.text, "a\n\nc\n");
	x = new Editor("a\n```\nb\n```\nc\n"); x.open(ids(x)[1], 0); x.input("b", 1); x.close(); assert.equal(x.text, "a\n\nb\n\nc\n"); // they would be one paragraph
	x = new Editor("a\n\nb\n"); x.open(ids(x)[0], -1); x.input("```js\nx", 7); x.close(); assert.equal(x.text, "```js\nx\n```\n\nb\n");
});

test("undo and redo", () => {
	const x = open("One|.\n\nTwo.\n");
	x.enter();
	x.input("a.", 1); x.input("ab.", 2);
	const last = shown(x);
	x.undo();
	assert.equal(shown(x), "One\n\n|.\n\nTwo.\n");
	x.undo();
	assert.equal(shown(x), "One|.\n\nTwo.\n");
	assert.equal(x.undo(), false);
	x.redo(); x.redo();
	assert.equal(shown(x), last);
});

test("the properties of a page", () => {
	const x = new Editor("Text\n");
	x.setProperty("title", "A: b");
	x.setProperty("order", 2);
	assert.equal(x.text, "---\ntitle: \"A: b\"\norder: 2\n---\n\nText\n");
	assert.deepEqual(x.properties, { title: "A: b", order: "2" });
	x.setProperty("title", ""); x.setProperty("order", "");
	assert.equal(x.text, "Text\n");
});

test("moving blocks loses nothing", () => {
	const moved = (text, from, to) => { const x = new Editor(text); x.move(x.chunks[from].id, x.chunks[to]?.id); const result = x.text; x.undo(); assert.equal(x.text, text); return result; };
	// a line of --- at the beginning isn't the beginning of the properties
	assert.equal(moved("# A\n\n---\n\nb\n\n---\n\nc\n", 0, 2), "\n---\n\n# A\n\nb\n\n---\n\nc\n");
	const x = new Editor("# A\n\n---\n\nb\n\n---\n");
	x.remove(x.chunks[0].id);
	assert.equal(x.text, "\n---\n\nb\n\n---\n");
	assert.deepEqual(new Editor(x.text).chunks.map(y => y.kind), ["rule", "paragraph", "rule"]);
	// two lists stay two
	assert.equal(moved("- a\n- b\n\nc\n\n- d\n", 2, 1), "- a\n- b\n\n* d\n\nc\n");
	assert.equal(moved("1. a\n\nc\n\n2. d\n   1. e\n", 1), "1. a\n\n2) d\n   1. e\n\nc\n");
	const y = new Editor("- a\n\nb\n\n- c\n");
	y.remove(y.chunks[1].id);
	assert.equal(y.text, "- a\n\n* c\n");
	y.duplicate(y.chunks[1].id);
	assert.equal(new Editor(y.text).chunks.length, 3);
	// and codes too, also one without an end
	assert.equal(moved("    a\n\nb\n\n    c\n", 1), "    a\n\n```\nc\n```\n\nb\n");
	assert.equal(moved("a\n\n```\nb", 1, 0), "```\nb\n```\n\na\n");
});

test("anything that is done keeps the text whole", () => { // by chance, but the same every time
	let seed = 7;
	const chance = n => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
	for (let run = 0; run < 300; run++) {
		const x = new Editor(Array.from({ length: 1 + chance(4) }, () => tests[chance(tests.length)].markdown.replace(/→/g, "\t")).join("\n"));
		for (let i = 0; i < 25; i++) {
			const id = x.chunks[chance(x.chunks.length || 1)]?.id, { active } = x;
			[() => x.open(id, chance(9)), () => x.enter(), () => x.enter(true), () => x.backspace(), () => x.deleteForward(), () => active && x.input(active.value.slice(0, 3) + "é" + active.value.slice(3), 4), () => x.undo(), () => x.redo(), () => id && x.shift(id, chance(2) ? 1 : -1), () => id && x.remove(id), () => x.indent(chance(2) === 1), () => x.close(), () => id && x.duplicate(id), () => x.wrap("**"), () => x.turnInto(["list", "code", "heading 2", "paragraph"][chance(4)])][chance(15)]();
			if (x.active) assert.equal(x.source.slice(x.active.begin, x.active.begin + x.active.value.length), x.active.value);
			assert.equal(new Set(x.chunks.map(y => y.id)).size, x.chunks.length);
			for (const y of x.chunks) if (y.id !== x.active?.id) assert.equal(x.source.slice(y.begin, y.end), y.source);
		}
		x.close();
		assert.deepEqual(x.chunks.map(y => y.source), cut(x.source).chunks.map(y => y.source));
	}
});

test("what is shown while editing has every character", () => {
	const textOf = lines => lines.map(x => x.parts.map(y => y.text).join("")).join("\n");
	for (const text of [TEXT, "> [!NOTE]\n> a **b *c* d** `e` $f$ [g](h \"i\") ![j](k) ~~l~~ \\* <b>m</b> [[N]] {@link O} __p__ q_r_s _t_\n", "@param {string} a - b `c`\n@returns d\n", "| a | b |\n|---|---|\n| c | d |\n", "$$\n\\frac{a}{b} % c\n$$\n", ...tests.map(x => x.markdown.replace(/→/g, "\t"))]) {
		for (const { source, kind } of cut(text, { tags: text.startsWith("@") }).chunks) assert.equal(textOf(decorate(source, kind)), source);
	}
	const kinds = text => decorate(text, "paragraph")[0].parts.filter(x => x.kinds.length && !x.kinds.includes("mark")).map(x => `${x.text}:${x.kinds.join(" ")}`);
	assert.deepEqual(kinds("a **b *c* d** `e*` $f$ [g](h) \\*i* q_r_s _t_"), ["b :strong", "c:strong emphasis", " d:strong", "e*:code", "f:math", "g:link", "t:emphasis"]);
});

test("a click finds its place in the source", () => {
	const at = (source, kind, shown) => { const x = sourceOffset(source, kind, shown); return `${source.slice(0, x)}|${source.slice(x)}`; };
	assert.equal(at("One **two** three", "paragraph", "One tw"), "One **tw|o** three");
	assert.equal(at("## One [two](http://o.w) w", "heading", "One two w"), "## One [two](http://o.w) w|");
	assert.equal(at("- [ ] a\n- [x] b c", "list", "a\nb "), "- [ ] a\n- [x] b |c");
	assert.equal(at("```js\nlet a;\n```", "code", "let"), "```js\nlet| a;\n```");
	assert.equal(at("One", "paragraph", ""), "|One");
});

test("tables", () => {
	const source = "| a | b |\n|:--|--:|\n| c \\| d | `e` |\n| f |";
	const table = readTable(source);
	assert.deepEqual(table, { align: ["left", "right"], rows: [["a", "b"], ["c \\| d", "`e`"], ["f", ""]], is_padded: false });
	assert.equal(writeTable(table), "| a | b |\n| :-- | --: |\n| c \\| d | `e` |\n| f |  |");
	const wide = writeTable({ ...table, is_padded: true });
	assert.equal(wide, "| a      |   b |\n| :----- | --: |\n| c \\| d | `e` |\n| f      |     |");
	assert.equal(writeTable(readTable(wide)), wide);
	assert.equal(writeTable(changeTable.addColumn(changeTable.removeRow(readTable("|a|\n|-|\n|b|\n|c|"), 1), 1)), "| a   |     |\n| --- | --- |\n| c   |     |");
});

test("pasting several blocks, and the text of a comment", () => {
	const x = open("One |two\n");
	x.paste("a\n\n- b\n- c\n");
	assert.equal(shown(x), "One a\n\n- b\n- c|\n\ntwo\n");
	const y = new Editor("Text.\n\n```js\n@decorator\n```\n@param a - b\n@returns c", { tags: true });
	assert.deepEqual(y.chunks.map(x => x.kind), ["paragraph", "code", "tags"]);
	y.open(y.chunks[2].id, -1); y.enter(); y.input(`${y.active.value}@since 2`);
	y.close();
	assert.equal(y.text, "Text.\n\n```js\n@decorator\n```\n@param a - b\n@returns c\n@since 2");
});

test("what somebody else changes stays while the own changes are undone", () => {
	const type = (x, id, value) => { x.open(id, -1); x.input(value); x.close(); };
	const x = new Editor("One\n\nTwo\n\nThree\n\nFour\n");
	type(x, x.chunks[0].id, "One a");
	x.active = null;
	type(x, x.chunks[1].id, "Two b");
	x.undo();
	const before = x.text, after = before.replace("Four", "Four, by others");
	x.replace(after, before, after);
	x.undo();
	assert.equal(x.text, "One\n\nTwo\n\nThree\n\nFour, by others\n");
	x.redo(); x.redo();
	assert.equal(x.text, "One a\n\nTwo b\n\nThree\n\nFour, by others\n");
	x.replace("Another text\n", x.text, "Another text\n"); // nothing of it is left to join
	while (x.undo());
	assert.equal(x.text, "Another text\n");
	x.replace("One\n");
	x.undo();
	assert.equal(x.text, "Another text\n");
});
