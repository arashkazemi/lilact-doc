import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { changeParts, textOf } from "../src/comments.js";
import { addComment, addModuleComment, changeComment, joinChanges, joinOwn, placeIn, writeComment } from "../src/write.js";

const change = (code, text) => { const begin = code.indexOf("/*"); return changeComment(code, { begin, end: code.indexOf("*/") + 2 }, text); };

test("a comment keeps its style", () => {
	assert.equal(change("/** One. */\nlet a;", "Two."), "/** Two. */\nlet a;");
	assert.equal(change("\t/** One. */\n\tlet a;", "Two.\n\nThree."), "\t/**\n\t * Two.\n\t *\n\t * Three.\n\t */\n\tlet a;");
	assert.equal(change("/**\n * One.\n * \n * @param a - b\n */\nlet a;", "One!\n\n@param a - b\n@returns c"), "/**\n * One!\n * \n * @param a - b\n * @returns c\n */\nlet a;");
	assert.equal(change("/*\n\tOne.\n\n\t\tcode\n*/", "One.\n\n\tcode\nTwo"), "/*\n\tOne.\n\n\t\tcode\n\tTwo\n*/");
	assert.equal(change("/** One\n * two. */\nlet a;", "One\ntwo.\nthree"), "/** One\n * two.\n * three */\nlet a;");
	assert.equal(change("/**\r\n * One.\r\n */\r\n", "One.\nTwo."), "/**\r\n * One.\r\n * Two.\r\n */\r\n");
	assert.equal(change("let b;\n\n  /** One. */\n  let a;", ""), "let b;\n\n  let a;");
	assert.equal(change("/** a */", "b */ c"), "/** b *\\/ c */");
});

test("the comments of real files stay as they are, and take other texts", () => {
	for (const file of ["code.js", "markdown.js", "doc.js", "site.js", "comments.js", "edit/Editor.js"]) {
		const code = fs.readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
		for (const [comment] of code.matchAll(/(?<=^[\t ]*)\/\*\*?\s[^]*?\*\//gm)) {
			const text = textOf(comment);
			if (!text || /\*\\\//.test(text)) continue;
			assert.equal(writeComment(comment, text), comment);
			for (const next of [`${text}\nMore.`, `More.\n${text}`, "Only this.", "This,\n\n- and\n  - that"]) assert.equal(textOf(writeComment(comment, next)), next);
		}
	}
});

test("new comments", () => {
	assert.equal(addComment("a;\nexport default async function f() {}", 33, "One."), "a;\n/** One. */\nexport default async function f() {}");
	assert.equal(addComment("class A {\n\tstatic b() {}\n}", 18, "One.\n@returns c"), "class A {\n\t/**\n\t * One.\n\t * @returns c\n\t */\n\tstatic b() {}\n}");
	assert.equal(addModuleComment("/*\n\tMIT license\n*/\n\nimport a;", "One."), "/*\n\tMIT license\n*/\n\n/**\n * One.\n *\n * @module\n */\n\nimport a;");
	assert.equal(addModuleComment("#!/usr/bin/env node\nimport a;", "One."), "#!/usr/bin/env node\n/**\n * One.\n *\n * @module\n */\n\nimport a;");
});

test("changes at different places are joined", () => {
	const base = "a\nb\nc\nd\ne";
	assert.equal(joinChanges(base, "A\nb\nc\nd\ne", "a\nb\nc\nd\nx\ny"), "A\nb\nc\nd\nx\ny");
	assert.equal(joinChanges(base, "a\nb\nc\nd\ne\nf", "a\nc\nd\ne"), "a\nc\nd\ne\nf");
	assert.equal(joinChanges(base, "a\nB\nc\nd\ne", "a\nb\nC\nd\ne"), undefined);
	assert.equal(joinChanges(base, "a\nB\nc\nd\ne", "a\nX\nc\nd\ne"), undefined);
	assert.equal(joinChanges(base, base, "x"), "x");
});

test("parts of a comment are changed, and the others stay", () => {
	assert.equal(changeParts("", { text: "One.", params: { b: "B", a: "A" }, returns: "c", examples: ["f(1);"] }, ["a", "b"]), "One.\n\n@param a - A\n@param b - B\n@returns c\n\n@example\nf(1);");
	const old = "One.\n\n@param {string} [a=1] - old\n@throws x\n@since 2\n\n@example\n1\n@see y\n\n@todo z";
	assert.equal(changeParts(old, { params: { a: "new", c: "C" } }, ["a", "c"]), old.replace("- old", "- new\n@param c - C"));
	assert.equal(changeParts(old, { text: "Two." }), old.replace("One.", "Two."));
	assert.equal(changeParts("@return {number} old", { returns: "new" }), "@return {number} new");
	assert.equal(changeParts("One.\n\n```js\n@param\n```", { params: { a: "A" } }), "One.\n\n```js\n@param\n```\n\n@param a - A");
	assert.equal(changeParts("One.\n\n@example\na\n\n@example\nb\n\n@since 1", { examples: ["c"] }), "One.\n\n@example\nc\n\n@since 1");
});

test("a comment inside of a line", () => {
	const code = "const A = ({ b }: { b: number }) => 1;";
	assert.equal(addComment(code, code.indexOf("b: number"), "How\nmany."), "const A = ({ b }: { /** How many. */ b: number }) => 1;");
});

test("what one person writes at two places at once is joined within a line too", () => {
	assert.equal(joinOwn("One.\nTwo.", "One. a\nTwo.", "One. b\nTwo!"), "One. a b\nTwo!");
	assert.equal(joinOwn("A long line", "The long line", "A long line, and more"), "The long line, and more");
	assert.equal(joinOwn("a word", "a w0rd", "a warm"), undefined);
	assert.equal(joinOwn("a\nb\nc", "a\nc", "a\nB\nc"), undefined);
	assert.equal(joinOwn("a\nb", "a\nb", "x"), "x");
	const place = placeIn("One two three", "Zero One two 3");
	assert.deepEqual([0, 3, 7, 8, 13].map(place), [0, 3, 7, 8, 14]);
	assert.deepEqual([4, 10].map(placeIn("One two three", "One 2 two three")), [4, 12]);
	assert.deepEqual([3, 4, 8, 9].map(placeIn("One\nTwo.\nEnd", "One, a\nTwo. b\nEnd")), [3, 7, 11, 14]);
});
