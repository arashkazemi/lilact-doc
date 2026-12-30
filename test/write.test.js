import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { textOf } from "../src/comments.js";
import { addComment, addModuleComment, changeComment, joinChanges, writeComment } from "../src/write.js";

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
