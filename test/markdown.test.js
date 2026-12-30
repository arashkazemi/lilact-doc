import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import "../src/dom.js";
import { highlight } from "../src/highlight.js";
import { parseInline, parseMarkdown, plainText, toPlainHTML } from "../src/markdown.js";

const parts = (text, options) => parseInline(text, parseMarkdown(text, options)).map(x => x.t);
const first = (text, options) => parseMarkdown(text, options).blocks[0];

test("the examples of CommonMark", () => {
	const flat = text => text.replace(/\n+/g, "\n").replace(/>\n</g, "><").trim();
	const failed = createRequire(import.meta.url)("commonmark-spec").tests.filter(x => {
		const [markdown, html] = [x.markdown, x.html].map(y => y.replace(/→/g, "\t"));
		return flat(toPlainHTML(parseMarkdown(markdown, { math: false }))) !== flat(html);
	});
	assert.ok(failed.length <= 3, `these are different: ${failed.map(x => x.number).join(", ")}`); // addresses are links without <>, like on GitHub
});

test("formulas", () => {
	assert.deepEqual(parts("It is $x^2$."), ["text", "math", "text"]);
	assert.deepEqual(parts("$5 or $10"), ["text"]);
	assert.deepEqual(parts("`$x$` and \\$x$"), ["code", "text"]);
	assert.equal(first("$$\na\n$$").t, "math");
	assert.deepEqual(parts("It is $x^2$.", { math: false }), ["text"]);
});

test("what GitHub adds", () => {
	assert.deepEqual(first("| a | b |\n|:-:|---|\n| 1 | `x|y` |").align, ["center", undefined]);
	assert.equal(first("> [!WARNING]\n> Be careful").kind, "warning");
	assert.deepEqual(first("- [x] a\n- [ ] b").items.map(x => x.is_checked), [true, false]);
	assert.equal(plainText(parseInline("**a** [b](c) ~~d~~", parseMarkdown(""))), "a b d");
});

test("the colors of HTML that isn't finished", () => {
	for (const text of ["<a", "<script>", "<style> a", "<a href=\"", "x <b> <c", "<script>1</style>"]) assert.equal(highlight(text, "html").map(x => x.text).join(""), text);
});
